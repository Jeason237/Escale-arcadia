export type FlappyGameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface FlappyHudSnapshot {
  score: number;
  gates: number;
  stars: number;
  level: number;
}

export interface FlappyLeaderboardEntry {
  id: string;
  score: number;
  gates: number;
  stars: number;
  date: string;
}

export interface FlappySaveStats {
  highScore: number;
  bestGates: number;
  totalGates: number;
  gamesPlayed: number;
  muted: boolean;
  leaderboard: FlappyLeaderboardEntry[];
}

export const FLAPPY_STORAGE_KEY = 'escale_flappy_save_v1';

const DEFAULT_SAVE: FlappySaveStats = {
  highScore: 0,
  bestGates: 0,
  totalGates: 0,
  gamesPlayed: 0,
  muted: false,
  leaderboard: [],
};

export function loadFlappySave(): FlappySaveStats {
  try {
    const raw = window.localStorage.getItem(FLAPPY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, leaderboard: [] };
    const parsed = JSON.parse(raw) as Partial<FlappySaveStats>;
    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore) ? Math.max(0, Math.floor(parsed.highScore)) : 0,
      bestGates: typeof parsed.bestGates === 'number' && Number.isFinite(parsed.bestGates) ? Math.max(0, Math.floor(parsed.bestGates)) : 0,
      totalGates: typeof parsed.totalGates === 'number' && Number.isFinite(parsed.totalGates) ? Math.max(0, Math.floor(parsed.totalGates)) : 0,
      gamesPlayed: typeof parsed.gamesPlayed === 'number' && Number.isFinite(parsed.gamesPlayed) ? Math.max(0, Math.floor(parsed.gamesPlayed)) : 0,
      muted: Boolean(parsed.muted),
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 12) : [],
    };
  } catch {
    return { ...DEFAULT_SAVE, leaderboard: [] };
  }
}

export function persistFlappySave(save: FlappySaveStats): void {
  try {
    window.localStorage.setItem(FLAPPY_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage errors
  }
}
