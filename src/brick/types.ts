export type BrickGameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface BrickHudSnapshot {
  score: number;
  wave: number;
  lives: number;
  bricksLeft: number;
  bricksBroken: number;
  wideLeft: number;
  laserLeft: number;
  ballsCount: number;
  combo: number;
}

export interface BrickLeaderboardEntry {
  id: string;
  score: number;
  wave: number;
  bricks: number;
  date: string;
}

export interface BrickSaveStats {
  highScore: number;
  bestWave: number;
  totalBricks: number;
  gamesPlayed: number;
  muted: boolean;
  leaderboard: BrickLeaderboardEntry[];
}

export const BRICK_STORAGE_KEY = 'escale_brick_save_v1';

const DEFAULT_SAVE: BrickSaveStats = {
  highScore: 0,
  bestWave: 1,
  totalBricks: 0,
  gamesPlayed: 0,
  muted: false,
  leaderboard: [],
};

export function loadBrickSave(): BrickSaveStats {
  try {
    const raw = window.localStorage.getItem(BRICK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, leaderboard: [] };
    const parsed = JSON.parse(raw) as Partial<BrickSaveStats>;
    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore) ? Math.max(0, Math.floor(parsed.highScore)) : 0,
      bestWave: typeof parsed.bestWave === 'number' && Number.isFinite(parsed.bestWave) ? Math.max(1, Math.floor(parsed.bestWave)) : 1,
      totalBricks: typeof parsed.totalBricks === 'number' && Number.isFinite(parsed.totalBricks) ? Math.max(0, Math.floor(parsed.totalBricks)) : 0,
      gamesPlayed: typeof parsed.gamesPlayed === 'number' && Number.isFinite(parsed.gamesPlayed) ? Math.max(0, Math.floor(parsed.gamesPlayed)) : 0,
      muted: Boolean(parsed.muted),
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 12) : [],
    };
  } catch {
    return { ...DEFAULT_SAVE, leaderboard: [] };
  }
}

export function persistBrickSave(save: BrickSaveStats): void {
  try {
    window.localStorage.setItem(BRICK_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage errors
  }
}
