import { Suspense, lazy, startTransition, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  FileText,
  Flag,
  Link2,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Pencil,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Trash2,
  Trophy,
  User,
  UserPlus,
  UserX,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  AD_BUTTON_META,
  MIN_LEVEL_FOR_ADS,
  deletePromotedAd,
  getActiveAdsCount,
  getAdCtr,
  getAdDisplayName,
  getAdStatus,
  isCloudAdId,
  setSharedCloudAdsPool,
  type PromotedAd,
} from '../ads/adStore';
import {
  isNotificationsEnabled,
  NOTIFICATIONS_ENABLED_KEY,
  NOTIFICATIONS_KEY,
  setNotificationsEnabled,
} from '../game/notificationsStore';
import { loadSaveStats, persistSaveStats } from '../game/storage';
import { getPlayerLevelInfo, loadXpState } from '../game/xpStore';
import {
  getProfileAvatarById,
  loadSelectedAvatarId,
  PROFILE_AVATAR_KEY,
  PROFILE_AVATARS,
  saveSelectedAvatarId,
  type ProfileAvatarId,
} from '../game/profileAvatars';
import { getOrCreateUserCode, USER_CODE_KEY } from '../game/userCode';
import {
  getReferralLink,
  loadReferralState,
  REFERRAL_EVENT,
  REFERRAL_STORAGE_KEY,
  type ReferralState,
} from '../game/referralStore';
import type { SaveStats } from '../game/types';
import { loadBlocksSave, persistBlocksSave } from '../blocks/types';
import { loadBrickSave, persistBrickSave } from '../brick/types';
import { loadCosmos2048Save, persistCosmos2048Save } from '../cosmos2048/types';
import { loadFlappySave, persistFlappySave } from '../flappy/types';
import { loadJumpSave, persistJumpSave } from '../jump/types';
import { loadSnakeSave, persistSnakeSave } from '../snake/types';
import { loadSurfSave, persistSurfSave } from '../surf/types';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteCloudAd,
  fetchActiveCloudAds,
  fetchMyReferrals,
  fetchSupportWhatsApp,
  PENDING_REFERRAL_KEY,
  updateCloudProfileIdentity,
  type CloudReferralRow,
} from '../lib/supabaseService';
import {
  buildWhatsAppSupportUrl,
  loadLocalSupportWhatsApp,
  SUPPORT_WHATSAPP_EVENT,
} from '../lib/supportStore';
import { CosmosCoin } from './CosmosCoin';
import { AuthCard } from './AuthCard';
import type { LegalDocType } from './LegalAndSupportModals';
import { PWAInstallButton } from './PWAInstallButton';
import { SponsoredCard } from './SponsoredInterstitialModal';

const loadRankingView = () => import('./RankingView');
const loadAdStatsPanel = () => import('./AdStatsPanel');
const loadAdminDashboardView = () => import('./AdminDashboardView');
const loadLegalAndSupportModals = () => import('./LegalAndSupportModals');

const RankingView = lazy(() => loadRankingView().then((m) => ({ default: m.RankingView })));
const AdStatsPanel = lazy(() => loadAdStatsPanel().then((m) => ({ default: m.AdStatsPanel })));
const AdminDashboardView = lazy(() =>
  loadAdminDashboardView().then((m) => ({ default: m.AdminDashboardView })),
);
const LegalDocModal = lazy(() =>
  loadLegalAndSupportModals().then((m) => ({ default: m.LegalDocModal })),
);
const ReportModal = lazy(() =>
  loadLegalAndSupportModals().then((m) => ({ default: m.ReportModal })),
);

function prefetchAccountSubTab(tab: AccountSubTab): void {
  if (tab === 'classement') void loadRankingView();
  else if (tab === 'publicites') void loadAdStatsPanel();
  else if (tab === 'reglages') void loadLegalAndSupportModals();
  else if (tab === 'admin') void loadAdminDashboardView();
}

export type AccountSubTab = 'profil' | 'classement' | 'publicites' | 'parrainage' | 'reglages' | 'admin';

interface AccountViewProps {
  stats: SaveStats;
  playerName: string;
  onSavePlayerName: (name: string) => void;
  cosmosBalance: number;
  ads: PromotedAd[];
  onAdsUpdated: (ads: PromotedAd[]) => void;
  onOpenCreateAd: () => void;
  onPlayPhare: () => void;
  onPlaySurf: () => void;
  onPlayBlocks: () => void;
  onPlayCosmos2048: () => void;
  onPlaySnake: () => void;
  onPlayBrick: () => void;
  onPlayFlappy: () => void;
  onPlayJump: () => void;
  activeSubTab?: AccountSubTab;
  onSubTabChange?: (tab: AccountSubTab) => void;
  userCode?: string;
}

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

function adStatusMeta(status: 'active' | 'completed' | 'expired'): { label: string; className: string } {
  switch (status) {
    case 'completed':
      return { label: 'Atteint', className: 'text-[#34D399]' };
    case 'expired':
      return { label: 'Expirée', className: 'text-[#FB7185]' };
    default:
      return { label: 'Active', className: 'text-[#7DD3FC]' };
  }
}

