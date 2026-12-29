import { ACHIEVEMENTS } from '../data/achievements';
import { DECRYPT_COST, GACHA_POOL, rollGachaRarity } from '../data/gacha';
import { SHIPS } from '../data/ships';
import { getTreeCost, TREE_NODES } from '../data/upgrades';
import type {
  GachaItemDef,
  PersistentData,
  ShipId,
  ThemeId,
  TreeNodeId,
} from '../data/types';

export interface MetaBonuses {
  dmgMult: number;
  fireRateMult: number;
  grazeMult: number;
  magnetMult: number;
  empMult: number;
  coinMult: number;
  critBonus: number;
  initShieldBonus: number;
}

export function computeMetaBonuses(data: PersistentData): MetaBonuses {
  const b: MetaBonuses = {
    dmgMult: 1 + data.treeLevels.ATK_PWR * TREE_NODES.ATK_PWR.perLevelValue,
    fireRateMult: 1 + data.treeLevels.FIRE_RATE * TREE_NODES.FIRE_RATE.perLevelValue,
    grazeMult: 1 + data.treeLevels.GRAZE_MULT * TREE_NODES.GRAZE_MULT.perLevelValue,
    magnetMult: 1 + data.treeLevels.MAGNET_SPD * TREE_NODES.MAGNET_SPD.perLevelValue,
    empMult: 1 + data.treeLevels.EMP_RANGE * TREE_NODES.EMP_RANGE.perLevelValue,
    coinMult: 1 + data.treeLevels.COIN_GAIN * TREE_NODES.COIN_GAIN.perLevelValue,
    critBonus: 0,
    initShieldBonus: data.treeLevels.INIT_SHIELD,
  };

  for (const id of data.equippedChips) {
    const item = GACHA_POOL.find((g) => g.id === id);
    if (!item || !item.bonusType || !item.bonusValue) continue;
    if (item.bonusType === 'DMG') b.dmgMult += item.bonusValue;
    else if (item.bonusType === 'COIN') b.coinMult += item.bonusValue;
    else if (item.bonusType === 'GRAZE') b.grazeMult += item.bonusValue;
    else if (item.bonusType === 'EMP') b.empMult += item.bonusValue;
    else if (item.bonusType === 'CRIT') b.critBonus += item.bonusValue;
    else if (item.bonusType === 'MAGNET') b.magnetMult += item.bonusValue;
  }

  return b;
}

export function upgradeTreeNode(data: PersistentData, id: TreeNodeId): boolean {
  const node = TREE_NODES[id];
  const cur = data.treeLevels[id] ?? 0;
  if (cur >= node.maxLevel) return false;
  const cost = getTreeCost(node, cur);
  if (data.chips < cost) return false;
  data.chips -= cost;
  data.treeLevels[id] = cur + 1;
  return true;
}

export function unlockOrSelectShip(data: PersistentData, id: ShipId): boolean {
  if (data.unlockedShips.includes(id)) {
    data.selectedShip = id;
    return true;
  }
  const ship = SHIPS[id];
  if (data.chips < ship.unlockCost) return false;
  data.chips -= ship.unlockCost;
  data.unlockedShips.push(id);
  data.selectedShip = id;
  return true;
}

export function selectTheme(data: PersistentData, id: ThemeId): boolean {
  if (!data.unlockedThemes.includes(id)) return false;
  data.selectedTheme = id;
  return true;
}

export interface DecryptResult {
  item: GachaItemDef;
  isDuplicate: boolean;
  refundChips: number;
}

export function pullDecryptGacha(data: PersistentData): DecryptResult | null {
  if (data.chips < DECRYPT_COST) return null;
  data.chips -= DECRYPT_COST;
  data.stats.gachaPulls += 1;

  const rarity = rollGachaRarity();
  const unownedAll = GACHA_POOL.filter((g) => !data.ownedGachaIds.includes(g.id));
  let pool: GachaItemDef[];
  if (unownedAll.length > 0) {
    const unownedRarity = unownedAll.filter((g) => g.rarity === rarity);
    pool = unownedRarity.length > 0 ? unownedRarity : unownedAll;
  } else {
    const byRarity = GACHA_POOL.filter((g) => g.rarity === rarity);
    pool = byRarity.length > 0 ? byRarity : GACHA_POOL;
  }
  const item = pool[Math.floor(Math.random() * pool.length)];

  const isDuplicate = data.ownedGachaIds.includes(item.id);
  let refundChips = 0;

  if (isDuplicate) {
    refundChips =
      item.rarity === 'MYTHIC' ? 240 :
      item.rarity === 'EPIC' ? 150 :
      item.rarity === 'RARE' ? 105 : 75;
    data.chips += refundChips;
  } else {
    data.ownedGachaIds.push(item.id);
    if (item.type === 'THEME' && item.themeId && !data.unlockedThemes.includes(item.themeId)) {
      data.unlockedThemes.push(item.themeId);
    }
    if (item.type === 'CHIP' && data.equippedChips.length < 3) {
      data.equippedChips.push(item.id);
    }
    if (item.type === 'TRAIL') {
      data.selectedTrail = item.id;
    }
  }

  return { item, isDuplicate, refundChips };
}

export function toggleEquipChip(data: PersistentData, id: string): void {
  if (!data.ownedGachaIds.includes(id)) return;
  const idx = data.equippedChips.indexOf(id);
  if (idx >= 0) {
    data.equippedChips.splice(idx, 1);
  } else if (data.equippedChips.length < 3) {
    data.equippedChips.push(id);
  } else {
    data.equippedChips.shift();
    data.equippedChips.push(id);
  }
}

export function getAchievementProgress(data: PersistentData, id: string): number {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return 0;
  const s = data.stats;
  switch (def.metric) {
    case 'RUN_GRAZE': return s.bestGrazeRun;
    case 'BOSS_NO_HIT': return s.noHitBoss ? 1 : 0;
    case 'EMP_CONVERT': return s.bestEmpConvert;
    case 'TOTAL_SCORE': return s.totalScore;
    case 'TOTAL_KILLS': return s.totalKills;
    case 'MAX_COMBO': return s.bestCombo;
    case 'TOTAL_COINS': return s.totalCoins;
    case 'BOSSES_KILLED': return s.bossesKilled;
    case 'EVO_UNLOCKED': return s.evolutionsTriggered;
    case 'RUN_LEVEL': return s.bestLevel;
  }
}

export function claimAchievement(data: PersistentData, id: string): number {
  if (data.achClaimed.includes(id)) return 0;
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return 0;
  if (getAchievementProgress(data, id) < def.target) return 0;
  data.achClaimed.push(id);
  data.chips += def.reward;
  return def.reward;
}

export function countClaimableAchievements(data: PersistentData): number {
  let count = 0;
  for (const a of ACHIEVEMENTS) {
    if (!data.achClaimed.includes(a.id) && getAchievementProgress(data, a.id) >= a.target) {
      count++;
    }
  }
  return count;
}
