import { ACHIEVEMENTS } from '../data/achievements';
import { DECRYPT_COST, GACHA_POOL, GACHA_RATES, RARITY_COLORS } from '../data/gacha';
import { SHIP_LIST } from '../data/ships';
import { THEME_LIST, THEMES } from '../data/themes';
import { getTreeCost, TREE_NODE_LIST } from '../data/upgrades';
import type {
  AppLang,
  GameMode,
  HudSnapshot,
  PersistentData,
} from '../data/types';
import type { GameEngine } from '../engine/game';
import { formatCompact, formatTime } from '../engine/format';
import { shareOrDownloadCard } from '../render/shareCard';
import {
  claimAchievement,
  countClaimableAchievements,
  type DecryptResult,
  getAchievementProgress,
  pullDecryptGacha,
  selectTheme,
  toggleEquipChip,
  unlockOrSelectShip,
  upgradeTreeNode,
} from '../systems/meta';
import { resetPersistentData, savePersistentData } from '../systems/storage';
import { ICONS } from './icons';

type HangarTab = 'SHIPS' | 'TREE' | 'DECRYPT' | 'MISSIONS' | 'THEME' | 'RANK' | 'CONFIG';

const ACH_JP: Record<string, string> = {
  graze_100: '1プレイで100 GRAZE',
  boss_no_hit: 'ボスをノーダメ撃破',
  emp_150: 'EMPで150発消去',
  score_1m: '累計100万スコア',
  kills_500: '累計500体撃破',
  combo_250: '最大250コンボ',
  coins_5k: '累計5,000チップ',
  boss_5: 'ボス5体撃破',
  evo_1: 'OVERCLOCK進化',
  lv_12: 'LV.12に到達',
};

const TEXT: Record<AppLang, Record<string, string>> = {
  EN: {
    deploy: 'DEPLOY',
    hangar: 'HANGAR',
    decrypt: 'DECRYPT',
    rank: 'TOP 10',
    settings: 'SET',
    resume: 'RESUME',
    retry: 'RETRY',
    title: 'TITLE',
    paused: 'PAUSED',
    cardPng: 'CARD PNG',
    chips: 'CHIPS',
    owned: 'OWNED',
    noDup: 'NO DUP UNTIL ALL OWNED',
    bgm: 'BGM',
    se: 'SE',
    reduced: 'REDUCED FLASH / SHAKE',
    quality: 'GRAPHICS QUALITY',
    haptics: 'HAPTIC VIBRATION',
    sens: 'DRAG SENSITIVITY',
    lang: 'LANGUAGE',
    reset: 'RESET SAVE DATA',
    wipe: 'WIPE',
    on: 'ON',
    off: 'OFF',
    ready: 'READY',
    decrypting: 'DECRYPTING...',
    active: 'ACTIVE',
    equip: 'EQUIP',
    use: 'USE',
    done: 'DONE',
    max: 'MAX',
    noRecords: 'NO RECORDS YET',
    none: 'NONE',
    tabShips: 'SHIPS',
    tabTree: 'TREE',
    tabDecrypt: 'DECRYPT',
    tabGoal: 'GOAL',
    tabTheme: 'THEME',
    tabRank: 'RANK',
    tabSet: 'SET',
  },
  JP: {
    deploy: '出撃する',
    hangar: '強化・機体',
    decrypt: 'ガチャ復号',
    rank: 'ランキング',
    settings: '設定',
    resume: '再開',
    retry: 'リトライ',
    title: 'タイトル',
    paused: '一時停止',
    cardPng: '結果画像',
    chips: '所持チップ',
    owned: '所持済',
    noDup: '未所持優先（重複なし）',
    bgm: 'BGM',
    se: '効果音',
    reduced: '画面揺れ・フラッシュ軽減',
    quality: '画質モード',
    haptics: '振動フィードバック',
    sens: 'ドラッグ感度',
    lang: '表示言語',
    reset: 'セーブデータ初期化',
    wipe: '初期化',
    on: 'ON',
    off: 'OFF',
    ready: '準備完了',
    decrypting: '復号中...',
    active: '使用中',
    equip: '装備',
    use: '適用',
    done: '受取済',
    max: 'MAX',
    noRecords: 'まだ記録がありません',
    none: 'なし',
    tabShips: '機体',
    tabTree: '強化',
    tabDecrypt: '復号',
    tabGoal: '実績',
    tabTheme: 'テーマ',
    tabRank: '順位',
    tabSet: '設定',
  },
};

