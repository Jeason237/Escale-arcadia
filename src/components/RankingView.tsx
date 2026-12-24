import { useEffect, useState } from 'react';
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
import { loadSurfSave } from '../surf/types';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  fetchGameWeeklyLeaderboard,
  fetchGeneralWeeklyLeaderboard,
  type CloudGameScoreRow,
  type CloudLeaderboardRow,
} from '../lib/supabaseService';

type RankingTab = 'general' | 'phare' | 'surf';

interface RankingViewProps {
  stats: SaveStats;
  playerName: string;
  onPlayPhare: () => void;
  onPlaySurf: () => void;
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

export function RankingView({ stats, playerName, onPlayPhare, onPlaySurf }: RankingViewProps) {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<RankingTab>('general');
  const [rewardsModalOpen, setRewardsModalOpen] = useState(false);
  const [avatarId, setAvatarId] = useState<ProfileAvatarId>(() => loadSelectedAvatarId());
  const [cloudGeneral, setCloudGeneral] = useState<CloudLeaderboardRow[] | null>(null);
  const [cloudPhare, setCloudPhare] = useState<CloudGameScoreRow[] | null>(null);
  const [cloudSurf, setCloudSurf] = useState<CloudGameScoreRow[] | null>(null);

  useEffect(() => {
    const syncAvatar = () => setAvatarId(loadSelectedAvatarId());
    window.addEventListener(PROFILE_AVATAR_EVENT, syncAvatar);
    return () => window.removeEventListener(PROFILE_AVATAR_EVENT, syncAvatar);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    if (activeTab === 'general') {
      void fetchGeneralWeeklyLeaderboard(50).then((rows) => {
        if (!cancelled) setCloudGeneral(rows);
      });
    } else if (activeTab === 'phare') {
      void fetchGameWeeklyLeaderboard('phare', 50).then((rows) => {
        if (!cancelled) setCloudPhare(rows);
      });
    } else {
      void fetchGameWeeklyLeaderboard('surf', 50).then((rows) => {
        if (!cancelled) setCloudSurf(rows);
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

  const xp = loadXpState();
  const surfSave = loadSurfSave();
  const playerAvatar = getProfileAvatarById(avatarId);
  const weekLabel = getCurrentWeekLabel();
  const daysLeft = getDaysUntilWeekReset();
  const weekStartMs = getCurrentWeekBounds().start.getTime();

  const weeklyRuns = [...xp.history]
    .filter((entry) => entry.timestamp >= weekStartMs)
    .sort((a, b) => b.amount - a.amount || b.timestamp - a.timestamp);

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

  const myRankNumber = isSupabaseConfigured
    ? activeTab === 'general'
      ? myCloudGeneralRank
      : activeTab === 'phare'
        ? myCloudPhareEntry?.rank ?? 0
        : myCloudSurfEntry?.rank ?? 0
    : activeTab === 'general'
      ? xp.weeklyXp > 0
        ? 1
        : 0
      : activeTab === 'phare'
        ? stats.leaderboard.length > 0 || stats.highScore > 0
          ? 1
          : 0
        : surfSave.leaderboard.length > 0 || surfSave.bestDistance > 0
          ? 1
          : 0;

  const pinnedValueLabel =
    activeTab === 'general'
      ? `${formatNum(isSupabaseConfigured && profile ? profile.weekly_xp : xp.weeklyXp)} XP`
      : activeTab === 'phare'
        ? `${formatNum(myCloudPhareEntry ? myCloudPhareEntry.row.score : stats.highScore)} pts`
        : `${formatNum(myCloudSurfEntry ? myCloudSurfEntry.row.distance : surfSave.bestDistance)} m`;

  return (
    <div className="space-y-6">
      {/* Header + 3 Clean Tabs (Général / Le Phare / Marée Vive) */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#FAF8F4]">
            Classement{' '}
            <span className="font-script font-bold text-[1.15em] text-grad-ocean pr-1">
              {activeTab === 'general'
                ? 'semaine'
                : activeTab === 'phare'
                  ? 'Le Phare'
                  : 'Marée Vive'}
            </span>
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#9BB0BE]">
            {activeTab === 'general'
              ? `${weekLabel} · classement hebdomadaire`
              : activeTab === 'phare'
                ? `${weekLabel} · scores sur Le Phare`
                : `${weekLabel} · distances sur Marée Vive`}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10 self-start">
          {(
            [
              { id: 'general', label: 'Général' },
              { id: 'phare', label: 'Le Phare' },
              { id: 'surf', label: 'Marée Vive' },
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

      {/* PINNED "VOTRE POSITION" CARD — Line 1: Votre position · Line 2: #rang + nom + meilleur score */}
      <section
        aria-label="Votre position cette semaine"
        className="rounded-2xl border border-[#F2B84B]/40 bg-gradient-to-r from-[#F2B84B]/14 via-[#0B172B]/90 to-[#38BDF8]/10 px-4 py-3.5 sm:px-5 sm:py-4 shadow-lg shadow-black/25"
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
              className="h-8 w-8 rounded-lg object-cover border border-[#F2B84B]/50 shrink-0"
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
      </section>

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
                  {isSupabaseConfigured && cloudGeneral ? (
                    cloudGeneral.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 px-4 text-center text-xs text-[#9BB0BE]">
                          Aucun score enregistré cette semaine. Soyez le premier !
                        </td>
                      </tr>
                    ) : (
                      cloudGeneral.map((row, idx) => {
                        const isMe = Boolean(user && row.id === user.id);
                        const av = getProfileAvatarById(row.avatar_id);
                        return (
                          <tr
                            key={row.id}
                            className={`border-b border-white/6 last:border-b-0 text-sm ${
                              isMe ? 'bg-[#F2B84B]/[0.08]' : ''
                            }`}
                          >
                            <td className="py-3 px-4 font-mono-tabular font-bold text-[#FFE082]">
                              #{idx + 1}
                            </td>
                            <td className="py-3 px-4 font-semibold text-[#FAF8F4] max-w-[190px]">
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={av.src}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="h-6 w-6 rounded-md object-cover border border-white/15 shrink-0"
                                />
                                <span className="truncate">
                                  {row.display_name}
                                  {isMe && (
                                    <span className="ml-1.5 text-xs font-normal text-[#FFE082]">
                                      (vous)
                                    </span>
                                  )}
                                </span>
                              </div>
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
                      <tr className="border-b border-white/8 bg-[#F2B84B]/[0.07] text-sm">
                        <td className="py-3 px-4 font-mono-tabular font-bold text-[#FFE082]">#1</td>
                        <td className="py-3 px-4 font-semibold text-[#FAF8F4] max-w-[190px]">
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={playerAvatar.src}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-6 w-6 rounded-md object-cover border border-[#F2B84B]/50 shrink-0"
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
                        <tr key={run.id} className="border-b border-white/6 last:border-b-0 text-sm">
                          <td className="py-3 px-4 font-mono-tabular font-semibold text-[#9BB0BE]">
                            #{idx + 2}
                          </td>
                          <td className="py-3 px-4 text-[#E2E8F0] max-w-[190px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={playerAvatar.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 rounded-md object-cover border border-white/15 shrink-0"
                              />
                              <span className="truncate">{playerName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#8EA5B7] hidden sm:table-cell">
                            {run.game === 'phare' ? 'Le Phare' : 'Marée Vive'}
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
        isSupabaseConfigured && cloudPhare ? (
          cloudPhare.length === 0 ? (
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
                      const av = getProfileAvatarById(entry.player?.avatar_id ?? 'astronaut');
                      return (
                        <tr
                          key={entry.id}
                          className={`border-b border-white/6 last:border-b-0 text-sm ${
                            isMe || idx === 0 ? 'bg-[#F2B84B]/[0.06]' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#F2B84B]">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[180px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={av.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 rounded-md object-cover border border-white/15 shrink-0"
                              />
                              <span className="truncate">
                                {entry.player?.display_name ?? 'Joueur'}
                                {isMe && (
                                  <span className="ml-1 text-xs font-normal text-[#FFE082]">
                                    (vous)
                                  </span>
                                )}
                              </span>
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
                      className={`border-b border-white/6 last:border-b-0 text-sm ${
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
                            className="h-6 w-6 rounded-md object-cover border border-white/15 shrink-0"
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
        isSupabaseConfigured && cloudSurf ? (
          cloudSurf.length === 0 ? (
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
                      const av = getProfileAvatarById(entry.player?.avatar_id ?? 'astronaut');
                      return (
                        <tr
                          key={entry.id}
                          className={`border-b border-white/6 last:border-b-0 text-sm ${
                            isMe || idx === 0 ? 'bg-[#38BDF8]/[0.06]' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#7DD3FC]">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#FAF8F4] max-w-[160px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={av.src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 rounded-md object-cover border border-white/15 shrink-0"
                              />
                              <span className="truncate">
                                {entry.player?.display_name ?? 'Joueur'}
                                {isMe && (
                                  <span className="ml-1 text-xs font-normal text-[#7DD3FC]">
                                    (vous)
                                  </span>
                                )}
                              </span>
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
                      className={`border-b border-white/6 last:border-b-0 text-sm ${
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
                            className="h-6 w-6 rounded-md object-cover border border-white/15 shrink-0"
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
                    <span>2 100</span>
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
                    <span>3 000</span>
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
    </div>
  );
}
