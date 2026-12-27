import { useState } from 'react';
import { Check, Lock, Sparkles, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  DEFAULT_AVATAR_ID,
  getProfileAvatarById,
  loadSelectedAvatarId,
  type ProfileAvatarId,
} from '../game/profileAvatars';
import {
  purchaseCloudCosmeticAvatar,
  purchaseCloudCosmeticSkin,
  selectCloudCosmeticAvatar,
  selectCloudCosmeticSkin,
} from '../lib/supabaseService';
import {
  COSMETIC_AVATAR_SKINS,
  COSMETIC_SKINS,
  SKIN_RARITY_META,
  getCosmeticSkinById,
  loadCosmeticSkinsState,
  purchaseAvatarSkinLocal,
  purchaseSkinLocal,
  saveCosmeticSkinsState,
  selectAvatarSkinLocal,
  selectSkinLocal,
  type CosmeticSkinId,
  type CosmeticSkinsState,
  type SkinRarity,
} from '../skins/skinStore';
import { CosmosCoin } from './CosmosCoin';

interface SkinsShopViewProps {
  cosmosBalance: number;
  onCosmosChanged?: (balance: number) => void;
  onSkinStateChanged?: (state: CosmeticSkinsState) => void;
}

type ShopCategory = 'profils' | 'cadres';
const RARITY_GROUPS: SkinRarity[] = ['commun', 'rare', 'epique', 'legendaire'];

const AVATARS_BY_RARITY: Record<SkinRarity, typeof COSMETIC_AVATAR_SKINS> = {
  defaut: COSMETIC_AVATAR_SKINS.filter((a) => a.rarity === 'defaut'),
  commun: COSMETIC_AVATAR_SKINS.filter((a) => a.rarity === 'commun'),
  rare: COSMETIC_AVATAR_SKINS.filter((a) => a.rarity === 'rare'),
  epique: COSMETIC_AVATAR_SKINS.filter((a) => a.rarity === 'epique'),
  legendaire: COSMETIC_AVATAR_SKINS.filter((a) => a.rarity === 'legendaire'),
};

const SKINS_BY_RARITY: Record<SkinRarity, typeof COSMETIC_SKINS> = {
  defaut: COSMETIC_SKINS.filter((s) => s.rarity === 'defaut'),
  commun: COSMETIC_SKINS.filter((s) => s.rarity === 'commun'),
  rare: COSMETIC_SKINS.filter((s) => s.rarity === 'rare'),
  epique: COSMETIC_SKINS.filter((s) => s.rarity === 'epique'),
  legendaire: COSMETIC_SKINS.filter((s) => s.rarity === 'legendaire'),
};

const RARITY_CARD_ACCENT: Record<
  SkinRarity,
  {
    bar: string;
    cardGlow: string;
    auraGlow: string;
  }
> = {
  defaut: {
    bar: 'bg-[#9BB0BE]',
    cardGlow: 'border-white/14 hover:border-white/28',
    auraGlow: 'from-[#F2B84B]/18 via-[#38BDF8]/10 to-transparent',
  },
  commun: {
    bar: 'bg-[#34D399]',
    cardGlow: 'border-[#34D399]/22 hover:border-[#34D399]/48',
    auraGlow: 'from-[#34D399]/22 via-[#0F766E]/12 to-transparent',
  },
  rare: {
    bar: 'bg-[#38BDF8]',
    cardGlow: 'border-[#38BDF8]/25 hover:border-[#38BDF8]/55',
    auraGlow: 'from-[#38BDF8]/24 via-[#0284C7]/14 to-transparent',
  },
  epique: {
    bar: 'bg-[#C084FC]',
    cardGlow: 'border-[#C084FC]/30 hover:border-[#C084FC]/60',
    auraGlow: 'from-[#C084FC]/28 via-[#7E22CE]/15 to-transparent',
  },
  legendaire: {
    bar: 'bg-[#F2B84B]',
    cardGlow: 'border-[#F2B84B]/38 hover:border-[#F2B84B]/75',
    auraGlow: 'from-[#F2B84B]/30 via-[#EA580C]/16 to-transparent',
  },
};

