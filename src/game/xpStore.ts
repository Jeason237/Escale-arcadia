export type XpGameSource =
  | 'phare'
  | 'surf'
  | 'blocks'
  | 'cosmos2048'
  | 'snake'
  | 'brick'
  | 'flappy'
  | 'jump';

export interface XpAwardEntry {
  id: string;
  game: XpGameSource;
  amount: number;
  timestamp: number;
}

export interface XpState {
  weekKey: string;
  weeklyXp: number;
  weeklyByGame: Record<XpGameSource, number>;
  gamesPlayedThisWeek: number;
  monthKey: string;
  monthlyXp: number;
  monthlyByGame: Record<XpGameSource, number>;
  gamesPlayedThisMonth: number;
  totalXp: number;
  totalByGame: Record<XpGameSource, number>;
  gamesPlayedTotal: number;
  history: XpAwardEntry[];
}

const XP_STORAGE_KEY = 'escale_xp_v1';

/** Compute ISO week key (Monday–Sunday) e.g. "2026-W52" */
export function getIsoWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** Compute local calendar month key e.g. "2026-12" */
export function getMonthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function getCurrentWeekBounds(date: Date = new Date()): { start: Date; end: Date; weekNo: number } {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNum = local.getDay() || 7; // Mon=1 .. Sun=7
  const start = new Date(local);
  start.setDate(local.getDate() - (dayNum - 1));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const key = getIsoWeekKey(date);
  const weekNo = parseInt(key.split('-W')[1] || '1', 10);
  return { start, end, weekNo };
}

export function getCurrentWeekLabel(date: Date = new Date()): string {
  const { start, end, weekNo } = getCurrentWeekBounds(date);
  const fmt = (d: Date) =>
    d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `Semaine ${weekNo} · ${fmt(start)} – ${fmt(end)}`;
}

export function getDaysUntilWeekReset(date: Date = new Date()): number {
  const dayNum = date.getDay() || 7; // Mon=1 .. Sun=7
  return Math.max(1, 8 - dayNum);
}

export function getPlayerLevelInfo(totalXp: number): {
  level: number;
  currentXpInLevel: number;
  xpForNextLevel: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let remaining = safeXp;
  let needed = 200;

  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = needed * 2;
  }

  return {
    level,
    currentXpInLevel: remaining,
    xpForNextLevel: needed,
    progressPct: Math.min(100, Math.round((remaining / needed) * 100)),
  };
}

function safeInt(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
}

function createEmptyGameXp(): Record<XpGameSource, number> {
  return {
    phare: 0,
    surf: 0,
    blocks: 0,
    cosmos2048: 0,
    snake: 0,
    brick: 0,
    flappy: 0,
    jump: 0,
  };
}

function normalizeGameXp(raw?: Partial<Record<XpGameSource, number>>): Record<XpGameSource, number> {
  return {
    phare: safeInt(raw?.phare),
    surf: safeInt(raw?.surf),
    blocks: safeInt(raw?.blocks),
    cosmos2048: safeInt(raw?.cosmos2048),
    snake: safeInt(raw?.snake),
    brick: safeInt(raw?.brick),
    flappy: safeInt(raw?.flappy),
    jump: safeInt(raw?.jump),
  };
}

function createFreshState(weekKey: string, monthKey: string, totalXp = 0): XpState {
  return {
    weekKey,
    weeklyXp: 0,
    weeklyByGame: createEmptyGameXp(),
    gamesPlayedThisWeek: 0,
    monthKey,
    monthlyXp: 0,
    monthlyByGame: createEmptyGameXp(),
    gamesPlayedThisMonth: 0,
    totalXp,
    totalByGame: createEmptyGameXp(),
    gamesPlayedTotal: 0,
    history: [],
  };
}

