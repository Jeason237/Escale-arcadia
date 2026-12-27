import { Suspense, lazy, startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Anchor,
  Bell,
  Eye,
  Gamepad2,
  Home,
  Infinity as InfinityIcon,
  LogIn,
  MessageCircle,
  Play,
  User,
  X,
} from 'lucide-react';
import phareIconImg from '../assets/images/lighthouse_icon_fast.webp';
import surfCoverImg from '../assets/images/surf_maree_vive_cover.webp';
import blocsCoverImg from '../assets/images/blocs_cosmos_cover.webp';
import cosmos2048CoverImg from '../assets/images/cosmos_2048_cover.webp';
import snakeCoverImg from '../assets/images/snake_nebula_cover.webp';
import brickCoverImg from '../assets/images/brick_cosmos_cover.webp';
import flappyCoverImg from '../assets/images/flappy_stellaire_cover.webp';
import jumpCoverImg from '../assets/images/jump_cosmos_cover.webp';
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
import { loadBlocksSave } from '../blocks/types';
import { loadBrickSave } from '../brick/types';
import { loadCosmos2048Save } from '../cosmos2048/types';
import { loadFlappySave } from '../flappy/types';
import { loadJumpSave } from '../jump/types';
import { loadSnakeSave } from '../snake/types';
import { loadSurfSave } from '../surf/types';
import { AccountView, type AccountSubTab } from './AccountView';
import { AccueilView } from './AccueilView';
import { CosmicBackdrop } from './CosmicBackdrop';
import { CosmosCoin } from './CosmosCoin';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallBanner } from './PWAInstallBanner';

const loadChatView = () => import('./ChatView');
const loadGamePollSection = () => import('./GamePollSection');
const loadNotificationsModal = () => import('./NotificationsModal');
const loadCreateAdModal = () => import('./CreateAdModal');

const ChatView = lazy(() => loadChatView().then((m) => ({ default: m.ChatView })));
const GamePollSection = lazy(() => loadGamePollSection().then((m) => ({ default: m.GamePollSection })));
const NotificationsModal = lazy(() =>
  loadNotificationsModal().then((m) => ({ default: m.NotificationsModal })),
);
const CreateAdModal = lazy(() => loadCreateAdModal().then((m) => ({ default: m.CreateAdModal })));

function prefetchHubTab(tab: HubTab): void {
  if (tab === 'chat') void loadChatView();
  else if (tab === 'jeu') void loadGamePollSection();
}

export type HubTab = 'accueil' | 'jeu' | 'chat' | 'compte';
export type GameId =
  | 'phare'
  | 'surf'
  | 'blocks'
  | 'cosmos2048'
  | 'snake'
  | 'brick'
  | 'flappy'
  | 'jump';

interface PlatformHubProps {
  activeTab: HubTab;
  onTabChange: (tab: HubTab) => void;
  stats: SaveStats;
  onPlayPhare: () => void;
  onPlaySurf: () => void;
  onPlayBlocks: () => void;
  onPlayCosmos2048: () => void;
  onPlaySnake: () => void;
  onPlayBrick: () => void;
  onPlayFlappy: () => void;
  onPlayJump: () => void;
  onPrefetchGame?: (game: GameId) => void;
}

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

const GAME_TITLES: Record<GameId, string> = {
  phare: 'Le Phare',
  surf: 'Marée Vive',
  blocks: 'Blocs Cosmos',
  cosmos2048: '2048 Cosmos',
  snake: 'Snake Nebula',
  brick: 'Casse-Briques',
  flappy: 'Vol Stellaire',
  jump: 'Jump Cosmos',
};

