export type Cosmos2048GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type Direction = 'up' | 'down' | 'left' | 'right';

export const GRID_SIZE = 4;

export interface TileEntity {
  id: number;
  value: number;
  row: number;
  col: number;
  isNew?: boolean;
  isMerged?: boolean;
}

export interface TileTierMeta {
  name: string;
  bg: string;
  border: string;
  text: string;
  subText: string;
  glow?: string;
}

export const TILE_TIER_META: Record<number, TileTierMeta> = {
  2: {
    name: 'Poussière',
    bg: 'linear-gradient(145deg, #1E293B 0%, #0F172A 100%)',
    border: 'rgba(148, 163, 184, 0.35)',
    text: '#E2E8F0',
    subText: 'rgba(203, 213, 225, 0.62)',
  },
  4: {
    name: 'Étoile',
    bg: 'linear-gradient(145deg, #1E3A5F 0%, #0C2340 100%)',
    border: 'rgba(125, 211, 252, 0.45)',
    text: '#E0F2FE',
    subText: 'rgba(186, 230, 253, 0.72)',
  },
  8: {
    name: 'Comète',
    bg: 'linear-gradient(145deg, #0E7490 0%, #155E75 100%)',
    border: 'rgba(56, 189, 248, 0.7)',
    text: '#F0F9FF',
    subText: 'rgba(224, 242, 254, 0.8)',
  },
  16: {
    name: 'Lune',
    bg: 'linear-gradient(145deg, #2563EB 0%, #1E40AF 100%)',
    border: 'rgba(147, 197, 253, 0.7)',
    text: '#EFF6FF',
    subText: 'rgba(219, 234, 254, 0.8)',
  },
  32: {
    name: 'Mars',
    bg: 'linear-gradient(145deg, #EA580C 0%, #9A3412 100%)',
    border: 'rgba(253, 186, 116, 0.75)',
    text: '#FFF7ED',
    subText: 'rgba(255, 237, 213, 0.82)',
  },
  64: {
    name: 'Vénus',
    bg: 'linear-gradient(145deg, #E11D48 0%, #9F1239 100%)',
    border: 'rgba(253, 164, 175, 0.78)',
    text: '#FFF1F2',
    subText: 'rgba(255, 228, 230, 0.82)',
  },
  128: {
    name: 'Terre',
    bg: 'linear-gradient(145deg, #0D9488 0%, #0369A1 100%)',
    border: 'rgba(94, 234, 212, 0.85)',
    text: '#F0FDFA',
    subText: 'rgba(204, 251, 241, 0.88)',
    glow: '0 0 18px rgba(45, 212, 191, 0.3)',
  },
  256: {
    name: 'Neptune',
    bg: 'linear-gradient(145deg, #4F46E5 0%, #3730A3 100%)',
    border: 'rgba(165, 180, 252, 0.88)',
    text: '#EEF2FF',
    subText: 'rgba(224, 231, 255, 0.88)',
    glow: '0 0 18px rgba(129, 140, 248, 0.34)',
  },
  512: {
    name: 'Saturne',
    bg: 'linear-gradient(145deg, #9333EA 0%, #6B21A8 100%)',
    border: 'rgba(216, 180, 254, 0.9)',
    text: '#FAF5FF',
    subText: 'rgba(243, 232, 255, 0.9)',
    glow: '0 0 20px rgba(192, 132, 252, 0.38)',
  },
  1024: {
    name: 'Jupiter',
    bg: 'linear-gradient(145deg, #D97706 0%, #92400E 100%)',
    border: 'rgba(253, 224, 71, 0.9)',
    text: '#FFFBEB',
    subText: 'rgba(254, 243, 199, 0.92)',
    glow: '0 0 22px rgba(251, 191, 36, 0.42)',
  },
  2048: {
    name: 'Soleil',
    bg: 'linear-gradient(145deg, #FDE047 0%, #F59E0B 55%, #EA580C 100%)',
    border: '#FEF9C3',
    text: '#1C1004',
    subText: 'rgba(28, 16, 4, 0.78)',
    glow: '0 0 26px rgba(250, 204, 21, 0.55)',
  },
  4096: {
    name: 'Supernova',
    bg: 'linear-gradient(145deg, #38BDF8 0%, #A855F7 52%, #EC4899 100%)',
    border: '#F5D0FE',
    text: '#FFFFFF',
    subText: 'rgba(255, 255, 255, 0.9)',
    glow: '0 0 28px rgba(192, 132, 252, 0.6)',
  },
};

export function getTileTierMeta(value: number): TileTierMeta {
  if (TILE_TIER_META[value]) return TILE_TIER_META[value];
  return {
    name: 'Trou Noir',
    bg: 'linear-gradient(145deg, #06B6D4 0%, #6366F1 50%, #F43F5E 100%)',
    border: '#FFE4E6',
    text: '#FFFFFF',
    subText: 'rgba(255, 255, 255, 0.9)',
    glow: '0 0 30px rgba(56, 189, 248, 0.65)',
  };
}

export interface Cosmos2048LeaderboardEntry {
  id: string;
  score: number;
  maxTile: number;
  moves: number;
  date: string;
}

export interface Cosmos2048SaveStats {
  highScore: number;
  bestTile: number;
  gamesPlayed: number;
  wins2048: number;
  muted: boolean;
  leaderboard: Cosmos2048LeaderboardEntry[];
}

export const COSMOS2048_STORAGE_KEY = 'escale_cosmos2048_save_v1';

const DEFAULT_SAVE: Cosmos2048SaveStats = {
  highScore: 0,
  bestTile: 0,
  gamesPlayed: 0,
  wins2048: 0,
  muted: false,
  leaderboard: [],
};

export function loadCosmos2048Save(): Cosmos2048SaveStats {
  try {
    const raw = window.localStorage.getItem(COSMOS2048_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<Cosmos2048SaveStats>;
    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore) ? Math.max(0, Math.floor(parsed.highScore)) : 0,
      bestTile: typeof parsed.bestTile === 'number' && Number.isFinite(parsed.bestTile) ? Math.max(0, Math.floor(parsed.bestTile)) : 0,
      gamesPlayed: typeof parsed.gamesPlayed === 'number' && Number.isFinite(parsed.gamesPlayed) ? Math.max(0, Math.floor(parsed.gamesPlayed)) : 0,
      wins2048: typeof parsed.wins2048 === 'number' && Number.isFinite(parsed.wins2048) ? Math.max(0, Math.floor(parsed.wins2048)) : 0,
      muted: Boolean(parsed.muted),
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 12) : [],
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function persistCosmos2048Save(stats: Cosmos2048SaveStats): void {
  try {
    window.localStorage.setItem(COSMOS2048_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}
