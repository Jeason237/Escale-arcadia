import type { DifficultyMode, LeaderboardEntry, LighthouseSkinId, PortBonusId, SaveStats } from './types';

const STORAGE_KEY = 'le_phare_save_v1';

const VALID_SKINS: readonly LighthouseSkinId[] = ['ambre', 'azur', 'corail', 'aurore'];

const DEFAULT_STATS: SaveStats = {
  highScore: 0,
  bestNight: 1,
  totalRescued: 0,
  totalBosses: 0,
  muted: false,
  difficulty: 'normal',
  playerName: 'Joueur',
  leaderboard: [],
  shards: 0,
  unlockedSkins: ['ambre'],
  selectedSkin: 'ambre',
  portBonuses: {
    laserDur: 0,
    hornRate: 0,
    shardBonus: 0,
  },
  convoyHighScore: 0,
  convoyBestDistance: 0,
};

function isDifficulty(val: unknown): val is DifficultyMode {
  return val === 'calme' || val === 'normal' || val === 'tempete';
}

function isValidSkin(val: unknown): val is LighthouseSkinId {
  return typeof val === 'string' && (VALID_SKINS as readonly string[]).includes(val);
}

function sanitizeSkins(raw: unknown): LighthouseSkinId[] {
  const out = new Set<LighthouseSkinId>(['ambre']);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isValidSkin(item)) out.add(item);
    }
  }
  return Array.from(out);
}

function sanitizeBonuses(raw: unknown): Record<PortBonusId, number> {
  const out: Record<PortBonusId, number> = { laserDur: 0, hornRate: 0, shardBonus: 0 };
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    (['laserDur', 'hornRate', 'shardBonus'] as const).forEach((key) => {
      const val = obj[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[key] = Math.max(0, Math.min(3, Math.floor(val)));
      }
    });
  }
  return out;
}

function sanitizeLeaderboard(raw: unknown): LeaderboardEntry[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: LeaderboardEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Partial<LeaderboardEntry>;
    if (typeof entry.score !== 'number' || !Number.isFinite(entry.score) || entry.score <= 0) continue;
    cleaned.push({
      id: typeof entry.id === 'string' ? entry.id.slice(0, 40) : `${Date.now()}-${Math.random()}`,
      name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 18) : 'Joueur',
      score: Math.floor(entry.score),
      night: typeof entry.night === 'number' && Number.isFinite(entry.night) ? Math.max(1, Math.floor(entry.night)) : 1,
      difficulty: isDifficulty(entry.difficulty) ? entry.difficulty : 'normal',
      bossesDefeated: typeof entry.bossesDefeated === 'number' && Number.isFinite(entry.bossesDefeated) ? Math.max(0, Math.floor(entry.bossesDefeated)) : 0,
      rescued: typeof entry.rescued === 'number' && Number.isFinite(entry.rescued) ? Math.max(0, Math.floor(entry.rescued)) : 0,
      date: typeof entry.date === 'string' ? entry.date.slice(0, 24) : '',
    });
  }
  return cleaned.sort((a, b) => b.score - a.score).slice(0, 10);
}

export function loadSaveStats(): SaveStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<SaveStats>;
    return {
      highScore: typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore) ? Math.max(0, Math.floor(parsed.highScore)) : 0,
      bestNight: typeof parsed.bestNight === 'number' && Number.isFinite(parsed.bestNight) ? Math.max(1, Math.floor(parsed.bestNight)) : 1,
      totalRescued: typeof parsed.totalRescued === 'number' && Number.isFinite(parsed.totalRescued) ? Math.max(0, Math.floor(parsed.totalRescued)) : 0,
      totalBosses: typeof parsed.totalBosses === 'number' && Number.isFinite(parsed.totalBosses) ? Math.max(0, Math.floor(parsed.totalBosses)) : 0,
      muted: Boolean(parsed.muted),
      difficulty: isDifficulty(parsed.difficulty) ? parsed.difficulty : 'normal',
      playerName: typeof parsed.playerName === 'string' && parsed.playerName.trim() ? parsed.playerName.trim().slice(0, 18) : 'Joueur',
      leaderboard: sanitizeLeaderboard(parsed.leaderboard),
      shards: typeof parsed.shards === 'number' && Number.isFinite(parsed.shards) ? Math.max(0, Math.floor(parsed.shards)) : 0,
      unlockedSkins: sanitizeSkins(parsed.unlockedSkins),
      selectedSkin: isValidSkin(parsed.selectedSkin) && sanitizeSkins(parsed.unlockedSkins).includes(parsed.selectedSkin) ? parsed.selectedSkin : 'ambre',
      portBonuses: sanitizeBonuses(parsed.portBonuses),
      convoyHighScore: typeof parsed.convoyHighScore === 'number' && Number.isFinite(parsed.convoyHighScore) ? Math.max(0, Math.floor(parsed.convoyHighScore)) : 0,
      convoyBestDistance: typeof parsed.convoyBestDistance === 'number' && Number.isFinite(parsed.convoyBestDistance) ? Math.max(0, Math.floor(parsed.convoyBestDistance)) : 0,
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function persistSaveStats(stats: SaveStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota or private browsing errors silently
  }
}

export function addLeaderboardEntry(
  stats: SaveStats,
  entry: Omit<LeaderboardEntry, 'id' | 'date'>,
): SaveStats {
  if (entry.score <= 0) return stats;
  const cleanName = entry.name.trim().slice(0, 18) || 'Joueur';
  const nextEntry: LeaderboardEntry = {
    ...entry,
    id: `${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    name: cleanName,
    date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
  };
  const nextList = [...stats.leaderboard, nextEntry]
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  const updated: SaveStats = {
    ...stats,
    playerName: cleanName,
    leaderboard: nextList,
  };
  persistSaveStats(updated);
  return updated;
}