export function AccountView({
  stats,
  playerName,
  onSavePlayerName,
  cosmosBalance,
  ads,
  onAdsUpdated,
  onOpenCreateAd,
  onPlayPhare,
  onPlaySurf,
  onPlayBlocks,
  onPlayCosmos2048,
  onPlaySnake,
  onPlayBrick,
  onPlayFlappy,
  onPlayJump,
  activeSubTab,
  onSubTabChange,
  userCode: externalUserCode,
}: AccountViewProps) {
  const [internalSubTab, setInternalSubTab] = useState<AccountSubTab>(activeSubTab ?? 'profil');
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = (next: AccountSubTab) => {
    prefetchAccountSubTab(next);
    startTransition(() => {
      setInternalSubTab(next);
      onSubTabChange?.(next);
    });
  };

  useEffect(() => {
    if (activeSubTab) {
      setInternalSubTab(activeSubTab);
    }
  }, [activeSubTab]);

  const [editingProfile, setEditingProfile] = useState(false);
  const [nameDraft, setNameDraft] = useState(playerName);
  const [nameSaved, setNameSaved] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [localUserCode] = useState<string>(() => externalUserCode ?? getOrCreateUserCode());
  const userCode = externalUserCode ?? localUserCode;
  const avatarCarouselRef = useRef<HTMLDivElement | null>(null);
  const [selectedStatsAdId, setSelectedStatsAdId] = useState<string | null>(null);
  const [previewAd, setPreviewAd] = useState<PromotedAd | null>(null);
  const [confirmDeleteAdId, setConfirmDeleteAdId] = useState<string | null>(null);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [confirmDeleteAccountOpen, setConfirmDeleteAccountOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => !loadSaveStats().muted);
  const [notificationsOn, setNotificationsOn] = useState<boolean>(() => isNotificationsEnabled());
  const [avatarId, setAvatarId] = useState<ProfileAvatarId>(() => loadSelectedAvatarId());
  const [avatarDraftId, setAvatarDraftId] = useState<ProfileAvatarId>(avatarId);
  const { configured, user, profile, isAdmin, logout } = useAuth();
  const [referral, setReferral] = useState<ReferralState>(() => loadReferralState());
  const [cloudReferrals, setCloudReferrals] = useState<CloudReferralRow[] | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [supportWhatsApp, setSupportWhatsApp] = useState<string>(() => loadLocalSupportWhatsApp());
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    const syncReferral = () => setReferral(loadReferralState());
    const syncWhatsApp = () => setSupportWhatsApp(loadLocalSupportWhatsApp());
    window.addEventListener(REFERRAL_EVENT, syncReferral);
    window.addEventListener(SUPPORT_WHATSAPP_EVENT, syncWhatsApp);
    return () => {
      window.removeEventListener(REFERRAL_EVENT, syncReferral);
      window.removeEventListener(SUPPORT_WHATSAPP_EVENT, syncWhatsApp);
    };
  }, []);

  useEffect(() => {
    const loaders = [
      loadRankingView,
      loadAdStatsPanel,
      loadLegalAndSupportModals,
      ...(isAdmin ? [loadAdminDashboardView] : []),
    ];
    const timers = loaders.map((loader, idx) =>
      window.setTimeout(() => {
        void loader();
      }, 60 + idx * 80),
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [isAdmin]);

  const whatsappFetchedRef = useRef(false);
  const referralsFetchedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    if (whatsappFetchedRef.current && subTab !== 'reglages') return;
    whatsappFetchedRef.current = true;
    let cancelled = false;
    void fetchSupportWhatsApp().then((val) => {
      if (!cancelled && val !== null) {
        setSupportWhatsApp(val);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [configured, subTab]);

  useEffect(() => {
    if (!user) {
      referralsFetchedForRef.current = null;
      setCloudReferrals(null);
      return;
    }
    if (referralsFetchedForRef.current === user.id && subTab !== 'parrainage') return;
    referralsFetchedForRef.current = user.id;
    let cancelled = false;
    void fetchMyReferrals(user.id).then((rows) => {
      if (!cancelled) setCloudReferrals(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [user, subTab]);

  const effectiveReferrals =
    user && cloudReferrals
      ? cloudReferrals.map((row) => ({
          id: row.id,
          code: row.referred?.user_code ?? 'EA-0000',
          name: row.referred?.display_name ?? 'Joueur',
          joinedAt: new Date(row.created_at).getTime() || Date.now(),
          totalCosmosEarned: row.total_cosmos_earned,
          totalXpEarned: row.total_xp_earned,
          commissionCosmos: row.commission_cosmos,
          commissionXp: row.commission_xp,
        }))
      : referral.referrals;

  const effectiveBonusCosmos =
    user && cloudReferrals
      ? cloudReferrals.reduce((acc, row) => acc + row.commission_cosmos, 0)
      : referral.bonusCosmosEarned;

  const effectiveBonusXp =
    user && cloudReferrals
      ? cloudReferrals.reduce((acc, row) => acc + row.commission_xp, 0)
      : referral.bonusXpEarned;

  const effectiveReferredBy = profile?.referred_by_code ?? referral.referredByCode;

  const referralLink = getReferralLink(userCode);

  const handleCopyReferralLink = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareReferralLink = async () => {
    const shareText = `Rejoins-moi sur Escale Arcadia avec mon code ${userCode} !`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Escale Arcadia',
          text: shareText,
          url: referralLink,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopyReferralLink();
  };

  const xp = loadXpState();
  const levelInfo = getPlayerLevelInfo(profile ? profile.total_xp : xp.totalXp);
  const currentAvatar = getProfileAvatarById(editingProfile ? avatarDraftId : avatarId);
  const adLevelLocked = !isAdmin && levelInfo.level < MIN_LEVEL_FOR_ADS;
  const activeAdsCount = getActiveAdsCount(ads);

  const totalViews = ads.reduce((acc, ad) => acc + ad.views, 0);
  const totalClicks = ads.reduce((acc, ad) => acc + ad.clicks, 0);
  const avgCtr = totalViews > 0 ? Math.round((totalClicks / totalViews) * 1000) / 10 : 0;

  const selectedStatsAd = selectedStatsAdId
    ? ads.find((a) => a.id === selectedStatsAdId) ?? null
    : null;

  const handleOpenEditProfile = () => {
    setNameDraft(playerName);
    setAvatarDraftId(avatarId);
    setEditingProfile(true);
  };

  const handleCancelEditProfile = () => {
    setEditingProfile(false);
    setNameDraft(playerName);
    setAvatarDraftId(avatarId);
  };

  const handleConfirmProfile = () => {
    const cleaned = nameDraft.trim().slice(0, 18) || 'Joueur';
    onSavePlayerName(cleaned);
    setNameDraft(cleaned);
    if (avatarDraftId !== avatarId) {
      setAvatarId(avatarDraftId);
      saveSelectedAvatarId(avatarDraftId);
      if (user) {
        void updateCloudProfileIdentity(user.id, { avatar_id: avatarDraftId });
      }
    }
    setEditingProfile(false);
    setNameSaved(true);
    window.setTimeout(() => setNameSaved(false), 1800);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(userCode);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRequestDeleteAd = (id: string) => {
    setConfirmDeleteAdId(id);
  };

  const handleConfirmDeleteAd = async () => {
    if (!confirmDeleteAdId) return;
    const targetAd = ads.find((a) => a.id === confirmDeleteAdId);
    if (configured && user && targetAd && isCloudAdId(targetAd.id)) {
      const ok = await deleteCloudAd(targetAd);
      if (ok) {
        onAdsUpdated(ads.filter((a) => a.id !== targetAd.id));
        void fetchActiveCloudAds().then(setSharedCloudAdsPool);
      }
    } else {
      const next = deletePromotedAd(confirmDeleteAdId);
      onAdsUpdated(next);
    }
    if (selectedStatsAdId === confirmDeleteAdId) setSelectedStatsAdId(null);
    setConfirmDeleteAdId(null);
  };

  const adToDelete = confirmDeleteAdId ? ads.find((a) => a.id === confirmDeleteAdId) ?? null : null;

  const handleToggleSound = () => {
    const nextEnabled = !soundEnabled;
    const muted = !nextEnabled;
    setSoundEnabled(nextEnabled);
    const phare = loadSaveStats();
    persistSaveStats({ ...phare, muted });
    const surf = loadSurfSave();
    persistSurfSave({ ...surf, muted });
    persistBlocksSave({ ...loadBlocksSave(), muted });
    persistCosmos2048Save({ ...loadCosmos2048Save(), muted });
    persistSnakeSave({ ...loadSnakeSave(), muted });
    persistBrickSave({ ...loadBrickSave(), muted });
    persistFlappySave({ ...loadFlappySave(), muted });
    persistJumpSave({ ...loadJumpSave(), muted });
  };

  const handleToggleNotifications = () => {
    const next = !notificationsOn;
    setNotificationsOn(next);
    setNotificationsEnabled(next);
  };

  const handleConfirmLogout = async () => {
    try {
      if (user) {
        await logout();
      }
      window.sessionStorage.clear();
    } catch {
      // ignore
    }
    setConfirmLogoutOpen(false);
    if (!user) {
      window.location.reload();
    }
  };

  const handleConfirmDeleteAccount = async () => {
    try {
      if (user) {
        await logout();
      }
      [
        'le_phare_save_v1',
        'escale_promoted_ads_v2',
        'escale_cosmos_balance_v1',
        'escale_xp_v1',
        'escale_ad_level_grant_v1',
        'escale_surf_save_v1',
        'escale_blocks_save_v1',
        'escale_cosmos2048_save_v1',
        'escale_snake_save_v1',
        'escale_brick_save_v1',
        'escale_flappy_save_v1',
        'escale_jump_save_v1',
        NOTIFICATIONS_KEY,
        NOTIFICATIONS_ENABLED_KEY,
        PROFILE_AVATAR_KEY,
        USER_CODE_KEY,
        REFERRAL_STORAGE_KEY,
        PENDING_REFERRAL_KEY,
      ].forEach((k) => window.localStorage.removeItem(k));
      window.sessionStorage.clear();
    } catch {
      // ignore
    }
    window.location.reload();
  };

  const scrollAvatarCarousel = (direction: 'left' | 'right') => {
    const el = avatarCarouselRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === 'left' ? -220 : 220,
      behavior: 'smooth',
    });
  };

  const tabs: Array<{ id: AccountSubTab; label: string; badge?: number; icon: typeof User }> = [
    { id: 'profil', label: 'Profil', icon: User },
    { id: 'classement', label: 'Classement', icon: Trophy },
    { id: 'publicites', label: 'Publicités', badge: ads.length, icon: Megaphone },
    { id: 'parrainage', label: 'Parrainage', badge: effectiveReferrals.length, icon: UserPlus },
    { id: 'reglages', label: 'Réglages', icon: Settings },
  ];

  return (
    <div className="space-y-7">
      {/* Header + 5 Square Option Tiles on the same row (turn yellow on tap) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#FAF8F4]">
            Mon{' '}
            <span className="font-script font-bold text-[1.15em] text-grad-aurora pr-1">
              compte
            </span>
          </h1>
          {isAdmin && (
            <button
              type="button"
              onPointerEnter={() => prefetchAccountSubTab('admin')}
              onPointerDown={() => prefetchAccountSubTab('admin')}
              onTouchStart={() => prefetchAccountSubTab('admin')}
              onClick={() => setSubTab(subTab === 'admin' ? 'profil' : 'admin')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B] ${
                subTab === 'admin'
                  ? 'bg-[#F2B84B] border-[#F2B84B] text-[#0A1826]'
                  : 'border-[#F2B84B]/45 bg-[#F2B84B]/12 text-[#FFE082] hover:bg-[#F2B84B]/22'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Espace Admin</span>
            </button>
          )}
        </div>

        {configured && !user && <AuthCard compact />}

        <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
          {tabs.map(({ id, label, badge, icon: Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onPointerEnter={() => prefetchAccountSubTab(id)}
                onPointerDown={() => prefetchAccountSubTab(id)}
                onTouchStart={() => prefetchAccountSubTab(id)}
                onClick={() => {
                  setSubTab(id);
                  if (id !== 'publicites') setSelectedStatsAdId(null);
                }}
                aria-pressed={active}
                className={`relative aspect-square rounded-xl sm:rounded-2xl border px-1 py-1.5 sm:p-2 flex flex-col items-center justify-center gap-1 sm:gap-1.5 text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B] ${
                  active
                    ? 'bg-[#F2B84B] border-[#F2B84B] text-[#0A1826] shadow-lg shadow-[#F2B84B]/20'
                    : 'bg-[#081224]/85 border-white/12 text-[#CBD6DE] hover:border-white/25 hover:bg-white/[0.06] hover:text-[#FAF8F4]'
                }`}
              >
                {typeof badge === 'number' && badge > 0 && (
                  <span
                    className={`absolute top-1 right-1 sm:top-1.5 sm:right-1.5 min-w-[16px] h-[16px] sm:min-w-[18px] sm:h-[18px] px-1 rounded-md font-mono-tabular text-[9px] sm:text-[10px] font-bold flex items-center justify-center ${
                      active
                        ? 'bg-[#0A1826]/18 text-[#0A1826]'
                        : 'bg-white/10 text-[#9BB0BE]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
                <Icon className="w-4 h-4 sm:w-6 sm:h-6 shrink-0" aria-hidden="true" />
                <span className="text-[9.5px] sm:text-xs font-semibold leading-none truncate max-w-full">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-TAB 1: PROFIL (Strictly user info: username, user code, level, XP — no coins or ads) */}
      {subTab === 'profil' && (
        <section className="rounded-2xl border border-white/10 bg-[#081224]/78 p-5 sm:p-6 space-y-6">
          {/* Identity Row */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  if (!editingProfile) handleOpenEditProfile();
                }}
                aria-label="Modifier l’icône de profil"
                className="shrink-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <img
                  src={currentAvatar.src}
                  alt={currentAvatar.label}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-2xl object-cover border-2 border-[#F2B84B]/70 shadow-md shadow-black/35"
                />
              </button>

              <div className="min-w-0 flex-1">
                {editingProfile ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={nameDraft}
                      maxLength={18}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmProfile();
                        if (e.key === 'Escape') handleCancelEditProfile();
                      }}
                      className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-white/20 bg-[#050C18] px-3 text-sm text-[#FAF8F4] focus:outline-none focus:ring-2 focus:ring-[#F2B84B]"
                      autoFocus
                    />
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] text-[#8EA5B7]">Nom d’utilisateur</p>
                    <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#FAF8F4] truncate leading-tight">
                      {playerName}
                    </h2>
                  </>
                )}
              </div>
            </div>

            {!editingProfile ? (
              <button
                type="button"
                onClick={handleOpenEditProfile}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-white/[0.06] text-xs font-medium text-[#CBD6DE] hover:text-[#FAF8F4] hover:bg-white/12 transition-colors whitespace-nowrap shrink-0"
              >
                {nameSaved ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                    <span>Enregistré</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Modifier</span>
                  </>
                )}
              </button>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCancelEditProfile}
                  className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.06] text-xs font-medium text-[#CBD6DE] hover:text-[#FAF8F4] hover:bg-white/12 transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleConfirmProfile}
                  className="min-h-[36px] px-3 rounded-lg bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors"
                >
                  OK
                </button>
              </div>
            )}
          </div>

          {/* Profile Avatar Carousel — Hidden until user taps Modifier */}
          {editingProfile && (
            <div className="border-t border-white/10 pt-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-[#8EA5B7]">
                  Choisir une icône ({PROFILE_AVATARS.length})
                </p>
                <span className="text-xs font-semibold text-[#F2B84B] truncate">
                  {currentAvatar.label}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollAvatarCarousel('left')}
                  aria-label="Icônes précédentes"
                  className="hidden sm:flex h-9 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-[#CBD6DE] hover:bg-white/14 hover:text-[#FAF8F4] transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <div
                  ref={avatarCarouselRef}
                  className="flex flex-1 items-center gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory py-1 px-0.5"
                >
                  {PROFILE_AVATARS.map((item) => {
                    const selected = item.id === avatarDraftId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAvatarDraftId(item.id)}
                        aria-pressed={selected}
                        aria-label={item.label}
                        title={item.label}
                        className={`relative h-16 w-16 sm:h-[68px] sm:w-[68px] shrink-0 snap-center overflow-hidden rounded-2xl border-2 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B] ${
                          selected
                            ? 'border-[#F2B84B] ring-2 ring-[#F2B84B]/35 scale-[1.04]'
                            : 'border-white/12 opacity-80 hover:opacity-100 hover:border-white/35'
                        }`}
                      >
                        <img
                          src={item.src}
                          alt={item.label}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => scrollAvatarCarousel('right')}
                  aria-label="Icônes suivantes"
                  className="hidden sm:flex h-9 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-[#CBD6DE] hover:bg-white/14 hover:text-[#FAF8F4] transition-colors"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* User Code Row */}
          <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-5">
            <div>
              <p className="text-[11px] text-[#8EA5B7]">Code utilisateur</p>
              <p className="mt-0.5 font-mono-tabular text-base sm:text-lg font-bold tracking-wider text-[#7DD3FC]">
                {userCode}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-white/[0.06] text-xs font-medium text-[#CBD6DE] hover:text-[#FAF8F4] hover:bg-white/12 transition-colors whitespace-nowrap shrink-0"
            >
              {codeCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <span>Copié</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copier</span>
                </>
              )}
            </button>
          </div>

          {/* Level & XP Progress */}
          <div className="space-y-4 border-t border-white/10 pt-5">
            <div className="grid grid-cols-3 divide-x divide-white/10 text-center sm:text-left">
              <div className="px-2 sm:px-4 first:pl-0">
                <p className="text-[11px] text-[#8EA5B7]">Niveau</p>
                <p className="mt-0.5 font-mono-tabular text-xl sm:text-2xl font-bold text-[#FAF8F4]">
                  {levelInfo.level}
                </p>
              </div>
              <div className="px-2 sm:px-4">
                <p className="text-[11px] text-[#8EA5B7]">XP semaine</p>
                <p className="mt-0.5 font-mono-tabular text-xl sm:text-2xl font-bold text-[#FFE082]">
                  {formatNum(xp.weeklyXp)}
                </p>
              </div>
              <div className="px-2 sm:px-4">
                <p className="text-[11px] text-[#8EA5B7]">XP total</p>
                <p className="mt-0.5 font-mono-tabular text-xl sm:text-2xl font-bold text-[#7DD3FC]">
                  {formatNum(xp.totalXp)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#8EA5B7]">
                <span>Progression vers le niveau {levelInfo.level + 1}</span>
                <span>
                  {formatNum(levelInfo.currentXpInLevel)} / {formatNum(levelInfo.xpForNextLevel)} XP
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FFE082] to-[#38BDF8] transition-transform duration-500 origin-left"
                  style={{ width: '100%', transform: `scaleX(${Math.max(0.02, levelInfo.progressPct / 100)})` }}
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUB-TAB 2: CLASSEMENT (Semaine / Mois / Général + Votre rang épinglé) */}
      {subTab === 'classement' && (
        <Suspense fallback={null}>
          <RankingView
            stats={stats}
            playerName={playerName}
            onPlayPhare={onPlayPhare}
            onPlaySurf={onPlaySurf}
            onPlayBlocks={onPlayBlocks}
            onPlayCosmos2048={onPlayCosmos2048}
            onPlaySnake={onPlaySnake}
            onPlayBrick={onPlayBrick}
            onPlayFlappy={onPlayFlappy}
            onPlayJump={onPlayJump}
          />
        </Suspense>
      )}

      {/* SUB-TAB 2: PUBLICITÉS (Direct centered overlay stats without opening Nouvelle publicité + hidden scrollbar) */}
      {subTab === 'publicites' && (
        <div className="space-y-5">
          {/* Borderless hairline KPI strip */}
              <div className="grid grid-cols-3 divide-x divide-white/10 border-y border-white/10 py-3.5 text-center sm:text-left">
                <div className="px-2 sm:px-4 first:pl-0">
                  <p className="text-[11px] text-[#8EA5B7]">Vues totales</p>
                  <p className="mt-0.5 font-mono-tabular text-lg sm:text-xl font-bold text-[#FAF8F4]">
                    {formatNum(totalViews)}
                  </p>
                </div>
                <div className="px-2 sm:px-4">
                  <p className="text-[11px] text-[#8EA5B7]">Clics</p>
                  <p className="mt-0.5 font-mono-tabular text-lg sm:text-xl font-bold text-[#7DD3FC]">
                    {formatNum(totalClicks)}
                  </p>
                </div>
                <div className="px-2 sm:px-4">
                  <p className="text-[11px] text-[#8EA5B7]">CTR moyen</p>
                  <p className="mt-0.5 font-mono-tabular text-lg sm:text-xl font-bold text-[#34D399]">
                    {avgCtr}%
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#8EA5B7]">
                  {activeAdsCount} {activeAdsCount > 1 ? 'actives' : 'active'}
                  {ads.length > 0 ? ` · ${ads.length} au total` : ''}
                </span>
                <button
                  type="button"
                  onClick={onOpenCreateAd}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors whitespace-nowrap"
                >
                  {adLevelLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Megaphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>Nouvelle</span>
                </button>
              </div>

              {adLevelLocked && (
                <div className="rounded-xl border border-[#F2B84B]/30 bg-[#F2B84B]/10 px-4 py-3 flex items-start gap-3">
                  <Lock className="w-4 h-4 text-[#F2B84B] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs text-[#E2E8F0] leading-relaxed">
                    Les publicités se débloquent au <strong className="text-[#FFE082]">niveau {MIN_LEVEL_FOR_ADS}</strong> (vous êtes niveau {levelInfo.level}).
                  </p>
                </div>
              )}

              {ads.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#081224]/70 px-6 py-10 text-center">
                  <Megaphone className="mx-auto h-7 w-7 text-[#7DD3FC]/70" aria-hidden="true" />
                  <p className="mt-3 text-sm text-[#B6C7D4]">
                    Aucune publicité pour le moment.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenCreateAd}
                    className="mt-4 inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-bold hover:bg-[#7DD3FC] transition-colors"
                  >
                    <Megaphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Créer une publicité</span>
                  </button>
                </div>
              ) : (
                <div className="max-h-[420px] overflow-y-auto no-scrollbar divide-y divide-white/8 rounded-2xl border border-white/10 bg-[#081224]/75">
                  {ads.map((ad) => {
                    const status = getAdStatus(ad);
                    const statusMeta = adStatusMeta(status);
                    const ctr = getAdCtr(ad);
                    const goal = ad.targetViews ?? ad.estimatedViews ?? 0;
                    const progressPct = goal > 0 ? Math.min(100, Math.round((ad.views / goal) * 100)) : 0;

                    return (
                      <article
                        key={ad.id}
                        className="p-4 space-y-2.5 hover:bg-white/[0.02] transition-colors cursor-pointer"
                        onClick={() => {
                          void loadAdStatsPanel();
                          startTransition(() => {
                            setSelectedStatsAdId(ad.id);
                          });
                        }}
                      >
                        <div className="flex items-start gap-3">
                          <img
                            src={ad.imageDataUrl}
                            alt=""
                            className="h-12 w-12 shrink-0 rounded-xl object-cover border border-white/10"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span className={`font-semibold ${statusMeta.className}`}>
                                {statusMeta.label}
                              </span>
                              <span aria-hidden="true" className="text-white/25">·</span>
                              <span className="text-[#8EA5B7]">
                                {AD_BUTTON_META[ad.buttonType].label}
                              </span>
                            </div>
                            <p className="mt-0.5 text-sm font-semibold text-[#FAF8F4] truncate">
                              {getAdDisplayName(ad)}
                            </p>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                void loadAdStatsPanel();
                                startTransition(() => {
                                  setSelectedStatsAdId(ad.id);
                                });
                              }}
                              aria-label="Statistiques"
                              className="inline-flex items-center gap-1 h-8 px-2 rounded-lg bg-[#38BDF8]/14 text-[#7DD3FC] text-[11px] font-semibold hover:bg-[#38BDF8]/24"
                            >
                              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="hidden sm:inline">Stats</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewAd(ad)}
                              aria-label="Aperçu"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B6C7D4] hover:bg-white/10 hover:text-[#FAF8F4]"
                            >
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDeleteAd(ad.id)}
                              aria-label="Supprimer"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8EA5B7] hover:bg-white/10 hover:text-[#FB7185]"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {goal > 0 && (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#38BDF8] transition-transform duration-500 origin-left"
                              style={{ width: '100%', transform: `scaleX(${Math.max(0.02, progressPct / 100)})` }}
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono-tabular text-[#9BB0BE]">
                          <span>
                            <strong className="text-[#FAF8F4]">{formatNum(ad.views)}</strong>
                            {goal > 0 ? ` / ${formatNum(goal)}` : ''} vues
                          </span>
                          <span>
                            <strong className="text-[#7DD3FC]">{formatNum(ad.clicks)}</strong> clics ({ctr}%)
                          </span>
                          {typeof ad.refundedCosmos === 'number' && ad.refundedCosmos > 0 && (
                            <span className="text-[#34D399] font-semibold">
                              Remboursé : +{formatNum(ad.refundedCosmos)} Cosmos
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[#F2B84B] ml-auto">
                            <CosmosCoin size={12} />
                            <strong>{ad.budgetCosmos === 0 ? 'Gratuit' : ad.budgetCosmos}</strong>
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
        </div>
      )}

      {/* SUB-TAB 4: PARRAINAGE */}
      {subTab === 'parrainage' && (
        <div className="space-y-5">
          {/* Hero summary */}
          <section className="rounded-2xl border border-[#F2B84B]/30 bg-gradient-to-br from-[#F2B84B]/12 via-[#081224]/92 to-[#38BDF8]/10 p-5 sm:p-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#FAF8F4]">
                Gagnez{' '}
                <span className="font-script font-bold text-[1.15em] text-grad-sunset pr-0.5">
                  10 % à vie
                </span>
              </h2>
              <p className="text-xs sm:text-sm text-[#CBD6DE] leading-relaxed">
                Partagez votre lien ou votre code : vous recevez <strong className="text-[#FAF8F4]">10 % à vie</strong> sur tous les gains (<strong className="text-[#F2B84B]">Cosmos</strong> et <strong className="text-[#7DD3FC]">XP</strong>) de chaque joueur parrainé, sans rien lui retirer.
              </p>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-3 divide-x divide-white/10 border-y border-white/10 py-3.5 text-center">
              <div className="px-2">
                <p className="text-[11px] text-[#8EA5B7]">Filleuls</p>
                <p className="mt-1 font-mono-tabular text-lg sm:text-xl font-bold text-[#FAF8F4]">
                  {formatNum(effectiveReferrals.length)}
                </p>
              </div>
              <div className="px-2">
                <p className="text-[11px] text-[#8EA5B7]">Cosmos reçus</p>
                <p className="mt-1 inline-flex items-center justify-center gap-1 font-mono-tabular text-lg sm:text-xl font-bold text-[#F2B84B]">
                  <CosmosCoin size={15} />
                  <span>{formatNum(effectiveBonusCosmos)}</span>
                </p>
              </div>
              <div className="px-2">
                <p className="text-[11px] text-[#8EA5B7]">XP reçu</p>
                <p className="mt-1 inline-flex items-center justify-center gap-1 font-mono-tabular text-lg sm:text-xl font-bold text-[#7DD3FC]">
                  <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{formatNum(effectiveBonusXp)}</span>
                </p>
              </div>
            </div>

            {/* Your Code */}
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-[#9BB0BE]">Votre code de parrainage</p>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-[#050C18]/85 px-3.5 py-2.5">
                <span className="font-mono-tabular text-base sm:text-lg font-extrabold tracking-wider text-[#F2B84B]">
                  {userCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-white/[0.08] text-xs font-semibold text-[#FAF8F4] hover:bg-white/16 transition-colors shrink-0"
                >
                  {codeCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                      <span>Copié</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copier</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Your Referral Link */}
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-[#9BB0BE]">Votre lien de parrainage</p>
              <div className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#050C18]/85 px-3.5 py-2">
                <Link2 className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate font-mono-tabular text-xs text-[#CBD6DE]">
                  {referralLink}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyReferralLink}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-white/14 bg-white/[0.06] text-xs font-semibold text-[#FAF8F4] hover:bg-white/14 transition-colors"
                >
                  {linkCopied ? (
                    <>
                      <Check className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                      <span>Lien copié</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copier le lien</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleShareReferralLink}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors"
                >
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                  <span>Partager</span>
                </button>
              </div>
            </div>
          </section>

          {effectiveReferredBy && (
            <section className="flex items-center justify-between gap-3 rounded-2xl border border-[#34D399]/30 bg-[#34D399]/10 px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#6EE7B7]">Parrain enregistré</p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#FAF8F4]">
                  {effectiveReferredBy}
                </p>
              </div>
              <Check className="w-5 h-5 text-[#34D399] shrink-0" aria-hidden="true" />
            </section>
          )}

          {/* Referred Players List */}
          <section className="rounded-2xl border border-white/10 bg-[#081224]/78 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <h3 className="text-sm font-semibold text-[#FAF8F4]">Vos filleuls</h3>
              <span className="font-mono-tabular text-xs font-semibold text-[#9BB0BE]">
                {effectiveReferrals.length}
              </span>
            </div>
            {effectiveReferrals.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <UserPlus className="mx-auto h-6 w-6 text-[#8EA5B7]" aria-hidden="true" />
                <p className="mt-2.5 text-xs text-[#9BB0BE] leading-relaxed">
                  Aucun filleul pour le moment. Partagez votre lien ou votre code pour commencer à cumuler 10 % à vie sur leurs gains.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/8">
                {effectiveReferrals.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#FAF8F4] truncate">{entry.name}</p>
                      <p className="mt-0.5 font-mono-tabular text-[11px] text-[#8EA5B7]">{entry.code}</p>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <p className="inline-flex items-center gap-1 font-bold text-[#F2B84B]">
                        <CosmosCoin size={12} />
                        <span>+{formatNum(entry.commissionCosmos)}</span>
                      </p>
                      <p className="mt-0.5 font-semibold text-[#7DD3FC]">
                        +{formatNum(entry.commissionXp)} XP
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 5: RÉGLAGES (Install, Sound, Notifications, Logout, Delete Account) */}
      {subTab === 'reglages' && (
        <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#081224]/78 overflow-hidden">
          <div className="flex items-center justify-between gap-4 p-5">
            <div>
              <h2 className="text-sm font-semibold text-[#FAF8F4]">Installer l’application</h2>
              <p className="mt-0.5 text-xs text-[#8EA5B7]">
                Ajoutez Escale Arcadia sur votre écran d’accueil.
              </p>
            </div>
            <PWAInstallButton />
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <Volume2 className="w-4 h-4 mt-0.5 text-[#7DD3FC] shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#FAF8F4]">Effets sonores</h2>
                <p className="mt-0.5 text-xs text-[#8EA5B7]">
                  Active ou coupe les sons dans les jeux.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              onClick={handleToggleSound}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                soundEnabled
                  ? 'bg-[#F2B84B] border-[#F2B84B]'
                  : 'bg-white/10 border-white/15'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-[#091326] transition-transform ${
                  soundEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <Bell className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#FAF8F4]">Notifications</h2>
                <p className="mt-0.5 text-xs text-[#8EA5B7]">
                  Affiche les alertes de nouveautés et campagnes.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notificationsOn}
              onClick={handleToggleNotifications}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                notificationsOn
                  ? 'bg-[#38BDF8] border-[#38BDF8]'
                  : 'bg-white/10 border-white/15'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-[#091326] transition-transform ${
                  notificationsOn ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <MessageSquare className="w-4 h-4 mt-0.5 text-[#34D399] shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#FAF8F4]">Contacter le support</h2>
                <p className="mt-0.5 text-xs text-[#8EA5B7]">
                  {supportWhatsApp
                    ? 'Écrivez-nous directement sur WhatsApp.'
                    : 'Numéro WhatsApp bientôt configuré.'}
                </p>
              </div>
            </div>
            {(() => {
              const waUrl = buildWhatsAppSupportUrl(
                supportWhatsApp,
                `Bonjour Escale Arcadia, j’ai besoin d’aide (code ${userCode}).`,
              );
              return waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[#25D366] text-[#052E16] text-xs font-bold hover:brightness-105 transition-all whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
              ) : (
                <span className="inline-flex items-center min-h-[38px] px-3 rounded-lg bg-white/[0.06] text-xs font-medium text-[#8EA5B7] whitespace-nowrap shrink-0">
                  Indisponible
                </span>
              );
            })()}
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <Flag className="w-4 h-4 mt-0.5 text-[#FB923C] shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#FAF8F4]">Signaler un problème</h2>
                <p className="mt-0.5 text-xs text-[#8EA5B7]">
                  Bug, joueur, message ou publicité à vérifier.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void loadLegalAndSupportModals();
                startTransition(() => {
                  setReportOpen(true);
                });
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[#FB923C]/16 border border-[#FB923C]/35 text-xs font-semibold text-[#FDBA74] hover:bg-[#FB923C]/26 transition-colors whitespace-nowrap shrink-0"
            >
              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Signaler</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <FileText className="w-4 h-4 text-[#F2B84B] shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#FAF8F4]">Conditions d’utilisation (CGU)</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                void loadLegalAndSupportModals();
                startTransition(() => {
                  setLegalDoc('cgu');
                });
              }}
              className="inline-flex items-center min-h-[36px] px-3 rounded-lg bg-white/[0.06] text-xs font-medium text-[#CBD6DE] hover:text-[#FAF8F4] hover:bg-white/14 transition-colors whitespace-nowrap shrink-0"
            >
              Lire
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <Shield className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#FAF8F4]">Confidentialité</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                void loadLegalAndSupportModals();
                startTransition(() => {
                  setLegalDoc('privacy');
                });
              }}
              className="inline-flex items-center min-h-[36px] px-3 rounded-lg bg-white/[0.06] text-xs font-medium text-[#CBD6DE] hover:text-[#FAF8F4] hover:bg-white/14 transition-colors whitespace-nowrap shrink-0"
            >
              Lire
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <LogOut className="w-4 h-4 text-[#CBD6DE] shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#FAF8F4]">Déconnexion</h2>
            </div>
            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-white/[0.08] text-xs font-semibold text-[#FAF8F4] hover:bg-white/14 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Se déconnecter</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <UserX className="w-4 h-4 text-[#FB7185] shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#FDA4AF]">Supprimer le compte</h2>
            </div>
            <button
              type="button"
              onClick={() => setConfirmDeleteAccountOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[#FB7185]/14 border border-[#FB7185]/35 text-xs font-semibold text-[#FDA4AF] hover:bg-[#FB7185]/24 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Supprimer</span>
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 6: ESPACE ADMIN (Strictly gated by verified owner email / is_admin flag) */}
      {subTab === 'admin' && isAdmin && (
        <Suspense fallback={null}>
          <AdminDashboardView
            ads={ads}
            onAdsUpdated={onAdsUpdated}
            onOpenCreateAd={onOpenCreateAd}
            totalGamesPlayedLocal={xp.gamesPlayedTotal}
          />
        </Suspense>
      )}

      {/* Centered full-viewport portal for Ad Stats (identical to Nouvelle pub, hides other menus) */}
      {selectedStatsAd &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-[#040914]/90 backdrop-blur-sm overflow-y-auto no-scrollbar"
            role="dialog"
            aria-modal="true"
            aria-label="Statistiques de la publicité"
          >
            <div
              className="my-auto w-full max-w-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <Suspense fallback={null}>
                <AdStatsPanel
                  ad={selectedStatsAd}
                  onClose={() => setSelectedStatsAdId(null)}
                  onPreview={(ad) => setPreviewAd(ad)}
                  onRequestDelete={handleRequestDeleteAd}
                />
              </Suspense>
            </div>
          </div>,
          document.body,
        )}

      {/* Full-viewport portal preview modal so it is never trapped inside main stacking context */}
      {previewAd &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6 bg-[#040914]/90 backdrop-blur-sm overflow-y-auto no-scrollbar"
            role="dialog"
            aria-modal="true"
            onClick={() => setPreviewAd(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="my-auto flex w-full items-center justify-center"
            >
              <SponsoredCard
                imageDataUrl={previewAd.imageDataUrl}
                description={previewAd.description}
                buttonType={previewAd.buttonType}
                targetUrl={previewAd.targetUrl}
                score={stats.highScore || 1420}
                night={stats.bestNight || 1}
                previewOnly
                onDismiss={() => setPreviewAd(null)}
              />
            </div>
          </div>,
          document.body,
        )}

      {adToDelete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#040914]/82 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-account-ad-title"
            onClick={() => setConfirmDeleteAdId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-white/14 bg-[#091326] p-5 text-[#F4F1EA] shadow-2xl shadow-black/70 space-y-4"
            >
              <div className="space-y-1.5">
                <h3 id="confirm-delete-account-ad-title" className="font-editorial text-lg font-bold text-[#FAF8F4]">
                  Supprimer cette publicité ?
                </h3>
                <p className="text-xs text-[#9BB0BE] leading-relaxed">
                  Cette action est définitive. La campagne «{' '}
                  <span className="text-[#FAF8F4] font-medium">
                    {getAdDisplayName(adToDelete)}
                  </span>{' '}
                  » sera retirée.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAdId(null)}
                  className="flex-1 min-h-[40px] rounded-xl bg-white/8 text-xs font-semibold text-[#CBD6DE] hover:bg-white/14 hover:text-[#FAF8F4] transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteAd}
                  className="flex-1 min-h-[40px] rounded-xl bg-[#E11D48] text-xs font-bold text-white hover:bg-[#F43F5E] transition-colors"
                >
                  Supprimer
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Confirmation card: Déconnexion */}
      {confirmLogoutOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#040914]/82 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-logout-title"
            onClick={() => setConfirmLogoutOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-white/14 bg-[#091326] p-5 text-[#F4F1EA] shadow-2xl shadow-black/70 space-y-4"
            >
              <div className="space-y-1.5">
                <h3 id="confirm-logout-title" className="font-editorial text-lg font-bold text-[#FAF8F4]">
                  Se déconnecter ?
                </h3>
                <p className="text-xs text-[#9BB0BE] leading-relaxed">
                  Votre session en cours sera fermée et l’application reviendra à l’écran d’accueil. Vos scores et Cosmos restent sauvegardés.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmLogoutOpen(false)}
                  className="flex-1 min-h-[40px] rounded-xl bg-white/8 text-xs font-semibold text-[#CBD6DE] hover:bg-white/14 hover:text-[#FAF8F4] transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleConfirmLogout}
                  className="flex-1 min-h-[40px] rounded-xl bg-[#F2B84B] text-xs font-bold text-[#0A1826] hover:bg-[#F7C766] transition-colors"
                >
                  Déconnecter
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Confirmation card: Supprimer le compte */}
      {confirmDeleteAccountOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#040914]/82 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-account-title"
            onClick={() => setConfirmDeleteAccountOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-[#FB7185]/30 bg-[#091326] p-5 text-[#F4F1EA] shadow-2xl shadow-black/70 space-y-4"
            >
              <div className="space-y-1.5">
                <h3 id="confirm-delete-account-title" className="font-editorial text-lg font-bold text-[#FAF8F4]">
                  Supprimer votre compte ?
                </h3>
                <p className="text-xs text-[#9BB0BE] leading-relaxed">
                  Cette action est irréversible. Votre profil, votre code utilisateur, vos Cosmos, votre XP, vos publicités et vos records seront définitivement effacés.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAccountOpen(false)}
                  className="flex-1 min-h-[40px] rounded-xl bg-white/8 text-xs font-semibold text-[#CBD6DE] hover:bg-white/14 hover:text-[#FAF8F4] transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteAccount}
                  className="flex-1 min-h-[40px] rounded-xl bg-[#E11D48] text-xs font-bold text-white hover:bg-[#F43F5E] transition-colors"
                >
                  Supprimer
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {legalDoc && (
        <Suspense fallback={null}>
          <LegalDocModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
        </Suspense>
      )}
      {reportOpen && (
        <Suspense fallback={null}>
          <ReportModal
            open={reportOpen}
            onClose={() => setReportOpen(false)}
            playerName={playerName}
            userCode={userCode}
          />
        </Suspense>
      )}
    </div>
  );
}