export function loadXpState(): XpState {
  const currentWeek = getIsoWeekKey();
  const currentMonth = getMonthKey();
  try {
    const raw = window.localStorage.getItem(XP_STORAGE_KEY);
    if (!raw) return createFreshState(currentWeek, currentMonth);
    const parsed = JSON.parse(raw) as Partial<XpState>;
    const totalXp = safeInt(parsed.totalXp);
    const history = Array.isArray(parsed.history) ? parsed.history.slice(0, 50) : [];

    const sameWeek = parsed.weekKey === currentWeek;
    const sameMonth = parsed.monthKey ? parsed.monthKey === currentMonth : true;

    const weeklyXp = sameWeek ? safeInt(parsed.weeklyXp) : 0;
    const weeklyByGame = sameWeek ? normalizeGameXp(parsed.weeklyByGame) : createEmptyGameXp();
    const gamesPlayedThisWeek = sameWeek ? safeInt(parsed.gamesPlayedThisWeek) : 0;

    // Seed monthly counters gracefully from weekly counters if upgrading from older save schema
    const monthlyXp = sameMonth
      ? parsed.monthKey
        ? safeInt(parsed.monthlyXp)
        : Math.max(weeklyXp, totalXp)
      : 0;
    const monthlyByGame = sameMonth
      ? parsed.monthKey
        ? normalizeGameXp(parsed.monthlyByGame)
        : { ...weeklyByGame }
      : createEmptyGameXp();
    const gamesPlayedThisMonth = sameMonth
      ? parsed.monthKey
        ? safeInt(parsed.gamesPlayedThisMonth)
        : gamesPlayedThisWeek
      : 0;

    const totalByGame = parsed.totalByGame
      ? normalizeGameXp(parsed.totalByGame)
      : {
          phare: Math.max(monthlyByGame.phare, weeklyByGame.phare),
          surf: Math.max(monthlyByGame.surf, weeklyByGame.surf),
          blocks: Math.max(monthlyByGame.blocks, weeklyByGame.blocks),
          cosmos2048: Math.max(monthlyByGame.cosmos2048, weeklyByGame.cosmos2048),
          snake: Math.max(monthlyByGame.snake, weeklyByGame.snake),
          brick: Math.max(monthlyByGame.brick, weeklyByGame.brick),
          flappy: Math.max(monthlyByGame.flappy, weeklyByGame.flappy),
          jump: Math.max(monthlyByGame.jump, weeklyByGame.jump),
        };
    const gamesPlayedTotal = parsed.gamesPlayedTotal
      ? safeInt(parsed.gamesPlayedTotal)
      : Math.max(gamesPlayedThisMonth, gamesPlayedThisWeek, history.length);

    const state: XpState = {
      weekKey: currentWeek,
      weeklyXp,
      weeklyByGame,
      gamesPlayedThisWeek,
      monthKey: currentMonth,
      monthlyXp,
      monthlyByGame,
      gamesPlayedThisMonth,
      totalXp,
      totalByGame,
      gamesPlayedTotal,
      history,
    };

    if (!sameWeek || !sameMonth || !parsed.monthKey) {
      persistXpState(state);
    }
    return state;
  } catch {
    return createFreshState(currentWeek, currentMonth);
  }
}

export function persistXpState(state: XpState): void {
  try {
    window.localStorage.setItem(XP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function awardXp(game: XpGameSource, rawAmount: number): XpState {
  const amount = Math.max(0, Math.floor(rawAmount));
  const current = loadXpState();
  if (amount <= 0) return current;

  const entry: XpAwardEntry = {
    id: `xp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    game,
    amount,
    timestamp: Date.now(),
  };

  const next: XpState = {
    ...current,
    weeklyXp: current.weeklyXp + amount,
    weeklyByGame: {
      ...current.weeklyByGame,
      [game]: current.weeklyByGame[game] + amount,
    },
    gamesPlayedThisWeek: current.gamesPlayedThisWeek + 1,
    monthlyXp: current.monthlyXp + amount,
    monthlyByGame: {
      ...current.monthlyByGame,
      [game]: current.monthlyByGame[game] + amount,
    },
    gamesPlayedThisMonth: current.gamesPlayedThisMonth + 1,
    totalXp: current.totalXp + amount,
    totalByGame: {
      ...current.totalByGame,
      [game]: current.totalByGame[game] + amount,
    },
    gamesPlayedTotal: current.gamesPlayedTotal + 1,
    history: [entry, ...current.history].slice(0, 50),
  };

  persistXpState(next);
  return next;
}
