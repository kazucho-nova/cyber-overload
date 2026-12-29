import { ACHIEVEMENTS } from '../data/achievements';
import { GACHA_POOL } from '../data/gacha';
import { SHIPS } from '../data/ships';
import { THEMES } from '../data/themes';
import type {
  BossEntity,
  Coin,
  Enemy,
  EnemyBullet,
  EnemyKind,
  EvolutionId,
  GameMode,
  GamePhase,
  HudSnapshot,
  LightningBolt,
  Particle,
  PersistentData,
  PlayerBullet,
  PopupText,
  RunResult,
  ShockwaveRing,
  StageGate,
  UpgradeChoice,
  UpgradeId,
} from '../data/types';
import { SoundEngine } from '../audio/sound';
import { GameRenderer } from '../render/renderer';
import { createEventState, tickEventState } from '../systems/events';
import {
  computeMetaBonuses,
  getAchievementProgress,
  type MetaBonuses,
} from '../systems/meta';
import { createStageGate, emitAimedFan, emitRadialRing, updateBossPattern } from '../systems/patterns';
import { addRankingEntry, computeRank } from '../systems/ranking';
import { rollUpgradeChoices } from '../systems/roguelite';
import { savePersistentData } from '../systems/storage';
import { formatCompact } from './format';
import { InputController } from './input';
import { ObjectPool } from './pool';
import { getTodaySeedString, hashStringToSeed, SeededRng } from './rng';

