import { Suspense, lazy, useEffect, useState } from 'react';
import {
  Anchor,
  Bell,
  Eye,
  Gamepad2,
  Home,
  Infinity as InfinityIcon,
  MessageCircle,
  Play,
  User,
  X,
} from 'lucide-react';
import phareIconImg from '../assets/images/lighthouse_icon_fast.webp';
import surfCoverImg from '../assets/images/surf_maree_vive_cover.webp';
import {
  getCosmosBalance,
  loadPromotedAds,
  processExpiredAdRefundsLocal,
  setSharedCloudAdsPool,
  type AdRefundSummary,
  type PromotedAd,
} from '../ads/adStore';
import {
  clearAllNotifications,
  isNotificationsEnabled,
  loadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_EVENT,
  pushNotification,
  type PlatformNotification,
} from '../game/notificationsStore';
import { loadSaveStats, persistSaveStats } from '../game/storage';
import {
  loadSelectedAvatarId,
  PROFILE_AVATAR_EVENT,
  type ProfileAvatarId,
} from '../game/profileAvatars';
import { getOrCreateUserCode } from '../game/userCode';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchActiveCloudAds,
  fetchMyCloudAds,
  processMyExpiredAdRefunds,
  updateCloudProfileIdentity,
} from '../lib/supabaseService';
import type { SaveStats } from '../game/types';
import { loadSurfSave } from '../surf/types';
import type { AccountSubTab } from './AccountView';
import { AccueilView } from './AccueilView';
import { CosmicBackdrop } from './CosmicBackdrop';
import { CosmosCoin } from './CosmosCoin';
import { OfflineIndicator } from './OfflineIndicator';

const AccountView = lazy(() => import('./AccountView').then((m) => ({ default: m.AccountView })));
const ChatView = lazy(() => import('./ChatView').then((m) => ({ default: m.ChatView })));
const CreateAdModal = lazy(() => import('./CreateAdModal').then((m) => ({ default: m.CreateAdModal })));
const GamePollSection = lazy(() => import('./GamePollSection').then((m) => ({ default: m.GamePollSection })));
const NotificationsModal = lazy(() =>
  import('./NotificationsModal').then((m) => ({ default: m.NotificationsModal })),
);

export type HubTab = 'accueil' | 'jeu' | 'chat' | 'compte';

interface PlatformHubProps {
  activeTab: HubTab;
  onTabChange: (tab: HubTab) => void;
  stats: SaveStats;
  onPlayPhare: () => void;
  onPlaySurf: () => void;
}

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

