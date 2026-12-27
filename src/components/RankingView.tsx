import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, Calendar, Play, Trophy, Zap } from 'lucide-react';
import { CosmosCoin } from './CosmosCoin';
import type { DifficultyMode, SaveStats } from '../game/types';
import {
  getCurrentWeekBounds,
  getCurrentWeekLabel,
  getDaysUntilWeekReset,
  loadXpState,
} from '../game/xpStore';
import {
  getProfileAvatarById,
  loadSelectedAvatarId,
  PROFILE_AVATAR_EVENT,
  type ProfileAvatarId,
} from '../game/profileAvatars';
import { loadBlocksSave } from '../blocks/types';
import { loadBrickSave } from '../brick/types';
import { loadCosmos2048Save } from '../cosmos2048/types';
import { loadFlappySave } from '../flappy/types';
import { loadJumpSave } from '../jump/types';
import { loadSnakeSave } from '../snake/types';
import { loadSurfSave } from '../surf/types';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  fetchGameWeeklyLeaderboard,
  fetchGeneralWeeklyLeaderboard,
  type CloudGameScoreRow,
  type CloudLeaderboardRow,
} from '../lib/supabaseService';
import { getCosmeticSkinById, loadCosmeticSkinsState } from '../skins/skinStore';
import { PlayerProfileModal, type NetworkPlayerSeed } from './PlayerProfileModal';

type RankingTab =
  | 'general'
  | 'phare'
  | 'surf'
  | 'blocks'
  | 'cosmos2048'
  | 'snake'
  | 'brick'
  | 'flappy'
  | 'jump';

// Session memory cache keeps reopening the Ranking tab instant with real cloud data
let cachedGeneral: CloudLeaderboardRow[] | null = null;
let cachedPhare: CloudGameScoreRow[] | null = null;
let cachedSurf: CloudGameScoreRow[] | null = null;
let cachedBlocks: CloudGameScoreRow[] | null = null;
let cachedCosmos2048: CloudGameScoreRow[] | null = null;
let cachedSnake: CloudGameScoreRow[] | null = null;
const cachedExtraGames: Partial<Record<'brick' | 'flappy' | 'jump', CloudGameScoreRow[]>> = {};
const cachedTabFetchedAt: Record<string, number> = {};
const RANKING_CACHE_TTL_MS = 20_000;

interface LocalSimpleEntry {
  id: string;
  score: number;
  statLabel: string;
  extraLabel: string;
  date: string;
}

