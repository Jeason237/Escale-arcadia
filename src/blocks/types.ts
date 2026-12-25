export type BlockColorId = 'gold' | 'coral' | 'cyan' | 'emerald' | 'violet' | 'rose';

export interface BlockShape {
  id: string;
  cells: ReadonlyArray<readonly [number, number]>; // [rowOffset, colOffset]
  rows: number;
  cols: number;
  color: BlockColorId;
}

export interface TrayPiece extends BlockShape {
  uid: string;
  used: boolean;
}

export type BlockGrid = (BlockColorId | null)[][];

export type BlocksGameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface BlocksLeaderboardEntry {
  id: string;
  score: number;
  lines: number;
  maxCombo: number;
  date: string;
}

export interface BlocksSaveStats {
  highScore: number;
  bestLines: number;
  totalLines: number;
  gamesPlayed: number;
  muted: boolean;
  leaderboard: BlocksLeaderboardEntry[];
}

export const BOARD_SIZE = 10;

export const BLOCK_COLOR_META: Record<
  BlockColorId,
  { fill: string; light: string; dark: string; glow: string; hex: string }
> = {
  gold: {
    fill: 'linear-gradient(145deg, #FFE082 0%, #F2B84B 52%, #C98218 100%)',
    light: '#FFF3C4',
    dark: '#9A6010',
    glow: 'rgba(242, 184, 75, 0.52)',
    hex: '#F2B84B',
  },
  coral: {
    fill: 'linear-gradient(145deg, #FDBA74 0%, #FB923C 52%, #C2410C 100%)',
    light: '#FFEDD5',
    dark: '#9A3412',
    glow: 'rgba(251, 146, 60, 0.5)',
    hex: '#FB923C',
  },
  cyan: {
    fill: 'linear-gradient(145deg, #BAE6FD 0%, #38BDF8 52%, #0369A1 100%)',
    light: '#E0F2FE',
    dark: '#075985',
    glow: 'rgba(56, 189, 248, 0.54)',
    hex: '#38BDF8',
  },
  emerald: {
    fill: 'linear-gradient(145deg, #A7F3D0 0%, #34D399 52%, #047857 100%)',
    light: '#D1FAE5',
    dark: '#065F46',
    glow: 'rgba(52, 211, 153, 0.5)',
    hex: '#34D399',
  },
  violet: {
    fill: 'linear-gradient(145deg, #DDD6FE 0%, #A78BFA 52%, #6D28D9 100%)',
    light: '#EDE9FE',
    dark: '#5B21B6',
    glow: 'rgba(167, 139, 250, 0.52)',
    hex: '#A78BFA',
  },
  rose: {
    fill: 'linear-gradient(145deg, #FECDD3 0%, #FB7185 52%, #BE123C 100%)',
    light: '#FFE4E6',
    dark: '#9F1239',
    glow: 'rgba(251, 113, 133, 0.5)',
    hex: '#FB7185',
  },
};

const STORAGE_KEY = 'escale_blocks_save_v1';

const DEFAULT_SAVE: BlocksSaveStats = {
  highScore: 0,
  bestLines: 0,
  totalLines: 0,
  gamesPlayed: 0,
  muted: false,
  leaderboard: [],
};

export function loadBlocksSave(): BlocksSaveStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, leaderboard: [] };
    const parsed = JSON.parse(raw) as Partial<BlocksSaveStats>;
    const leaderboard = Array.isArray(parsed.leaderboard)
      ? parsed.leaderboard.filter(
          (e): e is BlocksLeaderboardEntry =>
            Boolean(e && typeof e.id === 'string' && typeof e.score === 'number'),
        )
      : [];
    return {
      highScore:
        typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore)
          ? Math.max(0, Math.floor(parsed.highScore))
          : 0,
      bestLines:
        typeof parsed.bestLines === 'number' && Number.isFinite(parsed.bestLines)
          ? Math.max(0, Math.floor(parsed.bestLines))
          : 0,
      totalLines:
        typeof parsed.totalLines === 'number' && Number.isFinite(parsed.totalLines)
          ? Math.max(0, Math.floor(parsed.totalLines))
          : 0,
      gamesPlayed:
        typeof parsed.gamesPlayed === 'number' && Number.isFinite(parsed.gamesPlayed)
          ? Math.max(0, Math.floor(parsed.gamesPlayed))
          : 0,
      muted: Boolean(parsed.muted),
      leaderboard: leaderboard.slice(0, 12),
    };
  } catch {
    return { ...DEFAULT_SAVE, leaderboard: [] };
  }
}

export function persistBlocksSave(stats: BlocksSaveStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}