export function PlatformHub({
  activeTab,
  onTabChange,
  stats,
  onPlayPhare,
  onPlaySurf,
  onPlayBlocks,
  onPlayCosmos2048,
  onPlaySnake,
  onPlayBrick,
  onPlayFlappy,
  onPlayJump,
  onPrefetchGame,
}: PlatformHubProps) {
  const { configured, loading, user, profile, isAdmin, refreshProfile } = useAuth();
  const [phareImgFailed, setPhareImgFailed] = useState(false);
  const [surfImgFailed, setSurfImgFailed] = useState(false);
  const [blocksImgFailed, setBlocksImgFailed] = useState(false);
  const [cosmos2048ImgFailed, setCosmos2048ImgFailed] = useState(false);
  const [snakeImgFailed, setSnakeImgFailed] = useState(false);
  const [extraImgFailed, setExtraImgFailed] = useState<Partial<Record<GameId, boolean>>>({});
  const [inspectTarget, setInspectTarget] = useState<GameId | null>(null);
  const [pendingGameLaunch, setPendingGameLaunch] = useState<GameId | null>(null);
  const [createAdOpen, setCreateAdOpen] = useState(false);
  const [localCosmosBalance, setCosmosBalance] = useState<number>(() => getCosmosBalance());
  const [ads, setAds] = useState<PromotedAd[]>(() => loadPromotedAds());
  const [accountSubTab, setAccountSubTab] = useState<AccountSubTab>('profil');
  const [authPromptNonce, setAuthPromptNonce] = useState(0);
  const [localUserCode] = useState<string>(() => getOrCreateUserCode());
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<PlatformNotification[]>(() => loadNotifications());
  const [notificationsEnabled, setNotificationsEnabledState] = useState<boolean>(() =>
    isNotificationsEnabled(),
  );
  const [avatarId, setAvatarId] = useState<ProfileAvatarId>(() => loadSelectedAvatarId());

  const [localPlayerName, setPlayerName] = useState<string>(stats.playerName || 'Joueur');
  const [chatMounted, setChatMounted] = useState<boolean>(activeTab === 'chat');
  const [accountMounted, setAccountMounted] = useState<boolean>(activeTab === 'compte');
  const mainRef = useRef<HTMLElement | null>(null);

  const userCode = profile?.user_code ?? localUserCode;
  const cosmosPending = configured && (loading || (Boolean(user) && !profile));
  const cosmosBalance = profile ? profile.cosmos_balance : localCosmosBalance;
  const playerName = profile?.display_name ?? localPlayerName;

  useEffect(() => {
    if (configured && !user) {
      setPlayerName('Joueur');
      setAvatarId('origin');
      setCosmosBalance(0);
      setAds([]);
      setNotifications([]);
      setNotificationsOpen(false);
      setCreateAdOpen(false);
      return;
    }
    if (profile?.display_name) setPlayerName(profile.display_name);
    if (profile?.avatar_id) setAvatarId(profile.avatar_id as ProfileAvatarId);
    if (typeof profile?.cosmos_balance === 'number') setCosmosBalance(profile.cosmos_balance);
  }, [configured, user, profile?.avatar_id, profile?.cosmos_balance, profile?.display_name]);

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

  const lastCloudSyncRef = useRef<number>(0);

  useEffect(() => {
    lastCloudSyncRef.current = Date.now();
    if (!configured) {
      const localResult = processExpiredAdRefundsLocal();
      setAds(localResult.ads);
      setCosmosBalance(localResult.cosmosBalance);
      notifyAdRefunds(localResult.refunds);
      return;
    }
    if (!user) {
      setAds([]);
      setCosmosBalance(0);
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
    const timer = window.setTimeout(() => {
      void loadChatView();
      void loadGamePollSection();
      void loadNotificationsModal();
      void loadCreateAdModal();
    }, 20);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (activeTab === 'chat') {
      setChatMounted(true);
    } else if (activeTab === 'compte') {
      setAccountMounted(true);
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

  useEffect(() => {
    if (!pendingGameLaunch) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingGameLaunch(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingGameLaunch]);

  const unreadNotificationsCount = notificationsEnabled
    ? notifications.filter((n) => !n.read).length
    : 0;

  const phareStat =
    stats.highScore > 0
      ? `Record ${formatNum(stats.highScore)} · Nuit ${stats.bestNight}`
      : 'Survie infinie en mer';

  const gameStats = useMemo(() => {
    const surfSave = loadSurfSave();
    const blocksSave = loadBlocksSave();
    const cosmos2048Save = loadCosmos2048Save();
    const snakeSave = loadSnakeSave();
    const brickSave = loadBrickSave();
    const flappySave = loadFlappySave();
    const jumpSave = loadJumpSave();
    return {
      surfStat:
        surfSave.bestDistance > 0
          ? `Record ${formatNum(surfSave.bestDistance)} m`
          : 'Surf & requin en 2D',
      blocksStat:
        blocksSave.highScore > 0
          ? `Record ${formatNum(blocksSave.highScore)} · ${formatNum(blocksSave.totalLines)} lig.`
          : 'Block puzzle 10×10 néon',
      cosmos2048Stat:
        cosmos2048Save.highScore > 0
          ? `Record ${formatNum(cosmos2048Save.highScore)} · Max ${formatNum(cosmos2048Save.bestTile)}`
          : 'Fusion stellaire 4×4',
      snakeStat:
        snakeSave.highScore > 0
          ? `Record ${formatNum(snakeSave.highScore)} · Long. ${formatNum(snakeSave.bestLength)}`
          : 'Serpent lumineux spatial',
      brickStat:
        brickSave.highScore > 0
          ? `Record ${formatNum(brickSave.highScore)} · Vague ${brickSave.bestWave}`
          : 'Casse-briques néon',
      flappyStat:
        flappySave.bestGates > 0
          ? `Record ${formatNum(flappySave.bestGates)} portails`
          : 'Vol & réflexes',
      jumpStat:
        jumpSave.highScore > 0
          ? `Record ${formatNum(jumpSave.highScore)} · ${formatNum(jumpSave.bestAltitude)} m`
          : 'Sauts verticaux',
    };
  }, [activeTab]);
  const { surfStat, blocksStat, cosmos2048Stat, snakeStat, brickStat, flappyStat, jumpStat } = gameStats;

  const handleSavePlayerName = (name: string) => {
    const cleaned = name.trim().slice(0, 18) || 'Joueur';
    setPlayerName(cleaned);
    const latest = loadSaveStats();
    persistSaveStats({ ...latest, playerName: cleaned });
    if (user) {
      void updateCloudProfileIdentity(user.id, { display_name: cleaned });
    }
  };

  const scrollMainToTop = () => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    window.requestAnimationFrame(() => {
      mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const handleTabChange = (nextTab: HubTab, targetSubTab?: AccountSubTab) => {
    prefetchHubTab(nextTab);
    if (nextTab === 'chat') {
      setChatMounted(true);
    } else if (nextTab === 'compte') {
      setAccountMounted(true);
    }
    if (targetSubTab) {
      setAccountSubTab(targetSubTab);
    }
    onTabChange(nextTab);
    if (nextTab === 'compte' || nextTab === 'accueil') {
      const now = Date.now();
      if (now - lastCloudSyncRef.current < 15000) return;
      lastCloudSyncRef.current = now;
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
      } else if (!configured) {
        const localResult = processExpiredAdRefundsLocal();
        setAds(localResult.ads);
        setCosmosBalance(localResult.cosmosBalance);
        notifyAdRefunds(localResult.refunds);
      }
    }
  };

  const openAuthLogin = () => {
    setPendingGameLaunch(null);
    setInspectTarget(null);
    setNotificationsOpen(false);
    setCreateAdOpen(false);
    setAccountMounted(true);
    setAccountSubTab('profil');
    onTabChange('compte');
    setAuthPromptNonce((n) => n + 1);
    scrollMainToTop();
  };

  const launchGameById = (gameId: GameId) => {
    switch (gameId) {
      case 'phare':
        onPlayPhare();
        break;
      case 'surf':
        onPlaySurf();
        break;
      case 'blocks':
        onPlayBlocks();
        break;
      case 'cosmos2048':
        onPlayCosmos2048();
        break;
      case 'snake':
        onPlaySnake();
        break;
      case 'brick':
        onPlayBrick();
        break;
      case 'flappy':
        onPlayFlappy();
        break;
      case 'jump':
        onPlayJump();
        break;
    }
  };

  const requestPlayGame = (gameId: GameId) => {
    if (configured && !user) {
      setInspectTarget(null);
      setPendingGameLaunch(gameId);
      return;
    }
    launchGameById(gameId);
  };

  const openCreateAdGuarded = () => {
    if (configured && !user) {
      openAuthLogin();
      return;
    }
    void loadCreateAdModal();
    startTransition(() => {
      setCreateAdOpen(true);
    });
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
          loading="eager"
          decoding="sync"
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
          loading="eager"
          decoding="sync"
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

  const renderBlocksArtwork = (className: string) => (
    <div className={`relative overflow-hidden bg-gradient-to-br from-[#312E81] via-[#171238] to-[#050816] ${className}`}>
      {!blocksImgFailed ? (
        <img
          src={blocsCoverImg}
          alt="Blocs Cosmos"
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          onError={() => setBlocksImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#C4B5FD]">
          <span className="font-editorial text-lg font-bold text-[#F4F1EA]">Blocs Cosmos</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050816]/88 via-[#050816]/20 to-transparent"
      />
    </div>
  );

  const renderCosmos2048Artwork = (className: string) => (
    <div className={`relative overflow-hidden bg-gradient-to-br from-[#0C4A6E] via-[#0B1633] to-[#060914] ${className}`}>
      {!cosmos2048ImgFailed ? (
        <img
          src={cosmos2048CoverImg}
          alt="2048 Cosmos"
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          onError={() => setCosmos2048ImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#7DD3FC]">
          <span className="font-editorial text-lg font-bold text-[#F4F1EA]">2048 Cosmos</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060914]/88 via-[#060914]/20 to-transparent"
      />
    </div>
  );

  const renderSnakeArtwork = (className: string) => (
    <div className={`relative overflow-hidden bg-gradient-to-br from-[#064E3B] via-[#0B1D2E] to-[#050C14] ${className}`}>
      {!snakeImgFailed ? (
        <img
          src={snakeCoverImg}
          alt="Snake Nebula"
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          onError={() => setSnakeImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#6EE7B7]">
          <span className="font-editorial text-lg font-bold text-[#F4F1EA]">Snake Nebula</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050C14]/88 via-[#050C14]/20 to-transparent"
      />
    </div>
  );

  const renderCoverArtwork = (
    id: GameId,
    src: string,
    title: string,
    gradient: string,
    fallbackTextClass: string,
    className: string,
  ) => (
    <div className={`relative overflow-hidden bg-gradient-to-br ${gradient} ${className}`}>
      {!extraImgFailed[id] ? (
        <img
          src={src}
          alt={title}
          loading="eager"
          decoding="async"
          onError={() => setExtraImgFailed((prev) => ({ ...prev, [id]: true }))}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className={`flex h-full w-full flex-col items-center justify-center gap-2 ${fallbackTextClass}`}>
          <span className="font-editorial text-lg font-bold text-[#F4F1EA]">{title}</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050C14]/88 via-[#050C14]/20 to-transparent"
      />
    </div>
  );

  const extraGamesMeta: Array<{
    id: 'brick' | 'flappy' | 'jump';
    title: string;
    genre: string;
    stat: string;
    desc: string;
    cover: string;
    gradient: string;
    textClass: string;
    borderHover: string;
    statText: string;
    btnClass: string;
    ringClass: string;
    onPlay: () => void;
  }> = [
    {
      id: 'brick',
      title: 'Casse-Briques',
      genre: 'Arcade classique',
      stat: brickStat,
      desc: 'Renvoie la balle avec la raquette néon, brise toutes les vagues de briques et récupère les bonus multi-balles, raquette large et laser.',
      cover: brickCoverImg,
      gradient: 'from-[#881337] via-[#1E1B4B] to-[#060914]',
      textClass: 'text-[#FDA4AF]',
      borderHover: 'hover:border-[#FB7185]/75',
      statText: 'text-[#FECDD3]',
      btnClass: 'bg-[#FB7185] text-[#1A050B] hover:bg-[#FDA4AF]',
      ringClass: 'focus-visible:ring-[#FB7185]',
      onPlay: onPlayBrick,
    },
    {
      id: 'flappy',
      title: 'Vol Stellaire',
      genre: 'Réflexes arcade',
      stat: flappyStat,
      desc: 'Un tap pour battre des ailes : traverse les portails cosmiques, attrape les étoiles dorées et enchaîne les records.',
      cover: flappyCoverImg,
      gradient: 'from-[#78350F] via-[#1E1B4B] to-[#060914]',
      textClass: 'text-[#FDE047]',
      borderHover: 'hover:border-[#FACC15]/75',
      statText: 'text-[#FEF08A]',
      btnClass: 'bg-[#FACC15] text-[#1F1502] hover:bg-[#FDE047]',
      ringClass: 'focus-visible:ring-[#FACC15]',
      onPlay: onPlayFlappy,
    },
    {
      id: 'jump',
      title: 'Jump Cosmos',
      genre: 'Plateforme verticale',
      stat: jumpStat,
      desc: 'Rebondis de plateforme en plateforme, profite des ressorts dorés et évite les plateformes fragiles pour grimper toujours plus haut.',
      cover: jumpCoverImg,
      gradient: 'from-[#065F46] via-[#0F172A] to-[#060914]',
      textClass: 'text-[#6EE7B7]',
      borderHover: 'hover:border-[#34D399]/75',
      statText: 'text-[#A7F3D0]',
      btnClass: 'bg-[#34D399] text-[#022C22] hover:bg-[#6EE7B7]',
      ringClass: 'focus-visible:ring-[#34D399]',
      onPlay: onPlayJump,
    },
  ];
  const inspectedExtra = extraGamesMeta.find((g) => g.id === inspectTarget) ?? null;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#040714] text-[#F4F1EA] overflow-hidden">
      <CosmicBackdrop />

      {/* Compact single-row Top App Bar */}
      <header className="relative z-30 shrink-0 border-b border-white/8 bg-[#060C18]/88 backdrop-blur-md pt-safe">
        <OfflineIndicator variant="bar" />
        <div className="mx-auto flex h-13 sm:h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="font-script text-[1.6rem] sm:text-[1.85rem] font-bold leading-none text-grad-sunset pr-1 whitespace-nowrap shrink-0">
            Escale Arcadia
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {configured && !loading && !user ? (
              <button
                type="button"
                onClick={openAuthLogin}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Connexion</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleTabChange('compte')}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1 rounded-lg text-xs sm:text-sm font-mono-tabular font-semibold text-[#F2B84B] hover:bg-white/6 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                  aria-label={isAdmin ? 'Cosmos infinis (Admin)' : 'Voir le solde Cosmos dans le compte'}
                >
                  <CosmosCoin size={17} />
                  {isAdmin ? (
                    <InfinityIcon className="w-4 h-4 stroke-[2.6] shrink-0" aria-hidden="true" />
                  ) : cosmosPending ? (
                    <span>—</span>
                  ) : (
                    <span>{formatNum(cosmosBalance)}</span>
                  )}
                </button>

                <button
                  type="button"
                  onPointerEnter={() => void loadNotificationsModal()}
                  onPointerDown={() => void loadNotificationsModal()}
                  onTouchStart={() => void loadNotificationsModal()}
                  onClick={() => {
                    void loadNotificationsModal();
                    setNotifications(loadNotifications());
                    startTransition(() => {
                      setNotificationsOpen(true);
                    });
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
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main View Content (fixed flex container for live Chat, scrollable for Hub tabs) */}
      <main
        ref={mainRef}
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
                onOpenAuth={openAuthLogin}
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
                cosmosPending={cosmosPending}
                adsCount={ads.length}
                onGoToGames={() => handleTabChange('jeu')}
                onGoToRanking={() => handleTabChange('compte', 'classement')}
                onGoToAccount={() => handleTabChange('compte', 'profil')}
                onOpenCreateAd={openCreateAdGuarded}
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
                          onClick={() => requestPlayGame('phare')}
                          onPointerEnter={() => onPrefetchGame?.('phare')}
                          onPointerDown={() => onPrefetchGame?.('phare')}
                          onTouchStart={() => onPrefetchGame?.('phare')}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#F2B84B] text-[#0A1826] text-xs font-semibold hover:bg-[#F7C766] transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Jouer</span>
                        </button>
                        <button
                          type="button"
                          onPointerEnter={() => onPrefetchGame?.('phare')}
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
                          onClick={() => requestPlayGame('surf')}
                          onPointerEnter={() => onPrefetchGame?.('surf')}
                          onPointerDown={() => onPrefetchGame?.('surf')}
                          onTouchStart={() => onPrefetchGame?.('surf')}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-lg bg-[#FB923C] text-[#0A0B12] text-xs font-semibold hover:bg-[#FDBA74] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C]"
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Jouer</span>
                        </button>
                        <button
                          type="button"
                          onPointerEnter={() => onPrefetchGame?.('surf')}
                          onClick={() => setInspectTarget('surf')}
                          className="inline-flex items-center justify-center min-h-[34px] sm:min-h-[36px] min-w-[34px] rounded-lg bg-white/12 text-[#F4F1EA] hover:bg-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C]"
                          aria-label="Voir Marée Vive"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Third game: Blocs Cosmos */}
                  <article className="group relative aspect-square overflow-hidden rounded-2xl border border-white/12 hover:border-[#A78BFA]/75 bg-[#090C1C] transition-colors duration-200">
                    {renderBlocksArtwork('absolute inset-0 h-full w-full')}

                    <div className="absolute inset-x-0 bottom-0 z-10 p-3">
                      <h2 className="font-editorial text-base sm:text-lg font-bold leading-tight text-[#FAF8F4] truncate">
                        Blocs Cosmos
                      </h2>
                      <div className="mt-0.5 text-[10px] sm:text-[11px] font-mono-tabular text-[#DDD6FE] truncate">
                        {blocksStat}
                      </div>

                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => requestPlayGame('blocks')}
                          onPointerEnter={() => onPrefetchGame?.('blocks')}
                          onPointerDown={() => onPrefetchGame?.('blocks')}
                          onTouchStart={() => onPrefetchGame?.('blocks')}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-lg bg-[#A78BFA] text-[#090C18] text-xs font-semibold hover:bg-[#C4B5FD] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Jouer</span>
                        </button>
                        <button
                          type="button"
                          onPointerEnter={() => onPrefetchGame?.('blocks')}
                          onClick={() => setInspectTarget('blocks')}
                          className="inline-flex items-center justify-center min-h-[34px] sm:min-h-[36px] min-w-[34px] rounded-lg bg-white/12 text-[#F4F1EA] hover:bg-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA]"
                          aria-label="Voir Blocs Cosmos"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Fourth game: 2048 Cosmos */}
                  <article className="group relative aspect-square overflow-hidden rounded-2xl border border-white/12 hover:border-[#38BDF8]/75 bg-[#060914] transition-colors duration-200">
                    {renderCosmos2048Artwork('absolute inset-0 h-full w-full')}

                    <div className="absolute inset-x-0 bottom-0 z-10 p-3">
                      <h2 className="font-editorial text-base sm:text-lg font-bold leading-tight text-[#FAF8F4] truncate">
                        2048 Cosmos
                      </h2>
                      <div className="mt-0.5 text-[10px] sm:text-[11px] font-mono-tabular text-[#BAE6FD] truncate">
                        {cosmos2048Stat}
                      </div>

                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => requestPlayGame('cosmos2048')}
                          onPointerEnter={() => onPrefetchGame?.('cosmos2048')}
                          onPointerDown={() => onPrefetchGame?.('cosmos2048')}
                          onTouchStart={() => onPrefetchGame?.('cosmos2048')}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-lg bg-[#38BDF8] text-[#041322] text-xs font-semibold hover:bg-[#7DD3FC] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Jouer</span>
                        </button>
                        <button
                          type="button"
                          onPointerEnter={() => onPrefetchGame?.('cosmos2048')}
                          onClick={() => setInspectTarget('cosmos2048')}
                          className="inline-flex items-center justify-center min-h-[34px] sm:min-h-[36px] min-w-[34px] rounded-lg bg-white/12 text-[#F4F1EA] hover:bg-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                          aria-label="Voir 2048 Cosmos"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Fifth game: Snake Nebula */}
                  <article className="group relative aspect-square overflow-hidden rounded-2xl border border-white/12 hover:border-[#34D399]/75 bg-[#050C14] transition-colors duration-200">
                    {renderSnakeArtwork('absolute inset-0 h-full w-full')}

                    <div className="absolute inset-x-0 bottom-0 z-10 p-3">
                      <h2 className="font-editorial text-base sm:text-lg font-bold leading-tight text-[#FAF8F4] truncate">
                        Snake Nebula
                      </h2>
                      <div className="mt-0.5 text-[10px] sm:text-[11px] font-mono-tabular text-[#A7F3D0] truncate">
                        {snakeStat}
                      </div>

                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => requestPlayGame('snake')}
                          onPointerEnter={() => onPrefetchGame?.('snake')}
                          onPointerDown={() => onPrefetchGame?.('snake')}
                          onTouchStart={() => onPrefetchGame?.('snake')}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-lg bg-[#34D399] text-[#051A13] text-xs font-semibold hover:bg-[#6EE7B7] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Jouer</span>
                        </button>
                        <button
                          type="button"
                          onPointerEnter={() => onPrefetchGame?.('snake')}
                          onClick={() => setInspectTarget('snake')}
                          className="inline-flex items-center justify-center min-h-[34px] sm:min-h-[36px] min-w-[34px] rounded-lg bg-white/12 text-[#F4F1EA] hover:bg-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                          aria-label="Voir Snake Nebula"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>

                  {extraGamesMeta.map((game) => (
                    <article
                      key={game.id}
                      className={`group relative aspect-square overflow-hidden rounded-2xl border border-white/12 ${game.borderHover} bg-[#060914] transition-colors duration-200`}
                    >
                      {renderCoverArtwork(
                        game.id,
                        game.cover,
                        game.title,
                        game.gradient,
                        game.textClass,
                        'absolute inset-0 h-full w-full',
                      )}

                      <div className="absolute inset-x-0 bottom-0 z-10 p-3">
                        <h2 className="font-editorial text-base sm:text-lg font-bold leading-tight text-[#FAF8F4] truncate">
                          {game.title}
                        </h2>
                        <div className={`mt-0.5 text-[10px] sm:text-[11px] font-mono-tabular ${game.statText} truncate`}>
                          {game.stat}
                        </div>

                        <div className="mt-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => requestPlayGame(game.id)}
                            onPointerEnter={() => onPrefetchGame?.(game.id)}
                            onPointerDown={() => onPrefetchGame?.(game.id)}
                            onTouchStart={() => onPrefetchGame?.(game.id)}
                            className={`flex-1 inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 ${game.btnClass} ${game.ringClass}`}
                          >
                            <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                            <span>Jouer</span>
                          </button>
                          <button
                            type="button"
                            onPointerEnter={() => onPrefetchGame?.(game.id)}
                            onClick={() => setInspectTarget(game.id)}
                            className={`inline-flex items-center justify-center min-h-[34px] sm:min-h-[36px] min-w-[34px] rounded-lg bg-white/12 text-[#F4F1EA] hover:bg-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 ${game.ringClass}`}
                            aria-label={`Voir ${game.title}`}
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Community Poll Section */}
                <Suspense fallback={null}>
                  <GamePollSection />
                </Suspense>
              </div>
            )}

            {/* TAB 4: COMPTE (kept mounted after first visit so switching tabs is instantaneous) */}
            {accountMounted && (
              <div className={activeTab === 'compte' ? '' : 'hidden'}>
                <AccountView
                  stats={stats}
                  playerName={playerName}
                  onSavePlayerName={handleSavePlayerName}
                  cosmosBalance={cosmosBalance}
                  onCosmosChanged={setCosmosBalance}
                  ads={ads}
                  onAdsUpdated={setAds}
                  onOpenCreateAd={openCreateAdGuarded}
                  onPlayPhare={() => requestPlayGame('phare')}
                  onPlaySurf={() => requestPlayGame('surf')}
                  onPlayBlocks={() => requestPlayGame('blocks')}
                  onPlayCosmos2048={() => requestPlayGame('cosmos2048')}
                  onPlaySnake={() => requestPlayGame('snake')}
                  onPlayBrick={() => requestPlayGame('brick')}
                  onPlayFlappy={() => requestPlayGame('flappy')}
                  onPlayJump={() => requestPlayGame('jump')}
                  activeSubTab={accountSubTab}
                  onSubTabChange={setAccountSubTab}
                  userCode={userCode}
                  authPromptNonce={authPromptNonce}
                />
              </div>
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
                onPointerEnter={() => prefetchHubTab(id)}
                onPointerDown={() => prefetchHubTab(id)}
                onTouchStart={() => prefetchHubTab(id)}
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
              {inspectedExtra
                ? renderCoverArtwork(
                    inspectedExtra.id,
                    inspectedExtra.cover,
                    inspectedExtra.title,
                    inspectedExtra.gradient,
                    inspectedExtra.textClass,
                    'h-full w-full',
                  )
                : inspectTarget === 'phare'
                  ? renderPhareArtwork('h-full w-full')
                  : inspectTarget === 'surf'
                    ? renderSurfArtwork('h-full w-full')
                    : inspectTarget === 'blocks'
                      ? renderBlocksArtwork('h-full w-full')
                      : inspectTarget === 'cosmos2048'
                        ? renderCosmos2048Artwork('h-full w-full')
                        : renderSnakeArtwork('h-full w-full')}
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
                <span>
                  {inspectedExtra
                    ? inspectedExtra.genre
                    : inspectTarget === 'phare'
                      ? 'Survie maritime'
                      : inspectTarget === 'surf'
                        ? 'Surf & action 2D'
                        : inspectTarget === 'blocks'
                          ? 'Block puzzle néon'
                          : inspectTarget === 'cosmos2048'
                            ? 'Puzzle de fusion 4×4'
                            : 'Serpent néon arcade'}
                </span>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>
                  {inspectedExtra
                    ? inspectedExtra.stat
                    : inspectTarget === 'phare'
                      ? phareStat
                      : inspectTarget === 'surf'
                        ? surfStat
                        : inspectTarget === 'blocks'
                          ? blocksStat
                          : inspectTarget === 'cosmos2048'
                            ? cosmos2048Stat
                            : snakeStat}
                </span>
              </div>
              <h3
                id="inspect-game-title"
                className="mt-1.5 font-editorial text-2xl sm:text-3xl font-bold text-grad-sunset"
              >
                {inspectedExtra
                  ? inspectedExtra.title
                  : inspectTarget === 'phare'
                    ? 'Le Phare'
                    : inspectTarget === 'surf'
                      ? 'Marée Vive'
                      : inspectTarget === 'blocks'
                        ? 'Blocs Cosmos'
                        : inspectTarget === 'cosmos2048'
                          ? '2048 Cosmos'
                          : 'Snake Nebula'}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#CBD6DE]">
                {inspectedExtra
                  ? inspectedExtra.desc
                  : inspectTarget === 'phare'
                    ? 'Guidez les navires jusqu’au port, brûlez les ombres au laser rouge et accumulez des Cosmos à chaque partie pour diffuser vos campagnes.'
                    : inspectTarget === 'surf'
                      ? 'Surfez au cœur d’une côte volcanique baignée de coulées de lave devant un requin des abysses. Esquivez les récifs de basalte et attrapez les orbes automatiques de feu, bouclier et vague turbo.'
                      : inspectTarget === 'blocks'
                        ? 'Placez les 3 formes néon sur une grille 10×10, faites exploser lignes et colonnes complètes et enchaînez les combos pour remporter des Cosmos et de l’XP en fin de partie.'
                        : inspectTarget === 'cosmos2048'
                          ? 'Glissez les tuiles pour fusionner les planètes de la Poussière jusqu’au Soleil (2048) et au-delà, avec annulation rapide et gains Cosmos & XP équilibrés.'
                          : 'Dirigez un serpent d’énergie lumineux dans la nébuleuse, avalez étoiles et comètes dorées, évitez les astéroïdes de cristal et faites grimper votre record.'}
              </p>

              <button
                type="button"
                onClick={() => {
                  const target = inspectTarget;
                  if (target) {
                    requestPlayGame(target);
                  }
                }}
                className={`mt-5 w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  inspectedExtra
                    ? inspectedExtra.btnClass
                    : inspectTarget === 'phare'
                      ? 'bg-[#F2B84B] text-[#0A1826] hover:bg-[#F7C766]'
                      : inspectTarget === 'surf'
                        ? 'bg-[#FB923C] text-[#0A0B12] hover:bg-[#FDBA74]'
                        : inspectTarget === 'blocks'
                          ? 'bg-[#A78BFA] text-[#090C18] hover:bg-[#C4B5FD]'
                          : inspectTarget === 'cosmos2048'
                            ? 'bg-[#38BDF8] text-[#041322] hover:bg-[#7DD3FC]'
                            : 'bg-[#34D399] text-[#051A13] hover:bg-[#6EE7B7]'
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
      {createAdOpen && (!configured || user) && (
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

      {/* Guest Game Launch Confirmation Modal */}
      {pendingGameLaunch &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#040914]/84 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="guest-launch-title"
            aria-describedby="guest-launch-desc"
            onClick={() => setPendingGameLaunch(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-[#F2B84B]/30 bg-[#091526] p-5 sm:p-6 text-[#F4F1EA] shadow-2xl shadow-black/70 space-y-5"
            >
              <div className="space-y-2">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F2B84B]/15 text-[#F2B84B]">
                  <User className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3
                  id="guest-launch-title"
                  className="font-editorial text-xl font-bold text-[#FAF8F4]"
                >
                  Vous n’êtes pas connecté
                </h3>
                <p
                  id="guest-launch-desc"
                  className="text-sm leading-relaxed text-[#CBD6DE]"
                >
                  En lançant <strong className="text-[#FAF8F4]">{GAME_TITLES[pendingGameLaunch]}</strong> sans compte, vos gains (Cosmos, XP et progression au classement) ne seront pas comptabilisés ni sauvegardés.
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const gameId = pendingGameLaunch;
                    setPendingGameLaunch(null);
                    launchGameById(gameId);
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl border border-white/14 bg-white/8 text-sm font-semibold text-[#E2E8F0] hover:bg-white/14 hover:text-[#FAF8F4] transition-colors whitespace-nowrap"
                >
                  Pas grave
                </button>
                <button
                  type="button"
                  onClick={openAuthLogin}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-bold hover:bg-[#F7C766] transition-colors whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Se connecter</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Notifications Modal */}
      {notificationsOpen && (!configured || user) && (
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
      {/* Automatic PWA Install Banner (Accueil & Jeu, hidden when installed or dismissed) */}
      <PWAInstallBanner visible={activeTab === 'accueil' || activeTab === 'jeu'} />
    </div>
  );
}