function SimpleArcadeRankingTable({
  gameName,
  accentClass,
  btnClass,
  rowBgClass,
  statHeader,
  extraHeader,
  cloudRows,
  localRows,
  currentUserId,
  playerName,
  playerAvatarSrc,
  playerAvatarId,
  playerSkinId,
  playerTotalXp,
  playerWeeklyXp,
  onInspectPlayer,
  onPlay,
  formatCloudStat,
  formatCloudExtra,
}: {
  gameName: string;
  accentClass: string;
  btnClass: string;
  rowBgClass: string;
  statHeader: string;
  extraHeader: string;
  cloudRows: CloudGameScoreRow[] | null;
  localRows: LocalSimpleEntry[];
  currentUserId?: string;
  playerName: string;
  playerAvatarSrc: string;
  playerAvatarId: string;
  playerSkinId: string;
  playerTotalXp: number;
  playerWeeklyXp: number;
  onInspectPlayer: (seed: NetworkPlayerSeed) => void;
  onPlay: () => void;
  formatCloudStat: (row: CloudGameScoreRow) => string;
  formatCloudExtra: (row: CloudGameScoreRow) => string;
}) {
  if (isSupabaseConfigured) {
    if (!cloudRows) {
      return (
        <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <tbody>
              <RankingSkeletonRows cols={5} />
            </tbody>
          </table>
        </div>
      );
    }
    if (cloudRows.length === 0) {
      return (
        <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
          <Trophy className={`mx-auto h-7 w-7 ${accentClass}`} aria-hidden="true" />
          <p className="mt-3 text-sm text-[#B6C7D4]">
            Aucune partie enregistrée cette semaine sur {gameName}.
          </p>
          <button
            type="button"
            onClick={onPlay}
            className={`mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl text-sm font-bold transition-colors ${btnClass}`}
          >
            <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
            <span>Jouer</span>
          </button>
        </div>
      );
    }
    return (
      <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
        <div className="max-h-[300px] overflow-y-auto no-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
              <tr>
                <th className="py-3 px-4 font-medium">Rang</th>
                <th className="py-3 px-4 font-medium">Joueur</th>
                <th className="py-3 px-4 font-medium">Score</th>
                <th className="py-3 px-4 font-medium">{statHeader}</th>
                <th className="py-3 px-4 font-medium hidden sm:table-cell">{extraHeader}</th>
                <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
              </tr>
            </thead>
            <tbody>
              {cloudRows.map((entry, idx) => {
                const isMe = Boolean(currentUserId && entry.user_id === currentUserId);
                const av = getProfileAvatarById(entry.player?.avatar_id ?? 'origin');
                const skin = getCosmeticSkinById(entry.player?.selected_skin);
                return (
                  <tr
                    key={entry.id}
                    onClick={() =>
                      onInspectPlayer({
                        userId: entry.user_id,
                        userCode: entry.player?.user_code,
                        displayName: entry.player?.display_name ?? 'Joueur',
                        avatarId: entry.player?.avatar_id ?? 'origin',
                        selectedSkinId: entry.player?.selected_skin,
                        totalXp: entry.player?.total_xp,
                        weeklyXp: entry.player?.weekly_xp,
                        createdAt: entry.player?.created_at,
                        contextLabel: `#${idx + 1} sur ${gameName} · ${formatNum(entry.score)} pts`,
                      })
                    }
                    className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                      isMe || idx === 0 ? rowBgClass : ''
                    }`}
                  >
                    <td className={`py-3 px-4 font-mono-tabular font-bold ${accentClass}`}>
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectPlayer({
                            userId: entry.user_id,
                            userCode: entry.player?.user_code,
                            displayName: entry.player?.display_name ?? 'Joueur',
                            avatarId: entry.player?.avatar_id ?? 'origin',
                            selectedSkinId: entry.player?.selected_skin,
                            totalXp: entry.player?.total_xp,
                            weeklyXp: entry.player?.weekly_xp,
                            createdAt: entry.player?.created_at,
                            contextLabel: `#${idx + 1} sur ${gameName} · ${formatNum(entry.score)} pts`,
                          });
                        }}
                        className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#7DD3FC] transition-colors"
                      >
                        <img
                          src={av.src}
                          alt=""
                          referrerPolicy="no-referrer"
                          className={`h-6 w-6 rounded-md object-cover shrink-0 ${skin.avatarFrameClass}`}
                        />
                        <span className="truncate">
                          {entry.player?.display_name ?? 'Joueur'}
                          {isMe && (
                            <span className={`ml-1 text-xs font-normal ${accentClass}`}>(vous)</span>
                          )}
                        </span>
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                      {formatNum(entry.score)}
                    </td>
                    <td className={`py-3 px-4 font-mono-tabular ${accentClass}`}>
                      {formatCloudStat(entry)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE] hidden sm:table-cell">
                      {formatCloudExtra(entry)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                      {new Date(entry.created_at).toLocaleDateString('fr-FR', {
                        day: '2-digit',
                        month: '2-digit',
                      })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (localRows.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
        <Trophy className={`mx-auto h-7 w-7 ${accentClass}`} aria-hidden="true" />
        <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée sur {gameName}.</p>
        <button
          type="button"
          onClick={onPlay}
          className={`mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl text-sm font-bold transition-colors ${btnClass}`}
        >
          <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
          <span>Jouer</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
      <div className="max-h-[300px] overflow-y-auto no-scrollbar">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
            <tr>
              <th className="py-3 px-4 font-medium">Rang</th>
              <th className="py-3 px-4 font-medium">Joueur</th>
              <th className="py-3 px-4 font-medium">Score</th>
              <th className="py-3 px-4 font-medium">{statHeader}</th>
              <th className="py-3 px-4 font-medium hidden sm:table-cell">{extraHeader}</th>
              <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
            </tr>
          </thead>
          <tbody>
            {localRows.map((entry, idx) => (
              <tr
                key={entry.id}
                onClick={() =>
                  onInspectPlayer({
                    displayName: playerName,
                    avatarId: playerAvatarId,
                    selectedSkinId: playerSkinId,
                    totalXp: playerTotalXp,
                    weeklyXp: playerWeeklyXp,
                    contextLabel: `#${idx + 1} sur ${gameName} · ${formatNum(entry.score)} pts`,
                  })
                }
                className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                  idx === 0 ? rowBgClass : ''
                }`}
              >
                <td className={`py-3 px-4 font-mono-tabular font-bold ${accentClass}`}>#{idx + 1}</td>
                <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectPlayer({
                        displayName: playerName,
                        avatarId: playerAvatarId,
                        selectedSkinId: playerSkinId,
                        totalXp: playerTotalXp,
                        weeklyXp: playerWeeklyXp,
                        contextLabel: `#${idx + 1} sur ${gameName} · ${formatNum(entry.score)} pts`,
                      });
                    }}
                    className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#7DD3FC] transition-colors"
                  >
                    <img
                      src={playerAvatarSrc}
                      alt=""
                      referrerPolicy="no-referrer"
                      className={`h-6 w-6 rounded-md object-cover shrink-0 ${getCosmeticSkinById(playerSkinId).avatarFrameClass}`}
                    />
                    <span className="truncate">{playerName}</span>
                  </button>
                </td>
                <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                  {formatNum(entry.score)}
                </td>
                <td className={`py-3 px-4 font-mono-tabular ${accentClass}`}>{entry.statLabel}</td>
                <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE] hidden sm:table-cell">
                  {entry.extraLabel}
                </td>
                <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                  {entry.date || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RankingSkeletonRows({ cols }: { cols: number }) {
  return (
    <>
      {Array.from({ length: 4 }, (_, idx) => (
        <tr key={idx} className="border-b border-white/6 last:border-b-0">
          {Array.from({ length: cols }, (_, cIdx) => (
            <td key={cIdx} className="py-3.5 px-4">
              <div
                className={`h-3.5 rounded-md bg-white/[0.07] animate-pulse ${
                  cIdx === 0 ? 'w-7' : cIdx === cols - 1 ? 'w-14 ml-auto' : 'w-24'
                }`}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

interface RankingViewProps {
  stats: SaveStats;
  playerName: string;
  onPlayPhare: () => void;
  onPlaySurf: () => void;
  onPlayBlocks: () => void;
  onPlayCosmos2048: () => void;
  onPlaySnake: () => void;
  onPlayBrick: () => void;
  onPlayFlappy: () => void;
  onPlayJump: () => void;
}

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

function difficultyLabel(mode: DifficultyMode): string {
  switch (mode) {
    case 'calme':
      return 'Calme';
    case 'tempete':
      return 'Tempête';
    default:
      return 'Normal';
  }
}

export function RankingView({
  stats,
  playerName,
  onPlayPhare,
  onPlaySurf,
  onPlayBlocks,
  onPlayCosmos2048,
  onPlaySnake,
  onPlayBrick,
  onPlayFlappy,
  onPlayJump,
}: RankingViewProps) {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<RankingTab>('general');
  const [rewardsModalOpen, setRewardsModalOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<NetworkPlayerSeed | null>(null);
  const [avatarId, setAvatarId] = useState<ProfileAvatarId>(() => loadSelectedAvatarId());
  const [cloudGeneral, setCloudGeneral] = useState<CloudLeaderboardRow[] | null>(cachedGeneral);
  const [cloudPhare, setCloudPhare] = useState<CloudGameScoreRow[] | null>(cachedPhare);
  const [cloudSurf, setCloudSurf] = useState<CloudGameScoreRow[] | null>(cachedSurf);
  const [cloudBlocks, setCloudBlocks] = useState<CloudGameScoreRow[] | null>(cachedBlocks);
  const [cloudCosmos2048, setCloudCosmos2048] = useState<CloudGameScoreRow[] | null>(cachedCosmos2048);
  const [cloudSnake, setCloudSnake] = useState<CloudGameScoreRow[] | null>(cachedSnake);
  const [cloudExtra, setCloudExtra] = useState<
    Partial<Record<'brick' | 'flappy' | 'jump', CloudGameScoreRow[]>>
  >(() => ({ ...cachedExtraGames }));

  useEffect(() => {
    const syncAvatar = () => setAvatarId(loadSelectedAvatarId());
    window.addEventListener(PROFILE_AVATAR_EVENT, syncAvatar);
    return () => window.removeEventListener(PROFILE_AVATAR_EVENT, syncAvatar);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const now = Date.now();
    const hasFreshCache =
      now - (cachedTabFetchedAt[activeTab] ?? 0) < RANKING_CACHE_TTL_MS &&
      ((activeTab === 'general' && cachedGeneral !== null) ||
        (activeTab === 'phare' && cachedPhare !== null) ||
        (activeTab === 'surf' && cachedSurf !== null) ||
        (activeTab === 'blocks' && cachedBlocks !== null) ||
        (activeTab === 'cosmos2048' && cachedCosmos2048 !== null) ||
        (activeTab === 'snake' && cachedSnake !== null) ||
        ((activeTab === 'brick' || activeTab === 'flappy' || activeTab === 'jump') &&
          Boolean(cachedExtraGames[activeTab])));
    if (hasFreshCache) return;

    let cancelled = false;
    if (activeTab === 'general') {
      void fetchGeneralWeeklyLeaderboard(50).then((rows) => {
        cachedGeneral = rows;
        cachedTabFetchedAt.general = Date.now();
        if (!cancelled) setCloudGeneral(rows);
      });
    } else if (activeTab === 'phare') {
      void fetchGameWeeklyLeaderboard('phare', 50).then((rows) => {
        cachedPhare = rows;
        cachedTabFetchedAt.phare = Date.now();
        if (!cancelled) setCloudPhare(rows);
      });
    } else if (activeTab === 'surf') {
      void fetchGameWeeklyLeaderboard('surf', 50).then((rows) => {
        cachedSurf = rows;
        cachedTabFetchedAt.surf = Date.now();
        if (!cancelled) setCloudSurf(rows);
      });
    } else if (activeTab === 'blocks') {
      void fetchGameWeeklyLeaderboard('blocks', 50).then((rows) => {
        cachedBlocks = rows;
        cachedTabFetchedAt.blocks = Date.now();
        if (!cancelled) setCloudBlocks(rows);
      });
    } else if (activeTab === 'cosmos2048') {
      void fetchGameWeeklyLeaderboard('cosmos2048', 50).then((rows) => {
        cachedCosmos2048 = rows;
        cachedTabFetchedAt.cosmos2048 = Date.now();
        if (!cancelled) setCloudCosmos2048(rows);
      });
    } else if (activeTab === 'snake') {
      void fetchGameWeeklyLeaderboard('snake', 50).then((rows) => {
        cachedSnake = rows;
        cachedTabFetchedAt.snake = Date.now();
        if (!cancelled) setCloudSnake(rows);
      });
    } else {
      const gameKey = activeTab;
      void fetchGameWeeklyLeaderboard(gameKey, 50).then((rows) => {
        cachedExtraGames[gameKey] = rows;
        cachedTabFetchedAt[gameKey] = Date.now();
        if (!cancelled) setCloudExtra((prev) => ({ ...prev, [gameKey]: rows }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  useEffect(() => {
    if (!rewardsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRewardsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rewardsModalOpen]);

  const localSaves = useMemo(
    () => ({
      xp: loadXpState(),
      surfSave: loadSurfSave(),
      blocksSave: loadBlocksSave(),
      cosmos2048Save: loadCosmos2048Save(),
      snakeSave: loadSnakeSave(),
      brickSave: loadBrickSave(),
      flappySave: loadFlappySave(),
      jumpSave: loadJumpSave(),
    }),
    [activeTab],
  );
  const { xp, surfSave, blocksSave, cosmos2048Save, snakeSave, brickSave, flappySave, jumpSave } = localSaves;
  const localSkins = loadCosmeticSkinsState();
  const effectiveAvatarId = (user && profile?.avatar_id ? profile.avatar_id : avatarId) as ProfileAvatarId;
  const effectiveSkinId = user && profile?.selected_skin ? profile.selected_skin : localSkins.selectedId;
  const playerAvatar = getProfileAvatarById(effectiveAvatarId);
  const playerSkin = getCosmeticSkinById(effectiveSkinId);
  const effectiveTotalXp = profile ? profile.total_xp : xp.totalXp;
  const effectiveWeeklyXp = profile ? profile.weekly_xp : xp.weeklyXp;
  const weekLabel = getCurrentWeekLabel();
  const daysLeft = getDaysUntilWeekReset();
  const weekStartMs = getCurrentWeekBounds().start.getTime();

  const weeklyRuns = useMemo(
    () =>
      [...xp.history]
        .filter((entry) => entry.timestamp >= weekStartMs)
        .sort((a, b) => b.amount - a.amount || b.timestamp - a.timestamp),
    [xp.history, weekStartMs],
  );

  const myCloudGeneralRank =
    isSupabaseConfigured && user && cloudGeneral
      ? cloudGeneral.findIndex((r) => r.id === user.id) + 1
      : 0;
  const myCloudPhareEntry =
    isSupabaseConfigured && user && cloudPhare
      ? (() => {
          const idx = cloudPhare.findIndex((r) => r.user_id === user.id);
          return idx >= 0 ? { rank: idx + 1, row: cloudPhare[idx] } : null;
        })()
      : null;
  const myCloudSurfEntry =
    isSupabaseConfigured && user && cloudSurf
      ? (() => {
          const idx = cloudSurf.findIndex((r) => r.user_id === user.id);
          return idx >= 0 ? { rank: idx + 1, row: cloudSurf[idx] } : null;
        })()
      : null;
  const myCloudBlocksEntry =
    isSupabaseConfigured && user && cloudBlocks
      ? (() => {
          const idx = cloudBlocks.findIndex((r) => r.user_id === user.id);
          return idx >= 0 ? { rank: idx + 1, row: cloudBlocks[idx] } : null;
        })()
      : null;
  const myCloudCosmos2048Entry =
    isSupabaseConfigured && user && cloudCosmos2048
      ? (() => {
          const idx = cloudCosmos2048.findIndex((r) => r.user_id === user.id);
          return idx >= 0 ? { rank: idx + 1, row: cloudCosmos2048[idx] } : null;
        })()
      : null;
  const myCloudSnakeEntry =
    isSupabaseConfigured && user && cloudSnake
      ? (() => {
          const idx = cloudSnake.findIndex((r) => r.user_id === user.id);
          return idx >= 0 ? { rank: idx + 1, row: cloudSnake[idx] } : null;
        })()
      : null;

  const extraHighScores: Record<'brick' | 'flappy' | 'jump', number> = {
    brick: brickSave.highScore,
    flappy: flappySave.highScore,
    jump: jumpSave.highScore,
  };
  const extraHasLocal: Record<'brick' | 'flappy' | 'jump', boolean> = {
    brick: brickSave.leaderboard.length > 0 || brickSave.highScore > 0,
    flappy: flappySave.leaderboard.length > 0 || flappySave.highScore > 0,
    jump: jumpSave.leaderboard.length > 0 || jumpSave.highScore > 0,
  };
  const tabMeta: Record<RankingTab, { title: string; desc: string }> = {
    general: { title: 'semaine', desc: `${weekLabel} · classement hebdomadaire` },
    phare: { title: 'Le Phare', desc: `${weekLabel} · scores sur Le Phare` },
    surf: { title: 'Marée Vive', desc: `${weekLabel} · distances sur Marée Vive` },
    blocks: { title: 'Blocs Cosmos', desc: `${weekLabel} · scores sur Blocs Cosmos` },
    cosmos2048: { title: '2048 Cosmos', desc: `${weekLabel} · scores sur 2048 Cosmos` },
    snake: { title: 'Snake Nebula', desc: `${weekLabel} · scores sur Snake Nebula` },
    brick: { title: 'Casse-Briques', desc: `${weekLabel} · scores sur Casse-Briques Cosmos` },
    flappy: { title: 'Vol Stellaire', desc: `${weekLabel} · portails sur Vol Stellaire` },
    jump: { title: 'Jump Cosmos', desc: `${weekLabel} · scores sur Jump Cosmos` },
  };

  const myCloudExtraEntry =
    isSupabaseConfigured &&
    user &&
    (activeTab === 'brick' || activeTab === 'flappy' || activeTab === 'jump') &&
    cloudExtra[activeTab]
      ? (() => {
          const rows = cloudExtra[activeTab]!;
          const idx = rows.findIndex((r) => r.user_id === user.id);
          return idx >= 0 ? { rank: idx + 1, row: rows[idx] } : null;
        })()
      : null;

  const isExtraTab =
    activeTab === 'brick' || activeTab === 'flappy' || activeTab === 'jump';

  const myRankNumber = isSupabaseConfigured
    ? activeTab === 'general'
      ? myCloudGeneralRank
      : activeTab === 'phare'
        ? myCloudPhareEntry?.rank ?? 0
        : activeTab === 'surf'
          ? myCloudSurfEntry?.rank ?? 0
          : activeTab === 'blocks'
            ? myCloudBlocksEntry?.rank ?? 0
            : activeTab === 'cosmos2048'
              ? myCloudCosmos2048Entry?.rank ?? 0
              : activeTab === 'snake'
                ? myCloudSnakeEntry?.rank ?? 0
                : myCloudExtraEntry?.rank ?? 0
    : activeTab === 'general'
      ? xp.weeklyXp > 0
        ? 1
        : 0
      : activeTab === 'phare'
        ? stats.leaderboard.length > 0 || stats.highScore > 0
          ? 1
          : 0
        : activeTab === 'surf'
          ? surfSave.leaderboard.length > 0 || surfSave.bestDistance > 0
            ? 1
            : 0
          : activeTab === 'blocks'
            ? blocksSave.leaderboard.length > 0 || blocksSave.highScore > 0
              ? 1
              : 0
            : activeTab === 'cosmos2048'
              ? cosmos2048Save.leaderboard.length > 0 || cosmos2048Save.highScore > 0
                ? 1
                : 0
              : activeTab === 'snake'
                ? snakeSave.leaderboard.length > 0 || snakeSave.highScore > 0
                  ? 1
                  : 0
                : extraHasLocal[activeTab]
                  ? 1
                  : 0;

  const pinnedValueLabel = isSupabaseConfigured
    ? activeTab === 'general'
      ? profile
        ? `${formatNum(profile.weekly_xp)} XP`
        : '—'
      : activeTab === 'phare'
        ? cloudPhare
          ? `${formatNum(myCloudPhareEntry?.row.score ?? 0)} pts`
          : '—'
        : activeTab === 'surf'
          ? cloudSurf
            ? `${formatNum(myCloudSurfEntry?.row.distance ?? 0)} m`
            : '—'
          : activeTab === 'blocks'
            ? cloudBlocks
              ? `${formatNum(myCloudBlocksEntry?.row.score ?? 0)} pts`
              : '—'
            : activeTab === 'cosmos2048'
              ? cloudCosmos2048
                ? `${formatNum(myCloudCosmos2048Entry?.row.score ?? 0)} pts`
                : '—'
              : activeTab === 'snake'
                ? cloudSnake
                  ? `${formatNum(myCloudSnakeEntry?.row.score ?? 0)} pts`
                  : '—'
                : isExtraTab && cloudExtra[activeTab]
                  ? `${formatNum(myCloudExtraEntry?.row.score ?? 0)} pts`
                  : '—'
    : activeTab === 'general'
      ? `${formatNum(xp.weeklyXp)} XP`
      : activeTab === 'phare'
        ? `${formatNum(stats.highScore)} pts`
        : activeTab === 'surf'
          ? `${formatNum(surfSave.bestDistance)} m`
          : activeTab === 'blocks'
            ? `${formatNum(blocksSave.highScore)} pts`
            : activeTab === 'cosmos2048'
              ? `${formatNum(cosmos2048Save.highScore)} pts`
              : activeTab === 'snake'
                ? `${formatNum(snakeSave.highScore)} pts`
                : `${formatNum(extraHighScores[activeTab])} pts`;

  return (
    <div className="space-y-6">
      {/* Header + Clean Tabs */}
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#FAF8F4]">
            Classement{' '}
            <span className="font-script font-bold text-[1.15em] text-grad-ocean pr-1">
              {tabMeta[activeTab].title}
            </span>
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#9BB0BE]">{tabMeta[activeTab].desc}</p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'general', label: 'Général' },
              { id: 'phare', label: 'Phare' },
              { id: 'surf', label: 'Surf' },
              { id: 'blocks', label: 'Blocs' },
              { id: 'cosmos2048', label: '2048' },
              { id: 'snake', label: 'Snake' },
              { id: 'brick', label: 'Briques' },
              { id: 'flappy', label: 'Vol' },
              { id: 'jump', label: 'Jump' },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#F2B84B] text-[#0A1826]'
                    : 'text-[#B6C7D4] hover:text-[#FAF8F4]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top 3 Rewards Card right below the game selector bar */}
      <section
        aria-label="Récompenses des 3 meilleurs"
        className="rounded-2xl border border-[#F2B84B]/30 bg-gradient-to-r from-[#F2B84B]/12 via-[#081224]/92 to-[#38BDF8]/10 px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#F2B84B]/16 border border-[#F2B84B]/35 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-[#F2B84B]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-[#FAF8F4]">
              Les 3 meilleurs récompensés
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setRewardsModalOpen(true)}
          className="min-h-[38px] px-3.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors whitespace-nowrap shrink-0"
        >
          En savoir plus
        </button>
      </section>

      {/* PINNED "VOTRE POSITION" CARD — Only shown when connected */}
      {(!isSupabaseConfigured || user) && (
        <button
          type="button"
          onClick={() =>
            setSelectedPlayer({
              userId: user?.id,
              userCode: profile?.user_code,
              displayName: playerName,
              avatarId: effectiveAvatarId,
              selectedSkinId: effectiveSkinId,
              totalXp: effectiveTotalXp,
              weeklyXp: effectiveWeeklyXp,
              createdAt: profile?.created_at,
              contextLabel:
                myRankNumber > 0
                  ? `Votre rang : #${myRankNumber} (${tabMeta[activeTab].title})`
                  : undefined,
            })
          }
          aria-label="Ouvrir votre carte de profil réseau"
          className="w-full text-left rounded-2xl border border-[#F2B84B]/40 bg-gradient-to-r from-[#F2B84B]/14 via-[#0B172B]/90 to-[#38BDF8]/10 px-4 py-3.5 sm:px-5 sm:py-4 shadow-lg shadow-black/25 hover:border-[#F2B84B]/70 transition-colors"
        >
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Award className="w-3.5 h-3.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#FFE082]">
              Votre position
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center justify-center min-w-[36px] px-2.5 py-1 rounded-lg bg-[#F2B84B] text-[#0A1826] font-mono-tabular text-sm font-extrabold shrink-0">
                {myRankNumber > 0 ? `#${myRankNumber}` : '—'}
              </span>
              <img
                src={playerAvatar.src}
                alt=""
                referrerPolicy="no-referrer"
                className={`h-8 w-8 rounded-lg object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
              />
              <span className="font-editorial text-base sm:text-lg font-bold text-[#FAF8F4] truncate">
                {playerName}
              </span>
            </div>

            <div className="inline-flex items-center gap-1 font-mono-tabular text-base sm:text-lg font-extrabold text-[#F2B84B] shrink-0 whitespace-nowrap">
              {activeTab === 'general' && <Zap className="w-4 h-4 shrink-0" aria-hidden="true" />}
              <span>{pinnedValueLabel}</span>
            </div>
          </div>
        </button>
      )}

      {/* TAB 1: GÉNÉRAL SEMAINE (Plateforme) */}
      {activeTab === 'general' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
            <div className="max-h-[300px] overflow-y-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Rang</th>
                    <th className="py-2.5 px-4 font-medium">Joueur</th>
                    <th className="py-2.5 px-4 font-medium hidden sm:table-cell">Jeu</th>
                    <th className="py-2.5 px-4 font-medium text-right">XP</th>
                  </tr>
                </thead>
                <tbody>
                  {isSupabaseConfigured ? (
                    !cloudGeneral ? (
                      <RankingSkeletonRows cols={4} />
                    ) : cloudGeneral.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 px-4 text-center text-xs text-[#9BB0BE]">
                          Aucun score enregistré cette semaine. Soyez le premier !
                        </td>
                      </tr>
                    ) : (
                      cloudGeneral.map((row, idx) => {
                        const isMe = Boolean(user && row.id === user.id);
                        const av = getProfileAvatarById(row.avatar_id);
                        const skin = getCosmeticSkinById(row.selected_skin);
                        const openRowProfile = () =>
                          setSelectedPlayer({
                            userId: row.id,
                            userCode: row.user_code,
                            displayName: row.display_name,
                            avatarId: row.avatar_id,
                            selectedSkinId: row.selected_skin,
                            totalXp: row.total_xp,
                            weeklyXp: row.weekly_xp,
                            createdAt: row.created_at,
                            contextLabel: `#${idx + 1} classement général · ${formatNum(row.weekly_xp)} XP sem.`,
                          });
                        return (
                          <tr
                            key={row.id}
                            onClick={openRowProfile}
                            className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                              isMe ? 'bg-[#F2B84B]/[0.08]' : ''
                            }`}
                          >
                            <td className="py-3 px-4 font-mono-tabular font-bold text-[#FFE082]">
                              #{idx + 1}
                            </td>
                            <td className="py-3 px-4 font-semibold text-[#FAF8F4] max-w-[190px]">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openRowProfile();
                                }}
                                className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#FFE082] transition-colors"
                              >
                                <img
                                  src={av.src}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className={`h-6 w-6 rounded-md object-cover shrink-0 ${skin.avatarFrameClass}`}
                                />
                                <span className="truncate">
                                  {row.display_name}
                                  {isMe && (
                                    <span className="ml-1.5 text-xs font-normal text-[#FFE082]">
                                      (vous)
                                    </span>
                                  )}
                                </span>
                              </button>
                            </td>
                            <td className="py-3 px-4 text-xs text-[#9BB0BE] hidden sm:table-cell font-mono-tabular">
                              {row.user_code}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#FFE082]">
                              {formatNum(row.weekly_xp)} XP
                            </td>
                          </tr>
                        );
                      })
                    )
                  ) : (
                    <>
                      <tr
                        onClick={() =>
                          setSelectedPlayer({
                            displayName: playerName,
                            avatarId: effectiveAvatarId,
                            selectedSkinId: effectiveSkinId,
                            totalXp: effectiveTotalXp,
                            weeklyXp: effectiveWeeklyXp,
                            contextLabel: `#1 classement général · ${formatNum(xp.weeklyXp)} XP sem.`,
                          })
                        }
                        className="border-b border-white/8 bg-[#F2B84B]/[0.07] text-sm cursor-pointer hover:bg-[#F2B84B]/[0.12] transition-colors"
                      >
                        <td className="py-3 px-4 font-mono-tabular font-bold text-[#FFE082]">#1</td>
                        <td className="py-3 px-4 font-semibold text-[#FAF8F4] max-w-[190px]">
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={playerAvatar.src}
                              alt=""
                              referrerPolicy="no-referrer"
                              className={`h-6 w-6 rounded-md object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
                            />
                            <span className="truncate">
                              {playerName}
                              <span className="ml-1.5 text-xs font-normal text-[#FFE082]">(vous)</span>
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#9BB0BE] hidden sm:table-cell">
                          Toute la plateforme
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#FFE082]">
                          {formatNum(xp.weeklyXp)} XP
                        </td>
                      </tr>

                      {weeklyRuns.map((run, idx) => (
                        <tr
                          key={run.id}
                          onClick={() =>
                            setSelectedPlayer({
                              displayName: playerName,
                              avatarId: effectiveAvatarId,
                              selectedSkinId: effectiveSkinId,
                              totalXp: effectiveTotalXp,
                              weeklyXp: effectiveWeeklyXp,
                            })
                          }
                          className="border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors"
                        >
                          <td className="py-3 px-4 font-mono-tabular font-semibold text-[#9BB0BE]">
                            #{idx + 2}
                          </td>
                          <td className="py-3 px-4 text-[#E2E8F0] max-w-[190px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={playerAvatar.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={`h-6 w-6 rounded-md object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
                              />
                              <span className="truncate">{playerName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#8EA5B7] hidden sm:table-cell">
                            {run.game === 'phare'
                              ? 'Le Phare'
                              : run.game === 'surf'
                                ? 'Marée Vive'
                                : run.game === 'blocks'
                                  ? 'Blocs Cosmos'
                                  : run.game === 'cosmos2048'
                                    ? '2048 Cosmos'
                                    : run.game === 'snake'
                                      ? 'Snake Nebula'
                                      : run.game === 'brick'
                                        ? 'Casse-Briques'
                                        : run.game === 'flappy'
                                          ? 'Vol Stellaire'
                                          : 'Jump Cosmos'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#7DD3FC]">
                            +{formatNum(run.amount)} XP
                          </td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LE PHARE (Par jeu) */}
      {activeTab === 'phare' && (
        isSupabaseConfigured ? (
          !cloudPhare ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <tbody>
                  <RankingSkeletonRows cols={5} />
                </tbody>
              </table>
            </div>
          ) : cloudPhare.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
              <Trophy className="mx-auto h-7 w-7 text-[#F2B84B]/70" aria-hidden="true" />
              <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée cette semaine sur Le Phare.</p>
              <button
                type="button"
                onClick={onPlayPhare}
                className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-bold hover:bg-[#F7C766] transition-colors"
              >
                <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                <span>Jouer</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <div className="max-h-[300px] overflow-y-auto no-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Rang</th>
                      <th className="py-3 px-4 font-medium">Joueur</th>
                      <th className="py-3 px-4 font-medium hidden sm:table-cell">Mode</th>
                      <th className="py-3 px-4 font-medium">Nuit</th>
                      <th className="py-3 px-4 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudPhare.map((entry, idx) => {
                      const isMe = Boolean(user && entry.user_id === user.id);
                      const av = getProfileAvatarById(entry.player?.avatar_id ?? 'origin');
                      const skin = getCosmeticSkinById(entry.player?.selected_skin);
                      const openRowProfile = () =>
                        setSelectedPlayer({
                          userId: entry.user_id,
                          userCode: entry.player?.user_code,
                          displayName: entry.player?.display_name ?? 'Joueur',
                          avatarId: entry.player?.avatar_id ?? 'origin',
                          selectedSkinId: entry.player?.selected_skin,
                          totalXp: entry.player?.total_xp,
                          weeklyXp: entry.player?.weekly_xp,
                          createdAt: entry.player?.created_at,
                          contextLabel: `#${idx + 1} sur Le Phare · ${formatNum(entry.score)} pts`,
                        });
                      return (
                        <tr
                          key={entry.id}
                          onClick={openRowProfile}
                          className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                            isMe || idx === 0 ? 'bg-[#F2B84B]/[0.06]' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#F2B84B]">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[180px]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRowProfile();
                              }}
                              className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#FFE082] transition-colors"
                            >
                              <img
                                src={av.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={`h-6 w-6 rounded-md object-cover shrink-0 ${skin.avatarFrameClass}`}
                              />
                              <span className="truncate">
                                {entry.player?.display_name ?? 'Joueur'}
                                {isMe && (
                                  <span className="ml-1 text-xs font-normal text-[#FFE082]">
                                    (vous)
                                  </span>
                                )}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-[#8EA5B7] hidden sm:table-cell">
                            {difficultyLabel(entry.difficulty)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE]">{entry.night}</td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#FAF8F4]">
                            {formatNum(entry.score)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : stats.leaderboard.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
            <Trophy className="mx-auto h-7 w-7 text-[#F2B84B]/70" aria-hidden="true" />
            <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée sur Le Phare.</p>
            <button
              type="button"
              onClick={onPlayPhare}
              className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-bold hover:bg-[#F7C766] transition-colors"
            >
              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
              <span>Jouer</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
            <div className="max-h-[300px] overflow-y-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Rang</th>
                    <th className="py-3 px-4 font-medium">Joueur</th>
                    <th className="py-3 px-4 font-medium hidden sm:table-cell">Mode</th>
                    <th className="py-3 px-4 font-medium">Nuit</th>
                    <th className="py-3 px-4 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.leaderboard.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      onClick={() =>
                        setSelectedPlayer({
                          displayName: entry.name || playerName,
                          avatarId: effectiveAvatarId,
                          selectedSkinId: effectiveSkinId,
                          totalXp: effectiveTotalXp,
                          weeklyXp: effectiveWeeklyXp,
                          contextLabel: `#${idx + 1} sur Le Phare · ${formatNum(entry.score)} pts`,
                        })
                      }
                      className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                        idx === 0 ? 'bg-[#F2B84B]/[0.06]' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#F2B84B]">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[180px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={playerAvatar.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={`h-6 w-6 rounded-md object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
                          />
                          <span className="truncate">{entry.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#8EA5B7] hidden sm:table-cell">
                        {difficultyLabel(entry.difficulty)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE]">{entry.night}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#FAF8F4]">
                        {formatNum(entry.score)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* TAB 3: MARÉE VIVE (Par jeu) */}
      {activeTab === 'surf' && (
        isSupabaseConfigured ? (
          !cloudSurf ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <tbody>
                  <RankingSkeletonRows cols={5} />
                </tbody>
              </table>
            </div>
          ) : cloudSurf.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
              <Trophy className="mx-auto h-7 w-7 text-[#7DD3FC]/70" aria-hidden="true" />
              <p className="mt-3 text-sm text-[#B6C7D4]">Aucune course enregistrée cette semaine sur Marée Vive.</p>
              <button
                type="button"
                onClick={onPlaySurf}
                className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-bold hover:bg-[#7DD3FC] transition-colors"
              >
                <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                <span>Jouer</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <div className="max-h-[300px] overflow-y-auto no-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Rang</th>
                      <th className="py-3 px-4 font-medium">Joueur</th>
                      <th className="py-3 px-4 font-medium">Distance</th>
                      <th className="py-3 px-4 font-medium">Score</th>
                      <th className="py-3 px-4 font-medium hidden sm:table-cell">Pièces</th>
                      <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudSurf.map((entry, idx) => {
                      const isMe = Boolean(user && entry.user_id === user.id);
                      const av = getProfileAvatarById(entry.player?.avatar_id ?? 'origin');
                      const skin = getCosmeticSkinById(entry.player?.selected_skin);
                      const openRowProfile = () =>
                        setSelectedPlayer({
                          userId: entry.user_id,
                          userCode: entry.player?.user_code,
                          displayName: entry.player?.display_name ?? 'Joueur',
                          avatarId: entry.player?.avatar_id ?? 'origin',
                          selectedSkinId: entry.player?.selected_skin,
                          totalXp: entry.player?.total_xp,
                          weeklyXp: entry.player?.weekly_xp,
                          createdAt: entry.player?.created_at,
                          contextLabel: `#${idx + 1} sur Marée Vive · ${formatNum(entry.distance)} m`,
                        });
                      return (
                        <tr
                          key={entry.id}
                          onClick={openRowProfile}
                          className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                            isMe || idx === 0 ? 'bg-[#38BDF8]/[0.06]' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#7DD3FC]">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRowProfile();
                              }}
                              className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#7DD3FC] transition-colors"
                            >
                              <img
                                src={av.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={`h-6 w-6 rounded-md object-cover shrink-0 ${skin.avatarFrameClass}`}
                              />
                              <span className="truncate">
                                {entry.player?.display_name ?? 'Joueur'}
                                {isMe && (
                                  <span className="ml-1 text-xs font-normal text-[#7DD3FC]">
                                    (vous)
                                  </span>
                                )}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                            {formatNum(entry.distance)} m
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#F2B84B]">
                            {formatNum(entry.score)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE] hidden sm:table-cell">
                            {formatNum(entry.coins)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                            {new Date(entry.created_at).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : surfSave.leaderboard.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
            <Trophy className="mx-auto h-7 w-7 text-[#7DD3FC]/70" aria-hidden="true" />
            <p className="mt-3 text-sm text-[#B6C7D4]">Aucune course enregistrée sur Marée Vive.</p>
            <button
              type="button"
              onClick={onPlaySurf}
              className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-bold hover:bg-[#7DD3FC] transition-colors"
            >
              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
              <span>Jouer</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
            <div className="max-h-[300px] overflow-y-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Rang</th>
                    <th className="py-3 px-4 font-medium">Joueur</th>
                    <th className="py-3 px-4 font-medium">Distance</th>
                    <th className="py-3 px-4 font-medium">Score</th>
                    <th className="py-3 px-4 font-medium hidden sm:table-cell">Pièces</th>
                    <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {surfSave.leaderboard.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      onClick={() =>
                        setSelectedPlayer({
                          displayName: playerName,
                          avatarId: effectiveAvatarId,
                          selectedSkinId: effectiveSkinId,
                          totalXp: effectiveTotalXp,
                          weeklyXp: effectiveWeeklyXp,
                          contextLabel: `#${idx + 1} sur Marée Vive · ${formatNum(entry.distance)} m`,
                        })
                      }
                      className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                        idx === 0 ? 'bg-[#38BDF8]/[0.06]' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#7DD3FC]">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={playerAvatar.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={`h-6 w-6 rounded-md object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
                          />
                          <span className="truncate">{playerName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                        {formatNum(entry.distance)} m
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#F2B84B]">
                        {formatNum(entry.score)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE] hidden sm:table-cell">
                        {formatNum(entry.coins)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                        {entry.date || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* TAB 4: BLOCS COSMOS (Par jeu) */}
      {activeTab === 'blocks' && (
        isSupabaseConfigured ? (
          !cloudBlocks ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <tbody>
                  <RankingSkeletonRows cols={5} />
                </tbody>
              </table>
            </div>
          ) : cloudBlocks.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
              <Trophy className="mx-auto h-7 w-7 text-[#A78BFA]/80" aria-hidden="true" />
              <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée cette semaine sur Blocs Cosmos.</p>
              <button
                type="button"
                onClick={onPlayBlocks}
                className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#A78BFA] text-[#090C18] text-sm font-bold hover:bg-[#C4B5FD] transition-colors"
              >
                <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                <span>Jouer</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <div className="max-h-[300px] overflow-y-auto no-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Rang</th>
                      <th className="py-3 px-4 font-medium">Joueur</th>
                      <th className="py-3 px-4 font-medium">Score</th>
                      <th className="py-3 px-4 font-medium">Lignes</th>
                      <th className="py-3 px-4 font-medium hidden sm:table-cell">Max combo</th>
                      <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudBlocks.map((entry, idx) => {
                      const isMe = Boolean(user && entry.user_id === user.id);
                      const av = getProfileAvatarById(entry.player?.avatar_id ?? 'origin');
                      const skin = getCosmeticSkinById(entry.player?.selected_skin);
                      const openRowProfile = () =>
                        setSelectedPlayer({
                          userId: entry.user_id,
                          userCode: entry.player?.user_code,
                          displayName: entry.player?.display_name ?? 'Joueur',
                          avatarId: entry.player?.avatar_id ?? 'origin',
                          selectedSkinId: entry.player?.selected_skin,
                          totalXp: entry.player?.total_xp,
                          weeklyXp: entry.player?.weekly_xp,
                          createdAt: entry.player?.created_at,
                          contextLabel: `#${idx + 1} sur Blocs Cosmos · ${formatNum(entry.score)} pts`,
                        });
                      return (
                        <tr
                          key={entry.id}
                          onClick={openRowProfile}
                          className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                            isMe || idx === 0 ? 'bg-[#A78BFA]/[0.08]' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#C4B5FD]">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRowProfile();
                              }}
                              className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#C4B5FD] transition-colors"
                            >
                              <img
                                src={av.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={`h-6 w-6 rounded-md object-cover shrink-0 ${skin.avatarFrameClass}`}
                              />
                              <span className="truncate">
                                {entry.player?.display_name ?? 'Joueur'}
                                {isMe && (
                                  <span className="ml-1 text-xs font-normal text-[#C4B5FD]">
                                    (vous)
                                  </span>
                                )}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                            {formatNum(entry.score)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#7DD3FC]">
                            {formatNum(entry.distance)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#FDBA74] hidden sm:table-cell">
                            ×{Math.max(1, entry.coins)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                            {new Date(entry.created_at).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : blocksSave.leaderboard.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
            <Trophy className="mx-auto h-7 w-7 text-[#A78BFA]/80" aria-hidden="true" />
            <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée sur Blocs Cosmos.</p>
            <button
              type="button"
              onClick={onPlayBlocks}
              className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#A78BFA] text-[#090C18] text-sm font-bold hover:bg-[#C4B5FD] transition-colors"
            >
              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
              <span>Jouer</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
            <div className="max-h-[300px] overflow-y-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Rang</th>
                    <th className="py-3 px-4 font-medium">Joueur</th>
                    <th className="py-3 px-4 font-medium">Score</th>
                    <th className="py-3 px-4 font-medium">Lignes</th>
                    <th className="py-3 px-4 font-medium hidden sm:table-cell">Max combo</th>
                    <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {blocksSave.leaderboard.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      onClick={() =>
                        setSelectedPlayer({
                          displayName: playerName,
                          avatarId: effectiveAvatarId,
                          selectedSkinId: effectiveSkinId,
                          totalXp: effectiveTotalXp,
                          weeklyXp: effectiveWeeklyXp,
                          contextLabel: `#${idx + 1} sur Blocs Cosmos · ${formatNum(entry.score)} pts`,
                        })
                      }
                      className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                        idx === 0 ? 'bg-[#A78BFA]/[0.08]' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#C4B5FD]">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={playerAvatar.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={`h-6 w-6 rounded-md object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
                          />
                          <span className="truncate">{playerName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                        {formatNum(entry.score)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#7DD3FC]">
                        {formatNum(entry.lines)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#FDBA74] hidden sm:table-cell">
                        ×{Math.max(1, entry.maxCombo)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                        {entry.date || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* TAB 5: 2048 COSMOS (Par jeu) */}
      {activeTab === 'cosmos2048' && (
        isSupabaseConfigured ? (
          !cloudCosmos2048 ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <tbody>
                  <RankingSkeletonRows cols={5} />
                </tbody>
              </table>
            </div>
          ) : cloudCosmos2048.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
              <Trophy className="mx-auto h-7 w-7 text-[#38BDF8]/80" aria-hidden="true" />
              <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée cette semaine sur 2048 Cosmos.</p>
              <button
                type="button"
                onClick={onPlayCosmos2048}
                className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-bold hover:bg-[#7DD3FC] transition-colors"
              >
                <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                <span>Jouer</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <div className="max-h-[300px] overflow-y-auto no-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Rang</th>
                      <th className="py-3 px-4 font-medium">Joueur</th>
                      <th className="py-3 px-4 font-medium">Score</th>
                      <th className="py-3 px-4 font-medium">Tuile max</th>
                      <th className="py-3 px-4 font-medium hidden sm:table-cell">Coups</th>
                      <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudCosmos2048.map((entry, idx) => {
                      const isMe = Boolean(user && entry.user_id === user.id);
                      const av = getProfileAvatarById(entry.player?.avatar_id ?? 'origin');
                      const skin = getCosmeticSkinById(entry.player?.selected_skin);
                      const openRowProfile = () =>
                        setSelectedPlayer({
                          userId: entry.user_id,
                          userCode: entry.player?.user_code,
                          displayName: entry.player?.display_name ?? 'Joueur',
                          avatarId: entry.player?.avatar_id ?? 'origin',
                          selectedSkinId: entry.player?.selected_skin,
                          totalXp: entry.player?.total_xp,
                          weeklyXp: entry.player?.weekly_xp,
                          createdAt: entry.player?.created_at,
                          contextLabel: `#${idx + 1} sur 2048 Cosmos · ${formatNum(entry.score)} pts`,
                        });
                      return (
                        <tr
                          key={entry.id}
                          onClick={openRowProfile}
                          className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                            isMe || idx === 0 ? 'bg-[#38BDF8]/[0.08]' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#7DD3FC]">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRowProfile();
                              }}
                              className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#7DD3FC] transition-colors"
                            >
                              <img
                                src={av.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={`h-6 w-6 rounded-md object-cover shrink-0 ${skin.avatarFrameClass}`}
                              />
                              <span className="truncate">
                                {entry.player?.display_name ?? 'Joueur'}
                                {isMe && (
                                  <span className="ml-1 text-xs font-normal text-[#7DD3FC]">(vous)</span>
                                )}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                            {formatNum(entry.score)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#FDE047]">
                            {formatNum(entry.distance)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE] hidden sm:table-cell">
                            {formatNum(entry.coins)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                            {new Date(entry.created_at).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : cosmos2048Save.leaderboard.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
            <Trophy className="mx-auto h-7 w-7 text-[#38BDF8]/80" aria-hidden="true" />
            <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée sur 2048 Cosmos.</p>
            <button
              type="button"
              onClick={onPlayCosmos2048}
              className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-bold hover:bg-[#7DD3FC] transition-colors"
            >
              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
              <span>Jouer</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
            <div className="max-h-[300px] overflow-y-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Rang</th>
                    <th className="py-3 px-4 font-medium">Joueur</th>
                    <th className="py-3 px-4 font-medium">Score</th>
                    <th className="py-3 px-4 font-medium">Tuile max</th>
                    <th className="py-3 px-4 font-medium hidden sm:table-cell">Coups</th>
                    <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {cosmos2048Save.leaderboard.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      onClick={() =>
                        setSelectedPlayer({
                          displayName: playerName,
                          avatarId: effectiveAvatarId,
                          selectedSkinId: effectiveSkinId,
                          totalXp: effectiveTotalXp,
                          weeklyXp: effectiveWeeklyXp,
                          contextLabel: `#${idx + 1} sur 2048 Cosmos · ${formatNum(entry.score)} pts`,
                        })
                      }
                      className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                        idx === 0 ? 'bg-[#38BDF8]/[0.08]' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#7DD3FC]">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={playerAvatar.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={`h-6 w-6 rounded-md object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
                          />
                          <span className="truncate">{playerName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                        {formatNum(entry.score)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#FDE047]">
                        {formatNum(entry.maxTile)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#CBD6DE] hidden sm:table-cell">
                        {formatNum(entry.moves)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                        {entry.date || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* TAB 6: SNAKE NEBULA (Par jeu) */}
      {activeTab === 'snake' && (
        isSupabaseConfigured ? (
          !cloudSnake ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <tbody>
                  <RankingSkeletonRows cols={5} />
                </tbody>
              </table>
            </div>
          ) : cloudSnake.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
              <Trophy className="mx-auto h-7 w-7 text-[#34D399]/80" aria-hidden="true" />
              <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée cette semaine sur Snake Nebula.</p>
              <button
                type="button"
                onClick={onPlaySnake}
                className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#34D399] text-[#051A13] text-sm font-bold hover:bg-[#6EE7B7] transition-colors"
              >
                <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                <span>Jouer</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
              <div className="max-h-[300px] overflow-y-auto no-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Rang</th>
                      <th className="py-3 px-4 font-medium">Joueur</th>
                      <th className="py-3 px-4 font-medium">Score</th>
                      <th className="py-3 px-4 font-medium">Longueur</th>
                      <th className="py-3 px-4 font-medium hidden sm:table-cell">Niveau</th>
                      <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudSnake.map((entry, idx) => {
                      const isMe = Boolean(user && entry.user_id === user.id);
                      const av = getProfileAvatarById(entry.player?.avatar_id ?? 'origin');
                      const skin = getCosmeticSkinById(entry.player?.selected_skin);
                      const openRowProfile = () =>
                        setSelectedPlayer({
                          userId: entry.user_id,
                          userCode: entry.player?.user_code,
                          displayName: entry.player?.display_name ?? 'Joueur',
                          avatarId: entry.player?.avatar_id ?? 'origin',
                          selectedSkinId: entry.player?.selected_skin,
                          totalXp: entry.player?.total_xp,
                          weeklyXp: entry.player?.weekly_xp,
                          createdAt: entry.player?.created_at,
                          contextLabel: `#${idx + 1} sur Snake Nebula · ${formatNum(entry.score)} pts`,
                        });
                      return (
                        <tr
                          key={entry.id}
                          onClick={openRowProfile}
                          className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                            isMe || idx === 0 ? 'bg-[#34D399]/[0.08]' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#6EE7B7]">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRowProfile();
                              }}
                              className="flex items-center gap-2 min-w-0 w-full text-left hover:text-[#6EE7B7] transition-colors"
                            >
                              <img
                                src={av.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={`h-6 w-6 rounded-md object-cover shrink-0 ${skin.avatarFrameClass}`}
                              />
                              <span className="truncate">
                                {entry.player?.display_name ?? 'Joueur'}
                                {isMe && (
                                  <span className="ml-1 text-xs font-normal text-[#6EE7B7]">(vous)</span>
                                )}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                            {formatNum(entry.score)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#34D399]">
                            {formatNum(entry.distance)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#7DD3FC] hidden sm:table-cell">
                            Niv. {Math.max(1, entry.night)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                            {new Date(entry.created_at).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : snakeSave.leaderboard.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
            <Trophy className="mx-auto h-7 w-7 text-[#34D399]/80" aria-hidden="true" />
            <p className="mt-3 text-sm text-[#B6C7D4]">Aucune partie enregistrée sur Snake Nebula.</p>
            <button
              type="button"
              onClick={onPlaySnake}
              className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#34D399] text-[#051A13] text-sm font-bold hover:bg-[#6EE7B7] transition-colors"
            >
              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
              <span>Jouer</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#081224]/75 overflow-hidden">
            <div className="max-h-[300px] overflow-y-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#081224]/95 backdrop-blur-sm border-b border-white/10 text-xs text-[#8EA5B7]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Rang</th>
                    <th className="py-3 px-4 font-medium">Joueur</th>
                    <th className="py-3 px-4 font-medium">Score</th>
                    <th className="py-3 px-4 font-medium">Longueur</th>
                    <th className="py-3 px-4 font-medium hidden sm:table-cell">Niveau</th>
                    <th className="py-3 px-4 font-medium text-right hidden md:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {snakeSave.leaderboard.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      onClick={() =>
                        setSelectedPlayer({
                          displayName: playerName,
                          avatarId: effectiveAvatarId,
                          selectedSkinId: effectiveSkinId,
                          totalXp: effectiveTotalXp,
                          weeklyXp: effectiveWeeklyXp,
                          contextLabel: `#${idx + 1} sur Snake Nebula · ${formatNum(entry.score)} pts`,
                        })
                      }
                      className={`border-b border-white/6 last:border-b-0 text-sm cursor-pointer hover:bg-white/[0.04] transition-colors ${
                        idx === 0 ? 'bg-[#34D399]/[0.08]' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#6EE7B7]">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={playerAvatar.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={`h-6 w-6 rounded-md object-cover shrink-0 ${playerSkin.avatarFrameClass}`}
                          />
                          <span className="truncate">{playerName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#FAF8F4]">
                        {formatNum(entry.score)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#34D399]">
                        {formatNum(entry.length)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#7DD3FC] hidden sm:table-cell">
                        Niv. {Math.max(1, entry.level)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-[#8EA5B7] hidden md:table-cell">
                        {entry.date || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === 'brick' && (
        <SimpleArcadeRankingTable
          gameName="Casse-Briques Cosmos"
          accentClass="text-[#FDA4AF]"
          btnClass="bg-[#FB7185] text-[#1A050B] hover:bg-[#FDA4AF]"
          rowBgClass="bg-[#FB7185]/[0.08]"
          statHeader="Vague"
          extraHeader="Briques"
          cloudRows={cloudExtra.brick ?? null}
          localRows={brickSave.leaderboard.map((e) => ({
            id: e.id,
            score: e.score,
            statLabel: `Vague ${e.wave}`,
            extraLabel: formatNum(e.bricks),
            date: e.date,
          }))}
          currentUserId={user?.id}
          playerName={playerName}
          playerAvatarSrc={playerAvatar.src}
          playerAvatarId={effectiveAvatarId}
          playerSkinId={effectiveSkinId}
          playerTotalXp={effectiveTotalXp}
          playerWeeklyXp={effectiveWeeklyXp}
          onInspectPlayer={setSelectedPlayer}
          onPlay={onPlayBrick}
          formatCloudStat={(r) => `Vague ${r.night}`}
          formatCloudExtra={(r) => formatNum(r.coins)}
        />
      )}

      {activeTab === 'flappy' && (
        <SimpleArcadeRankingTable
          gameName="Vol Stellaire"
          accentClass="text-[#FDE047]"
          btnClass="bg-[#FACC15] text-[#1F1502] hover:bg-[#FDE047]"
          rowBgClass="bg-[#FACC15]/[0.08]"
          statHeader="Portails"
          extraHeader="Étoiles"
          cloudRows={cloudExtra.flappy ?? null}
          localRows={flappySave.leaderboard.map((e) => ({
            id: e.id,
            score: e.score,
            statLabel: `${e.gates}`,
            extraLabel: `${e.stars}`,
            date: e.date,
          }))}
          currentUserId={user?.id}
          playerName={playerName}
          playerAvatarSrc={playerAvatar.src}
          playerAvatarId={effectiveAvatarId}
          playerSkinId={effectiveSkinId}
          playerTotalXp={effectiveTotalXp}
          playerWeeklyXp={effectiveWeeklyXp}
          onInspectPlayer={setSelectedPlayer}
          onPlay={onPlayFlappy}
          formatCloudStat={(r) => `${r.night}`}
          formatCloudExtra={(r) => `${r.coins}`}
        />
      )}

      {activeTab === 'jump' && (
        <SimpleArcadeRankingTable
          gameName="Jump Cosmos"
          accentClass="text-[#6EE7B7]"
          btnClass="bg-[#34D399] text-[#022C22] hover:bg-[#6EE7B7]"
          rowBgClass="bg-[#34D399]/[0.08]"
          statHeader="Altitude"
          extraHeader="Étoiles"
          cloudRows={cloudExtra.jump ?? null}
          localRows={jumpSave.leaderboard.map((e) => ({
            id: e.id,
            score: e.score,
            statLabel: `${formatNum(e.altitude)} m`,
            extraLabel: `${e.stars}`,
            date: e.date,
          }))}
          currentUserId={user?.id}
          playerName={playerName}
          playerAvatarSrc={playerAvatar.src}
          playerAvatarId={effectiveAvatarId}
          playerSkinId={effectiveSkinId}
          playerTotalXp={effectiveTotalXp}
          playerWeeklyXp={effectiveWeeklyXp}
          onInspectPlayer={setSelectedPlayer}
          onPlay={onPlayJump}
          formatCloudStat={(r) => `${formatNum(r.night)} m`}
          formatCloudExtra={(r) => `${r.coins}`}
        />
      )}

      {/* FAR AT THE BOTTOM OF THE RANKING: Weekly Reset Notice Section */}
      <footer className="mt-10 pt-6 border-t border-white/10">
        <div className="rounded-2xl border border-white/10 bg-[#081224]/65 px-5 py-4 flex items-start gap-3">
          <Calendar className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
          <div className="space-y-1 text-xs">
            <h3 className="font-semibold text-[#FAF8F4]">Remise à zéro hebdomadaire</h3>
            <p className="leading-relaxed text-[#9BB0BE]">
              Le classement est remis à zéro chaque semaine (tous les lundis). Prochaine réinitialisation dans{' '}
              <span className="font-mono-tabular font-semibold text-[#FFE082]">{daysLeft} j</span>.
            </p>
          </div>
        </div>
      </footer>

      {rewardsModalOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ranking-rewards-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040B16]/80 backdrop-blur-sm"
            onClick={() => setRewardsModalOpen(false)}
          >
            <div
              className="w-full max-w-[380px] rounded-2xl border border-[#F2B84B]/35 bg-[#0C1D30] p-5 sm:p-6 shadow-2xl shadow-black/60 space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#F2B84B]/18 border border-[#F2B84B]/40 flex items-center justify-center shrink-0">
                  <Trophy className="w-4.5 h-4.5 text-[#F2B84B]" aria-hidden="true" />
                </div>
                <h3
                  id="ranking-rewards-title"
                  className="font-editorial text-xl font-bold text-[#FAF8F4]"
                >
                  Récompenses Top 3
                </h3>
              </div>

              <p className="text-xs sm:text-sm text-[#CBD6DE] leading-relaxed">
                À la fin de chaque semaine, les 3 premiers joueurs se partagent les récompenses en Cosmos :
              </p>

              <div className="space-y-3">
                <div className="rounded-xl border border-white/12 bg-[#061120]/85 px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#FAF8F4]">Top 3 de chaque jeu</p>
                    <p className="mt-0.5 text-[11px] text-[#9BB0BE]">
                      À partager par jeu (tous les jeux)
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono-tabular text-base font-extrabold text-[#7DD3FC] shrink-0">
                    <CosmosCoin size={16} />
                    <span>4 200</span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#F2B84B]/35 bg-[#F2B84B]/10 px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#FFE082]">Top 3 général</p>
                    <p className="mt-0.5 text-[11px] text-[#E6D5A8]">
                      À partager au classement général
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono-tabular text-base font-extrabold text-[#F2B84B] shrink-0">
                    <CosmosCoin size={16} />
                    <span>6 000</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setRewardsModalOpen(false)}
                className="w-full min-h-[42px] rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors"
              >
                Compris
              </button>
            </div>
          </div>,
          document.body,
        )}
      <PlayerProfileModal
        player={selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
      />
    </div>
  );
}
