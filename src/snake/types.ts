export type SnakeGameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type SnakeDir = 'up' | 'down' | 'left' | 'right';

export interface GridPoint {
  x: number;
  y: number;
}

export interface SnakeHudSnapshot {
  score: number;
  length: number;
  starsCollected: number;
  level: number;
  combo: number;
  bonusTimeLeft: number; // 0..1 when a golden comet orb is active
}

export interface SnakeLeaderboardEntry {
  id: string;
  score: number;
  length: number;
  stars: number;
  level: number;
  date: string;
}

export interface SnakeSaveStats {
  highScore: number;
  bestLength: number;
  bestLevel: number;
  totalStars: number;
  gamesPlayed: number;
  muted: boolean;
  leaderboard: SnakeLeaderboardEntry[];
}

export const SNAKE_STORAGE_KEY = 'escale_snake_save_v1';

const DEFAULT_SAVE: SnakeSaveStats = {
  highScore: 0,
  bestLength: 0,
  bestLevel: 1,
  totalStars: 0,
  gamesPlayed: 0,
  muted: false,
  leaderboard: [],
};

export function loadSnakeSave(): SnakeSaveStats {
  try {
    const raw = window.localStorage.getItem(SNAKE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SnakeSaveStats>;
    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore) ? Math.max(0, Math.floor(parsed.highScore)) : 0,
      bestLength: typeof parsed.bestLength === 'number' && Number.isFinite(parsed.bestLength) ? Math.max(0, Math.floor(parsed.bestLength)) : 0,
      bestLevel: typeof parsed.bestLevel === 'number' && Number.isFinite(parsed.bestLevel) ? Math.max(1, Math.floor(parsed.bestLevel)) : 1,
      totalStars: typeof parsed.totalStars === 'number' && Number.isFinite(parsed.totalStars) ? Math.max(0, Math.floor(parsed.totalStars)) : 0,
      gamesPlayed: typeof parsed.gamesPlayed === 'number' && Number.isFinite(parsed.gamesPlayed) ? Math.max(0, Math.floor(parsed.gamesPlayed)) : 0,
      muted: Boolean(parsed.muted),
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 12) : [],
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function persistSnakeSave(stats: SnakeSaveStats): void {
  try {
    window.localStorage.setItem(SNAKE_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}
