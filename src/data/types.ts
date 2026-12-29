export type GameMode = 'ENDLESS' | 'BLITZ' | 'BOSS_RUSH' | 'DAILY';
export type GamePhase =
  | 'TITLE'
  | 'PLAYING'
  | 'UPGRADE'
  | 'PAUSED'
  | 'BOSS_WARNING'
  | 'RESULT';

export type ShipId = 'INTERCEPTOR' | 'PHANTOM' | 'JUGGERNAUT';
export type ThemeId = 'CYBER_NEON' | 'ACID_MATRIX' | 'CRIMSON_OVERDRIVE' | 'CORPORATE_GOLD';
export type Rarity = 'COMMON' | 'RARE' | 'EPIC' | 'MYTHIC';
export type GraphicsQuality = 'HIGH' | 'ECO';

export type UpgradeId =
  | 'SPREAD'
  | 'HOMING'
  | 'RAILGUN'
  | 'ORBITAL'
  | 'TESLA'
  | 'BLACKHOLE'
  | 'PLASMA_AURA'
  | 'GRAZE_NOVA'
  | 'EMP_CHARGE'
  | 'CRIT_MATRIX'
  | 'MAGNET_OVER'
  | 'CORE_SHIELD';

export type EvolutionId =
  | 'EVO_TESLA_STORM'
  | 'EVO_SINGULARITY_CANNON'
  | 'EVO_VALKYRIE_SWARM'
  | 'EVO_AEGIS_OVERDRIVE';

export type TreeNodeId =
  | 'ATK_PWR'
  | 'FIRE_RATE'
  | 'GRAZE_MULT'
  | 'MAGNET_SPD'
  | 'EMP_RANGE'
  | 'COIN_GAIN'
  | 'INIT_SHIELD';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  unlockByDefault: boolean;
  bg: string;
  bgDeep: string;
  grid: string;
  primary: string;
  secondary: string;
  accent: string;
  danger: string;
  gold: string;
  text: string;
  textDim: string;
  panel: string;
  panelBorder: string;
  enemyBullet: string;
  enemyBulletCore: string;
  playerBullet: string;
  graze: string;
}

export interface ShipDef {
  id: ShipId;
  name: string;
  tag: string;
  unlockCost: number;
  speed: number;
  fireRate: number;
  damage: number;
  grazeRadius: number;
  empGain: number;
  shields: number;
  magnetRadius: number;
  accentColor: string;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  shortStat: string;
  maxLevel: number;
  color: string;
  category: 'WEAPON' | 'SKILL' | 'PASSIVE';
  statPerLevel: (lv: number) => string;
}

export interface EvolutionDef {
  id: EvolutionId;
  name: string;
  shortTag: string;
  requires: [UpgradeId, UpgradeId];
  color: string;
}

export interface TreeNodeDef {
  id: TreeNodeId;
  name: string;
  shortTag: string;
  maxLevel: number;
  baseCost: number;
  costScale: number;
  perLevelText: string;
  perLevelValue: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  metric:
    | 'RUN_GRAZE'
    | 'BOSS_NO_HIT'
    | 'EMP_CONVERT'
    | 'TOTAL_SCORE'
    | 'TOTAL_KILLS'
    | 'MAX_COMBO'
    | 'TOTAL_COINS'
    | 'BOSSES_KILLED'
    | 'EVO_UNLOCKED'
    | 'RUN_LEVEL';
  target: number;
  reward: number;
}

export type GachaItemType = 'TRAIL' | 'CHIP' | 'THEME';

export interface GachaItemDef {
  id: string;
  type: GachaItemType;
  name: string;
  rarity: Rarity;
  statText: string;
  color: string;
  themeId?: ThemeId;
  trailStyle?: 'DEFAULT' | 'PRISM' | 'PLASMA' | 'BINARY' | 'VOID' | 'GOLD_SPARK';
  bonusType?: 'DMG' | 'COIN' | 'GRAZE' | 'EMP' | 'CRIT' | 'MAGNET';
  bonusValue?: number;
}

export interface RankEntry {
  tag: string;
  score: number;
  mode: GameMode;
  ship: ShipId;
  theme: ThemeId;
  maxCombo: number;
  coins: number;
  date: string;
  rank: RankGrade;
}

export type RankGrade = 'C' | 'B' | 'A' | 'S' | 'S+' | 'SS' | 'SSS';
export type AppLang = 'EN' | 'JP';

export interface SettingsData {
  bgmMuted: boolean;
  seMuted: boolean;
  reducedMotion: boolean;
  quality: GraphicsQuality;
  sensitivity: number;
  haptics: boolean;
  playerTag: string;
  lang: AppLang;
}