export function SkinsShopView({
  cosmosBalance,
  onCosmosChanged,
  onSkinStateChanged,
}: SkinsShopViewProps) {
  const { configured, user, profile, isAdmin, refreshProfile } = useAuth();
  const [category, setCategory] = useState<ShopCategory>('profils');
  const [localState, setLocalState] = useState<CosmeticSkinsState>(() => loadCosmeticSkinsState());
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);

  const unlockedFrames: CosmeticSkinId[] =
    user && Array.isArray(profile?.unlocked_skins)
      ? (Array.from(
          new Set(['classique', ...profile.unlocked_skins]),
        ) as CosmeticSkinId[])
      : localState.unlockedIds;

  const selectedFrameId: CosmeticSkinId =
    user && profile?.selected_skin
      ? (profile.selected_skin as CosmeticSkinId)
      : localState.selectedId;

  const unlockedAvatars: ProfileAvatarId[] =
    user && Array.isArray(profile?.unlocked_avatars)
      ? (Array.from(
          new Set([
            DEFAULT_AVATAR_ID,
            ...(profile.avatar_id ? [profile.avatar_id] : []),
            ...profile.unlocked_avatars,
          ]),
        ) as ProfileAvatarId[])
      : localState.unlockedAvatarIds;

  const selectedAvatarId: ProfileAvatarId =
    user && profile?.avatar_id
      ? (profile.avatar_id as ProfileAvatarId)
      : localState.selectedAvatarId || loadSelectedAvatarId();

  const equippedAvatar = getProfileAvatarById(selectedAvatarId);
  const equippedFrame = getCosmeticSkinById(selectedFrameId);
  const starterAvatarSkin = COSMETIC_AVATAR_SKINS[0];
  const starterFrameSkin = COSMETIC_SKINS[0];

  const handleEquipFrame = async (skinId: CosmeticSkinId) => {
    if (busyKey || selectedFrameId === skinId) return;
    setFeedback(null);

    if (configured && !user) {
      setFeedback({ type: 'error', text: 'Connectez-vous pour équiper ce cadre.' });
      return;
    }

    if (configured && user) {
      setBusyKey(`frame:${skinId}`);
      const res = await selectCloudCosmeticSkin(skinId);
      setBusyKey(null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Impossible d’équiper ce cadre.' });
        return;
      }
      const next = saveCosmeticSkinsState({
        unlockedIds: unlockedFrames,
        selectedId: skinId,
        unlockedAvatarIds: unlockedAvatars,
        selectedAvatarId,
      });
      setLocalState(next);
      onSkinStateChanged?.(next);
      void refreshProfile();
      return;
    }

    const updated = selectSkinLocal(skinId);
    if (updated) {
      setLocalState(updated);
      onSkinStateChanged?.(updated);
    }
  };

  const handlePurchaseFrame = async (skinId: CosmeticSkinId) => {
    if (busyKey) return;
    setFeedback(null);

    if (configured && !user) {
      setFeedback({ type: 'error', text: 'Connectez-vous pour acheter ce cadre.' });
      return;
    }

    if (configured && user) {
      setBusyKey(`frame:${skinId}`);
      const res = await purchaseCloudCosmeticSkin(skinId);
      setBusyKey(null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Achat impossible.' });
        return;
      }
      const next = saveCosmeticSkinsState({
        unlockedIds: res.unlockedSkins as CosmeticSkinId[],
        selectedId: (res.selectedSkin as CosmeticSkinId) || skinId,
        unlockedAvatarIds: unlockedAvatars,
        selectedAvatarId,
      });
      setLocalState(next);
      onSkinStateChanged?.(next);
      if (!isAdmin && typeof res.cosmosBalance === 'number') {
        onCosmosChanged?.(res.cosmosBalance);
      }
      void refreshProfile();
      setFeedback({ type: 'ok', text: 'Cadre débloqué et équipé !' });
      return;
    }

    const res = purchaseSkinLocal(skinId, isAdmin);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setLocalState(res.state);
    onSkinStateChanged?.(res.state);
    if (!isAdmin) {
      onCosmosChanged?.(res.cosmosBalance);
    }
    setFeedback({ type: 'ok', text: 'Cadre débloqué et équipé !' });
  };

  const handleEquipAvatar = async (avatarId: ProfileAvatarId) => {
    if (busyKey || selectedAvatarId === avatarId) return;
    setFeedback(null);

    if (configured && !user) {
      setFeedback({ type: 'error', text: 'Connectez-vous pour équiper ce profil.' });
      return;
    }

    if (configured && user) {
      setBusyKey(`avatar:${avatarId}`);
      const res = await selectCloudCosmeticAvatar(avatarId);
      setBusyKey(null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Impossible d’équiper ce profil.' });
        return;
      }
      const next = saveCosmeticSkinsState({
        unlockedIds: unlockedFrames,
        selectedId: selectedFrameId,
        unlockedAvatarIds: unlockedAvatars,
        selectedAvatarId: avatarId,
      });
      setLocalState(next);
      onSkinStateChanged?.(next);
      void refreshProfile();
      return;
    }

    const updated = selectAvatarSkinLocal(avatarId);
    if (updated) {
      setLocalState(updated);
      onSkinStateChanged?.(updated);
    }
  };

  const handlePurchaseAvatar = async (avatarId: ProfileAvatarId) => {
    if (busyKey) return;
    setFeedback(null);

    if (configured && !user) {
      setFeedback({ type: 'error', text: 'Connectez-vous pour acheter ce profil.' });
      return;
    }

    if (configured && user) {
      setBusyKey(`avatar:${avatarId}`);
      const res = await purchaseCloudCosmeticAvatar(avatarId);
      setBusyKey(null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Achat impossible.' });
        return;
      }
      const next = saveCosmeticSkinsState({
        unlockedIds: unlockedFrames,
        selectedId: selectedFrameId,
        unlockedAvatarIds: (res.unlockedAvatars as ProfileAvatarId[]) ?? [...unlockedAvatars, avatarId],
        selectedAvatarId: (res.avatarId as ProfileAvatarId) || avatarId,
      });
      setLocalState(next);
      onSkinStateChanged?.(next);
      if (!isAdmin && typeof res.cosmosBalance === 'number') {
        onCosmosChanged?.(res.cosmosBalance);
      }
      void refreshProfile();
      setFeedback({ type: 'ok', text: 'Profil débloqué et équipé !' });
      return;
    }

    const res = purchaseAvatarSkinLocal(avatarId, isAdmin);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setLocalState(res.state);
    onSkinStateChanged?.(res.state);
    if (!isAdmin) {
      onCosmosChanged?.(res.cosmosBalance);
    }
    setFeedback({ type: 'ok', text: 'Profil débloqué et équipé !' });
  };

  return (
    <div className="space-y-6">
      {/* Category Selector */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/12 bg-[#081224]/88 p-1.5">
        <button
          type="button"
          onClick={() => {
            setCategory('profils');
            setFeedback(null);
          }}
          className={`inline-flex items-center justify-center gap-2 min-h-[42px] rounded-xl text-xs font-bold transition-all ${
            category === 'profils'
              ? 'bg-[#F2B84B] text-[#0A1826] shadow-md shadow-[#F2B84B]/20'
              : 'text-[#CBD6DE] hover:bg-white/[0.06] hover:text-[#FAF8F4]'
          }`}
        >
          <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Profils ({unlockedAvatars.length}/{COSMETIC_AVATAR_SKINS.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setCategory('cadres');
            setFeedback(null);
          }}
          className={`inline-flex items-center justify-center gap-2 min-h-[42px] rounded-xl text-xs font-bold transition-all ${
            category === 'cadres'
              ? 'bg-[#F2B84B] text-[#0A1826] shadow-md shadow-[#F2B84B]/20'
              : 'text-[#CBD6DE] hover:bg-white/[0.06] hover:text-[#FAF8F4]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Cadres &amp; Auras ({unlockedFrames.length}/{COSMETIC_SKINS.length})</span>
        </button>
      </div>

      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-[#FB7185]/35 bg-[#FB7185]/10 text-[#FDA4AF]'
              : 'border-[#34D399]/35 bg-[#34D399]/10 text-[#6EE7B7]'
          }`}
        >
          {feedback.text}
        </p>
      )}

      {/* PROFILS CATALOG (Starter Original + 24 Rarity Portrait Cards) */}
      {category === 'profils' && (
        <div className="space-y-6">
          {/* Starter Original Skin Featured Card */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-1 rounded-full bg-[#9BB0BE]" aria-hidden="true" />
                <h3 className="text-xs sm:text-sm font-bold tracking-wide text-[#CBD6DE]">
                  Skin de départ original
                </h3>
              </div>
              <span className="text-xs font-semibold text-[#34D399]">Inclus au départ</span>
            </div>

            <article
              className={`rounded-2xl border bg-gradient-to-r from-[#0C1D36]/90 via-[#081326]/92 to-[#060D1C]/95 p-4 flex items-center justify-between gap-4 transition-colors ${
                selectedAvatarId === DEFAULT_AVATAR_ID
                  ? 'border-[#F2B84B]/60 shadow-lg shadow-[#F2B84B]/10'
                  : 'border-white/12 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={starterAvatarSkin.src}
                  alt={starterAvatarSkin.name}
                  referrerPolicy="no-referrer"
                  className={`h-14 w-14 shrink-0 rounded-2xl object-cover ${
                    selectedAvatarId === DEFAULT_AVATAR_ID
                      ? equippedFrame.avatarFrameClass
                      : 'border border-white/20'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#FAF8F4] truncate">{starterAvatarSkin.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#9BB0BE] line-clamp-2">
                    {starterAvatarSkin.description}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                {selectedAvatarId === DEFAULT_AVATAR_ID ? (
                  <span className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-xl bg-[#34D399]/16 border border-[#34D399]/40 text-xs font-bold text-[#6EE7B7]">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Équipé</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => handleEquipAvatar(DEFAULT_AVATAR_ID)}
                    className="min-h-[36px] px-3.5 rounded-xl bg-white/[0.08] text-xs font-semibold text-[#FAF8F4] hover:bg-white/16 transition-colors disabled:opacity-50"
                  >
                    {busyKey === `avatar:${DEFAULT_AVATAR_ID}` ? '…' : 'Équiper'}
                  </button>
                )}
              </div>
            </article>
          </section>

          {RARITY_GROUPS.map((rarity) => {
            const meta = SKIN_RARITY_META[rarity];
            const accent = RARITY_CARD_ACCENT[rarity];
            const groupAvatars = AVATARS_BY_RARITY[rarity];
            return (
              <section key={rarity} className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className={`h-3.5 w-1 rounded-full ${accent.bar}`} aria-hidden="true" />
                    <h3 className={`text-xs sm:text-sm font-bold tracking-wide ${meta.textClass}`}>
                      {meta.label}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-[#F2B84B]">
                    <CosmosCoin size={13} />
                    <span>{meta.priceCosmos.toLocaleString('fr-FR')}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  {groupAvatars.map((avatarSkin) => {
                    const owned = unlockedAvatars.includes(avatarSkin.id);
                    const equipped = selectedAvatarId === avatarSkin.id;
                    const canAfford = isAdmin || cosmosBalance >= avatarSkin.priceCosmos;
                    const isBusy = busyKey === `avatar:${avatarSkin.id}`;

                    return (
                      <article
                        key={avatarSkin.id}
                        className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-b from-[#0B1930]/92 to-[#060D1B]/96 p-3.5 flex flex-col justify-between gap-3 transition-all duration-150 ${
                          equipped
                            ? `${meta.borderClass} ring-1 ring-inset ring-white/10 shadow-lg shadow-black/40`
                            : accent.cardGlow
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b ${accent.auraGlow} opacity-55`}
                        />

                        <div className="relative z-10 flex flex-col items-center text-center gap-2.5 pt-1">
                          <img
                            src={avatarSkin.src}
                            alt={avatarSkin.name}
                            loading="eager"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className={`h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-2xl object-cover transition-transform duration-200 group-hover:scale-[1.04] ${
                              equipped ? equippedFrame.avatarFrameClass : 'border border-white/15 shadow-md shadow-black/45'
                            }`}
                          />
                          <div className="min-w-0 w-full">
                            <p className="text-xs sm:text-sm font-bold text-[#FAF8F4] truncate">
                              {avatarSkin.name}
                            </p>
                            <p className="mt-0.5 text-[10.5px] leading-snug text-[#8EA5B7] line-clamp-2 min-h-[28px]">
                              {avatarSkin.description}
                            </p>
                          </div>
                        </div>

                        <div className="relative z-10">
                          {equipped ? (
                            <span className="w-full inline-flex items-center justify-center gap-1 min-h-[34px] rounded-xl bg-[#34D399]/16 border border-[#34D399]/40 text-[11px] font-bold text-[#6EE7B7]">
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Équipé</span>
                            </span>
                          ) : owned ? (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => handleEquipAvatar(avatarSkin.id)}
                              className="w-full min-h-[34px] rounded-xl bg-white/[0.09] text-[11px] font-semibold text-[#FAF8F4] hover:bg-white/18 transition-colors disabled:opacity-50"
                            >
                              {isBusy ? '…' : 'Équiper'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(busyKey) || !canAfford}
                              onClick={() => handlePurchaseAvatar(avatarSkin.id)}
                              className="w-full inline-flex items-center justify-center gap-1.5 min-h-[34px] px-2.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-[11px] font-bold hover:bg-[#F7C766] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                            >
                              {!canAfford && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                              <span>
                                {isBusy
                                  ? '…'
                                  : isAdmin
                                    ? 'Débloquer'
                                    : avatarSkin.priceCosmos.toLocaleString('fr-FR')}
                              </span>
                              {!isAdmin && <CosmosCoin size={12} />}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* CADRES & AURAS CATALOG */}
      {category === 'cadres' && (
        <div className="space-y-6">
          {/* Starter Classique Frame Featured Card */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-1 rounded-full bg-[#9BB0BE]" aria-hidden="true" />
                <h3 className="text-xs sm:text-sm font-bold tracking-wide text-[#CBD6DE]">
                  Cadre de départ · {starterFrameSkin.name}
                </h3>
              </div>
              <span className="text-xs font-semibold text-[#34D399]">Inclus au départ</span>
            </div>

            <article
              className={`rounded-2xl border bg-gradient-to-r from-[#0C1D36]/90 via-[#081326]/92 to-[#060D1C]/95 p-4 flex items-center justify-between gap-4 transition-colors ${
                selectedFrameId === 'classique'
                  ? 'border-[#F2B84B]/60 shadow-lg shadow-[#F2B84B]/10'
                  : 'border-white/12 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={equippedAvatar.src}
                  alt={starterFrameSkin.name}
                  referrerPolicy="no-referrer"
                  className={`h-14 w-14 shrink-0 rounded-2xl object-cover ${starterFrameSkin.avatarFrameClass}`}
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#FAF8F4] truncate">{starterFrameSkin.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#9BB0BE] line-clamp-2">
                    {starterFrameSkin.description}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                {selectedFrameId === 'classique' ? (
                  <span className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-xl bg-[#34D399]/16 border border-[#34D399]/40 text-xs font-bold text-[#6EE7B7]">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Équipé</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => handleEquipFrame('classique')}
                    className="min-h-[36px] px-3.5 rounded-xl bg-white/[0.08] text-xs font-semibold text-[#FAF8F4] hover:bg-white/16 transition-colors disabled:opacity-50"
                  >
                    {busyKey === 'frame:classique' ? '…' : 'Équiper'}
                  </button>
                )}
              </div>
            </article>
          </section>

          {RARITY_GROUPS.map((rarity) => {
            const meta = SKIN_RARITY_META[rarity];
            const accent = RARITY_CARD_ACCENT[rarity];
            const groupSkins = SKINS_BY_RARITY[rarity];
            return (
              <section key={rarity} className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className={`h-3.5 w-1 rounded-full ${accent.bar}`} aria-hidden="true" />
                    <h3 className={`text-xs sm:text-sm font-bold tracking-wide ${meta.textClass}`}>
                      {meta.label}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-[#F2B84B]">
                    <CosmosCoin size={13} />
                    <span>{meta.priceCosmos.toLocaleString('fr-FR')}</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {groupSkins.map((skin) => {
                    const owned = unlockedFrames.includes(skin.id);
                    const equipped = selectedFrameId === skin.id;
                    const canAfford = isAdmin || cosmosBalance >= skin.priceCosmos;
                    const isBusy = busyKey === `frame:${skin.id}`;

                    return (
                      <article
                        key={skin.id}
                        className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br from-[#0B1930]/92 to-[#060D1B]/96 p-4 flex items-center justify-between gap-3.5 transition-all duration-150 ${
                          equipped
                            ? `${meta.borderClass} ring-1 ring-inset ring-white/10 shadow-lg shadow-black/40`
                            : accent.cardGlow
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          className={`pointer-events-none absolute -top-8 -left-8 h-28 w-28 rounded-full bg-[radial-gradient(circle,var(--tw-gradient-stops))] ${accent.auraGlow} opacity-45`}
                        />

                        <div className="relative z-10 flex items-center gap-3.5 min-w-0">
                          <img
                            src={equippedAvatar.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className={`h-14 w-14 shrink-0 rounded-2xl object-cover ${skin.avatarFrameClass}`}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#FAF8F4] truncate">{skin.name}</p>
                            <p className="mt-0.5 text-[11px] text-[#8EA5B7] line-clamp-2">
                              {skin.description}
                            </p>
                          </div>
                        </div>

                        <div className="relative z-10 shrink-0">
                          {equipped ? (
                            <span className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-xl bg-[#34D399]/16 border border-[#34D399]/40 text-xs font-bold text-[#6EE7B7]">
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Équipé</span>
                            </span>
                          ) : owned ? (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => handleEquipFrame(skin.id)}
                              className="min-h-[36px] px-3.5 rounded-xl bg-white/[0.09] text-xs font-semibold text-[#FAF8F4] hover:bg-white/18 transition-colors disabled:opacity-50"
                            >
                              {isBusy ? '…' : 'Équiper'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(busyKey) || !canAfford}
                              onClick={() => handlePurchaseFrame(skin.id)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                            >
                              {!canAfford && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                              <span>
                                {isBusy
                                  ? '…'
                                  : isAdmin
                                    ? 'Débloquer'
                                    : skin.priceCosmos.toLocaleString('fr-FR')}
                              </span>
                              {!isAdmin && <CosmosCoin size={13} />}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-[#8EA5B7] text-center">
        Les profils et cadres sont purement cosmétiques, s’achètent une seule fois et n’offrent aucun avantage en jeu.
      </p>
    </div>
  );
}
