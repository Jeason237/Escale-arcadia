export type JumpGameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface JumpHudSnapshot {
  score: number;
  altitude: number;
  stars: number;
}

export interface JumpLeaderboardEntry {
  id: string;
  score: number;
  altitude: number;
  stars: number;
  date: string;
}

export interface JumpSaveStats {
  highScore: number;
  bestAltitude: number;
  totalStars: number;
  gamesPlayed: number;
  muted: boolean;
  leaderboard: JumpLeaderboardEntry[];
}

export const JUMP_STORAGE_KEY = 'escale_jump_save_v1';

const DEFAULT_SAVE: JumpSaveStats = {
  highScore: 0,
  bestAltitude: 0,
  totalStars: 0,
  gamesPlayed: 0,
  muted: false,
  leaderboard: [],
};

export function loadJumpSave(): JumpSaveStats {
  try {
    const raw = window.localStorage.getItem(JUMP_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, leaderboard: [] };
    const parsed = JSON.parse(raw) as Partial<JumpSaveStats>;
    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore) ? Math.max(0, Math.floor(parsed.highScore)) : 0,
      bestAltitude: typeof parsed.bestAltitude === 'number' && Number.isFinite(parsed.bestAltitude) ? Math.max(0, Math.floor(parsed.bestAltitude)) : 0,
      totalStars: typeof parsed.totalStars === 'number' && Number.isFinite(parsed.totalStars) ? Math.max(0, Math.floor(parsed.totalStars)) : 0,
      gamesPlayed: typeof parsed.gamesPlayed === 'number' && Number.isFinite(parsed.gamesPlayed) ? Math.max(0, Math.floor(parsed.gamesPlayed)) : 0,
      muted: Boolean(parsed.muted),
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 12) : [],
    };
  } catch {
    return { ...DEFAULT_SAVE, leaderboard: [] };
  }
}

export function persistJumpSave(save: JumpSaveStats): void {
  try {
    window.localStorage.setItem(JUMP_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore
  }
}