export function PlatformHub({ activeTab, onTabChange, stats, onPlayPhare, onPlaySurf }: PlatformHubProps) {
  const { configured, user, profile, isAdmin, refreshProfile } = useAuth();
  const [phareImgFailed, setPhareImgFailed] = useState(false);
  const [surfImgFailed, setSurfImgFailed] = useState(false);
  const [inspectTarget, setInspectTarget] = useState<'phare' | 'surf' | null>(null);
  const [createAdOpen, setCreateAdOpen] = useState(false);
  const [localCosmosBalance, setCosmosBalance] = useState<number>(() => getCosmosBalance());
  const [ads, setAds] = useState<PromotedAd[]>(() => loadPromotedAds());
  const [accountSubTab, setAccountSubTab] = useState<AccountSubTab>('profil');
  const [localUserCode] = useState<string>(() => getOrCreateUserCode());
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<PlatformNotification[]>(() => loadNotifications());
  const [notificationsEnabled, setNotificationsEnabledState] = useState<boolean>(() =>
    isNotificationsEnabled(),
  );
  const [avatarId, setAvatarId] = useState<ProfileAvatarId>(() => loadSelectedAvatarId());

  const [localPlayerName, setPlayerName] = useState<string>(stats.playerName || 'Joueur');
  const [chatMounted, setChatMounted] = useState<boolean>(activeTab === 'chat');

  const userCode = profile?.user_code ?? localUserCode;
  const cosmosBalance = profile ? profile.cosmos_balance : localCosmosBalance;
  const playerName = profile?.display_name ?? localPlayerName;

  useEffect(() => {
    if (profile?.display_name) setPlayerName(profile.display_name);
    if (profile?.avatar_id) setAvatarId(profile.avatar_id as ProfileAvatarId);
    if (typeof profile?.cosmos_balance === 'number') setCosmosBalance(profile.cosmos_balance);
  }, [profile?.avatar_id, profile?.cosmos_balance, profile?.display_name]);

  const notifyAdRefunds = (refunds: AdRefundSummary[]) => {
    if (refunds.length === 0) return;
    let latestNotifications: PlatformNotification[] | null = null;
    for (const r of refunds) {
      latestNotifications = pushNotification({
        title: `Remboursement « ${r.title} » : +${formatNum(r.refundedCosmos)} Cosmos`,
        message: `Objectif non atteint (${formatNum(r.views)} / ${formatNum(r.targetViews)} vues). ${formatNum(r.refundedCosmos)} Cosmos ont été remboursés.`,
        category: 'ad',
        actionTab: 'compte',
        actionAccountSubTab: 'publicites',
      });
    }
    if (latestNotifications) {
      setNotifications(latestNotifications);
    }
  };

  useEffect(() => {
    if (!configured || !user) {
      const localResult = processExpiredAdRefundsLocal();
      setAds(localResult.ads);
      setCosmosBalance(localResult.cosmosBalance);
      notifyAdRefunds(localResult.refunds);
      return;
    }
    let active = true;
    void (async () => {
      const { refunds, cosmosBalance: updatedBalance } = await processMyExpiredAdRefunds();
      if (!active) return;
      if (refunds.length > 0) {
        notifyAdRefunds(refunds);
        if (updatedBalance !== null) setCosmosBalance(updatedBalance);
        void refreshProfile();
      }
      const cloudAds = await fetchMyCloudAds(user.id);
      if (active) setAds(cloudAds);
    })();
    return () => {
      active = false;
    };
  }, [configured, user, refreshProfile]);

  useEffect(() => {
    if (activeTab === 'chat') {
      setChatMounted(true);
    }
  }, [activeTab]);

  useEffect(() => {
    const syncNotifications = () => {
      setNotifications(loadNotifications());
      setNotificationsEnabledState(isNotificationsEnabled());
    };
    const syncAvatar = () => setAvatarId(loadSelectedAvatarId());
    window.addEventListener(NOTIFICATIONS_EVENT, syncNotifications);
    window.addEventListener(PROFILE_AVATAR_EVENT, syncAvatar);
    return () => {
      window.removeEventListener(NOTIFICATIONS_EVENT, syncNotifications);
      window.removeEventListener(PROFILE_AVATAR_EVENT, syncAvatar);
    };
  }, []);

  const unreadNotificationsCount = notificationsEnabled
    ? notifications.filter((n) => !n.read).length
    : 0;

  const phareStat =
    stats.highScore > 0
      ? `Record ${formatNum(stats.highScore)} · Nuit ${stats.bestNight}`
      : 'Survie infinie en mer';

  const surfSave = loadSurfSave();
  const surfStat =
    surfSave.bestDistance > 0
      ? `Record ${formatNum(surfSave.bestDistance)} m`
      : 'Surf & requin en 2D';

  const handleSavePlayerName = (name: string) => {
    const cleaned = name.trim().slice(0, 18) || 'Joueur';
    setPlayerName(cleaned);
    const latest = loadSaveStats();
    persistSaveStats({ ...latest, playerName: cleaned });
    if (user) {
      void updateCloudProfileIdentity(user.id, { display_name: cleaned });
    }
  };

  const handleTabChange = (nextTab: HubTab, targetSubTab?: AccountSubTab) => {
    if (targetSubTab) {
      setAccountSubTab(targetSubTab);
    }
    onTabChange(nextTab);
    if (nextTab === 'compte' || nextTab === 'accueil') {
      if (configured && user) {
        void (async () => {
          const { refunds, cosmosBalance: updatedBalance } = await processMyExpiredAdRefunds();
          if (refunds.length > 0) {
            notifyAdRefunds(refunds);
            if (updatedBalance !== null) setCosmosBalance(updatedBalance);
            void refreshProfile();
          }
          const cloudAds = await fetchMyCloudAds(user.id);
          setAds(cloudAds);
        })();
        void fetchActiveCloudAds().then(setSharedCloudAdsPool);
      } else {
        const localResult = processExpiredAdRefundsLocal();
        setAds(localResult.ads);
        setCosmosBalance(localResult.cosmosBalance);
        notifyAdRefunds(localResult.refunds);
      }
    }
  };

  const navItems: Array<{ id: HubTab; label: string; icon: typeof Home }> = [
    { id: 'accueil', label: 'Accueil', icon: Home },
    { id: 'jeu', label: 'Jeu', icon: Gamepad2 },
    { id: 'chat', label: 'Chat', icon: MessageCircle },
    { id: 'compte', label: 'Compte', icon: User },
  ];

  const renderPhareArtwork = (className: string) => (
    <div className={`relative overflow-hidden bg-gradient-to-br from-[#16344E] via-[#0D2032] to-[#081522] ${className}`}>
      {!phareImgFailed ? (
        <img
          src={phareIconImg}
          alt="Le Phare"
          decoding="async"
          fetchPriority="high"
          onError={() => setPhareImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#F2B84B]">
          <Anchor className="h-10 w-10" aria-hidden="true" />
          <span className="font-editorial text-lg font-bold text-[#F4F1EA]">Le Phare</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050C14]/88 via-[#050C14]/25 to-transparent"
      />
    </div>
  );

  const renderSurfArtwork = (className: string) => (
    <div className={`relative overflow-hidden bg-gradient-to-br from-[#0E7490] via-[#07425D] to-[#041C2E] ${className}`}>
      {!surfImgFailed ? (
        <img
          src={surfCoverImg}
          alt="Marée Vive"
          decoding="async"
          fetchPriority="high"
          onError={() => setSurfImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#7DD3FC]">
          <span className="font-editorial text-lg font-bold text-[#F4F1EA]">Marée Vive</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#041422]/88 via-[#041422]/22 to-transparent"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#040714] text-[#F4F1EA] overflow-hidden">
      <CosmicBackdrop />

      {/* Compact single-row Top App Bar */}
      <header className="relative z-20 shrink-0 border-b border-white/8 bg-[#060C18]/88 backdrop-blur-md pt-safe">
        <OfflineIndicator variant="bar" />
        <div className="mx-auto flex h-13 sm:h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="font-script text-[1.6rem] sm:text-[1.85rem] font-bold leading-none text-grad-sunset pr-1 whitespace-nowrap shrink-0">
            Escale Arcadia
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleTabChange('compte')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1 rounded-lg text-xs sm:text-sm font-mono-tabular font-semibold text-[#F2B84B] hover:bg-white/6 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              aria-label={isAdmin ? 'Cosmos infinis (Admin)' : 'Voir le solde Cosmos dans le compte'}
            >
              <CosmosCoin size={17} />
              {isAdmin ? (
                <InfinityIcon className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
              ) : (
                <span>{formatNum(cosmosBalance)}</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setNotifications(loadNotifications());
                setNotificationsOpen(true);
              }}
              aria-label={
                unreadNotificationsCount > 0
                  ? `Notifications (${unreadNotificationsCount} non lues)`
                  : 'Notifications'
              }
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-[#D9E4EA] hover:bg-white/[0.14] hover:text-[#FAF8F4] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotificationsCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#F2B84B] ring-2 ring-[#060C18]"
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main View Content (fixed flex container for live Chat, scrollable for Hub tabs) */}
      <main
        className={
          activeTab === 'chat'
            ? 'relative z-10 flex flex-1 min-h-0 flex-col overflow-hidden px-4 sm:px-6 pt-4 sm:pt-5 pb-[calc(5.25rem+max(0.75rem,env(safe-area-inset-bottom)))]'
            : 'relative z-10 flex-1 overflow-y-auto px-4 sm:px-6 py-6 sm:py-8'
        }
      >
        {/* Chat mounts on first visit and stays mounted so returning to Chat is instantaneous */}
        {chatMounted && (
          <div
            className={
              activeTab === 'chat'
                ? 'mx-auto flex w-full max-w-3xl flex-1 min-h-0 flex-col'
                : 'hidden'
            }
          >
            <Suspense fallback={null}>
              <ChatView
                playerName={playerName}
                userCode={userCode}
                avatarId={avatarId}
                isActive={activeTab === 'chat'}
                onOpenAuth={() => handleTabChange('compte', 'profil')}
              />
            </Suspense>
          </div>
        )}

        {activeTab !== 'chat' && (
          <div className="mx-auto w-full max-w-4xl pb-24">
            {/* TAB 1: ACCUEIL (Editorial presentation with real imagery, no games here) */}
            {activeTab === 'accueil' && (
              <AccueilView
                cosmosBalance={cosmosBalance}
                isAdmin={isAdmin}
                adsCount={ads.length}
                onGoToGames={() => handleTabChange('jeu')}
                onGoToRanking={() => handleTabChange('compte', 'classement')}
                onGoToAccount={() => handleTabChange('compte', 'profil')}
                onOpenCreateAd={() => setCreateAdOpen(true)}
              />
            )}

            {/* TAB 2: JEU (Small square tiles grid + Sondage) */}
            {activeTab === 'jeu' && (
              <div className="space-y-10">
                <div>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#FAF8F4]">
                    Catalogue{' '}
                    <span className="font-script font-bold text-[1.15em] text-grad-sunset pr-1">
                      des jeux
                    </span>
                  </h1>
                  <p className="mt-1 text-sm text-[#9BB0BE]">
                    Choisissez un jeu 2D pour jouer et gagner des Cosmos.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
                  <article className="group relative aspect-square overflow-hidden rounded-2xl border border-white/12 hover:border-[#F2B84B]/65 bg-[#081224] transition-colors duration-200">
                    {renderPhareArtwork('absolute inset-0 h-full w-full')}

                    <div className="absolute inset-x-0 bottom-0 z-10 p-3">
                      <h2 className="font-editorial text-base font-bold leading-tight text-[#FAF8F4] truncate">
                        Le Phare
                      </h2>
                      <div className="mt-0.5 text-[11px] font-mono-tabular text-[#CBD6DE] truncate">
                        {phareStat}
                      </div>

                      <div className="mt-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={onPlayPhare}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#F2B84B] text-[#0A1826] text-xs font-semibold hover:bg-[#F7C766] transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Jouer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectTarget('phare')}
                          className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-lg bg-white/14 text-[#F4F1EA] hover:bg-white/24 transition-colors"
                          aria-label="Voir Le Phare"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Second game: Marée Vive */}
                  <article className="group relative aspect-square overflow-hidden rounded-2xl border border-white/12 hover:border-[#FB923C]/70 bg-[#140E16] transition-colors duration-200">
                    {renderSurfArtwork('absolute inset-0 h-full w-full')}

                    <div className="absolute inset-x-0 bottom-0 z-10 p-3">
                      <h2 className="font-editorial text-base sm:text-lg font-bold leading-tight text-[#FAF8F4] truncate">
                        Marée Vive
                      </h2>
                      <div className="mt-0.5 text-[10px] sm:text-[11px] font-mono-tabular text-[#FED7AA] truncate">
                        {surfStat}
                      </div>

                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={onPlaySurf}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-lg bg-[#FB923C] text-[#0A0B12] text-xs font-semibold hover:bg-[#FDBA74] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C]"
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Jouer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectTarget('surf')}
                          className="inline-flex items-center justify-center min-h-[34px] sm:min-h-[36px] min-w-[34px] rounded-lg bg-white/12 text-[#F4F1EA] hover:bg-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C]"
                          aria-label="Voir Marée Vive"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                </div>

                {/* Community Poll Section */}
                <Suspense fallback={null}>
                  <GamePollSection />
                </Suspense>
              </div>
            )}

            {/* TAB 4: COMPTE (Profil, Classement, Publicités, Réglages) */}
            {activeTab === 'compte' && (
              <Suspense fallback={null}>
                <AccountView
                  stats={stats}
                  playerName={playerName}
                  onSavePlayerName={handleSavePlayerName}
                  cosmosBalance={cosmosBalance}
                  ads={ads}
                  onAdsUpdated={setAds}
                  onOpenCreateAd={() => setCreateAdOpen(true)}
                  onPlayPhare={onPlayPhare}
                  onPlaySurf={onPlaySurf}
                  activeSubTab={accountSubTab}
                  onSubTabChange={setAccountSubTab}
                  userCode={userCode}
                />
              </Suspense>
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom Navigation Bar (4 App Tabs) */}
      <nav
        aria-label="Navigation principale"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-white/12 bg-[#050916]/94 backdrop-blur-md pb-safe"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-4 items-center h-16 px-2">
          {navItems.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleTabChange(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B] ${
                  isActive ? 'text-[#F2B84B]' : 'text-[#9BB0BE] hover:text-[#F4F1EA]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-[#F2B84B]"
                  />
                )}
                <Icon className="h-5 w-5" aria-hidden="true" strokeWidth={isActive ? 2.4 : 1.8} />
                <span className="mt-1 text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Inspect Modal ("Voir" / "Détails") */}
      {inspectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050C14]/82 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-game-title"
          onClick={() => setInspectTarget(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl bg-[#0D2032] border border-white/14 shadow-2xl shadow-black/55"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/9] w-full">
              {inspectTarget === 'phare'
                ? renderPhareArtwork('h-full w-full')
                : renderSurfArtwork('h-full w-full')}
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="absolute top-3 right-3 flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg bg-[#060E18]/80 text-[#F4F1EA] hover:bg-[#060E18]"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6">
              <div className="text-xs text-[#9BB0BE] font-mono-tabular">
                <span>{inspectTarget === 'phare' ? 'Survie maritime' : 'Surf & action 2D'}</span>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>{inspectTarget === 'phare' ? phareStat : surfStat}</span>
              </div>
              <h3
                id="inspect-game-title"
                className="mt-1.5 font-editorial text-2xl sm:text-3xl font-bold text-grad-sunset"
              >
                {inspectTarget === 'phare' ? 'Le Phare' : 'Marée Vive'}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#CBD6DE]">
                {inspectTarget === 'phare'
                  ? 'Guidez les navires jusqu’au port, brûlez les ombres au laser rouge et accumulez des Cosmos à chaque partie pour diffuser vos campagnes.'
                  : 'Surfez au cœur d’une côte volcanique baignée de coulées de lave devant un requin des abysses. Esquivez les récifs de basalte et attrapez les orbes automatiques de feu, bouclier et vague turbo.'}
              </p>

              <button
                type="button"
                onClick={() => {
                  const target = inspectTarget;
                  setInspectTarget(null);
                  if (target === 'phare') onPlayPhare();
                  else onPlaySurf();
                }}
                className={`mt-5 w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  inspectTarget === 'phare'
                    ? 'bg-[#F2B84B] text-[#0A1826] hover:bg-[#F7C766]'
                    : 'bg-[#FB923C] text-[#0A0B12] hover:bg-[#FDBA74]'
                }`}
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Jouer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Player Ad Creation Modal */}
      {createAdOpen && (
        <Suspense fallback={null}>
          <CreateAdModal
            open={createAdOpen}
            onClose={() => setCreateAdOpen(false)}
            ads={ads}
            onAdsUpdated={setAds}
            cosmosBalance={cosmosBalance}
            onCosmosChanged={setCosmosBalance}
          />
        </Suspense>
      )}

      {/* Notifications Modal */}
      {notificationsOpen && (
        <Suspense fallback={null}>
          <NotificationsModal
            open={notificationsOpen}
            onClose={() => setNotificationsOpen(false)}
            notifications={notifications}
            onMarkRead={(id) => setNotifications(markNotificationRead(id))}
            onMarkAllRead={() => setNotifications(markAllNotificationsRead())}
            onClearAll={() => setNotifications(clearAllNotifications())}
            onNavigate={(item) => {
              setNotificationsOpen(false);
              if (item.actionTab) {
                handleTabChange(item.actionTab, item.actionAccountSubTab);
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