const BOSS_NAMES = [
  'ZERO_DAEMON',
  'KRONOS_FIREWALL',
  'VALKYRIE_OS',
  'SERAPHIM_KERNEL',
  'OMEGA_PROTOCOL',
];

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new GameRenderer();
  readonly sound = new SoundEngine();
  private input: InputController;

  private data: PersistentData;
  private bonuses: MetaBonuses;
  private onHudUpdate: (snap: HudSnapshot) => void;

  private width = 420;
  private height = 760;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private hudAccum = 0;

  // Game state
  private phase: GamePhase = 'TITLE';
  private mode: GameMode = 'ENDLESS';
  private rng: SeededRng | null = null;
  private dailySeedLabel = getTodaySeedString();

  private time = 0;
  private elapsedTime = 0;
  private timeRemaining = 60;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private comboTimer = 0;
  private grazeCount = 0;
  private grazeChain = 0;
  private empGauge = 0;
  private coinsEarned = 0;
  private kills = 0;
  private bossesKilled = 0;
  private hitsTaken = 0;
  private wave = 1;
  private level = 1;
  private xp = 0;
  private xpNext = 80;
  private rerollCount = 0;

  private shields = 2;
  private maxShields = 2;
  private hitstopTimer = 0;
  private bulletTimeTimer = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private zoom = 1;
  private glitchIntensity = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';
  private bossWarningTimer = 0;
  private bossWarningText = 'WARNING // SYSTEM BREACH';
  private pendingBossSpawn = false;
  private nextBossTimer = 36;
  private spawnTimer = 0.8;
  private fireTimer = 0;
  private railTimer = 0;
  private homingTimer = 0;
  private blackholeTimer = 0;
  private auraTimer = 0;
  private overclockTimer = 0;
  private hack2xTimer = 0;
  private eventState = createEventState();
  private gate: StageGate | null = null;
  private nextEnemyId = 1;
  private lastResult: RunResult | null = null;
  private newAchToast: string | null = null;
  private newAchToastTimer = 0;
  private unlockedAchThisSession = new Set<string>();

  private upgradeLevels: Partial<Record<UpgradeId, number>> = {};
  private evolutions: EvolutionId[] = [];
  private upgradeChoices: UpgradeChoice[] = [];

  private player = {
    x: 210,
    y: 590,
    coreRadius: 3.5,
    grazeRadius: 36,
    invulnTimer: 0,
    trail: [] as { x: number; y: number }[],
  };

  private boss: BossEntity = this.createEmptyBoss();

  // Zero-GC Object Pools
  private playerBullets: ObjectPool<PlayerBullet>;
  private enemyBullets: ObjectPool<EnemyBullet>;
  private enemies: ObjectPool<Enemy>;
  private coins: ObjectPool<Coin>;
  private particles: ObjectPool<Particle>;
  private popups: ObjectPool<PopupText>;
  private rings: ObjectPool<ShockwaveRing>;
  private bolts: ObjectPool<LightningBolt>;

  private bgParticles: { x: number; y: number; s: number; spd: number; a: number }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    data: PersistentData,
    onHudUpdate: (snap: HudSnapshot) => void,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.data = data;
    this.bonuses = computeMetaBonuses(data);
    this.onHudUpdate = onHudUpdate;

    this.sound.setMute(data.settings.bgmMuted, data.settings.seMuted);
    this.sound.setHaptics(data.settings.haptics);

    this.input = new InputController(canvas, () => this.sound.unlock());
    this.input.setSensitivity(data.settings.sensitivity);

    this.playerBullets = new ObjectPool<PlayerBullet>(360, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, damage: 10, radius: 5,
      pierce: 0, kind: 'NORMAL', life: 0, maxLife: 2, color: '#00f0ff', hitIds: [], isCrit: false,
    }));
    this.enemyBullets = new ObjectPool<EnemyBullet>(480, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, radius: 4.5, grazed: false,
      nearMissed: false, kind: 'ORB', color: '#ff2bd6', age: 0, accel: 0, turnRate: 0,
    }));
    this.enemies = new ObjectPool<Enemy>(90, () => ({
      active: false, id: 0, kind: 'DRONE', x: 0, y: 0, vx: 0, vy: 0,
      hp: 20, maxHp: 20, radius: 16, age: 0, fireTimer: 1, scoreValue: 100,
      coinValue: 1, xpValue: 10, hitFlash: 0, shieldAngle: 0, aimAngle: Math.PI / 2,
      warnTimer: 0, firingLaser: 0, wavePhase: 0,
    }));
    this.coins = new ObjectPool<Coin>(360, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, value: 1, xp: 4,
      magnetized: false, kind: 'CHIP', life: 8,
    }));
    this.particles = new ObjectPool<Particle>(420, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, size: 3, life: 0, maxLife: 0.4,
      color: '#00f0ff', kind: 'SPARK', tx: 0, ty: 0,
    }));
    this.popups = new ObjectPool<PopupText>(80, () => ({
      active: false, x: 0, y: 0, vy: -50, text: '', color: '#ffffff',
      size: 14, life: 0, maxLife: 0.7,
    }));
    this.rings = new ObjectPool<ShockwaveRing>(24, () => ({
      active: false, x: 0, y: 0, radius: 0, maxRadius: 200, color: '#00f0ff',
      lineWidth: 4, life: 0, maxLife: 0.4,
    }));
    this.bolts = new ObjectPool<LightningBolt>(36, () => ({
      active: false, points: [], color: '#7bfaff', life: 0, maxLife: 0.14, width: 2.5,
    }));

    this.resize();
    this.initBgParticles();
    this.resetWorldForDemo();

    window.addEventListener('resize', this.handleResize);
    this.sound.setMood('TITLE');
  }

  private createEmptyBoss(): BossEntity {
    return {
      active: false,
      level: 1,
      name: BOSS_NAMES[0],
      x: 210,
      y: -120,
      targetY: 138,
      hp: 1000,
      maxHp: 1000,
      phase: 0,
      maxPhases: 3,
      radius: 44,
      age: 0,
      patternIndex: 0,
      patternTimer: 0,
      fireTimer: 0.8,
      hitFlash: 0,
      laserWarn: 0,
      laserFire: 0,
      laserAngle: Math.PI / 2,
      parts: [
        { side: 'LEFT', offsetX: -66, offsetY: 12, hp: 200, maxHp: 200, radius: 22, destroyed: false, hitFlash: 0 },
        { side: 'RIGHT', offsetX: 66, offsetY: 12, hp: 200, maxHp: 200, radius: 22, destroyed: false, hitFlash: 0 },
      ],
      damagedThisFight: false,
    };
  }

  private handleResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.width = Math.max(300, rect?.width ?? window.innerWidth);
    this.height = Math.max(480, rect?.height ?? window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.player.x = Math.min(this.width - 24, Math.max(24, this.player.x));
    this.player.y = Math.min(this.height - 40, Math.max(60, this.player.y));
  }

  private initBgParticles(): void {
    this.bgParticles = [];
    for (let i = 0; i < 42; i++) {
      this.bgParticles.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        s: 1 + Math.random() * 1.8,
        spd: 75 + Math.random() * 190,
        a: 0.14 + Math.random() * 0.28,
      });
    }
  }

  setPersistentData(data: PersistentData): void {
    this.data = data;
    this.bonuses = computeMetaBonuses(data);
    this.sound.setMute(data.settings.bgmMuted, data.settings.seMuted);
    this.sound.setHaptics(data.settings.haptics);
    this.input.setSensitivity(data.settings.sensitivity);
    this.pushHud();
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
    this.pushHud();
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.destroy();
  }

  private clearPools(): void {
    this.playerBullets.clear();
    this.enemyBullets.clear();
    this.enemies.clear();
    this.coins.clear();
    this.particles.clear();
    this.popups.clear();
    this.rings.clear();
    this.bolts.clear();
  }

  private resetWorldForDemo(): void {
    this.clearPools();
    this.boss = this.createEmptyBoss();
    this.gate = null;
    this.phase = 'TITLE';
    this.player.x = this.width * 0.5;
    this.player.y = this.height * 0.78;
    this.player.trail = [];
    this.player.invulnTimer = 0;
    this.empGauge = 45;
    this.spawnTimer = 0.4;
    this.fireTimer = 0.08;
    this.sound.setMood('TITLE');
  }

  startRun(mode?: GameMode): void {
    this.sound.unlock();
    this.sound.playClick();
    if (mode) this.mode = mode;

    this.bonuses = computeMetaBonuses(this.data);
    this.clearPools();
    this.input.reset();
    this.boss = this.createEmptyBoss();
    this.gate = null;
    this.eventState = createEventState();
    this.unlockedAchThisSession.clear();
    this.dailySeedLabel = getTodaySeedString();
    this.rng = this.mode === 'DAILY'
      ? new SeededRng(hashStringToSeed(this.dailySeedLabel))
      : null;

    const ship = SHIPS[this.data.selectedShip];
    this.phase = 'PLAYING';
    this.elapsedTime = 0;
    this.timeRemaining = this.mode === 'BLITZ' ? 60 : 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.grazeCount = 0;
    this.grazeChain = 0;
    this.empGauge = this.mode === 'BLITZ' ? 50 : 0;
    this.coinsEarned = 0;
    this.kills = 0;
    this.bossesKilled = 0;
    this.hitsTaken = 0;
    this.wave = 1;
    this.level = 1;
    this.xp = 0;
    this.xpNext = this.mode === 'BLITZ' ? 55 : 80;
    this.rerollCount = 0;

    this.maxShields = ship.shields + this.bonuses.initShieldBonus;
    this.shields = this.maxShields;
    this.player.x = this.width * 0.5;
    this.player.y = this.height * 0.78;
    this.player.grazeRadius = ship.grazeRadius;
    this.player.invulnTimer = 1.0;
    this.player.trail = [];

    this.upgradeLevels = {};
    this.evolutions = [];
    this.upgradeChoices = [];
    this.lastResult = null;
    this.hitstopTimer = 0;
    this.bulletTimeTimer = 0;
    this.shakeTimer = 0;
    this.zoom = 1;
    this.glitchIntensity = 0;
    this.flashAlpha = 0;
    this.overclockTimer = 0;
    this.hack2xTimer = 0;
    this.bossWarningTimer = 0;
    this.pendingBossSpawn = false;
    this.spawnTimer = 0.5;
    this.fireTimer = 0.05;
    this.railTimer = 1.0;
    this.homingTimer = 0.8;
    this.blackholeTimer = 2.0;
    this.auraTimer = 0.2;
    this.nextBossTimer = this.mode === 'BOSS_RUSH' ? 0.6 : this.mode === 'BLITZ' ? 28 : 34;

    this.sound.setMood(this.mode === 'BLITZ' ? 'FEVER' : 'NORMAL');
    this.spawnRing(this.player.x, this.player.y, 180, this.getTheme().primary, 5, 0.38);
    this.pushHud();
  }

  returnToTitle(): void {
    this.sound.playClick();
    this.resetWorldForDemo();
    this.pushHud();
  }

  togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.sound.setMood('SLOW');
      this.pushHud();
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.sound.setMood(this.boss.active ? 'BOSS' : this.isFever() ? 'FEVER' : 'NORMAL');
      this.pushHud();
    }
  }

  triggerEmp(): void {
    if (this.phase !== 'PLAYING' && this.phase !== 'TITLE') return;
    if (this.empGauge < 100) return;

    const theme = this.getTheme();
    this.empGauge = 0;
    this.hitstopTimer = this.phase === 'TITLE' ? 0 : 0.052;
    this.zoom = 1.075;
    this.glitchIntensity = 0.95;
    this.flashAlpha = 0.42;
    this.flashColor = theme.gold;
    this.addShake(11, 0.36);

    const maxR = Math.max(this.width, this.height) * (1.15 * this.bonuses.empMult);
    this.spawnRing(this.player.x, this.player.y, maxR, theme.gold, 14, 0.52);
    this.spawnRing(this.player.x, this.player.y, maxR * 0.72, theme.primary, 8, 0.42);
    this.sound.playEmpDrop();

    // Convert EVERY enemy bullet into magnetized gold data chips!
    let converted = 0;
    for (let i = 0; i < this.enemyBullets.items.length; i++) {
      const b = this.enemyBullets.items[i];
      if (!b.active) continue;
      b.active = false;
      converted++;
      this.spawnCoin(b.x, b.y, 2, 3, 'GOLD', true);
      if (converted % 2 === 0) {
        this.spawnBurst(b.x, b.y, theme.gold, 2, 90);
      }
    }

    // Damage enemies on screen
    for (let i = 0; i < this.enemies.items.length; i++) {
      const e = this.enemies.items[i];
      if (!e.active) continue;
      this.damageEnemy(e, 45 * this.bonuses.dmgMult, false);
    }
    if (this.boss.active) {
      this.boss.hp -= 120 * this.bonuses.dmgMult;
      this.boss.hitFlash = 0.14;
      this.checkBossPhase();
    }

    if (this.phase === 'PLAYING' && converted > 0) {
      const empBonus = converted * 320 * this.getMultiplier();
      this.addScore(empBonus);
      this.spawnPopup(this.player.x, this.player.y - 44, `EMP +${converted}`, theme.gold, 20);
      if (converted > this.data.stats.bestEmpConvert) {
        this.data.stats.bestEmpConvert = converted;
      }
    }
  }

  selectUpgrade(index: number): void {
    if (this.phase !== 'UPGRADE') return;
    const choice = this.upgradeChoices[index];
    if (!choice) return;
    this.sound.playClick();

    if (choice.kind === 'EVOLUTION') {
      const evoId = choice.id as EvolutionId;
      if (!this.evolutions.includes(evoId)) {
        this.evolutions.push(evoId);
        this.data.stats.evolutionsTriggered += 1;
        this.spawnRing(this.player.x, this.player.y, 280, choice.color, 10, 0.55);
        this.spawnPopup(this.player.x, this.player.y - 48, `EVOLVED: ${choice.name}`, choice.color, 18);
        this.glitchIntensity = 0.8;
        this.flashAlpha = 0.35;
        this.flashColor = choice.color;
        this.sound.playLevelUp();
      }
    } else {
      const upId = choice.id as UpgradeId;
      const cur = this.upgradeLevels[upId] ?? 0;
      if (cur < 5) {
        this.upgradeLevels[upId] = cur + 1;
        if (upId === 'CORE_SHIELD') {
          this.maxShields += 1;
          this.shields = Math.min(this.maxShields, this.shields + 1);
        }
      } else {
        this.addScore(25000 * this.getMultiplier());
      }
    }

    this.phase = 'PLAYING';
    this.sound.setMood(this.boss.active ? 'BOSS' : this.isFever() ? 'FEVER' : 'NORMAL');
    this.pushHud();
  }

  rerollUpgrades(): void {
    if (this.phase !== 'UPGRADE') return;
    const cost = this.getRerollCost();
    if (this.data.chips < cost) return;
    this.sound.playClick();
    this.data.chips -= cost;
    this.rerollCount += 1;
    savePersistentData(this.data);
    this.upgradeChoices = rollUpgradeChoices(this.upgradeLevels, this.evolutions, this.rng);
    this.pushHud();
  }

  private getRerollCost(): number {
    return 60 + this.rerollCount * 40;
  }

  private getTheme() {
    return THEMES[this.data.selectedTheme];
  }

  private rand(): number {
    return this.rng ? this.rng.next() : Math.random();
  }

  private isFever(): boolean {
    return this.combo >= 40 || this.overclockTimer > 0 || this.mode === 'BLITZ';
  }

  private getHighRiskLineY(): number {
    return this.height * 0.27;
  }

  private getMultiplier(): number {
    const comboMult = 1 + Math.min(this.combo * 0.04, 14);
    const highRisk = this.player.y <= this.getHighRiskLineY() ? 2.0 : 1.0;
    const hack = this.hack2xTimer > 0 || this.eventState.active === 'HACK_2X' ? 2.0 : 1.0;
    return comboMult * highRisk * hack;
  }

  private addScore(points: number): void {
    if (this.phase !== 'PLAYING') return;
    this.score += Math.round(points);
  }

  private addShake(mag: number, dur: number): void {
    if (this.data.settings.reducedMotion) return;
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTimer = Math.max(this.shakeTimer, dur);
  }

  private update(rawDt: number): void {
    this.time += rawDt;
    this.sound.update(rawDt);

    if (this.newAchToastTimer > 0) {
      this.newAchToastTimer -= rawDt;
      if (this.newAchToastTimer <= 0) this.newAchToast = null;
    }

    // Consume pause shortcut
    if (this.input.consumePause()) {
      if (this.phase === 'PLAYING' || this.phase === 'PAUSED') {
        this.togglePause();
      }
    }

    if (this.phase === 'PAUSED' || this.phase === 'UPGRADE' || this.phase === 'RESULT') {
      return;
    }

    // Decay visual FX
    this.zoom += (1 - this.zoom) * Math.min(1, rawDt * 8);
    this.glitchIntensity = Math.max(0, this.glitchIntensity - rawDt * 2.2);
    this.flashAlpha = Math.max(0, this.flashAlpha - rawDt * 1.9);
    if (this.shakeTimer > 0) {
      this.shakeTimer -= rawDt;
      if (this.shakeTimer <= 0) this.shakeMag = 0;
    }

    // Hitstop freeze
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      return;
    }

    // Bullet-time slow-mo
    let timeScale = 1.0;
    if (this.bulletTimeTimer > 0) {
      this.bulletTimeTimer -= rawDt;
      timeScale = 0.36;
    }
    const dt = rawDt * timeScale;

    // Background scrolling particles
    const bgSpeedMult = this.isFever() ? 1.8 : 1.0;
    for (let i = 0; i < this.bgParticles.length; i++) {
      const p = this.bgParticles[i];
      p.y += p.spd * dt * bgSpeedMult;
      if (p.y > this.height + 12) {
        p.y = -12;
        p.x = Math.random() * this.width;
      }
    }

    // Boss warning intro
    if (this.phase === 'BOSS_WARNING') {
      this.bossWarningTimer -= rawDt;
      this.glitchIntensity = Math.max(this.glitchIntensity, 0.45 + 0.35 * Math.sin(this.time * 32));
      this.updateParticles(dt);
      if (this.bossWarningTimer <= 0) {
        this.phase = 'PLAYING';
        if (this.pendingBossSpawn) {
          this.pendingBossSpawn = false;
          this.spawnBoss();
        }
        this.sound.setMood('BOSS');
      }
      this.pushHudIfNeeded(rawDt);
      return;
    }

    // Playing timers
    if (this.phase === 'PLAYING') {
      this.elapsedTime += rawDt;
      if (this.mode === 'BLITZ') {
        this.timeRemaining -= rawDt;
        if (this.timeRemaining <= 0) {
          this.timeRemaining = 0;
          this.finishRun();
          return;
        }
      }

      if (this.comboTimer > 0) {
        this.comboTimer -= rawDt;
        if (this.comboTimer <= 0) {
          this.combo = 0;
          this.grazeChain = 0;
        }
      }

      if (this.overclockTimer > 0) this.overclockTimer -= rawDt;
      if (this.hack2xTimer > 0) this.hack2xTimer -= rawDt;

      // Passive EMP dynamo charge
      const empLv = this.upgradeLevels.EMP_CHARGE ?? 0;
      if (empLv > 0) {
        this.empGauge = Math.min(100, this.empGauge + (1.8 + empLv * 1.4) * dt * this.bonuses.empMult);
      }

      // Check manual EMP (Space key or UI button)
      if (this.input.consumeEmp() && this.empGauge >= 100) {
        this.triggerEmp();
      }
    }

    // Player movement (AI autopilot on Title screen!)
    if (this.phase === 'TITLE') {
      this.updateAutopilot(dt);
    } else {
      this.updatePlayerControl(dt);
    }

    // Trail update
    this.player.trail.push({ x: this.player.x, y: this.player.y + 8 });
    if (this.player.trail.length > (this.data.settings.quality === 'HIGH' ? 14 : 7)) {
      this.player.trail.shift();
    }

    if (this.player.invulnTimer > 0) {
      this.player.invulnTimer -= rawDt;
    }

    // High-risk line auto-collects all coins on screen!
    if (this.player.y <= this.getHighRiskLineY()) {
      for (let i = 0; i < this.coins.items.length; i++) {
        if (this.coins.items[i].active) {
          this.coins.items[i].magnetized = true;
        }
      }
    }

    // Auto-fire weapons
    this.updateWeapons(dt);

    // Stage events & waves
    this.updateSpawning(dt);

    // Update entities
    this.updateStageGate(dt);
    this.updatePlayerBullets(dt);
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateEnemyBullets(dt);
    this.updateCoins(dt);
    this.updateParticles(dt);

    // Audio mood sync
    if (this.phase === 'PLAYING') {
      if (this.bulletTimeTimer > 0) this.sound.setMood('SLOW');
      else if (this.boss.active) this.sound.setMood('BOSS');
      else if (this.isFever()) this.sound.setMood('FEVER');
      else this.sound.setMood('NORMAL');
    }

    this.pushHudIfNeeded(rawDt);
  }

  private pushHudIfNeeded(rawDt: number): void {
    this.hudAccum += rawDt;
    if (this.hudAccum >= 0.06) {
      this.hudAccum = 0;
      this.pushHud();
    }
  }

  private updatePlayerControl(dt: number): void {
    const ship = SHIPS[this.data.selectedShip];
    const drag = this.input.consumeDelta();
    this.player.x += drag.dx;
    this.player.y += drag.dy;

    const kb = this.input.getKeyboardVector();
    const kbSpeed = 330 * ship.speed;
    this.player.x += kb.x * kbSpeed * dt;
    this.player.y += kb.y * kbSpeed * dt;

    this.player.x = Math.max(18, Math.min(this.width - 18, this.player.x));
    this.player.y = Math.max(66, Math.min(this.height - 32, this.player.y));
  }

  private updateAutopilot(dt: number): void {
    // Dodge closest threat bullet smoothly while hovering near bottom-center
    let repelX = (this.width * 0.5 + Math.sin(this.time * 0.9) * this.width * 0.28) - this.player.x;
    let repelY = (this.height * 0.78 + Math.cos(this.time * 1.1) * 40) - this.player.y;

    for (let i = 0; i < this.enemyBullets.items.length; i++) {
      const b = this.enemyBullets.items[i];
      if (!b.active) continue;
      const dx = this.player.x - b.x;
      const dy = this.player.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 85 * 85 && d2 > 1) {
        const d = Math.sqrt(d2);
        const push = (85 - d) * 6.5;
        repelX += (dx / d) * push;
        repelY += (dy / d) * push;
      }
    }

    this.player.x += repelX * Math.min(1, dt * 4.5);
    this.player.y += repelY * Math.min(1, dt * 4.5);
    this.player.x = Math.max(30, Math.min(this.width - 30, this.player.x));
    this.player.y = Math.max(this.height * 0.55, Math.min(this.height - 46, this.player.y));

    if (this.empGauge >= 100) {
      this.triggerEmp();
    }
  }

  private getNearestEnemy(x: number, y: number): { x: number; y: number } | null {
    let bestD = Infinity;
    let best: { x: number; y: number } | null = null;
    if (this.boss.active) {
      const d = Math.hypot(this.boss.x - x, this.boss.y - y);
      bestD = d;
      best = { x: this.boss.x, y: this.boss.y };
    }
    for (let i = 0; i < this.enemies.items.length; i++) {
      const e = this.enemies.items[i];
      if (!e.active || e.y < 0) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestD) {
        bestD = d;
        best = { x: e.x, y: e.y };
      }
    }
    return best;
  }

  private updateWeapons(dt: number): void {
    const ship = SHIPS[this.data.selectedShip];
    const theme = this.getTheme();
    const rofMult = ship.fireRate * this.bonuses.fireRateMult * (this.overclockTimer > 0 ? 2.0 : 1.0);
    const dmgMult = ship.damage * this.bonuses.dmgMult;
    const critChance = 0.08 + (this.upgradeLevels.CRIT_MATRIX ?? 0) * 0.09 + this.bonuses.critBonus;

    // Main + Spread Shot
    this.fireTimer -= dt;
    if (this.fireTimer <= 0) {
      this.fireTimer = Math.max(0.055, 0.135 / rofMult);
      const spreadLv = this.upgradeLevels.SPREAD ?? 0;
      const hasStorm = this.evolutions.includes('EVO_TESLA_STORM');
      const ways = spreadLv > 0 ? spreadLv * 2 + 1 : 3;
      const maxAngle = Math.min(0.68, 0.16 + ways * 0.05);

      for (let i = 0; i < ways; i++) {
        const t = ways === 1 ? 0 : i / (ways - 1) - 0.5;
        const angle = -Math.PI * 0.5 + t * maxAngle;
        const b = this.playerBullets.acquire();
        if (!b) break;
        const isCrit = Math.random() < critChance;
        b.x = this.player.x + t * 14;
        b.y = this.player.y - 14;
        b.vx = Math.cos(angle) * 760;
        b.vy = Math.sin(angle) * 760;
        b.damage = (14 + spreadLv * 3) * dmgMult * (isCrit ? 2.0 : 1.0);
        b.radius = hasStorm ? 8 : 6;
        b.pierce = hasStorm ? 1 : 0;
        b.kind = hasStorm ? 'STORM' : spreadLv > 0 ? 'SPREAD' : 'NORMAL';
        b.life = 1.4;
        b.maxLife = 1.4;
        b.color = isCrit ? theme.gold : theme.playerBullet;
        b.hitIds.length = 0;
        b.isCrit = isCrit;
      }

      // Orbital drones fire
      const orbLv = this.upgradeLevels.ORBITAL ?? 0;
      if (orbLv > 0) {
        const count = this.evolutions.includes('EVO_VALKYRIE_SWARM') ? orbLv + 2 : orbLv;
        const dist = 42;
        for (let i = 0; i < count; i++) {
          const a = this.time * 3.4 + (i * Math.PI * 2) / count;
          const b = this.playerBullets.acquire();
          if (!b) break;
          b.x = this.player.x + Math.cos(a) * dist;
          b.y = this.player.y + Math.sin(a) * dist;
          b.vx = 0;
          b.vy = -820;
          b.damage = 11 * dmgMult;
          b.radius = 5;
          b.pierce = 0;
          b.kind = 'DRONE';
          b.life = 1.2;
          b.maxLife = 1.2;
          b.color = theme.accent;
          b.hitIds.length = 0;
          b.isCrit = false;
        }
      }

      if (this.phase === 'PLAYING' && Math.random() < 0.25) {
        this.sound.playShoot();
      }
    }

    // Piercing Railgun
    const railLv = this.upgradeLevels.RAILGUN ?? 0;
    if (railLv > 0) {
      this.railTimer -= dt;
      if (this.railTimer <= 0) {
        this.railTimer = Math.max(0.32, 0.95 - railLv * 0.11);
        const hasSingularity = this.evolutions.includes('EVO_SINGULARITY_CANNON');
        const b = this.playerBullets.acquire();
        if (b) {
          b.x = this.player.x;
          b.y = this.player.y - 24;
          b.vx = 0;
          b.vy = -1100;
          b.damage = (52 + railLv * 24) * dmgMult * (hasSingularity ? 1.7 : 1);
          b.radius = hasSingularity ? 22 : 12;
          b.pierce = 99;
          b.kind = 'RAIL';
          b.life = 1.1;
          b.maxLife = 1.1;
          b.color = hasSingularity ? theme.secondary : theme.accent;
          b.hitIds.length = 0;
          b.isCrit = hasSingularity;
        }
      }
    }

    // Homing Missiles
    const homLv = this.upgradeLevels.HOMING ?? 0;
    if (homLv > 0) {
      this.homingTimer -= dt;
      if (this.homingTimer <= 0) {
        this.homingTimer = Math.max(0.38, 0.9 - homLv * 0.09);
        const pods = this.evolutions.includes('EVO_VALKYRIE_SWARM') ? homLv + 2 : homLv;
        for (let i = 0; i < pods; i++) {
          const b = this.playerBullets.acquire();
          if (!b) break;
          const side = i % 2 === 0 ? -1 : 1;
          b.x = this.player.x + side * 14;
          b.y = this.player.y - 4;
          b.vx = side * (90 + i * 28);
          b.vy = -340;
          b.damage = (24 + homLv * 7) * dmgMult;
          b.radius = 7;
          b.pierce = 0;
          b.kind = 'HOMING';
          b.life = 2.6;
          b.maxLife = 2.6;
          b.color = '#ff8a5b';
          b.hitIds.length = 0;
          b.isCrit = false;
        }
      }
    }

    // Blackhole / Void Orb
    const voidLv = this.upgradeLevels.BLACKHOLE ?? 0;
    if (voidLv > 0) {
      this.blackholeTimer -= dt;
      if (this.blackholeTimer <= 0) {
        this.blackholeTimer = Math.max(1.8, 3.8 - voidLv * 0.35);
        const b = this.playerBullets.acquire();
        if (b) {
          b.x = this.player.x;
          b.y = this.player.y - 24;
          b.vx = 0;
          b.vy = -170;
          b.damage = (26 + voidLv * 12) * dmgMult;
          b.radius = 30 + voidLv * 6;
          b.pierce = 99;
          b.kind = 'BLACKHOLE';
          b.life = 2.5;
          b.maxLife = 2.5;
          b.color = theme.secondary;
          b.hitIds.length = 0;
          b.isCrit = false;
        }
      }
    }

    // Plasma Aura burn
    const auraLv = this.upgradeLevels.PLASMA_AURA ?? 0;
    if (auraLv > 0) {
      this.auraTimer -= dt;
      if (this.auraTimer <= 0) {
        this.auraTimer = 0.2;
        const auraR = 56 + auraLv * 12;
        for (let i = 0; i < this.enemies.items.length; i++) {
          const e = this.enemies.items[i];
          if (!e.active) continue;
          if (Math.hypot(e.x - this.player.x, e.y - this.player.y) <= auraR + e.radius) {
            this.damageEnemy(e, (10 + auraLv * 7) * dmgMult, false);
          }
        }
      }
    }
  }

  private updateSpawning(dt: number): void {
    // Title screen stays lively with gentle enemies
    if (this.phase === 'TITLE') {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0.95;
        this.spawnEnemy(Math.random() < 0.2 ? 'SPLITTER' : 'DRONE');
      }
      return;
    }

    // Stage Events
    const ev = tickEventState(this.eventState, dt, this.boss.active, () => this.rand());
    if (ev.started === 'DATA_STORM') {
      this.spawnPopup(this.width * 0.5, this.height * 0.26, 'DATA STORM!', this.getTheme().gold, 22);
    } else if (ev.started === 'HACK_2X') {
      this.hack2xTimer = 8.5;
      this.spawnPopup(this.width * 0.5, this.height * 0.26, '2× HACK TIME!', this.getTheme().primary, 22);
    }
    if (ev.spawnGate && !this.gate?.active) {
      this.gate = createStageGate(this.width, ev.spawnGate, this.rand());
    }

    // Data storm bonus coins
    if (this.eventState.active === 'DATA_STORM' && this.rand() < dt * 10) {
      this.spawnCoin(20 + this.rand() * (this.width - 40), -10, 3, 5, 'GOLD', false);
    }

    // Boss timer
    if (!this.boss.active && this.phase === 'PLAYING') {
      this.nextBossTimer -= dt;
      if (this.nextBossTimer <= 0) {
        this.beginBossWarning();
        return;
      }
    }

    // Boss rush has no regular waves
    if (this.mode === 'BOSS_RUSH') return;

    this.wave = 1 + Math.floor(this.elapsedTime / 18);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && !this.boss.active) {
      const baseInterval = this.mode === 'BLITZ' ? 0.52 : 0.85;
      this.spawnTimer = Math.max(0.28, baseInterval - this.wave * 0.045);

      const r = this.rand();
      if (r < 0.08) this.spawnEnemy('VAULT');
      else if (r < 0.24) this.spawnEnemy('SNIPER');
      else if (r < 0.4) this.spawnEnemy('SHIELDED');
      else if (r < 0.54) this.spawnEnemy('SPLITTER');
      else {
        const count = this.mode === 'BLITZ' ? 4 : 3;
        const baseX = 40 + this.rand() * (this.width - 80);
        for (let i = 0; i < count; i++) {
          this.spawnEnemy('DRONE', baseX + (i - 1) * 34, -22 - i * 18);
        }
      }
    }
  }

  private beginBossWarning(): void {
    this.phase = 'BOSS_WARNING';
    this.bossWarningTimer = 1.25;
    this.pendingBossSpawn = true;
    this.bossWarningText = 'WARNING // SYSTEM BREACH';
    this.sound.playBossWarning();
    this.flashAlpha = 0.28;
    this.flashColor = this.getTheme().danger;
    this.pushHud();
  }

  private spawnBoss(): void {
    const level = this.bossesKilled + 1;
    const baseHp = (this.mode === 'BOSS_RUSH' ? 1300 : 1050) * Math.pow(1.42, level - 1);
    const partHp = baseHp * 0.26;
    this.boss = {
      active: true,
      level,
      name: BOSS_NAMES[(level - 1) % BOSS_NAMES.length],
      x: this.width * 0.5,
      y: -90,
      targetY: Math.max(198, this.height * 0.25),
      hp: baseHp,
      maxHp: baseHp,
      phase: 0,
      maxPhases: 3,
      radius: 42,
      age: 0,
      patternIndex: level % 4,
      patternTimer: 0,
      fireTimer: 0.7,
      hitFlash: 0,
      laserWarn: 0,
      laserFire: 0,
      laserAngle: Math.PI * 0.5,
      parts: [
        { side: 'LEFT', offsetX: -68, offsetY: 12, hp: partHp, maxHp: partHp, radius: 22, destroyed: false, hitFlash: 0 },
        { side: 'RIGHT', offsetX: 68, offsetY: 12, hp: partHp, maxHp: partHp, radius: 22, destroyed: false, hitFlash: 0 },
      ],
      damagedThisFight: false,
    };
    this.spawnRing(this.boss.x, 120, 220, this.getTheme().danger, 8, 0.48);
  }

  private spawnEnemy(kind: EnemyKind, x?: number, y?: number): void {
    const e = this.enemies.acquire();
    if (!e) return;
    const hpScale = 1 + (this.wave - 1) * 0.28 + (this.mode === 'BLITZ' ? 0.2 : 0);
    e.id = this.nextEnemyId++;
    e.kind = kind;
    e.x = x ?? (36 + this.rand() * (this.width - 72));
    e.y = y ?? -28;
    e.age = 0;
    e.hitFlash = 0;
    e.warnTimer = 0;
    e.firingLaser = 0;
    e.shieldAngle = this.rand() * Math.PI * 2;
    e.wavePhase = this.rand() * Math.PI * 2;
    e.aimAngle = Math.PI * 0.5;

    if (kind === 'VAULT') {
      e.hp = 120 * hpScale; e.radius = 22; e.vx = (this.rand() < 0.5 ? -1 : 1) * 58; e.vy = 55;
      e.fireTimer = 99; e.scoreValue = 1200; e.coinValue = 14; e.xpValue = 28;
    } else if (kind === 'SNIPER') {
      e.hp = 68 * hpScale; e.radius = 17; e.vx = 0; e.vy = 62;
      e.fireTimer = 1.1; e.scoreValue = 420; e.coinValue = 4; e.xpValue = 18;
    } else if (kind === 'SHIELDED') {
      e.hp = 105 * hpScale; e.radius = 19; e.vx = 0; e.vy = 52;
      e.fireTimer = 1.2; e.scoreValue = 520; e.coinValue = 5; e.xpValue = 22;
    } else if (kind === 'SPLITTER') {
      e.hp = 78 * hpScale; e.radius = 18; e.vx = 0; e.vy = 66;
      e.fireTimer = 1.0; e.scoreValue = 400; e.coinValue = 4; e.xpValue = 16;
    } else if (kind === 'MINI_SPLITTER') {
      e.hp = 24 * hpScale; e.radius = 11; e.vx = (this.rand() - 0.5) * 120; e.vy = 92;
      e.fireTimer = 1.1; e.scoreValue = 180; e.coinValue = 2; e.xpValue = 8;
    } else {
      e.hp = 28 * hpScale; e.radius = 14; e.vx = 0; e.vy = 102 + this.rand() * 35;
      e.fireTimer = 0.8 + this.rand() * 0.8; e.scoreValue = 160; e.coinValue = 2; e.xpValue = 10;
    }
    e.maxHp = e.hp;
  }

  private updateStageGate(dt: number): void {
    if (!this.gate || !this.gate.active) return;
    this.gate.y += this.gate.vy * dt;
    if (!this.gate.triggered) {
      if (
        Math.abs(this.player.y - this.gate.y) < 22 &&
        Math.abs(this.player.x - this.gate.x) < this.gate.width * 0.5
      ) {
        this.gate.triggered = true;
        if (this.gate.kind === 'OVERCLOCK') {
          this.overclockTimer = 6.5;
          this.spawnPopup(this.player.x, this.player.y - 34, '2× OVERCLOCK!', this.getTheme().primary, 18);
        } else {
          this.hack2xTimer = 7.5;
          this.spawnPopup(this.player.x, this.player.y - 34, '2× CHIPS!', this.getTheme().gold, 18);
        }
        this.sound.playLevelUp();
        this.spawnRing(this.gate.x, this.gate.y, 140, this.getTheme().gold, 5, 0.35);
      }
    }
    if (this.gate.y > this.height + 60) {
      this.gate.active = false;
    }
  }

  private updatePlayerBullets(dt: number): void {
    for (let i = 0; i < this.playerBullets.items.length; i++) {
      const b = this.playerBullets.items[i];
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        continue;
      }

      if (b.kind === 'HOMING') {
        const tgt = this.getNearestEnemy(b.x, b.y);
        if (tgt) {
          const desired = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          const diff = Math.atan2(Math.sin(desired - cur), Math.cos(desired - cur));
          const next = cur + diff * Math.min(1, dt * 8.5);
          const spd = 560;
          b.vx = Math.cos(next) * spd;
          b.vy = Math.sin(next) * spd;
        }
      }

      // Blackhole pulls nearby enemies & slows enemy bullets!
      if (b.kind === 'BLACKHOLE') {
        for (let j = 0; j < this.enemies.items.length; j++) {
          const e = this.enemies.items[j];
          if (!e.active) continue;
          const dx = b.x - e.x;
          const dy = b.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d < b.radius * 2.8 && d > 2) {
            e.x += (dx / d) * 140 * dt;
            e.y += (dy / d) * 140 * dt;
          }
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < -50 || b.x > this.width + 50 || b.y < -80 || b.y > this.height + 60) {
        b.active = false;
        continue;
      }

      // Check collision with enemies
      for (let j = 0; j < this.enemies.items.length; j++) {
        const e = this.enemies.items[j];
        if (!e.active) continue;
        if (b.pierce > 0 && b.hitIds.includes(e.id)) continue;
        const hitR = b.radius + e.radius;
        if ((b.x - e.x) ** 2 + (b.y - e.y) ** 2 <= hitR * hitR) {
          this.damageEnemy(e, b.damage, b.isCrit);
          if (this.upgradeLevels.TESLA && b.kind !== 'BLACKHOLE') {
            this.triggerTeslaChain(e.x, e.y, b.damage * 0.55);
          }
          if (b.pierce > 0) {
            b.pierce--;
            b.hitIds.push(e.id);
          } else {
            b.active = false;
            break;
          }
        }
      }

      // Check collision with Boss & destructible parts
      if (b.active && this.boss.active) {
        for (const part of this.boss.parts) {
          if (part.destroyed) continue;
          const px = this.boss.x + part.offsetX;
          const py = this.boss.y + part.offsetY;
          if ((b.x - px) ** 2 + (b.y - py) ** 2 <= (b.radius + part.radius) ** 2) {
            part.hp -= b.damage;
            part.hitFlash = 0.08;
            if (part.hp <= 0) {
              part.destroyed = true;
              this.sound.playExplosion(true);
              this.addShake(8, 0.28);
              this.spawnBurst(px, py, this.getTheme().gold, 24, 240);
              this.spawnRing(px, py, 140, this.getTheme().gold, 6, 0.4);
              this.addScore(18000 * this.getMultiplier());
              this.spawnPopup(px, py, 'PART BREAK!', this.getTheme().gold, 17);
              for (let k = 0; k < 14; k++) {
                this.spawnCoin(px, py, 4, 8, 'GOLD', true);
              }
            }
            if (b.pierce > 0) b.pierce--;
            else { b.active = false; break; }
          }
        }

        if (b.active && (b.x - this.boss.x) ** 2 + (b.y - this.boss.y) ** 2 <= (b.radius + this.boss.radius) ** 2) {
          this.boss.hp -= b.damage;
          this.boss.hitFlash = 0.06;
          this.spawnBurst(b.x, b.y, b.isCrit ? this.getTheme().gold : this.getTheme().primary, 2, 120);
          if (b.pierce > 0 && b.hitIds.includes(-999) === false) {
            b.hitIds.push(-999);
            b.pierce--;
          } else if (b.pierce === 0) {
            b.active = false;
          }
          this.checkBossPhase();
        }
      }
    }
  }

  private triggerTeslaChain(startX: number, startY: number, dmg: number): void {
    const lv = this.upgradeLevels.TESLA ?? 0;
    const jumps = lv + (this.evolutions.includes('EVO_TESLA_STORM') ? 4 : 2);
    let curX = startX;
    let curY = startY;
    const used = new Set<number>();

    for (let k = 0; k < jumps; k++) {
      let best: Enemy | null = null;
      let bestD = 150;
      for (let i = 0; i < this.enemies.items.length; i++) {
        const e = this.enemies.items[i];
        if (!e.active || used.has(e.id)) continue;
        const d = Math.hypot(e.x - curX, e.y - curY);
        if (d > 10 && d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) break;
      used.add(best.id);
      this.spawnBolt(curX, curY, best.x, best.y, '#9bf6ff', 2.4);
      this.damageEnemy(best, dmg, false);
      curX = best.x;
      curY = best.y;
    }
  }

  private damageEnemy(e: Enemy, dmg: number, isCrit: boolean): void {
    if (!e.active) return;
    e.hp -= dmg;
    e.hitFlash = 0.07;
    if (isCrit && this.phase === 'PLAYING' && Math.random() < 0.25) {
      this.spawnPopup(e.x, e.y - 14, `${Math.round(dmg)}!`, this.getTheme().gold, 12);
    }

    if (e.hp <= 0) {
      e.active = false;
      this.kills++;
      this.combo++;
      this.comboTimer = 3.2;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const theme = this.getTheme();
      const col = e.kind === 'VAULT' ? theme.gold : theme.secondary;
      this.spawnBurst(e.x, e.y, col, e.kind === 'VAULT' ? 24 : 10, e.kind === 'VAULT' ? 250 : 165);
      this.spawnRing(e.x, e.y, e.kind === 'VAULT' ? 110 : 48, col, 3, 0.26);

      if (this.phase === 'PLAYING') {
        this.addScore(e.scoreValue * this.getMultiplier());
        this.sound.playExplosion(e.kind === 'VAULT');
      }

      const dropMult = (this.hack2xTimer > 0 || this.eventState.active === 'HACK_2X') ? 2 : 1;
      for (let k = 0; k < e.coinValue; k++) {
        this.spawnCoin(
          e.x + (Math.random() - 0.5) * 18,
          e.y + (Math.random() - 0.5) * 18,
          dropMult * (e.kind === 'VAULT' ? 3 : 1),
          e.xpValue / Math.max(1, e.coinValue),
          e.kind === 'VAULT' ? 'GOLD' : 'CHIP',
          e.kind === 'VAULT',
        );
      }

      if (e.kind === 'VAULT') {
        this.spawnPopup(e.x, e.y, 'JACKPOT!', theme.gold, 20);
        this.addShake(6, 0.2);
      } else if (e.kind === 'SPLITTER') {
        this.spawnEnemy('MINI_SPLITTER', e.x - 16, e.y);
        this.spawnEnemy('MINI_SPLITTER', e.x + 16, e.y);
      }
    }
  }

  private updateEnemies(dt: number): void {
    const theme = this.getTheme();
    for (let i = 0; i < this.enemies.items.length; i++) {
      const e = this.enemies.items[i];
      if (!e.active) continue;
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;

      if (e.kind === 'SHIELDED') {
        e.shieldAngle += dt * 2.4;
      }

      if (e.kind === 'VAULT') {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.x < 30 || e.x > this.width - 30) e.vx *= -1;
      } else if (e.kind === 'DRONE') {
        e.x += Math.sin(e.age * 2.6 + e.wavePhase) * 45 * dt;
        e.y += e.vy * dt;
      } else {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      }

      // Enemy firing logic
      if (e.kind === 'SNIPER') {
        if (e.firingLaser > 0) {
          e.firingLaser -= dt;
          // Check laser hit vs player core
          const dx = this.player.x - e.x;
          const dy = this.player.y - e.y;
          const proj = dx * Math.cos(e.aimAngle) + dy * Math.sin(e.aimAngle);
          if (proj > 0) {
            const perp = Math.abs(-dx * Math.sin(e.aimAngle) + dy * Math.cos(e.aimAngle));
            if (perp < 9 + this.player.coreRadius) {
              this.hitPlayer();
            }
          }
        } else if (e.warnTimer > 0) {
          e.warnTimer -= dt;
          if (e.warnTimer <= 0) {
            e.firingLaser = 0.28;
          }
        } else {
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && e.y > 24 && e.y < this.height * 0.55) {
            e.aimAngle = Math.atan2(this.player.y - e.y, this.player.x - e.x);
            e.warnTimer = 0.72;
            e.fireTimer = 2.6;
            if (this.phase === 'PLAYING') this.sound.playLaserWarn();
          }
        }
      } else if (e.kind !== 'VAULT') {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && e.y > 20 && e.y < this.height * 0.7) {
          if (e.kind === 'SHIELDED') {
            emitRadialRing(this.enemyBullets, e.x, e.y, 8, 138, e.shieldAngle, theme.enemyBullet, 'ORB', 4.6);
            e.fireTimer = 1.6;
          } else if (e.kind === 'SPLITTER') {
            emitAimedFan(this.enemyBullets, e.x, e.y, this.player.x, this.player.y, 3, 0.45, 165, theme.enemyBullet, 'DART');
            e.fireTimer = 1.45;
          } else {
            emitAimedFan(this.enemyBullets, e.x, e.y, this.player.x, this.player.y, 1, 0, 175, theme.enemyBullet, 'ORB');
            e.fireTimer = Math.max(0.9, 1.55 - this.wave * 0.04);
          }
        }
      }

      if (e.y > this.height + 50) {
        e.active = false;
      }
    }
  }

  private updateBoss(dt: number): void {
    if (!this.boss.active) return;
    this.boss.age += dt;
    if (this.boss.hitFlash > 0) this.boss.hitFlash -= dt;
    for (const part of this.boss.parts) {
      if (part.hitFlash > 0) part.hitFlash -= dt;
    }

    const theme = this.getTheme();
    updateBossPattern(
      this.boss,
      dt,
      this.width,
      this.player.x,
      this.player.y,
      this.enemyBullets,
      theme.primary,
      theme.danger,
      () => this.sound.playLaserWarn(),
    );

    // Boss tracking laser hit check
    if (this.boss.laserFire > 0) {
      const dx = this.player.x - this.boss.x;
      const dy = this.player.y - this.boss.y;
      const proj = dx * Math.cos(this.boss.laserAngle) + dy * Math.sin(this.boss.laserAngle);
      if (proj > 0) {
        const perp = Math.abs(-dx * Math.sin(this.boss.laserAngle) + dy * Math.cos(this.boss.laserAngle));
        if (perp < 12 + this.player.coreRadius) {
          this.hitPlayer();
        }
      }
    }
  }

  private checkBossPhase(): void {
    if (!this.boss.active) return;
    const theme = this.getTheme();

    const ratio = this.boss.hp / this.boss.maxHp;
    const nextPhase = this.boss.maxPhases - Math.ceil(ratio * this.boss.maxPhases);
    if (nextPhase > this.boss.phase && this.boss.hp > 0) {
      this.boss.phase = nextPhase;
      this.bulletCancelToCoins(this.boss.x, this.boss.y);
      this.spawnPopup(this.boss.x, this.boss.y + 40, 'PHASE BREAK!', theme.gold, 22);
      this.addShake(9, 0.3);
      this.sound.playEmpDrop();
    }

    if (this.boss.hp <= 0) {
      const bx = this.boss.x;
      const by = this.boss.y;
      const wasNoHit = !this.boss.damagedThisFight;
      this.boss.active = false;
      this.bossesKilled += 1;
      if (wasNoHit) {
        this.data.stats.noHitBoss = true;
      }

      this.bulletCancelToCoins(bx, by);
      this.hitstopTimer = 0.06;
      this.zoom = 1.09;
      this.glitchIntensity = 1.0;
      this.flashAlpha = 0.5;
      this.flashColor = theme.gold;
      this.addShake(14, 0.45);
      this.sound.playExplosion(true);
      this.spawnBurst(bx, by, theme.gold, 42, 320);
      this.spawnRing(bx, by, 340, theme.gold, 12, 0.58);

      const bonus = (85000 * this.boss.level + (wasNoHit ? 40000 : 0)) * this.getMultiplier();
      this.addScore(bonus);
      this.spawnPopup(bx, by, wasNoHit ? 'NO-HIT PURGE!' : 'BOSS PURGED!', theme.gold, 22);

      for (let i = 0; i < 36; i++) {
        this.spawnCoin(
          bx + (Math.random() - 0.5) * 80,
          by + (Math.random() - 0.5) * 60,
          5,
          12,
          'GOLD',
          true,
        );
      }

      this.nextBossTimer = this.mode === 'BOSS_RUSH' ? 1.5 : 36;
      this.sound.setMood(this.isFever() ? 'FEVER' : 'NORMAL');
    }
  }

  private bulletCancelToCoins(cx: number, cy: number): void {
    const theme = this.getTheme();
    this.spawnRing(cx, cy, Math.max(this.width, this.height), theme.gold, 8, 0.45);
    for (let i = 0; i < this.enemyBullets.items.length; i++) {
      const b = this.enemyBullets.items[i];
      if (!b.active) continue;
      b.active = false;
      this.spawnCoin(b.x, b.y, 2, 4, 'GOLD', true);
    }
  }

  private updateEnemyBullets(dt: number): void {
    const ship = SHIPS[this.data.selectedShip];
    const theme = this.getTheme();
    const px = this.player.x;
    const py = this.player.y;
    const coreR = this.player.coreRadius;
    const grazeR = this.player.grazeRadius;
    const nearMissR = coreR + 13;

    for (let i = 0; i < this.enemyBullets.items.length; i++) {
      const b = this.enemyBullets.items[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.turnRate !== 0) {
        const ang = Math.atan2(b.vy, b.vx) + b.turnRate * dt;
        const spd = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(ang) * spd;
        b.vy = Math.sin(ang) * spd;
      }
      if (b.accel !== 0) {
        b.vy += b.vy * b.accel * dt;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < -30 || b.x > this.width + 30 || b.y < -30 || b.y > this.height + 30) {
        b.active = false;
        continue;
      }

      const dx = b.x - px;
      const dy = b.y - py;
      const distSq = dx * dx + dy * dy;

      // Exact core hit check
      const hitR = coreR + b.radius * 0.65;
      if (distSq <= hitR * hitR) {
        b.active = false;
        this.hitPlayer();
        continue;
      }

      // Near-miss bullet-time check
      if (!b.nearMissed && distSq <= nearMissR * nearMissR && this.phase === 'PLAYING') {
        b.nearMissed = true;
        this.bulletTimeTimer = 0.24;
        this.combo += 3;
        this.comboTimer = 3.5;
        this.addScore(1800 * this.getMultiplier());
        this.spawnPopup(px, py - 30, 'NEAR MISS!', theme.accent, 14);
        this.sound.playNearMiss();
      }

      // Graze check
      if (!b.grazed && distSq <= (grazeR + b.radius) ** 2) {
        b.grazed = true;
        this.grazeCount++;
        this.grazeChain++;
        this.combo++;
        this.comboTimer = 3.2;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;

        const empGain = 3.4 * ship.empGain * this.bonuses.empMult;
        this.empGauge = Math.min(100, this.empGauge + empGain);

        this.spawnBolt(px, py, b.x, b.y, theme.graze, 2.2);
        this.spawnBurst(b.x, b.y, theme.graze, 3, 120);

        if (this.phase === 'PLAYING') {
          this.addScore(420 * this.bonuses.grazeMult * this.getMultiplier());
          this.sound.playGraze(this.grazeChain);
          if (this.grazeChain % 3 === 1) {
            this.spawnPopup(px + (Math.random() - 0.5) * 32, py - 24, 'GRAZE!', theme.graze, 12);
          }
        }

        // Graze Nova pulse skill
        const novaLv = this.upgradeLevels.GRAZE_NOVA ?? 0;
        if (novaLv > 0) {
          const r = 65 + novaLv * 18;
          this.spawnRing(px, py, r, theme.accent, 2.5, 0.24);
          for (let j = 0; j < this.enemies.items.length; j++) {
            const e = this.enemies.items[j];
            if (!e.active) continue;
            if (Math.hypot(e.x - px, e.y - py) <= r + e.radius) {
              this.damageEnemy(e, (14 + novaLv * 8) * this.bonuses.dmgMult, false);
            }
          }
        }

        // Auto-EMP when full in TITLE demo or Blitz
        if (this.empGauge >= 100 && this.phase === 'TITLE') {
          this.triggerEmp();
        }
      }
    }
  }

  private hitPlayer(): void {
    if (this.phase === 'TITLE') {
      this.empGauge = 100;
      this.triggerEmp();
      return;
    }
    if (this.player.invulnTimer > 0) return;

    const theme = this.getTheme();
    this.shields -= 1;
    this.hitsTaken += 1;
    if (this.boss.active) this.boss.damagedThisFight = true;
    this.player.invulnTimer = 2.0;
    this.hitstopTimer = 0.055;
    this.glitchIntensity = 1.0;
    this.flashAlpha = 0.5;
    this.flashColor = theme.danger;
    this.addShake(14, 0.42);
    this.sound.playHit();

    // Emergency Breach mini clear
    const clearR = 240;
    this.spawnRing(this.player.x, this.player.y, clearR, theme.danger, 10, 0.42);
    for (let i = 0; i < this.enemyBullets.items.length; i++) {
      const b = this.enemyBullets.items[i];
      if (!b.active) continue;
      if (Math.hypot(b.x - this.player.x, b.y - this.player.y) <= clearR) {
        b.active = false;
      }
    }

    if (this.shields >= 0) {
      this.spawnPopup(this.player.x, this.player.y - 40, 'EMERGENCY BREACH!', theme.danger, 18);
    }

    if (this.shields <= 0) {
      this.finishRun();
    }
  }

  private spawnCoin(
    x: number,
    y: number,
    value: number,
    xp: number,
    kind: Coin['kind'],
    magnetized: boolean,
  ): void {
    const c = this.coins.acquire();
    if (!c) return;
    c.x = x;
    c.y = y;
    c.vx = (Math.random() - 0.5) * 90;
    c.vy = -60 + Math.random() * 40;
    c.value = value;
    c.xp = xp;
    c.kind = kind;
    c.magnetized = magnetized;
    c.life = 9;
  }

  private updateCoins(dt: number): void {
    const ship = SHIPS[this.data.selectedShip];
    const magnetLv = this.upgradeLevels.MAGNET_OVER ?? 0;
    const magnetR = ship.magnetRadius * this.bonuses.magnetMult * (1 + magnetLv * 0.24);
    const coinMult = this.bonuses.coinMult * (1 + magnetLv * 0.3);

    for (let i = 0; i < this.coins.items.length; i++) {
      const c = this.coins.items[i];
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        continue;
      }

      const dx = this.player.x - c.x;
      const dy = this.player.y - c.y;
      const d = Math.hypot(dx, dy);

      if (d <= magnetR) c.magnetized = true;

      if (c.magnetized && d > 1) {
        const pull = 680 * this.bonuses.magnetMult;
        c.vx = (dx / d) * pull;
        c.vy = (dy / d) * pull;
      } else {
        c.vx *= 0.94;
        c.vy = Math.min(180, c.vy + 220 * dt);
      }

      c.x += c.vx * dt;
      c.y += c.vy * dt;

      if (d < 22) {
        c.active = false;
        if (this.phase === 'PLAYING') {
          const gain = Math.max(1, Math.round(c.value * coinMult));
          this.coinsEarned += gain;
          this.addScore(gain * 65 * this.getMultiplier());
          this.gainXp(c.xp);
          this.sound.playCoin();
        }
      }
    }
  }

  private gainXp(amount: number): void {
    this.xp += amount;
    if (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level += 1;
      this.xpNext = Math.round(this.xpNext * 1.28 + 20);
      this.sound.playLevelUp();
      this.upgradeChoices = rollUpgradeChoices(this.upgradeLevels, this.evolutions, this.rng);
      this.phase = 'UPGRADE';
      this.sound.setMood('SLOW');
      this.pushHud();
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    const cap = this.data.settings.quality === 'ECO' ? Math.max(1, Math.floor(count * 0.5)) : count;
    for (let i = 0; i < cap; i++) {
      const p = this.particles.acquire();
      if (!p) break;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.8);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.size = 2 + Math.random() * 3.5;
      p.maxLife = 0.25 + Math.random() * 0.25;
      p.life = p.maxLife;
      p.color = color;
      p.kind = i % 2 === 0 ? 'SHARD' : 'SPARK';
    }
  }

  private spawnRing(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    lineWidth: number,
    maxLife: number,
  ): void {
    const r = this.rings.acquire();
    if (!r) return;
    r.x = x;
    r.y = y;
    r.radius = 6;
    r.maxRadius = maxRadius;
    r.color = color;
    r.lineWidth = lineWidth;
    r.maxLife = maxLife;
    r.life = maxLife;
  }

  private spawnBolt(x1: number, y1: number, x2: number, y2: number, color: string, width: number): void {
    const b = this.bolts.acquire();
    if (!b) return;
    b.points = [{ x: x1, y: y1 }];
    const steps = 4;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      b.points.push({
        x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 16,
        y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * 16,
      });
    }
    b.points.push({ x: x2, y: y2 });
    b.color = color;
    b.width = width;
    b.maxLife = 0.14;
    b.life = 0.14;
  }

  private spawnPopup(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.popups.acquire();
    if (!t) return;
    t.x = x;
    t.y = y;
    t.vy = -52;
    t.text = text;
    t.color = color;
    t.size = size;
    t.maxLife = 0.72;
    t.life = 0.72;
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.items.length; i++) {
      const p = this.particles.items[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    for (let i = 0; i < this.rings.items.length; i++) {
      const r = this.rings.items[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      r.radius = r.maxRadius * prog;
    }

    for (let i = 0; i < this.bolts.items.length; i++) {
      const b = this.bolts.items[i];
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) b.active = false;
    }

    for (let i = 0; i < this.popups.items.length; i++) {
      const t = this.popups.items[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
    }
  }

  private finishRun(): void {
    this.phase = 'RESULT';
    this.sound.setMood('TITLE');
    const rank = computeRank({
      score: this.score,
      mode: this.mode,
      elapsedTime: this.elapsedTime,
      kills: this.kills,
      bossesKilled: this.bossesKilled,
      hitsTaken: this.hitsTaken,
    });

    // Persist chips & cumulative stats
    this.data.chips += this.coinsEarned;
    this.data.stats.totalScore += this.score;
    this.data.stats.totalKills += this.kills;
    this.data.stats.totalCoins += this.coinsEarned;
    this.data.stats.bossesKilled += this.bossesKilled;
    this.data.stats.gamesPlayed += 1;
    if (this.grazeCount > this.data.stats.bestGrazeRun) this.data.stats.bestGrazeRun = this.grazeCount;
    if (this.maxCombo > this.data.stats.bestCombo) this.data.stats.bestCombo = this.maxCombo;
    if (this.level > this.data.stats.bestLevel) this.data.stats.bestLevel = this.level;

    const isNewBest = addRankingEntry(this.data, {
      tag: this.data.settings.playerTag,
      score: this.score,
      mode: this.mode,
      ship: this.data.selectedShip,
      theme: this.data.selectedTheme,
      maxCombo: this.maxCombo,
      coins: this.coinsEarned,
      rank,
    });

    // Check newly completed achievements
    for (const a of ACHIEVEMENTS) {
      if (
        !this.data.achClaimed.includes(a.id) &&
        !this.unlockedAchThisSession.has(a.id) &&
        getAchievementProgress(this.data, a.id) >= a.target
      ) {
        this.unlockedAchThisSession.add(a.id);
        this.newAchToast = a.title;
        this.newAchToastTimer = 4.0;
      }
    }

    savePersistentData(this.data);

    this.lastResult = {
      mode: this.mode,
      score: this.score,
      rank,
      maxCombo: this.maxCombo,
      grazeCount: this.grazeCount,
      coinsEarned: this.coinsEarned,
      kills: this.kills,
      bossesKilled: this.bossesKilled,
      level: this.level,
      elapsedTime: this.elapsedTime,
      ship: this.data.selectedShip,
      theme: this.data.selectedTheme,
      upgrades: { ...this.upgradeLevels },
      evolutions: [...this.evolutions],
      isNewBest,
      dateStr: getTodaySeedString(),
    };

    this.pushHud();
  }

  private render(): void {
    const trailItem = GACHA_POOL.find((g) => g.id === this.data.selectedTrail);
    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const orbLv = this.upgradeLevels.ORBITAL ?? 0;
    const orbitalCount = orbLv > 0 ? orbLv + (this.evolutions.includes('EVO_VALKYRIE_SWARM') ? 2 : 0) : 0;

    this.renderer.render(this.ctx, {
      width: this.width,
      height: this.height,
      time: this.time,
      theme: this.getTheme(),
      quality: this.data.settings.quality,
      reducedMotion: this.data.settings.reducedMotion,
      shakeX: sx,
      shakeY: sy,
      zoom: this.zoom,
      glitchIntensity: this.glitchIntensity,
      flashAlpha: this.flashAlpha,
      flashColor: this.flashColor,
      feverActive: this.isFever(),
      bulletTimeFactor: this.bulletTimeTimer > 0 ? 0.36 : 1,
      highRiskLineY: this.getHighRiskLineY(),
      highRiskActive: this.player.y <= this.getHighRiskLineY(),
      isTitle: this.phase === 'TITLE',
      player: {
        x: this.player.x,
        y: this.player.y,
        coreRadius: this.player.coreRadius,
        grazeRadius: this.player.grazeRadius,
        invulnTimer: this.player.invulnTimer,
        shields: this.shields,
        auraLevel: this.upgradeLevels.PLASMA_AURA ?? 0,
        orbitalCount,
        trailStyle: trailItem?.trailStyle ?? 'DEFAULT',
        trail: this.player.trail,
        empGauge: this.empGauge,
      },
      playerBullets: this.playerBullets.items,
      enemyBullets: this.enemyBullets.items,
      enemies: this.enemies.items,
      boss: this.boss,
      coins: this.coins.items,
      particles: this.particles.items,
      popups: this.popups.items,
      rings: this.rings.items,
      bolts: this.bolts.items,
      gate: this.gate,
      bgParticles: this.bgParticles,
    });
  }

  pushHud(): void {
    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      score: this.score,
      combo: this.combo,
      multiplier: this.getMultiplier(),
      grazeCount: this.grazeCount,
      grazeChain: this.grazeChain,
      empGauge: this.empGauge,
      shields: Math.max(0, this.shields),
      maxShields: this.maxShields,
      level: this.level,
      xp: this.xp,
      xpNext: this.xpNext,
      coins: this.coinsEarned,
      kills: this.kills,
      timeRemaining: this.timeRemaining,
      elapsedTime: this.elapsedTime,
      wave: this.wave,
      bossActive: this.boss.active,
      bossName: this.boss.name,
      bossHpRatio: this.boss.active ? Math.max(0, this.boss.hp / this.boss.maxHp) : 0,
      bossPhase: this.boss.phase + 1,
      bossMaxPhases: this.boss.maxPhases,
      eventLabel: this.eventState.label,
      eventTimer: this.eventState.timer,
      overclockTimer: this.overclockTimer,
      hack2xTimer: this.hack2xTimer,
      highRiskActive: this.player.y <= this.getHighRiskLineY(),
      upgradeLevels: this.upgradeLevels,
      evolutions: this.evolutions,
      upgradeChoices: this.upgradeChoices,
      rerollCost: this.getRerollCost(),
      canReroll: this.data.chips >= this.getRerollCost(),
      bossWarningText: this.bossWarningText,
      newAchievementTitle: this.newAchToast,
      lastResult: this.lastResult,
      feverActive: this.isFever(),
      comboTimerRatio: Math.max(0, Math.min(1, this.comboTimer / 3.2)),
      dailySeedLabel: this.dailySeedLabel,
    });
  }

  // Format helper exposed for debug/HUD
  formatScore(v: number): string {
    return formatCompact(v);
  }
}
