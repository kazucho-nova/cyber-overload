import type { PersistentData, TreeNodeId } from '../data/types';

const STORAGE_KEY = 'cyber_overload_protocol_zero_v1';

export function createDefaultData(): PersistentData {
  const treeLevels: Record<TreeNodeId, number> = {
    ATK_PWR: 0,
    FIRE_RATE: 0,
    GRAZE_MULT: 0,
    MAGNET_SPD: 0,
    EMP_RANGE: 0,
    COIN_GAIN: 0,
    INIT_SHIELD: 0,
  };

  return {
    chips: 300, // Small starter grant so players can try Decrypt / Tree quickly
    selectedShip: 'INTERCEPTOR',
    unlockedShips: ['INTERCEPTOR'],
    selectedTheme: 'CYBER_NEON',
    unlockedThemes: [
      'CYBER_NEON',
      'ACID_MATRIX',
      'CRIMSON_OVERDRIVE',
      'CORPORATE_GOLD',
    ],
    selectedTrail: 'DEFAULT',
    equippedChips: [],
    ownedGachaIds: ['theme_cyber', 'theme_acid', 'theme_crimson', 'theme_gold'],
    treeLevels,
    achProgress: {},
    achClaimed: [],
    stats: {
      totalScore: 0,
      totalKills: 0,
      totalCoins: 0,
      bossesKilled: 0,
      bestGrazeRun: 0,
      bestEmpConvert: 0,
      bestCombo: 0,
      bestLevel: 1,
      evolutionsTriggered: 0,
      noHitBoss: false,
      gamesPlayed: 0,
      gachaPulls: 0,
    },
    rankings: {
      ENDLESS: [],
      BLITZ: [],
      BOSS_RUSH: [],
      DAILY: [],
    },
    settings: {
      bgmMuted: false,
      seMuted: false,
      reducedMotion: false,
      quality: 'HIGH',
      sensitivity: 1.15,
      haptics: true,
      playerTag: 'OPZ',
      lang: 'EN',
    },
  };
}

export function loadPersistentData(): PersistentData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultData();
    const parsed = JSON.parse(raw) as Partial<PersistentData>;
    const def = createDefaultData();
    return {
      ...def,
      ...parsed,
      treeLevels: { ...def.treeLevels, ...(parsed.treeLevels ?? {}) },
      achProgress: { ...(parsed.achProgress ?? {}) },
      stats: { ...def.stats, ...(parsed.stats ?? {}) },
      rankings: {
        ENDLESS: parsed.rankings?.ENDLESS ?? [],
        BLITZ: parsed.rankings?.BLITZ ?? [],
        BOSS_RUSH: parsed.rankings?.BOSS_RUSH ?? [],
        DAILY: parsed.rankings?.DAILY ?? [],
      },
      settings: { ...def.settings, ...(parsed.settings ?? {}) },
      unlockedShips: parsed.unlockedShips?.length ? parsed.unlockedShips : def.unlockedShips,
      unlockedThemes: parsed.unlockedThemes?.length ? parsed.unlockedThemes : def.unlockedThemes,
      ownedGachaIds: parsed.ownedGachaIds ?? def.ownedGachaIds,
      equippedChips: parsed.equippedChips ?? def.equippedChips,
      achClaimed: parsed.achClaimed ?? def.achClaimed,
    };
  } catch {
    return createDefaultData();
  }
}

export function savePersistentData(data: PersistentData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function resetPersistentData(): PersistentData {
  const fresh = createDefaultData();
  savePersistentData(fresh);
  return fresh;
}
