import type { GachaItemDef, Rarity } from './types';

export const DECRYPT_COST = 150;

export const RARITY_COLORS: Record<Rarity, string> = {
  COMMON: '#8fb4c9',
  RARE: '#00f0ff',
  EPIC: '#ff2bd6',
  MYTHIC: '#ffd94a',
};

export const GACHA_POOL: GachaItemDef[] = [
  // Trails
  {
    id: 'trail_plasma',
    type: 'TRAIL',
    name: 'PLASMA WAKE',
    rarity: 'RARE',
    statText: 'TRAIL FX',
    color: '#00f0ff',
    trailStyle: 'PLASMA',
  },
  {
    id: 'trail_binary',
    type: 'TRAIL',
    name: 'BINARY STREAM',
    rarity: 'RARE',
    statText: 'TRAIL FX',
    color: '#39ff14',
    trailStyle: 'BINARY',
  },
  {
    id: 'trail_prism',
    type: 'TRAIL',
    name: 'PRISM SHIFT',
    rarity: 'EPIC',
    statText: 'TRAIL FX',
    color: '#ff2bd6',
    trailStyle: 'PRISM',
  },
  {
    id: 'trail_gold',
    type: 'TRAIL',
    name: 'MIDAS SPARK',
    rarity: 'MYTHIC',
    statText: 'TRAIL FX',
    color: '#ffd94a',
    trailStyle: 'GOLD_SPARK',
  },
  {
    id: 'trail_void',
    type: 'TRAIL',
    name: 'VOID RIBBON',
    rarity: 'EPIC',
    statText: 'TRAIL FX',
    color: '#c77dff',
    trailStyle: 'VOID',
  },
  // Passive Chips
  {
    id: 'chip_dmg_1',
    type: 'CHIP',
    name: 'VEX CORE v1',
    rarity: 'COMMON',
    statText: 'DMG +5%',
    color: '#8fb4c9',
    bonusType: 'DMG',
    bonusValue: 0.05,
  },
  {
    id: 'chip_coin_1',
    type: 'CHIP',
    name: 'SCRAPER v1',
    rarity: 'COMMON',
    statText: 'COIN +8%',
    color: '#8fb4c9',
    bonusType: 'COIN',
    bonusValue: 0.08,
  },
  {
    id: 'chip_graze_1',
    type: 'CHIP',
    name: 'SKIMMER v1',
    rarity: 'COMMON',
    statText: 'GRAZE +10%',
    color: '#8fb4c9',
    bonusType: 'GRAZE',
    bonusValue: 0.1,
  },
  {
    id: 'chip_mag_1',
    type: 'CHIP',
    name: 'COIL v2',
    rarity: 'RARE',
    statText: 'MAG +18%',
    color: '#00f0ff',
    bonusType: 'MAGNET',
    bonusValue: 0.18,
  },
  {
    id: 'chip_emp_1',
    type: 'CHIP',
    name: 'CAPACITOR v2',
    rarity: 'RARE',
    statText: 'EMP +15%',
    color: '#00f0ff',
    bonusType: 'EMP',
    bonusValue: 0.15,
  },
  {
    id: 'chip_crit_1',
    type: 'CHIP',
    name: 'APEX OPTIC',
    rarity: 'EPIC',
    statText: 'CRIT +10%',
    color: '#ff2bd6',
    bonusType: 'CRIT',
    bonusValue: 0.1,
  },
  {
    id: 'chip_dmg_2',
    type: 'CHIP',
    name: 'ZERO KERNEL',
    rarity: 'EPIC',
    statText: 'DMG +14%',
    color: '#ff2bd6',
    bonusType: 'DMG',
    bonusValue: 0.14,
  },
  {
    id: 'chip_mythic_over',
    type: 'CHIP',
    name: 'PROTOCOL ZERO',
    rarity: 'MYTHIC',
    statText: 'DMG +22%',
    color: '#ffd94a',
    bonusType: 'DMG',
    bonusValue: 0.22,
  },
  {
    id: 'chip_mythic_gold',
    type: 'CHIP',
    name: 'GOLDEN BREACH',
    rarity: 'MYTHIC',
    statText: 'COIN +28%',
    color: '#ffd94a',
    bonusType: 'COIN',
    bonusValue: 0.28,
  },
  // Theme accents (unlockable duplicates convert to bonus chips)
  {
    id: 'theme_cyber',
    type: 'THEME',
    name: 'CYBER NEON',
    rarity: 'COMMON',
    statText: 'THEME',
    color: '#00f0ff',
    themeId: 'CYBER_NEON',
  },
  {
    id: 'theme_acid',
    type: 'THEME',
    name: 'ACID MATRIX',
    rarity: 'RARE',
    statText: 'THEME',
    color: '#39ff14',
    themeId: 'ACID_MATRIX',
  },
  {
    id: 'theme_crimson',
    type: 'THEME',
    name: 'CRIMSON DRIVE',
    rarity: 'EPIC',
    statText: 'THEME',
    color: '#ff2446',
    themeId: 'CRIMSON_OVERDRIVE',
  },
  {
    id: 'theme_gold',
    type: 'THEME',
    name: 'CORP GOLD',
    rarity: 'MYTHIC',
    statText: 'THEME',
    color: '#f6c64f',
    themeId: 'CORPORATE_GOLD',
  },
];

export const GACHA_RATES: { rarity: Rarity; pct: number }[] = [
  { rarity: 'COMMON', pct: 42 },
  { rarity: 'RARE', pct: 34 },
  { rarity: 'EPIC', pct: 18 },
  { rarity: 'MYTHIC', pct: 6 },
];

export function rollGachaRarity(): Rarity {
  const r = Math.random() * 100;
  if (r < 6) return 'MYTHIC';
  if (r < 24) return 'EPIC';
  if (r < 58) return 'RARE';
  return 'COMMON';
}