export class GameUI {
  private root: HTMLElement;
  private engine: GameEngine;
  private data: PersistentData;
  private lastSnap: HudSnapshot | null = null;
  private hangarOpen = false;
  private hangarTab: HangarTab = 'SHIPS';
  private rankMode: GameMode = 'ENDLESS';
  private lastDecrypt: DecryptResult | null = null;
  private decryptAnimating = false;
  private shareStatus = '';

  constructor(root: HTMLElement, engine: GameEngine, data: PersistentData) {
    this.root = root;
    this.engine = engine;
    this.data = data;
    this.applyThemeVars();
  }

  private lang(): AppLang {
    return this.data.settings.lang === 'JP' ? 'JP' : 'EN';
  }

  private t(key: string): string {
    return TEXT[this.lang()][key] ?? TEXT.EN[key] ?? key;
  }

  private applyThemeVars(): void {
    const t = THEMES[this.data.selectedTheme];
    const r = document.documentElement.style;
    r.setProperty('--c-bg', t.bg);
    r.setProperty('--c-primary', t.primary);
    r.setProperty('--c-secondary', t.secondary);
    r.setProperty('--c-accent', t.accent);
    r.setProperty('--c-danger', t.danger);
    r.setProperty('--c-gold', t.gold);
    r.setProperty('--c-text', t.text);
    r.setProperty('--c-dim', t.textDim);
    r.setProperty('--c-panel', t.panel);
    r.setProperty('--c-border', t.panelBorder);
  }

  update(snap: HudSnapshot): void {
    const prevPhase = this.lastSnap?.phase;
    const prevMode = this.lastSnap?.mode;
    const prevReroll = this.lastSnap?.rerollCost;
    this.lastSnap = snap;

    // Never wipe DOM during interactive Hangar modal (typing tag / dragging slider)
    if (this.hangarOpen) return;
    // Skip redundant re-renders on static phases so clicks never get interrupted
    if (
      prevPhase === snap.phase &&
      prevMode === snap.mode &&
      (snap.phase === 'TITLE' || snap.phase === 'PAUSED' || snap.phase === 'RESULT')
    ) {
      return;
    }
    if (prevPhase === 'UPGRADE' && snap.phase === 'UPGRADE' && prevReroll === snap.rerollCost) {
      return;
    }

    this.render();
  }

  private render(): void {
    const snap = this.lastSnap;
    if (!snap) return;

    this.applyThemeVars();
    const claimable = countClaimableAchievements(this.data);
    const modalActive =
      this.hangarOpen ||
      snap.phase === 'UPGRADE' ||
      snap.phase === 'PAUSED' ||
      snap.phase === 'RESULT';

    let html = `
      <div class="top-utility ${modalActive ? 'dimmed' : ''}">
        <button class="icon-btn ${this.data.settings.bgmMuted ? 'muted' : ''}" data-action="toggle-bgm" aria-label="Toggle BGM">
          ${this.data.settings.bgmMuted ? ICONS.bgmOff : ICONS.bgmOn}
        </button>
        <button class="icon-btn ${this.data.settings.seMuted ? 'muted' : ''}" data-action="toggle-se" aria-label="Toggle SE">
          ${this.data.settings.seMuted ? ICONS.seOff : ICONS.seOn}
        </button>
        ${snap.phase === 'PLAYING' ? `<button class="icon-btn" data-action="pause" aria-label="Pause">${ICONS.pause}</button>` : ''}
      </div>
    `;

    if (snap.phase === 'TITLE') {
      html += this.renderTitle(snap, claimable);
    } else if (snap.phase === 'PLAYING' || snap.phase === 'BOSS_WARNING') {
      html += this.renderHud(snap);
    } else if (snap.phase === 'UPGRADE') {
      html += this.renderHud(snap) + this.renderUpgradeModal(snap);
    } else if (snap.phase === 'PAUSED') {
      html += this.renderHud(snap) + this.renderPauseModal();
    } else if (snap.phase === 'RESULT') {
      html += this.renderResult(snap);
    }

    if (this.hangarOpen) {
      html += this.renderHangarModal(claimable);
    }

    if (snap.newAchievementTitle) {
      html += `<div class="ach-toast">UNLOCKED: ${snap.newAchievementTitle}</div>`;
    }

    this.root.innerHTML = html;
    this.bindEvents();
  }