export interface PersistentData {
  chips: number;
  selectedShip: ShipId;
  unlockedShips: ShipId[];
  selectedTheme: ThemeId;
  unlockedThemes: ThemeId[];
  selectedTrail: string;
  equippedChips: string[];
  ownedGachaIds: string[];
  treeLevels: Record<TreeNodeId, number>;
  achProgress: Record<string, number>;
  achClaimed: string[];
  stats: {
    totalScore: number;
    totalKills: number;
    totalCoins: number;
    bossesKilled: number;
    bestGrazeRun: number;
    bestEmpConvert: number;
    bestCombo: number;
    bestLevel: number;
    evolutionsTriggered: number;
    noHitBoss: boolean;
    gamesPlayed: number;
    gachaPulls: number;
  };
  rankings: Record<GameMode, RankEntry[]>;
  settings: SettingsData;
}

export interface PooledItem {
  active: boolean;
}

export interface PlayerBullet extends PooledItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  pierce: number;
  kind: 'NORMAL' | 'SPREAD' | 'HOMING' | 'RAIL' | 'DRONE' | 'BLACKHOLE' | 'STORM';
  life: number;
  maxLife: number;
  color: string;
  hitIds: number[];
  isCrit: boolean;
}

export interface EnemyBullet extends PooledItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  grazed: boolean;
  nearMissed: boolean;
  kind: 'ORB' | 'DART' | 'RING' | 'BOSS';
  color: string;
  age: number;
  accel: number;
  turnRate: number;
}

export type EnemyKind = 'DRONE' | 'SNIPER' | 'SHIELDED' | 'SPLITTER' | 'VAULT' | 'MINI_SPLITTER';

export interface Enemy extends PooledItem {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  age: number;
  fireTimer: number;
  scoreValue: number;
  coinValue: number;
  xpValue: number;
  hitFlash: number;
  shieldAngle: number;
  aimAngle: number;
  warnTimer: number;
  firingLaser: number;
  wavePhase: number;
}

export interface BossPart {
  side: 'LEFT' | 'RIGHT';
  offsetX: number;
  offsetY: number;
  hp: number;
  maxHp: number;
  radius: number;
  destroyed: boolean;
  hitFlash: number;
}

export interface BossEntity {
  active: boolean;
  level: number;
  name: string;
  x: number;
  y: number;
  targetY: number;
  hp: number;
  maxHp: number;
  phase: number;
  maxPhases: number;
  radius: number;
  age: number;
  patternIndex: number;
  patternTimer: number;
  fireTimer: number;
  hitFlash: number;
  laserWarn: number;
  laserFire: number;
  laserAngle: number;
  parts: [BossPart, BossPart];
  damagedThisFight: boolean;
}

export interface Coin extends PooledItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  xp: number;
  magnetized: boolean;
  kind: 'CHIP' | 'GOLD' | 'XP';
  life: number;
}

export interface Particle extends PooledItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'SPARK' | 'RING' | 'GLOW' | 'SHARD' | 'ARC';
  tx: number;
  ty: number;
}

export interface PopupText extends PooledItem {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface ShockwaveRing extends PooledItem {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

export interface LightningBolt extends PooledItem {
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface StageGate {
  active: boolean;
  x: number;
  y: number;
  width: number;
  vy: number;
  kind: 'OVERCLOCK' | 'HACK2X';
  triggered: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  combo: number;
  multiplier: number;
  grazeCount: number;
  grazeChain: number;
  empGauge: number; // 0..100
  shields: number;
  maxShields: number;
  level: number;
  xp: number;
  xpNext: number;
  coins: number;
  kills: number;
  timeRemaining: number; // for BLITZ
  elapsedTime: number;
  wave: number;
  bossActive: boolean;
  bossName: string;
  bossHpRatio: number;
  bossPhase: number;
  bossMaxPhases: number;
  eventLabel: string;
  eventTimer: number;
  overclockTimer: number;
  hack2xTimer: number;
  highRiskActive: boolean;
  upgradeLevels: Partial<Record<UpgradeId, number>>;
  evolutions: EvolutionId[];
  upgradeChoices: UpgradeChoice[];
  rerollCost: number;
  canReroll: boolean;
  bossWarningText: string;
  newAchievementTitle: string | null;
  lastResult: RunResult | null;
  feverActive: boolean;
  comboTimerRatio: number;
  dailySeedLabel: string;
}

export interface UpgradeChoice {
  kind: 'UPGRADE' | 'EVOLUTION';
  id: UpgradeId | EvolutionId;
  name: string;
  statText: string;
  levelText: string;
  color: string;
  isNew: boolean;
}

export interface RunResult {
  mode: GameMode;
  score: number;
  rank: RankGrade;
  maxCombo: number;
  grazeCount: number;
  coinsEarned: number;
  kills: number;
  bossesKilled: number;
  level: number;
  elapsedTime: number;
  ship: ShipId;
  theme: ThemeId;
  upgrades: Partial<Record<UpgradeId, number>>;
  evolutions: EvolutionId[];
  isNewBest: boolean;
  dateStr: string;
}
