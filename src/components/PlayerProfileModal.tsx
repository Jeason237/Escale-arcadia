import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, Calendar, Check, Copy, Lock, Sparkles, X, Zap } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getProfileAvatarById } from '../game/profileAvatars';
import { getPlayerLevelInfo } from '../game/xpStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { fetchPublicPlayerProfile } from '../lib/supabaseService';
import { getCosmeticSkinById, SKIN_RARITY_META } from '../skins/skinStore';

export interface NetworkPlayerSeed {
  userId?: string;
  userCode?: string;
  displayName: string;
  avatarId?: string;
  selectedSkinId?: string;
  totalXp?: number;
  weeklyXp?: number;
  createdAt?: string;
  contextLabel?: string;
}

interface PlayerProfileModalProps {
  player: NetworkPlayerSeed | null;
  onClose: () => void;
}

const UPCOMING_BADGE_SLOTS = [
  { id: 'explorateur', label: 'Explorateur', hint: 'À venir' },
  { id: 'champion', label: 'Top 3 Hebdo', hint: 'À venir' },
  { id: 'social', label: 'Ambassadeur', hint: 'À venir' },
] as const;

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

function formatJoinDate(iso?: string): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return null;
  }
}

export function PlayerProfileModal({ player, onClose }: PlayerProfileModalProps) {
  const { user, profile } = useAuth();
  const [hydrated, setHydrated] = useState<{
    id?: string;
    userCode?: string;
    displayName?: string;
    avatarId?: string;
    selectedSkinId?: string;
    totalXp?: number;
    weeklyXp?: number;
    createdAt?: string;
  } | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  const isOwnUser = Boolean(
    player &&
      ((user?.id && player.userId && user.id === player.userId) ||
        (profile?.user_code && player.userCode && profile.user_code === player.userCode)),
  );

  useEffect(() => {
    if (!player) {
      setHydrated(null);
      setLoadingCloud(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    let cancelled = false;
    if (isSupabaseConfigured && (player.userId || player.userCode) && !isOwnUser) {
      setLoadingCloud(true);
      void fetchPublicPlayerProfile({
        userId: player.userId,
        userCode: player.userCode,
      }).then((pub) => {
        if (cancelled) return;
        setLoadingCloud(false);
        if (pub) {
          setHydrated({
            id: pub.id,
            userCode: pub.user_code,
            displayName: pub.display_name,
            avatarId: pub.avatar_id,
            selectedSkinId: pub.selected_skin,
            totalXp: pub.total_xp,
            weeklyXp: pub.weekly_xp,
            createdAt: pub.created_at,
          });
        }
      });
    } else {
      setHydrated(null);
      setLoadingCloud(false);
    }

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [player, isOwnUser, onClose]);

  if (!player) return null;

  const displayName =
    (isOwnUser && profile?.display_name) || hydrated?.displayName || player.displayName || 'Joueur';
  const resolvedCode =
    (isOwnUser && profile?.user_code) || hydrated?.userCode || player.userCode || '';
  const resolvedAvatarId =
    (isOwnUser && profile?.avatar_id) || hydrated?.avatarId || player.avatarId || 'origin';
  const resolvedSkinId =
    (isOwnUser && profile?.selected_skin) ||
    hydrated?.selectedSkinId ||
    player.selectedSkinId ||
    'classique';
  const resolvedTotalXp =
    typeof (isOwnUser ? profile?.total_xp : hydrated?.totalXp) === 'number'
      ? ((isOwnUser ? profile?.total_xp : hydrated?.totalXp) ?? 0)
      : (player.totalXp ?? 0);
  const resolvedWeeklyXp =
    typeof (isOwnUser ? profile?.weekly_xp : hydrated?.weeklyXp) === 'number'
      ? ((isOwnUser ? profile?.weekly_xp : hydrated?.weeklyXp) ?? 0)
      : (player.weeklyXp ?? 0);
  const resolvedCreatedAt =
    (isOwnUser && profile?.created_at) || hydrated?.createdAt || player.createdAt;

  const avatar = getProfileAvatarById(resolvedAvatarId);
  const skin = getCosmeticSkinById(resolvedSkinId);
  const skinRarity = SKIN_RARITY_META[skin.rarity];
  const levelInfo = getPlayerLevelInfo(resolvedTotalXp);
  const joinLabel = formatJoinDate(resolvedCreatedAt);

  const handleCopyCode = async () => {
    if (!resolvedCode) return;
    try {
      await navigator.clipboard.writeText(resolvedCode);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="network-player-name"
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[#030914]/82 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[400px] rounded-2xl border border-white/15 bg-gradient-to-b from-[#0E2038] via-[#091529] to-[#060E1B] p-5 sm:p-6 shadow-2xl shadow-black/75 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Red close button at top right */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le profil"
          className="absolute top-3.5 right-3.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#DC2626] text-white shadow-md shadow-black/40 hover:bg-[#EF4444] active:scale-95 transition-all"
        >
          <X className="w-4 h-4 stroke-[2.7]" aria-hidden="true" />
        </button>

        {/* Identity Showcase mirroring Profil card */}
        <div className="flex items-center gap-4 pr-8">
          <div className="relative shrink-0">
            <img
              src={avatar.src}
              alt={displayName}
              referrerPolicy="no-referrer"
              className={`h-[76px] w-[76px] rounded-2xl object-cover bg-[#050C18] ${skin.avatarFrameClass}`}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <Sparkles className={`w-3 h-3 shrink-0 ${skinRarity.textClass}`} aria-hidden="true" />
              <span className={skinRarity.textClass}>Cadre {skin.name}</span>
            </div>

            <h3
              id="network-player-name"
              className="font-editorial text-xl sm:text-2xl font-bold text-[#FAF8F4] truncate leading-tight"
            >
              {displayName}
              {isOwnUser && (
                <span className="ml-1.5 text-xs font-sans font-medium text-[#FFE082]">(vous)</span>
              )}
            </h3>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {resolvedCode ? (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  title="Copier l'identifiant"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#CBD6DE] hover:text-[#FAF8F4] hover:border-white/25 transition-colors"
                >
                  <span>{resolvedCode}</span>
                  {codeCopied ? (
                    <Check className="w-3 h-3 text-[#34D399]" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3 text-[#8EA5B7]" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span className="text-[11px] text-[#8EA5B7]">Joueur Arcadia</span>
              )}

              {joinLabel && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#8EA5B7]">
                  <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{joinLabel}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {player.contextLabel && (
          <div className="rounded-xl border border-[#38BDF8]/25 bg-[#38BDF8]/10 px-3.5 py-2 text-xs font-medium text-[#BAE6FD]">
            {player.contextLabel}
          </div>
        )}

        {/* Level & XP summary */}
        <div className="rounded-xl border border-white/10 bg-[#050C18]/75 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#F2B84B] shrink-0" aria-hidden="true" />
              <span className="text-sm font-bold text-[#FAF8F4]">Niveau {levelInfo.level}</span>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-[#9BB0BE]">
              {loadingCloud ? 'Synchronisation…' : `${formatNum(resolvedTotalXp)} XP total`}
            </span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#F2B84B] to-[#38BDF8] origin-left transition-transform duration-300"
              style={{ width: '100%', transform: `scaleX(${Math.max(0.04, levelInfo.progressPct / 100)})` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
            <div className="rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2">
              <p className="text-[10.5px] text-[#8EA5B7]">XP cette semaine</p>
              <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#FFE082]">
                {formatNum(resolvedWeeklyXp)} XP
              </p>
            </div>
            <div className="rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2">
              <p className="text-[10.5px] text-[#8EA5B7]">Avatar équipé</p>
              <p className="mt-0.5 text-sm font-bold text-[#FAF8F4] truncate">{avatar.label}</p>
            </div>
          </div>
        </div>

        {/* Dedicated "Badges à venir" section */}
        <section aria-label="Badges à venir" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#F2B84B]" aria-hidden="true" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#CBD6DE]">
                Badges
              </h4>
            </div>
            <span className="text-[11px] font-semibold text-[#7DD3FC]">Bientôt disponible</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {UPCOMING_BADGE_SLOTS.map((slot) => (
              <div
                key={slot.id}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/14 bg-[#050C18]/65 px-2 py-3 text-center"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#64748B]">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <p className="text-[11px] font-semibold text-[#9BB0BE] truncate w-full">
                  {slot.label}
                </p>
                <span className="text-[9.5px] text-[#64748B]">{slot.hint}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
