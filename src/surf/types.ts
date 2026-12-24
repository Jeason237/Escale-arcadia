export type SurfGameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type SurfObstacleKind = 'basalt' | 'magma';

export type SurfOrbKind = 'arcane' | 'solar';

export interface SurfLeaderboardEntry {
  id: string;
  distance: number;
  score: number;
  coins: number;
  orbs: number;
  destroyed: number;
  date: string;
}

export interface SurfSaveStats {
  highScore: number;
  bestDistance: number;
  totalCoins: number;
  totalOrbs: number;
  muted: boolean;
  leaderboard: SurfLeaderboardEntry[];
}

export interface SurfHudSnapshot {
  state: SurfGameState;
  distance: number;
  bestDistance: number;
  score: number;
  highScore: number;
  isNewRecord: boolean;
  lives: number;
  maxLives: number;
  coins: number;
  orbsCollected: number;
  obstaclesDestroyed: number;
  hasShield: boolean;
  shieldTimer: number; // 0..1 normalized
  boostTimer: number; // 0..1 normalized
  boostCountdown: number; // 0 when inactive, 3 | 2 | 1 during slowed recovery
  sharkProximity: number; // 0 (far/safe) .. 1 (jaws right behind!)
  speedKmh: number;
  muted: boolean;
}

const STORAGE_KEY = 'escale_surf_save_v1';

const DEFAULT_SAVE: SurfSaveStats = {
  highScore: 0,
  bestDistance: 0,
  totalCoins: 0,
  totalOrbs: 0,
  muted: false,
  leaderboard: [],
};

export function loadSurfSave(): SurfSaveStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, leaderboard: [] };
    const parsed = JSON.parse(raw) as Partial<SurfSaveStats>;
    const leaderboard = Array.isArray(parsed.leaderboard)
      ? parsed.leaderboard.filter(
          (e): e is SurfLeaderboardEntry =>
            Boolean(e && typeof e.id === 'string' && typeof e.distance === 'number' && typeof e.score === 'number'),
        )
      : [];
    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore) ? Math.max(0, Math.floor(parsed.highScore)) : 0,
      bestDistance: typeof parsed.bestDistance === 'number' && Number.isFinite(parsed.bestDistance) ? Math.max(0, Math.floor(parsed.bestDistance)) : 0,
      totalCoins: typeof parsed.totalCoins === 'number' && Number.isFinite(parsed.totalCoins) ? Math.max(0, Math.floor(parsed.totalCoins)) : 0,
      totalOrbs: typeof parsed.totalOrbs === 'number' && Number.isFinite(parsed.totalOrbs) ? Math.max(0, Math.floor(parsed.totalOrbs)) : 0,
      muted: Boolean(parsed.muted),
      leaderboard: leaderboard.slice(0, 12),
    };
  } catch {
    return { ...DEFAULT_SAVE, leaderboard: [] };
  }
}

export function persistSurfSave(stats: SurfSaveStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}