  private renderTitle(snap: HudSnapshot, claimable: number): string {
    const modes: { id: GameMode; label: string; sub?: string }[] = [
      { id: 'ENDLESS', label: 'ENDLESS' },
      { id: 'BLITZ', label: '60s BLITZ' },
      { id: 'BOSS_RUSH', label: 'BOSS RUSH' },
      { id: 'DAILY', label: 'DAILY', sub: snap.dailySeedLabel.slice(5) },
    ];

    return `
      <div class="title-overlay">
        <div class="title-chip-bar">
          <span class="chip-pill">${ICONS.chip} ${formatCompact(this.data.chips)}</span>
          <span class="ship-pill">${this.data.selectedShip}</span>
        </div>

        <div class="title-hero">
          <div class="title-scrim">
            <div class="title-kicker">LIVE AI DEMO // 60FPS</div>
            <h1 class="glitch-title" data-text="CYBER//OVERLOAD">CYBER//OVERLOAD</h1>
            <div class="title-sub">PROTOCOL ZERO</div>
          </div>
        </div>

        <div class="title-bottom">
          <div class="mode-grid">
            ${modes.map((m) => `
              <button class="mode-btn ${snap.mode === m.id ? 'active' : ''}" data-action="select-mode" data-mode="${m.id}">
                <span>${m.label}</span>
                ${m.sub ? `<small>${m.sub}</small>` : ''}
              </button>
            `).join('')}
          </div>

          <button class="play-btn" data-action="start-run">
            ${ICONS.play}
            <span>${this.t('deploy')}</span>
          </button>

          <div class="title-nav-row">
            <button class="sub-btn" data-action="open-hangar" data-tab="SHIPS">
              ${ICONS.hangar}
              <span>${this.t('hangar')}</span>
              ${claimable > 0 ? `<b class="badge">${claimable}</b>` : ''}
            </button>
            <button class="sub-btn" data-action="open-hangar" data-tab="DECRYPT">
              ${ICONS.bolt}
              <span>${this.t('decrypt')}</span>
            </button>
            <button class="sub-btn" data-action="open-hangar" data-tab="RANK">
              ${ICONS.rank}
              <span>${this.t('rank')}</span>
            </button>
            <button class="sub-btn" data-action="open-hangar" data-tab="CONFIG">
              ${ICONS.settings}
              <span>${this.t('settings')}</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private renderHud(snap: HudSnapshot): string {
    const xpPct = Math.min(100, (snap.xp / Math.max(1, snap.xpNext)) * 100);
    const empPct = Math.min(100, snap.empGauge);
    const empReady = empPct >= 100;

    return `
      <div class="hud-layer ${snap.feverActive ? 'fever' : ''}">
        <div class="hud-top">
          <div class="hud-score-block">
            <div class="hud-score">${formatCompact(snap.score)}</div>
            <div class="hud-meta">
              <span class="mult">×${snap.multiplier.toFixed(1)}</span>
              ${snap.mode === 'BLITZ' ? `<span class="timer-badge">${formatTime(snap.timeRemaining)}</span>` : `<span>W${snap.wave}</span>`}
              <span class="coin-inline">${ICONS.chip} ${formatCompact(snap.coins)}</span>
            </div>
          </div>
          <div class="hud-shields">
            ${Array.from({ length: Math.max(snap.maxShields, snap.shields) }, (_, i) => `
              <span class="shield-dot ${i < snap.shields ? 'on' : ''}">${ICONS.shield}</span>
            `).join('')}
          </div>
        </div>

        <div class="xp-bar">
          <div class="xp-fill" style="width:${xpPct.toFixed(1)}%"></div>
          <span class="xp-label">LV.${snap.level}</span>
        </div>

        ${snap.bossActive ? `
          <div class="boss-bar-wrap">
            <div class="boss-name">${snap.bossName} <span>P${snap.bossPhase}/${snap.bossMaxPhases}</span></div>
            <div class="boss-bar"><div class="boss-fill" style="width:${(snap.bossHpRatio * 100).toFixed(1)}%"></div></div>
          </div>
        ` : ''}

        ${snap.eventLabel ? `<div class="event-pill">${snap.eventLabel}</div>` : ''}
        ${snap.overclockTimer > 0 ? `<div class="buff-pill primary">2× ROF ${snap.overclockTimer.toFixed(1)}s</div>` : ''}
        ${snap.hack2xTimer > 0 ? `<div class="buff-pill gold">2× CHIPS ${snap.hack2xTimer.toFixed(1)}s</div>` : ''}

        ${snap.combo >= 5 ? `
          <div class="combo-float">
            <div class="combo-num">${snap.combo}<span>×</span></div>
            <div class="combo-track"><div style="width:${(snap.comboTimerRatio * 100).toFixed(0)}%"></div></div>
          </div>
        ` : ''}

        ${snap.phase === 'BOSS_WARNING' ? `
          <div class="boss-warning-banner">
            <div class="warn-line">${snap.bossWarningText}</div>
          </div>
        ` : ''}

        <div class="hud-bottom">
          <div class="graze-pill">
            <small>GRAZE</small>
            <b>${snap.grazeCount}</b>
          </div>

          <button class="emp-btn ${empReady ? 'ready' : ''}" data-action="trigger-emp" aria-label="Trigger EMP">
            <div class="emp-fill" style="width:${empPct.toFixed(0)}%"></div>
            <span class="emp-label">${ICONS.bolt} ${empReady ? 'EMP READY!' : `EMP ${Math.floor(empPct)}%`}</span>
          </button>
        </div>
      </div>
    `;
  }

  private renderUpgradeModal(snap: HudSnapshot): string {
    return `
      <div class="modal-backdrop">
        <div class="upgrade-sheet">
          <div class="upgrade-header">
            <div class="upgrade-lv">LV.${snap.level} OVERCLOCK</div>
            <div class="upgrade-reroll-group">
              <span class="chip-pill mini">${ICONS.chip} ${formatCompact(this.data.chips)}</span>
              <button class="reroll-btn ${snap.canReroll ? '' : 'disabled'}" data-action="reroll">
                ${ICONS.retry} ${snap.rerollCost}
              </button>
            </div>
          </div>
          <div class="upgrade-cards">
            ${snap.upgradeChoices.map((c, idx) => `
              <button class="up-card ${c.kind === 'EVOLUTION' ? 'evo' : ''}" style="--card-c:${c.color}" data-action="pick-upgrade" data-index="${idx}">
                <div class="up-icon" style="color:${c.color}">${ICONS.upgrade(c.id)}</div>
                <div class="up-body">
                  <div class="up-name">${c.name}</div>
                  <div class="up-stat">${c.statText}</div>
                </div>
                <div class="up-lv">${c.levelText}</div>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  private renderPauseModal(): string {
    return `
      <div class="modal-backdrop">
        <div class="center-card">
          <h2>${this.t('paused')}</h2>
          <div class="stack-btns">
            <button class="play-btn" data-action="pause">${ICONS.play}<span>${this.t('resume')}</span></button>
            <button class="sub-btn full" data-action="start-run">${ICONS.retry}<span>${this.t('retry')}</span></button>
            <div class="result-sub-row">
              <button class="sub-btn" data-action="open-hangar" data-tab="CONFIG">${ICONS.settings}<span>${this.t('settings')}</span></button>
              <button class="sub-btn" data-action="to-title"><span>${this.t('title')}</span></button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderResult(snap: HudSnapshot): string {
    const res = snap.lastResult;
    if (!res) return '';

    return `
      <div class="modal-backdrop">
        <div class="result-card">
          <div class="result-top">
            <div>
              <div class="result-mode">${res.mode} ${res.isNewBest ? '· NEW BEST!' : ''}</div>
              <div class="result-score">${formatCompact(res.score)}</div>
            </div>
            <div class="rank-stamp">${res.rank}</div>
          </div>

          <div class="result-stats">
            <div><small>COMBO</small><b>${res.maxCombo}×</b></div>
            <div><small>GRAZE</small><b>${res.grazeCount}</b></div>
            <div><small>CHIPS</small><b class="gold">+${formatCompact(res.coinsEarned)}</b></div>
            <div><small>BOSS</small><b>${res.bossesKilled}</b></div>
            <div><small>KILLS</small><b>${res.kills}</b></div>
            <div><small>LEVEL</small><b>${res.level}</b></div>
          </div>

          ${this.shareStatus ? `<div class="share-toast">${this.shareStatus}</div>` : ''}

          <div class="result-actions">
            <button class="play-btn" data-action="start-run">${ICONS.retry}<span>${this.t('retry')}</span></button>
            <div class="result-sub-row">
              <button class="sub-btn" data-action="share-card">${ICONS.share}<span>${this.t('cardPng')}</span></button>
              <button class="sub-btn" data-action="to-title"><span>${this.t('title')}</span></button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderHangarModal(claimable: number): string {
    const tabs: { id: HangarTab; label: string; dot?: boolean }[] = [
      { id: 'SHIPS', label: this.t('tabShips') },
      { id: 'TREE', label: this.t('tabTree') },
      { id: 'DECRYPT', label: this.t('tabDecrypt') },
      { id: 'MISSIONS', label: this.t('tabGoal'), dot: claimable > 0 },
      { id: 'THEME', label: this.t('tabTheme') },
      { id: 'RANK', label: this.t('tabRank') },
      { id: 'CONFIG', label: this.t('tabSet') },
    ];

    let body = '';
    if (this.hangarTab === 'SHIPS') body = this.renderShipsTab();
    else if (this.hangarTab === 'TREE') body = this.renderTreeTab();
    else if (this.hangarTab === 'DECRYPT') body = this.renderDecryptTab();
    else if (this.hangarTab === 'MISSIONS') body = this.renderMissionsTab();
    else if (this.hangarTab === 'THEME') body = this.renderThemeTab();
    else if (this.hangarTab === 'RANK') body = this.renderRankTab();
    else body = this.renderConfigTab();

    return `
      <div class="modal-backdrop hangar-layer">
        <div class="hangar-sheet">
          <div class="hangar-head">
            <div class="chip-pill">${ICONS.chip} ${formatCompact(this.data.chips)}</div>
            <button class="icon-btn close-btn" data-action="close-hangar" aria-label="Close">${ICONS.close}</button>
          </div>
          <div class="tab-grid">
            ${tabs.map((t) => `
              <button class="tab-btn ${this.hangarTab === t.id ? 'active' : ''}" data-action="set-tab" data-tab="${t.id}">
                ${t.label}${t.dot ? ' •' : ''}
              </button>
            `).join('')}
          </div>
          <div class="hangar-body">${body}</div>
        </div>
      </div>
    `;
  }

  private renderShipsTab(): string {
    return `
      <div class="list-stack">
        ${SHIP_LIST.map((s) => {
          const unlocked = this.data.unlockedShips.includes(s.id);
          const selected = this.data.selectedShip === s.id;
          return `
            <button class="hangar-card ${selected ? 'selected' : ''}" style="--accent:${s.accentColor}" data-action="ship-act" data-ship="${s.id}">
              <div class="hc-main">
                <div class="hc-title">${s.name} <small>${s.tag}</small></div>
                <div class="hc-stats">SPD ${Math.round(s.speed * 100)} · DMG ${Math.round(s.damage * 100)} · GRZ ${s.grazeRadius} · SHD ${s.shields}</div>
              </div>
              <div class="hc-action">${selected ? this.t('active') : unlocked ? this.t('equip') : `${s.unlockCost}`}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  private renderTreeTab(): string {
    return `
      <div class="list-stack">
        ${TREE_NODE_LIST.map((n) => {
          const lv = this.data.treeLevels[n.id] ?? 0;
          const isMax = lv >= n.maxLevel;
          const cost = getTreeCost(n, lv);
          const canBuy = !isMax && this.data.chips >= cost;
          return `
            <button class="hangar-card ${canBuy ? 'buyable' : ''}" data-action="tree-buy" data-node="${n.id}" ${isMax ? 'disabled' : ''}>
              <div class="hc-main">
                <div class="hc-title">${n.name} <small>LV.${lv}/${n.maxLevel}</small></div>
                <div class="hc-stats">${n.shortTag} ${n.perLevelText} / LV</div>
              </div>
              <div class="hc-action">${isMax ? this.t('max') : `${cost}`}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  private renderDecryptTab(): string {
    const ownedChips = GACHA_POOL.filter((g) => g.type === 'CHIP' && this.data.ownedGachaIds.includes(g.id));
    const ownedTrails = GACHA_POOL.filter((g) => g.type === 'TRAIL' && this.data.ownedGachaIds.includes(g.id));
    const unownedCount = GACHA_POOL.filter((g) => !this.data.ownedGachaIds.includes(g.id)).length;

    return `
      <div class="decrypt-wrap">
        <div class="decrypt-box ${this.decryptAnimating ? 'spin' : ''}" style="--rarity:${this.lastDecrypt ? RARITY_COLORS[this.lastDecrypt.item.rarity] : 'var(--c-primary)'}">
          ${this.decryptAnimating
            ? `<div class="decrypt-code">${this.t('decrypting')}</div>`
            : this.lastDecrypt
              ? `
                <div class="decrypt-rarity">${this.lastDecrypt.item.rarity}</div>
                <div class="decrypt-name">${this.lastDecrypt.item.name}</div>
                <div class="decrypt-stat">${this.lastDecrypt.isDuplicate ? `DUP +${this.lastDecrypt.refundChips} ${this.t('chips')}` : this.lastDecrypt.item.statText}</div>
              `
              : `<div class="decrypt-code">${this.t('ready')} // ${DECRYPT_COST}</div>`
          }
        </div>
        <button class="play-btn ${this.data.chips < DECRYPT_COST ? 'disabled' : ''}" data-action="pull-gacha">
          ${ICONS.bolt}<span>${this.t('decrypt')} ${DECRYPT_COST}</span>
        </button>

        <div class="odds-bar">
          ${GACHA_RATES.map((r) => `
            <span style="color:${RARITY_COLORS[r.rarity]}">${r.rarity} ${r.pct}%</span>
          `).join('')}
        </div>
        <div class="odds-note">${this.t('owned')} ${GACHA_POOL.length - unownedCount}/${GACHA_POOL.length} · ${this.t('noDup')}</div>

        <div class="mini-head">CHIPS (${this.data.equippedChips.length}/3)</div>
        <div class="chip-grid">
          ${ownedChips.length === 0 ? `<div class="empty-txt">${this.t('none')}</div>` : ownedChips.map((c) => `
            <button class="tiny-pill ${this.data.equippedChips.includes(c.id) ? 'on' : ''}" data-action="equip-chip" data-id="${c.id}">
              ${c.name} <small>${c.statText}</small>
            </button>
          `).join('')}
        </div>

        <div class="mini-head">TRAILS</div>
        <div class="chip-grid">
          <button class="tiny-pill ${this.data.selectedTrail === 'DEFAULT' ? 'on' : ''}" data-action="select-trail" data-id="DEFAULT">DEFAULT</button>
          ${ownedTrails.map((t) => `
            <button class="tiny-pill ${this.data.selectedTrail === t.id ? 'on' : ''}" data-action="select-trail" data-id="${t.id}">${t.name}</button>
          `).join('')}
        </div>
      </div>
    `;
  }

  private renderMissionsTab(): string {
    const isJp = this.lang() === 'JP';
    return `
      <div class="list-stack">
        ${ACHIEVEMENTS.map((a) => {
          const prog = getAchievementProgress(this.data, a.id);
          const done = prog >= a.target;
          const claimed = this.data.achClaimed.includes(a.id);
          const pct = Math.min(100, (prog / a.target) * 100);
          const label = isJp ? (ACH_JP[a.id] ?? a.title) : a.title;
          return `
            <button class="hangar-card ${done && !claimed ? 'buyable' : ''}" data-action="claim-ach" data-id="${a.id}" ${!done || claimed ? 'disabled' : ''}>
              <div class="hc-main">
                <div class="hc-title">${label}</div>
                <div class="hc-prog"><div style="width:${pct.toFixed(0)}%"></div></div>
                <div class="hc-stats">${formatCompact(Math.min(prog, a.target))} / ${formatCompact(a.target)}</div>
              </div>
              <div class="hc-action">${claimed ? this.t('done') : `+${a.reward}`}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  private renderThemeTab(): string {
    return `
      <div class="list-stack">
        ${THEME_LIST.map((t) => {
          const active = this.data.selectedTheme === t.id;
          return `
            <button class="hangar-card ${active ? 'selected' : ''}" data-action="set-theme" data-theme="${t.id}">
              <div class="hc-main">
                <div class="hc-title">${t.name}</div>
                <div class="swatch-row">
                  <span style="background:${t.primary}"></span>
                  <span style="background:${t.secondary}"></span>
                  <span style="background:${t.gold}"></span>
                  <span style="background:${t.bg}"></span>
                </div>
              </div>
              <div class="hc-action">${active ? this.t('active') : this.t('use')}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  private renderRankTab(): string {
    const modes: GameMode[] = ['ENDLESS', 'BLITZ', 'BOSS_RUSH', 'DAILY'];
    const entries = this.data.rankings[this.rankMode];
    return `
      <div class="rank-wrap">
        <div class="tag-row">
          <label>TAG</label>
          <input id="player-tag-input" maxlength="3" value="${this.data.settings.playerTag}" />
        </div>
        <div class="mode-strip">
          ${modes.map((m) => `
            <button class="tiny-pill ${this.rankMode === m ? 'on' : ''}" data-action="rank-mode" data-mode="${m}">${m === 'BOSS_RUSH' ? 'BOSS' : m}</button>
          `).join('')}
        </div>
        <div class="list-stack">
          ${entries.length === 0 ? `<div class="empty-txt">${this.t('noRecords')}</div>` : entries.map((e, i) => `
            <div class="rank-row">
              <span class="r-idx">#${i + 1}</span>
              <span class="r-tag">${e.tag}</span>
              <span class="r-score">${formatCompact(e.score)}</span>
              <span class="r-grade">${e.rank}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  private renderConfigTab(): string {
    const s = this.data.settings;
    return `
      <div class="list-stack">
        <button class="hangar-card" data-action="toggle-bgm">
          <div class="hc-main"><div class="hc-title">${this.t('bgm')}</div></div>
          <div class="hc-action">${s.bgmMuted ? this.t('off') : this.t('on')}</div>
        </button>
        <button class="hangar-card" data-action="toggle-se">
          <div class="hc-main"><div class="hc-title">${this.t('se')}</div></div>
          <div class="hc-action">${s.seMuted ? this.t('off') : this.t('on')}</div>
        </button>
        <button class="hangar-card" data-action="toggle-lang">
          <div class="hc-main"><div class="hc-title">${this.t('lang')}</div></div>
          <div class="hc-action">${this.lang()}</div>
        </button>
        <button class="hangar-card" data-action="toggle-opt" data-opt="reducedMotion">
          <div class="hc-main"><div class="hc-title">${this.t('reduced')}</div></div>
          <div class="hc-action">${s.reducedMotion ? this.t('on') : this.t('off')}</div>
        </button>
        <button class="hangar-card" data-action="toggle-quality">
          <div class="hc-main"><div class="hc-title">${this.t('quality')}</div></div>
          <div class="hc-action">${s.quality}</div>
        </button>
        <button class="hangar-card" data-action="toggle-opt" data-opt="haptics">
          <div class="hc-main"><div class="hc-title">${this.t('haptics')}</div></div>
          <div class="hc-action">${s.haptics ? this.t('on') : this.t('off')}</div>
        </button>
        <div class="hangar-card slider-card">
          <div class="hc-main">
            <div class="hc-title">${this.t('sens')} <small>${s.sensitivity.toFixed(2)}×</small></div>
            <input id="sens-slider" type="range" min="0.6" max="1.9" step="0.05" value="${s.sensitivity}" />
          </div>
        </div>
        <button class="hangar-card danger-card" data-action="reset-data">
          <div class="hc-main"><div class="hc-title">${this.t('reset')}</div></div>
          <div class="hc-action">${this.t('wipe')}</div>
        </button>
      </div>
    `;
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.engine.sound.unlock();
        const act = el.dataset.action;

        if (act === 'toggle-bgm') {
          this.data.settings.bgmMuted = !this.data.settings.bgmMuted;
          savePersistentData(this.data);
          this.engine.setPersistentData(this.data);
          this.render();
        } else if (act === 'toggle-se') {
          this.data.settings.seMuted = !this.data.settings.seMuted;
          savePersistentData(this.data);
          this.engine.setPersistentData(this.data);
          this.render();
        } else if (act === 'toggle-lang') {
          this.data.settings.lang = this.lang() === 'JP' ? 'EN' : 'JP';
          savePersistentData(this.data);
          this.render();
        } else if (act === 'pause') {
          this.engine.togglePause();
        } else if (act === 'select-mode') {
          this.engine.sound.playClick();
          this.engine.setMode(el.dataset.mode as GameMode);
        } else if (act === 'start-run') {
          this.shareStatus = '';
          this.hangarOpen = false;
          this.engine.startRun();
        } else if (act === 'to-title') {
          this.shareStatus = '';
          this.hangarOpen = false;
          this.engine.returnToTitle();
        } else if (act === 'trigger-emp') {
          this.engine.triggerEmp();
        } else if (act === 'pick-upgrade') {
          this.engine.selectUpgrade(Number(el.dataset.index));
        } else if (act === 'reroll') {
          this.engine.rerollUpgrades();
        } else if (act === 'open-hangar') {
          this.engine.sound.playClick();
          this.hangarTab = (el.dataset.tab as HangarTab) || 'SHIPS';
          this.hangarOpen = true;
          this.render();
        } else if (act === 'close-hangar') {
          this.engine.sound.playClick();
          this.hangarOpen = false;
          this.render();
        } else if (act === 'set-tab') {
          this.engine.sound.playClick();
          this.hangarTab = el.dataset.tab as HangarTab;
          this.render();
        } else if (act === 'ship-act') {
          const id = el.dataset.ship as typeof this.data.selectedShip;
          if (unlockOrSelectShip(this.data, id)) {
            this.engine.sound.playLevelUp();
            savePersistentData(this.data);
            this.engine.setPersistentData(this.data);
            this.render();
          }
        } else if (act === 'tree-buy') {
          const node = el.dataset.node as keyof typeof this.data.treeLevels;
          if (upgradeTreeNode(this.data, node)) {
            this.engine.sound.playClick();
            savePersistentData(this.data);
            this.engine.setPersistentData(this.data);
            this.render();
          }
        } else if (act === 'pull-gacha') {
          if (this.decryptAnimating || this.data.chips < DECRYPT_COST) return;
          this.decryptAnimating = true;
          this.engine.sound.playClick();
          this.render();
          setTimeout(() => {
            const res = pullDecryptGacha(this.data);
            this.decryptAnimating = false;
            if (res) {
              this.lastDecrypt = res;
              this.engine.sound.playDecryptReveal(res.item.rarity);
              savePersistentData(this.data);
              this.engine.setPersistentData(this.data);
            }
            this.render();
          }, 420);
        } else if (act === 'equip-chip') {
          toggleEquipChip(this.data, el.dataset.id!);
          savePersistentData(this.data);
          this.engine.setPersistentData(this.data);
          this.render();
        } else if (act === 'select-trail') {
          this.data.selectedTrail = el.dataset.id!;
          savePersistentData(this.data);
          this.engine.setPersistentData(this.data);
          this.render();
        } else if (act === 'claim-ach') {
          const reward = claimAchievement(this.data, el.dataset.id!);
          if (reward > 0) {
            this.engine.sound.playLevelUp();
            savePersistentData(this.data);
            this.engine.setPersistentData(this.data);
            this.render();
          }
        } else if (act === 'set-theme') {
          const themeId = el.dataset.theme as typeof this.data.selectedTheme;
          if (selectTheme(this.data, themeId)) {
            this.engine.sound.playClick();
            savePersistentData(this.data);
            this.engine.setPersistentData(this.data);
            this.render();
          }
        } else if (act === 'rank-mode') {
          this.rankMode = el.dataset.mode as GameMode;
          this.render();
        } else if (act === 'toggle-opt') {
          const key = el.dataset.opt as 'reducedMotion' | 'haptics';
          this.data.settings[key] = !this.data.settings[key];
          savePersistentData(this.data);
          this.engine.setPersistentData(this.data);
          this.render();
        } else if (act === 'toggle-quality') {
          this.data.settings.quality = this.data.settings.quality === 'HIGH' ? 'ECO' : 'HIGH';
          savePersistentData(this.data);
          this.engine.setPersistentData(this.data);
          this.render();
        } else if (act === 'reset-data') {
          if (window.confirm('Reset all local progress, chips, and rankings?')) {
            const fresh = resetPersistentData();
            this.data = fresh;
            this.engine.setPersistentData(fresh);
            this.lastDecrypt = null;
            this.render();
          }
        } else if (act === 'share-card') {
          if (!this.lastSnap?.lastResult) return;
          this.shareStatus = 'GENERATING...';
          this.render();
          shareOrDownloadCard(this.lastSnap.lastResult, this.data.settings.playerTag)
            .then((mode) => {
              this.shareStatus = mode === 'SHARED' ? 'SHARED!' : 'PNG DOWNLOADED!';
              this.render();
            })
            .catch(() => {
              this.shareStatus = 'EXPORT FAILED';
              this.render();
            });
        }
      });
    });

    const tagInput = this.root.querySelector<HTMLInputElement>('#player-tag-input');
    tagInput?.addEventListener('input', () => {
      this.data.settings.playerTag = tagInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'OPZ';
      savePersistentData(this.data);
    });

    const sensSlider = this.root.querySelector<HTMLInputElement>('#sens-slider');
    sensSlider?.addEventListener('input', () => {
      this.data.settings.sensitivity = Number(sensSlider.value);
      savePersistentData(this.data);
      this.engine.setPersistentData(this.data);
    });
  }
}
