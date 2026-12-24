export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'UPGRADE' | 'GAME_OVER';

export type DifficultyMode = 'calme' | 'normal' | 'tempete';

export type BoatKind = 'barque' | 'voilier' | 'galion';

export type UpgradeId = 'lens' | 'tank' | 'horn' | 'harbor';

export type BossKind = 'kraken' | 'requin' | 'leviathan' | 'pirate';

export type LighthouseSkinId = 'ambre' | 'azur' | 'corail' | 'aurore';

export type PortBonusId = 'laserDur' | 'hornRate' | 'shardBonus';

export interface UpgradeOption {
  id: UpgradeId;
  title: string;
  statLabel: string;
  description: string;
  details: string;
  level: number;
  accent: string;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  night: number;
  difficulty: DifficultyMode;
  bossesDefeated: number;
  rescued: number;
  date: string;
}

export interface SaveStats {
  highScore: number;
  bestNight: number;
  totalRescued: number;
  totalBosses: number;
  muted: boolean;
  difficulty: DifficultyMode;
  playerName: string;
  leaderboard: LeaderboardEntry[];
  shards: number;
  unlockedSkins: LighthouseSkinId[];
  selectedSkin: LighthouseSkinId;
  portBonuses: Record<PortBonusId, number>;
  convoyHighScore: number;
  convoyBestDistance: number;
}

export interface BossHud {
  kind: BossKind;
  name: string;
  cycle: number;
  hp: number;
  maxHp: number;
  powerLabel: string;
}

export interface HudSnapshot {
  state: GameState;
  difficulty: DifficultyMode;
  score: number;
  highScore: number;
  isNewRecord: boolean;
  night: number;
  nightLabel: string;
  nightProgress: number;
  nightTarget: number;
  lives: number;
  maxLives: number;
  combo: number;
  maxCombo: number;
  comboTimer: number; // 0..1
  oil: number; // 0..1
  oilLocked: boolean;
  hornCharge: number; // 0..1
  focusing: boolean;
  focusToggled: boolean;
  rescuedTotal: number;
  brumesCleared: number;
  minesCleared: number;
  maelstromsCleared: number;
  bossesDefeated: number;
  lostBoats: number;
  bestNight: number;
  lifetimeRescued: number;
  leaderboard: LeaderboardEntry[];
  playerName: string;
  boss: BossHud | null;
  upgradeChoices: UpgradeOption[];
  appliedUpgrades: Record<UpgradeId, number>;
  dawnBanner: {
    active: boolean;
    night: number;
    bonus: number;
  };
  muted: boolean;
  touchDevice: boolean;
  windAngle: number;
  activeHint: string | null;
  shards: number;
  runShards: number;
  unlockedSkins: LighthouseSkinId[];
  selectedSkin: LighthouseSkinId;
  portBonuses: Record<PortBonusId, number>;
}

export interface BossEntity {
  kind: BossKind;
  cycle: number;
  x: number;
  y: number;
  angle: number;
  orbitAngle: number;
  orbitDir: number;
  radius: number;
  hp: number;
  maxHp: number;
  phase: number;
  hitFlash: number;
  stunTimer: number;
  actionTimer: number;
  state: 'orbit' | 'telegraph' | 'lunge' | 'recover';
  targetX: number;
  targetY: number;
  targetBoatId: number | null;
  tentacles: Array<{
    angleOffset: number;
    extend: number; // 0..1
    phase: number;
    targetX: number;
    targetY: number;
    snapped: boolean;
  }>;
  inkClouds: Array<{
    x: number;
    y: number;
    r: number;
    life: number;
    maxLife: number;
  }>;
  spawnAlpha: number;
}

export interface Boat {
  id: number;
  kind: BoatKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  lit: number;
  focusedLit: boolean;
  guidedTime: number;
  wobblePhase: number;
  flagPhase: number;
  hp: number;
  maxHp: number;
  wake: Array<{ x: number; y: number; alpha: number; gold: boolean; size: number }>;
  spawnAlpha: number;
}

export interface Brume {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  burn: number;
  stunTimer: number;
  lit: number;
  phase: number;
  targetBoatId: number | null;
}

export interface SeaMine {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  heat: number;
  phase: number;
  angle: number;
  spin: number;
  lit: number;
}

export interface Maelstrom {
  id: number;
  x: number;
  y: number;
  radius: number;
  pullRadius: number;
  spin: number;
  calm: number;
  life: number;
  maxLife: number;
  phase: number;
}

export interface BeaconCrate {
  id: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  charge: number;
  phase: number;
}

export interface Seagull {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  wingPhase: number;
  scale: number;
  alpha: number;
}

export interface BeamMote {
  dist: number;
  offset: number;
  speed: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  lineWidth: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  ring?: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface MistBank {
  x: number;
  y: number;
  rx: number;
  ry: number;
  vx: number;
  vy: number;
  alpha: number;
}

export interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
}

export interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

export interface RockOutcrop {
  angle: number;
  distFactor: number;
  radiusFactor: number;
  seed: number;
}

export interface WaveArc {
  x: number;
  y: number;
  width: number;
  speed: number;
  phase: number;
  alpha: number;
}
