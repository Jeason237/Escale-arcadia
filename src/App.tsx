import { Component, Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Anchor,
  ArrowLeft,
  Compass,
  Droplet,
  Flame,
  HelpCircle,
  Info,
  Pause,
  Play,
  RotateCcw,
  Ship,
  Skull,
  Sun,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import type { LighthouseGameEngine } from './game/engine';
import { loadSaveStats } from './game/storage';
import { detectAndApplyUrlReferral } from './game/referralStore';
import { getOrCreateUserCode } from './game/userCode';
import { awardXp } from './game/xpStore';
import { addCosmos, pickSponsoredAdForRun, type PromotedAd } from './ads/adStore';
import { useAuth } from './contexts/AuthContext';
import { recordCloudGameRun, savePendingReferralCode } from './lib/supabaseService';
import { CosmosCoin } from './components/CosmosCoin';
import { PlatformHub, type GameId, type HubTab } from './components/PlatformHub';
import { SponsoredInterstitialModal } from './components/SponsoredInterstitialModal';
import type { BossKind, HudSnapshot, UpgradeId } from './game/types';
import TITLE_BACKDROP_WEBP from './assets/images/lighthouse_title_fast.webp';

const loadPhareEngine = () => import('./game/engine');
const loadSurfView = () => import('./components/SurfGameView');
const loadBlocksView = () => import('./components/BlocksGameView');
const loadCosmos2048View = () => import('./components/Cosmos2048View');
const loadSnakeView = () => import('./components/SnakeGameView');
const loadBrickView = () => import('./components/BrickGameView');
const loadFlappyView = () => import('./components/FlappyGameView');
const loadJumpView = () => import('./components/JumpGameView');

const SurfGameView = lazy(() => loadSurfView().then((m) => ({ default: m.SurfGameView })));
const BlocksGameView = lazy(() => loadBlocksView().then((m) => ({ default: m.BlocksGameView })));
const Cosmos2048View = lazy(() =>
  loadCosmos2048View().then((m) => ({ default: m.Cosmos2048View })),
);
const SnakeGameView = lazy(() => loadSnakeView().then((m) => ({ default: m.SnakeGameView })));
const BrickGameView = lazy(() => loadBrickView().then((m) => ({ default: m.BrickGameView })));
const FlappyGameView = lazy(() => loadFlappyView().then((m) => ({ default: m.FlappyGameView })));
const JumpGameView = lazy(() => loadJumpView().then((m) => ({ default: m.JumpGameView })));

const prefetchedGames = new Set<GameId>();
function prefetchGame(game: GameId): void {
  if (prefetchedGames.has(game)) return;
  prefetchedGames.add(game);
  switch (game) {
    case 'phare':
      void loadPhareEngine();
      break;
    case 'surf':
      void loadSurfView();
      break;
    case 'blocks':
      void loadBlocksView();
      break;
    case 'cosmos2048':
      void loadCosmos2048View();
      break;
    case 'snake':
      void loadSnakeView();
      break;
    case 'brick':
      void loadBrickView();
      break;
    case 'flappy':
      void loadFlappyView();
      break;
    case 'jump':
      void loadJumpView();
      break;
  }
}

function GameLoadingFallback({ label, accent }: { label: string; accent: string }) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#040714] text-[#F4F1EA]">
      <div
        className="h-8 w-8 rounded-full border-2 border-white/15 animate-spin"
        style={{ borderTopColor: accent }}
      />
      <span className="font-editorial text-lg font-bold tracking-tight text-[#FAF8F4]">
        {label}
      </span>
    </div>
  );
}

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  difficulty: 'normal',
  score: 0,
  highScore: 0,
  isNewRecord: false,
  night: 1,
  nightLabel: 'Mer calme',
  nightProgress: 0,
  nightTarget: 5,
  lives: 3,
  maxLives: 3,
  combo: 0,
  maxCombo: 0,
  comboTimer: 0,
  oil: 1,
  oilLocked: false,
  hornCharge: 1,
  focusing: false,
  focusToggled: false,
  rescuedTotal: 0,
  brumesCleared: 0,
  minesCleared: 0,
  maelstromsCleared: 0,
  bossesDefeated: 0,
  lostBoats: 0,
  bestNight: 1,
  lifetimeRescued: 0,
  leaderboard: [],
  playerName: 'Joueur',
  boss: null,
  upgradeChoices: [],
  appliedUpgrades: {
    lens: 0,
    tank: 0,
    horn: 0,
    harbor: 0,
  },
  dawnBanner: {
    active: false,
    night: 1,
    bonus: 0,
  },
  muted: false,
  touchDevice: false,
  windAngle: -0.25,
  activeHint: null,
  shards: 0,
  runShards: 0,
  unlockedSkins: ['ambre'],
  selectedSkin: 'ambre',
  portBonuses: {
    laserDur: 0,
    hornRate: 0,
    shardBonus: 0,
  },
};

function formatScore(value: number): string {
  return value.toLocaleString('fr-FR');
}

function getUpgradeIcon(id: UpgradeId) {
  switch (id) {
    case 'lens':
      return Sun;
    case 'tank':
      return Droplet;
    case 'horn':
      return Waves;
    case 'harbor':
      return Anchor;
  }
}

function getBossColor(kind: BossKind): string {
  switch (kind) {
    case 'kraken':
      return '#A855F7';
    case 'requin':
      return '#F43F5E';
    case 'leviathan':
      return '#22D3EE';
    case 'pirate':
      return '#F97316';
  }
}

const ACTIVE_GAME_KEY = 'escale_active_game_v1';

type ActiveGame = 'hub' | GameId;

function readInitialActiveGame(): ActiveGame {
  try {
    const val = window.sessionStorage.getItem(ACTIVE_GAME_KEY);
    if (
      val === 'phare' ||
      val === 'surf' ||
      val === 'blocks' ||
      val === 'cosmos2048' ||
      val === 'snake' ||
      val === 'brick' ||
      val === 'flappy' ||
      val === 'jump'
    ) {
      return val;
    }
    return 'hub';
  } catch {
    return 'hub';
  }
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  public state = { hasError: false };

  public static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[#060E18] p-6 text-center text-[#F4F1EA]">
          <h2 className="font-display text-2xl font-semibold">Interruption détectée</h2>
          <p className="mt-2 max-w-sm text-sm text-[#CBD6DE]">
            La partie a été mise en pause par sécurité. Touchez le bouton ci-dessous pour reprendre.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-5 min-h-[46px] rounded-xl bg-[#F2B84B] px-6 py-2.5 text-sm font-semibold text-[#081522] hover:bg-[#F7C766]"
          >
            Reprendre
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<LighthouseGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [imageFailed, setImageFailed] = useState(false);
  const [openInfoId, setOpenInfoId] = useState<UpgradeId | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [activeSponsoredAd, setActiveSponsoredAd] = useState<PromotedAd | null>(null);
  const [sponsoredDismissed, setSponsoredDismissed] = useState(false);
  const [gameOverResolved, setGameOverResolved] = useState(false);
  const [earnedCosmos, setEarnedCosmos] = useState(0);
  const [displayedCosmos, setDisplayedCosmos] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
  const prevPhareStateRef = useRef<HudSnapshot['state']>('TITLE_MENU');
  const cosmosAwardedRef = useRef(false);
  const initialActiveRef = useRef<ActiveGame>(readInitialActiveGame());
  const [activeGame, setActiveGame] = useState<ActiveGame>(initialActiveRef.current);
  const [hubTab, setHubTab] = useState<HubTab>('accueil');

  const { user, isAdmin, refreshProfile } = useAuth();

  useEffect(() => {
    try {
      const refParam = new URLSearchParams(window.location.search).get('ref');
      if (refParam) savePendingReferralCode(refParam);
    } catch {
      // ignore URL errors
    }
    detectAndApplyUrlReferral(getOrCreateUserCode());
  }, []);

  // Warm top game chunks gently after first paint; remaining chunks prefetch on hover/touch
  useEffect(() => {
    const warmPrimary = () => {
      prefetchGame('phare');
      prefetchGame('surf');
      prefetchGame('blocks');
    };
    const warmSecondary = () => {
      prefetchGame('cosmos2048');
      prefetchGame('snake');
      prefetchGame('brick');
      prefetchGame('flappy');
      prefetchGame('jump');
    };
    let secondaryTimer: number | undefined;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => {
        warmPrimary();
        secondaryTimer = window.setTimeout(warmSecondary, 1400);
      }, { timeout: 1200 });
      return () => {
        w.cancelIdleCallback?.(id);
        if (secondaryTimer) window.clearTimeout(secondaryTimer);
      };
    }
    const timer = window.setTimeout(() => {
      warmPrimary();
      secondaryTimer = window.setTimeout(warmSecondary, 1400);
    }, 450);
    return () => {
      window.clearTimeout(timer);
      if (secondaryTimer) window.clearTimeout(secondaryTimer);
    };
  }, []);

  const handlePhareHud = (snapshot: HudSnapshot) => {
    const prev = prevPhareStateRef.current;
    prevPhareStateRef.current = snapshot.state;

    if (snapshot.state === 'GAME_OVER' && prev !== 'GAME_OVER' && !cosmosAwardedRef.current) {
      cosmosAwardedRef.current = true;
      const ad = isAdmin ? null : pickSponsoredAdForRun();
      const nightsCompleted = Math.max(0, snapshot.night - 1);
      const earned =
        snapshot.rescuedTotal < 3 && nightsCompleted === 0
          ? 0
          : Math.floor(
              ((snapshot.rescuedTotal + nightsCompleted * 3 + snapshot.bossesDefeated * 7) * 1.5) /
                9,
            );
      if (earned > 0) {
        addCosmos(earned);
      }
      const rawXp =
        (Math.floor(snapshot.rescuedTotal * 0.85) +
          nightsCompleted * 4 +
          snapshot.bossesDefeated * 9 +
          Math.min(20, Math.floor(snapshot.score / 850))) *
        4;
      const xpGain =
        snapshot.rescuedTotal === 0 && snapshot.brumesCleared === 0
          ? 0
          : Math.max(6, rawXp);
      awardXp('phare', xpGain);

      if (user) {
        void recordCloudGameRun({
          game: 'phare',
          score: snapshot.score,
          night: snapshot.night,
          difficulty: snapshot.difficulty,
          cosmosEarned: earned,
          xpEarned: xpGain,
        }).then(() => refreshProfile());
      }

      setActiveSponsoredAd(ad);
      setSponsoredDismissed(false);
      setEarnedCosmos(earned);
      setDisplayedCosmos(0);
      setEarnedXp(xpGain);
      setGameOverResolved(true);
      setHud(snapshot);
      return;
    }

    if (snapshot.state !== 'GAME_OVER' && prev === 'GAME_OVER') {
      cosmosAwardedRef.current = false;
      setActiveSponsoredAd(null);
      setSponsoredDismissed(false);
      setEarnedCosmos(0);
      setDisplayedCosmos(0);
      setEarnedXp(0);
      setGameOverResolved(false);
    }

    setHud(snapshot);
  };

  const handlePhareHudRef = useRef(handlePhareHud);
  handlePhareHudRef.current = handlePhareHud;

  useEffect(() => {
    try {
      window.sessionStorage.setItem(ACTIVE_GAME_KEY, activeGame);
    } catch {
      // ignore storage errors
    }
    engineRef.current?.setDormant(activeGame !== 'phare');
  }, [activeGame]);

  useEffect(() => {
    if (activeGame !== 'phare' || engineRef.current) return;
    let cancelled = false;
    loadPhareEngine().then(({ LighthouseGameEngine }) => {
      if (cancelled || engineRef.current) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const engine = new LighthouseGameEngine(canvas, (snapshot) => {
        handlePhareHudRef.current(snapshot);
      });
      engineRef.current = engine;
      engine.setDormant(false);
      if (initialActiveRef.current === 'phare') {
        initialActiveRef.current = 'hub';
        engine.restoreSessionRun();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeGame]);

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (hud.state === 'UPGRADE') {
      setOpenInfoId(null);
    }
  }, [hud.state, hud.night]);

  const showGameOverSummary =
    activeGame === 'phare' &&
    hud.state === 'GAME_OVER' &&
    gameOverResolved &&
    (!activeSponsoredAd || sponsoredDismissed);

  useEffect(() => {
    if (!showGameOverSummary) return;
    if (earnedCosmos <= 0) {
      setDisplayedCosmos(0);
      return;
    }

    let rafId = 0;
    const duration = Math.min(2000, Math.max(950, earnedCosmos * 14));
    let startTime = 0;
    setDisplayedCosmos(0);

    const step = (now: number) => {
      if (!startTime) startTime = now;
      const progress = Math.min(1, (now - startTime) / duration);
      // Smooth ease-out cubic so numbers rise briskly then settle cleanly
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayedCosmos(Math.round(eased * earnedCosmos));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    const delayId = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(step);
    }, 180);

    return () => {
      window.clearTimeout(delayId);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [showGameOverSummary, earnedCosmos]);

  const savedStats = loadSaveStats();

  const handlePlayFromHub = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGuideOpen(false);
    setOpenInfoId(null);
    engineRef.current?.setDormant(false);
    engineRef.current?.returnToTitle();
    setActiveGame('phare');
  };

  const handlePlaySurfFromHub = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveGame('surf');
  };

  const handlePlayBlocksFromHub = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveGame('blocks');
  };

  const handlePlayCosmos2048FromHub = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveGame('cosmos2048');
  };

  const handlePlaySnakeFromHub = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveGame('snake');
  };

  const launchGame = (game: GameId) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveGame(game);
  };

  const handleStart = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGuideOpen(false);
    setOpenInfoId(null);
    setActiveGame('phare');
    engineRef.current?.startNewGame();
  };
  const handleSelectUpgrade = (id: UpgradeId) => {
    setOpenInfoId(null);
    engineRef.current?.selectUpgrade(id);
  };
  const handleTogglePause = () => {
    setGuideOpen(false);
    if (hud.state === 'PLAYING') engineRef.current?.setPaused(true);
    else if (hud.state === 'PAUSED') engineRef.current?.setPaused(false);
  };
  const handleOpenGuide = () => {
    if (hud.state === 'PLAYING') {
      engineRef.current?.setPaused(true);
    }
    setGuideOpen(true);
  };
  const handleCloseGuide = () => {
    setGuideOpen(false);
    if (hud.state === 'PAUSED') {
      engineRef.current?.setPaused(false);
    }
  };
  const handleReturnToHub = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGuideOpen(false);
    setOpenInfoId(null);
    setHubTab('jeu');
    setActiveGame('hub');
    engineRef.current?.returnToTitle();
  };
  const handleReturnToGameMenu = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGuideOpen(false);
    setOpenInfoId(null);
    setActiveGame('phare');
    engineRef.current?.returnToTitle();
  };
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleHorn = () => engineRef.current?.triggerFoghorn();
  const handleToggleFocus = () => engineRef.current?.toggleUiFocus();

  const isPlaying = activeGame === 'phare' && hud.state === 'PLAYING';
  const isHub = activeGame === 'hub';
  const isTitle = activeGame === 'phare' && hud.state === 'TITLE_MENU';
  const isPaused = activeGame === 'phare' && hud.state === 'PAUSED' && !guideOpen;
  const isUpgrade = activeGame === 'phare' && hud.state === 'UPGRADE';
  const isGameOver = activeGame === 'phare' && hud.state === 'GAME_OVER';
  const comboMult = Math.min(5, 1 + Math.floor(Math.max(0, hud.combo - 1) / 2));
  const selectedInfoChoice = openInfoId
    ? hud.upgradeChoices.find((c) => c.id === openInfoId) ?? null
    : null;
  const focusActive = hud.focusing || hud.focusToggled;

  return (
    <main
      className={`relative w-full h-[100dvh] overflow-hidden overscroll-none select-none bg-[#091826] text-[#F4F1EA] ${
        activeGame !== 'hub' ? 'touch-none' : ''
      }`}
    >
      {/* Title backdrop only mounted when Le Phare is active */}
      {activeGame === 'phare' && (
        <div
          aria-hidden={!isTitle}
          className={`fixed inset-0 z-0 bg-[#091826] ${
            isTitle ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {!imageFailed && (
            <img
              src={TITLE_BACKDROP_WEBP}
              alt="Illustration d’un phare rayé blanc et rouge projetant un faisceau doré sur la mer"
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover object-[30%_center] sm:object-[35%_center]"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#06111C]/96 via-[#06111C]/52 to-[#06111C]/26" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#06111C]/18 to-[#06111C]/72" />
        </div>
      )}

      {/* Live Canvas ocean & lighthouse simulation */}
      <canvas
        ref={canvasRef}
        className={`relative z-10 block w-full h-full touch-none ${
          activeGame !== 'phare' || isTitle ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        aria-label="Zone de jeu Le Phare"
      />

      {/* Fluid Responsive Top HUD — clear spacing, zero overlapping labels */}
      {!isHub && !isTitle && activeGame === 'phare' && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-4 sm:px-6 pt-safe">
          <div className="flex items-center justify-between gap-3">
            {/* Left: Score & record */}
            <div className="flex flex-col min-w-0 shrink">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-mono-tabular text-xl sm:text-2xl font-semibold leading-none tracking-tight text-[#F4F1EA] truncate">
                  {formatScore(hud.score)}
                </span>
                {hud.combo >= 2 && (
                  <span className="font-mono-tabular text-xs font-semibold text-[#F2B84B] shrink-0">
                    ×{comboMult}
                  </span>
                )}
              </div>
            </div>

            {/* Center: Night number + slim progress bar */}
            <div className="flex flex-col items-center gap-1 text-center shrink-0">
              <span className="font-display text-xs sm:text-sm font-semibold leading-none text-[#F4F1EA] whitespace-nowrap">
                Nuit {hud.night}
              </span>
              <div className="h-1 w-16 sm:w-24 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full bg-[#F2B84B] transition-[width] duration-200"
                  style={{ width: `${Math.min(100, Math.round((hud.nightProgress / Math.max(1, hud.nightTarget)) * 100))}%` }}
                />
              </div>
            </div>

            {/* Right: Lives count + Pause only */}
            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <div
                className="flex items-center gap-1 px-2 h-9 rounded-lg bg-[#071624]/60 border border-white/10"
                aria-label={`Vies restantes : ${hud.lives} sur ${hud.maxLives}`}
              >
                <Flame
                  className={`w-4 h-4 shrink-0 ${hud.lives > 0 ? 'text-[#F2B84B] fill-[#F2B84B]/80' : 'text-white/25'}`}
                  aria-hidden="true"
                />
                <span className="font-mono-tabular text-xs font-semibold text-[#F4F1EA] leading-none">
                  {hud.lives}
                </span>
              </div>

              <button
                type="button"
                onClick={handleTogglePause}
                disabled={isUpgrade || isGameOver}
                className="flex items-center justify-center w-9 h-9 rounded-lg text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 disabled:opacity-35 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label={isPaused ? 'Reprendre' : 'Pause'}
              >
                {isPaused ? <Play className="w-[18px] h-[18px]" /> : <Pause className="w-[18px] h-[18px]" />}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Slim Boss HP Bar — strictly name + bar */}
      {isPlaying && hud.boss && (
        <div className="pointer-events-none fixed inset-x-0 top-[56px] sm:top-[60px] z-20 flex justify-center px-4">
          <div className="w-full max-w-[230px] sm:max-w-[280px] px-3 py-1.5 rounded-lg bg-[#071624]/78 backdrop-blur-sm border border-white/12">
            <div className="flex items-center justify-center gap-1.5 text-[11px] leading-none">
              <Skull
                className="w-3 h-3 shrink-0"
                style={{ color: getBossColor(hud.boss.kind) }}
                aria-hidden="true"
              />
              <span className="font-display font-semibold text-[#F4F1EA] truncate">
                {hud.boss.name}
              </span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full transition-[width] duration-100 rounded-full"
                style={{
                  width: `${Math.max(0, Math.min(100, Math.round((hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100)))}%`,
                  backgroundColor: getBossColor(hud.boss.kind),
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Mobile-first Bottom Power Dock — clean, intuitive, zero PC clutter */}
      {isPlaying && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3 sm:px-4 pb-safe">
          {hud.activeHint && (
            <div className="px-3.5 py-1.5 rounded-lg bg-[#071624]/86 backdrop-blur-sm border border-[#F2B84B]/28 text-xs leading-snug text-[#F4EAD2] text-center max-w-xs sm:max-w-sm">
              {hud.activeHint}
            </div>
          )}

          <div className="pointer-events-auto grid grid-cols-2 gap-2.5 w-full max-w-sm sm:max-w-md p-2 rounded-2xl bg-[#071624]/86 backdrop-blur-md border border-white/12 shadow-xl shadow-black/40">
            {/* Power 1: Laser rouge (timed cooldown like Onde) */}
            <button
              type="button"
              onClick={handleToggleFocus}
              disabled={focusActive || hud.oil < 1}
              className={`relative overflow-hidden flex flex-col justify-center min-h-[58px] px-3.5 py-2 rounded-xl border text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                focusActive
                  ? 'bg-[#DC2626]/32 border-[#F87171] text-[#FEE2E2] cursor-default'
                  : hud.oil >= 1
                  ? 'bg-[#EF4444] border-[#F87171] text-white hover:bg-[#DC2626] active:scale-[0.98] cursor-pointer'
                  : 'bg-white/[0.05] border-white/10 text-[#C6D3DC] cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold leading-none whitespace-nowrap">
                  <Flame className={`w-4 h-4 shrink-0 ${focusActive ? 'text-[#FCA5A5]' : hud.oil >= 1 ? 'text-white' : 'text-[#EF4444]/85'}`} aria-hidden="true" />
                  <span>Laser</span>
                </span>
                <span className="font-mono-tabular text-[11px] font-semibold leading-none shrink-0">
                  {focusActive
                    ? 'Actif'
                    : hud.oil >= 1
                      ? 'Prêt'
                      : `${Math.min(99, Math.floor(hud.oil * 100))}%`}
                </span>
              </div>
              <span
                className={`mt-1.5 text-[11px] leading-none truncate w-full ${
                  focusActive
                    ? 'text-[#FECACA] font-medium'
                    : hud.oil >= 1
                    ? 'text-white/90 font-medium'
                    : 'text-[#9BB0BE]'
                }`}
              >
                {focusActive ? 'Brûle brumes et boss' : hud.oil >= 1 ? 'Brûle brumes et mines' : 'En recharge'}
              </span>
              {(focusActive || hud.oil < 1) && (
                <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
                  <span
                    className={`block h-full ${
                      focusActive ? 'bg-[#FCA5A5]' : 'bg-[#EF4444]'
                    }`}
                    style={{
                      width: `${focusActive ? Math.max(0, Math.min(100, Math.round(hud.oil * 100))) : Math.min(99, Math.floor(hud.oil * 100))}%`,
                    }}
                  />
                </span>
              )}
            </button>

            {/* Power 2: Onde sonore (distinct sky-blue color) */}
            <button
              type="button"
              onClick={handleHorn}
              disabled={hud.hornCharge < 1}
              className={`relative overflow-hidden flex flex-col justify-center min-h-[58px] px-3.5 py-2 rounded-xl border text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                hud.hornCharge >= 1
                  ? 'bg-[#38BDF8] border-[#7DD3FC] text-[#062033] hover:bg-[#7DD3FC] active:scale-[0.98] cursor-pointer'
                  : 'bg-white/[0.05] border-white/10 text-[#C6D3DC] cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold leading-none whitespace-nowrap">
                  <Waves className={`w-4 h-4 shrink-0 ${hud.hornCharge >= 1 ? 'text-[#062033]' : 'text-[#38BDF8]/85'}`} aria-hidden="true" />
                  <span>Onde</span>
                </span>
                <span className="font-mono-tabular text-[11px] font-semibold leading-none shrink-0">
                  {hud.hornCharge >= 1 ? 'Prête' : `${Math.min(99, Math.floor(hud.hornCharge * 100))}%`}
                </span>
              </div>
              <span
                className={`mt-1.5 text-[11px] leading-none truncate w-full ${
                  hud.hornCharge >= 1 ? 'text-[#062033]/85 font-medium' : 'text-[#9BB0BE]'
                }`}
              >
                {hud.hornCharge >= 1 ? 'Repousse les dangers' : 'En recharge'}
              </span>
              {hud.hornCharge < 1 && (
                <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
                  <span
                    className="block h-full bg-[#38BDF8]"
                    style={{ width: `${Math.min(99, Math.floor(hud.hornCharge * 100))}%` }}
                  />
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Upgrade Frame — Info opens DIRECTLY inside this same frame with Close/Return */}
      {isUpgrade && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6 bg-[#06111C]/78 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl bg-[#0B1E30]/96 border border-[#F2B84B]/35 shadow-2xl shadow-black/55 overflow-hidden">
            {/* Top Frame Header: Name & Level directly at the top */}
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#091928]/80">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug">
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F4F1EA]">
                    {selectedInfoChoice ? selectedInfoChoice.title : 'Le Phare'}
                  </h2>
                  <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                  <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#F2B84B]">
                    {selectedInfoChoice
                      ? `Niv. ${selectedInfoChoice.level}`
                      : `Nuit ${hud.night}`}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#B8C7D1] truncate">
                  {selectedInfoChoice
                    ? selectedInfoChoice.statLabel
                    : `Nuit ${hud.night - 1} franchie · +${formatScore(hud.dawnBanner.bonus)} pts`}
                </p>
              </div>

              {selectedInfoChoice && (
                <button
                  type="button"
                  onClick={() => setOpenInfoId(null)}
                  className="flex items-center justify-center w-9 h-9 rounded-lg text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                  aria-label="Fermer la fiche"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {selectedInfoChoice ? (
              /* INSIDE-FRAME Info View: read full details & close back to the 4 choices */
              <div className="p-5 sm:p-6 bg-[#0C2032]">
                {(() => {
                  const InfoIcon = getUpgradeIcon(selectedInfoChoice.id);
                  return (
                    <div className="flex items-start gap-4">
                      <div
                        className="flex items-center justify-center w-12 h-12 rounded-xl bg-white/[0.06] border border-white/10 shrink-0"
                      >
                        <InfoIcon className="w-6 h-6" style={{ color: selectedInfoChoice.accent }} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold" style={{ color: selectedInfoChoice.accent }}>
                          {selectedInfoChoice.statLabel}
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#E2E8F0]">
                          {selectedInfoChoice.details}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                <div className="mt-6 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setOpenInfoId(null)}
                    className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-sm font-medium text-[#F4F1EA] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Retour</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectUpgrade(selectedInfoChoice.id)}
                    className="inline-flex items-center justify-center min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-semibold hover:bg-[#F7C766] active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                  >
                    Choisir
                  </button>
                </div>
              </div>
            ) : (
              /* 4-part compact divided grid directly inside the frame */
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/10">
                {hud.upgradeChoices.map((choice) => {
                  const Icon = getUpgradeIcon(choice.id);
                  return (
                    <div
                      key={choice.id}
                      className="flex flex-col justify-between p-3.5 sm:p-4 bg-[#0C2032]"
                    >
                      <div>
                        {/* Name & Level right at the top of each slot */}
                        <div className="flex items-start justify-between gap-1.5">
                          <h3 className="font-display text-sm sm:text-[15px] font-semibold leading-snug text-[#F4F1EA]">
                            {choice.title}
                          </h3>
                          <span className="font-mono-tabular text-[10px] font-semibold text-[#F2B84B] shrink-0 pt-0.5">
                            N.{choice.level}
                          </span>
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                          <Icon className="w-5 h-5 shrink-0" style={{ color: choice.accent }} aria-hidden="true" />
                          <span
                            className="text-[11px] font-medium leading-snug"
                            style={{ color: choice.accent }}
                          >
                            {choice.statLabel}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-white/10 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectUpgrade(choice.id)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#F2B84B] text-[#0A1826] text-xs font-semibold hover:bg-[#F7C766] active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                        >
                          Choisir
                        </button>

                        <button
                          type="button"
                          onClick={() => setOpenInfoId(choice.id)}
                          className="inline-flex items-center justify-center gap-1.5 w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-xs font-medium text-[#D9E4EA] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                        >
                          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Infos</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Complete Mobile-First Guide: Fonctionnalités + Astuces */}
      {guideOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#06111C]/82 backdrop-blur-sm">
          <div className="flex flex-col w-full max-w-md max-h-[86dvh] rounded-2xl bg-[#0C1F31] border border-white/12 shadow-2xl shadow-black/55 overflow-hidden">
            {/* Sticky header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#091928]/85 shrink-0">
              <div>
                <h2 className="font-display text-2xl font-semibold leading-tight text-[#F4F1EA]">
                  Aide &amp; Guide
                </h2>
                <p className="mt-0.5 text-xs text-[#9BB0BE]">
                  Fonctionnalités complètes et astuces pour survivre
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseGuide}
                className="flex items-center justify-center w-9 h-9 rounded-lg text-[#B8C7D1] hover:text-[#F4F1EA] hover:bg-white/10 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label="Fermer l’aide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs sm:text-sm">
              {/* Section 1: Fonctionnalités */}
              <section>
                <h3 className="font-display text-base font-semibold text-[#F2B84B]">
                  Fonctionnalités
                </h3>
                <div className="mt-2 divide-y divide-white/10">
                  <div className="flex items-start gap-3 py-2.5">
                    <Ship className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Navires à guider</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Glissez votre doigt sur la mer pour orienter la lumière. Les navires éclairés filent droit au port : <strong className="text-[#F4F1EA]">Barque</strong> (+100), <strong className="text-[#F4F1EA]">Voilier</strong> (+180, rapide et accélère la recharge), <strong className="text-[#F4F1EA]">Galion</strong> (+350, solide à 2 coups et rend <strong className="text-[#34D399]">+1 vie</strong>).
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Flame className="w-4 h-4 mt-0.5 text-[#EF4444] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Laser rouge (puissance temporaire)</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Une fois prêt, touchez <strong className="text-[#F87171]">Laser</strong> pour transformer le faisceau en laser rouge pendant quelques secondes. Il accélère les navires, brûle les <strong className="text-[#F4F1EA]">brumes noires</strong>, fait exploser les <strong className="text-[#F4F1EA]">mines</strong> et blesse fortement les boss, puis se recharge progressivement comme l’Onde.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Waves className="w-4 h-4 mt-0.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Onde sonore</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Se recharge progressivement (plus vite après chaque navire sauvé). Une fois prête, touchez <strong className="text-[#F4F1EA]">Onde</strong> pour repousser brumes et mines loin du phare, étourdir les ennemis et ouvrir une faille tactique sur les boss.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Flame className="w-4 h-4 mt-0.5 text-[#CF3D2E] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Dangers en mer</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        <strong className="text-[#F4F1EA]">Brume noire</strong> : poursuit les navires (ralentie par la lumière simple, détruite par le Laser). <strong className="text-[#F4F1EA]">Mine dérivante</strong> : explose au contact d’un navire. <strong className="text-[#F4F1EA]">Tourbillon</strong> : dévie navires et mines dès la nuit 3.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Droplet className="w-4 h-4 mt-0.5 text-[#F59E0B] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Coffre-lanterne doré</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Bouée lumineuse rare qui clignote avant de disparaître. Maintenez la lumière dessus pour gagner <strong className="text-[#F4F1EA]">+200 pts</strong>, doubler la vitesse de recharge du Laser et de l’Onde et éclairer tout l’océan.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Compass className="w-4 h-4 mt-0.5 text-[#34D399] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Rose des vents &amp; Vies</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Autour du port : les flèches dorées pointent les navires dans le noir, les points rouges les mines et les arcs turquoise les tourbillons. Vous avez 3 vies : regagnez-en en sauvant un <strong className="text-[#F4F1EA]">Galion</strong> ou en améliorant le <strong className="text-[#F4F1EA]">Port</strong>.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Skull className="w-4 h-4 mt-0.5 text-[#A855F7] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Boss des abysses (nuits 3, 6, 9, 12…)</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Après <strong className="text-[#F4F1EA]">2 nuits calmes</strong>, un boss apparaît à la 3e (nuits 3, 6, 9, 12…) avec sa propre ambiance sonore tout au long du combat : <strong className="text-[#F4F1EA]">Le Kraken</strong>, <strong className="text-[#F4F1EA]">Le Grand Requin</strong>, <strong className="text-[#F4F1EA]">Le Léviathan</strong> puis <strong className="text-[#F4F1EA]">Le Navire Pirate</strong>. Le cycle recommence ensuite plus fort.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Anchor className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Les 4 capacités progressives</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        À chaque aube, les mêmes 4 capacités évoluent progressivement : <strong className="text-[#F4F1EA]">Lentille</strong> (portée, largeur, ralentissement unique des brumes et des boss par la lumière simple, et brûlure), <strong className="text-[#F4F1EA]">Laser</strong> (durée et recharge du laser rouge), <strong className="text-[#F4F1EA]">Onde</strong> (vitesse et recul) et <strong className="text-[#F4F1EA]">Port</strong> (quai élargi, vitesse et +1 vie si blessé).
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 2: Astuces */}
              <section className="pt-2 border-t border-white/10">
                <h3 className="font-display text-base font-semibold text-[#F2B84B]">
                  Astuces
                </h3>
                <ul className="mt-2.5 space-y-2 leading-relaxed text-[#CBD6DE]">
                  <li>
                    <strong className="text-[#F4F1EA]">Enchaînez les sauvetages</strong> : faire accoster plusieurs navires sans trop attendre fait monter votre multiplicateur jusqu’à <strong className="text-[#F2B84B]">×5</strong>.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Exploitez les mines</strong> : chauffez une mine près d’une brume ou d’une autre mine avec le Laser pour nettoyer toute la zone en réaction en chaîne.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Choisissez bien le timing</strong> : gardez le Laser rouge pour une vague de brumes, une mine dangereuse ou un boss étourdi.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Contre Le Kraken</strong> : déclenchez l’<strong className="text-[#38BDF8]">Onde</strong> pour effacer son encre noire et rétracter ses tentacules, puis brûlez son corps au <strong className="text-[#F87171]">Laser</strong>.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Contre Le Grand Requin</strong> : guettez la ligne rouge qui annonce sa charge ; coupez son élan avec l’<strong className="text-[#38BDF8]">Onde</strong> pour l’étourdir et lui infliger de lourds dégâts au <strong className="text-[#F87171]">Laser</strong>.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Contre Le Léviathan</strong> : lancez le <strong className="text-[#F87171]">Laser</strong> sur son cœur lumineux et éliminez vite les brumes qu’il invoque avec l’<strong className="text-[#38BDF8]">Onde</strong>.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Contre Le Navire Pirate</strong> : repoussez ses salves de mines avec l’<strong className="text-[#38BDF8]">Onde</strong> ou faites-les exploser au <strong className="text-[#F87171]">Laser</strong> près de sa coque.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Priorisez les Galions blessés</strong> : ils rapportent beaucoup de points et réparent une vie perdue dès leur arrivée au quai.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Ciblez les coffres-lanternes</strong> : dès qu’un coffre clignote, éclairez-le vite avant qu’il ne coule.
                  </li>
                </ul>
              </section>
            </div>

            {/* Sticky footer */}
            <div className="px-5 py-3.5 border-t border-white/10 bg-[#091928]/85 shrink-0">
              <button
                type="button"
                onClick={handleCloseGuide}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-semibold hover:bg-[#F7C766] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Platform Hub — Escale Arcadia app shell */}
      {isHub && (
        <PlatformHub
          activeTab={hubTab}
          onTabChange={setHubTab}
          stats={savedStats}
          onPlayPhare={handlePlayFromHub}
          onPlaySurf={handlePlaySurfFromHub}
          onPlayBlocks={handlePlayBlocksFromHub}
          onPlayCosmos2048={handlePlayCosmos2048FromHub}
          onPlaySnake={handlePlaySnakeFromHub}
          onPlayBrick={() => launchGame('brick')}
          onPlayFlappy={() => launchGame('flappy')}
          onPlayJump={() => launchGame('jump')}
          onPrefetchGame={prefetchGame}
        />
      )}

      {/* Marée Vive 2D Surf Runner */}
      {activeGame === 'surf' && (
        <Suspense fallback={<GameLoadingFallback label="Marée Vive" accent="#FB923C" />}>
          <SurfGameView onExitToHub={handleReturnToHub} />
        </Suspense>
      )}

      {/* Blocs Cosmos 10x10 Block Puzzle */}
      {activeGame === 'blocks' && (
        <Suspense fallback={<GameLoadingFallback label="Blocs Cosmos" accent="#A78BFA" />}>
          <BlocksGameView onExitToHub={handleReturnToHub} />
        </Suspense>
      )}

      {/* 2048 Cosmos 4x4 Cosmic Tile Merge */}
      {activeGame === 'cosmos2048' && (
        <Suspense fallback={<GameLoadingFallback label="2048 Cosmos" accent="#38BDF8" />}>
          <Cosmos2048View onExitToHub={handleReturnToHub} />
        </Suspense>
      )}

      {/* Snake Nebula Neon Arcade Serpent */}
      {activeGame === 'snake' && (
        <Suspense fallback={<GameLoadingFallback label="Snake Nebula" accent="#34D399" />}>
          <SnakeGameView onExitToHub={handleReturnToHub} />
        </Suspense>
      )}

      {/* Casse-Briques Cosmos */}
      {activeGame === 'brick' && (
        <Suspense fallback={<GameLoadingFallback label="Casse-Briques Cosmos" accent="#FB7185" />}>
          <BrickGameView onExitToHub={handleReturnToHub} />
        </Suspense>
      )}

      {/* Vol Stellaire */}
      {activeGame === 'flappy' && (
        <Suspense fallback={<GameLoadingFallback label="Vol Stellaire" accent="#FACC15" />}>
          <FlappyGameView onExitToHub={handleReturnToHub} />
        </Suspense>
      )}

      {/* Jump Cosmos */}
      {activeGame === 'jump' && (
        <Suspense fallback={<GameLoadingFallback label="Jump Cosmos" accent="#34D399" />}>
          <JumpGameView onExitToHub={handleReturnToHub} />
        </Suspense>
      )}

      {/* Le Phare Dedicated Title Menu */}
      {isTitle && (
        <section className="fixed inset-0 z-30 flex flex-col justify-between overflow-y-auto">
          <div className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-8 pt-safe">
            <button
              type="button"
              onClick={handleReturnToHub}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#091826]/70 border border-white/12 text-xs sm:text-sm text-[#E2E8F0] hover:text-[#F4F1EA] hover:bg-[#0D2032] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Escale</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenGuide}
                className="flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#091826]/65 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <HelpCircle className="w-4 h-4" />
                <span>Guide</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="flex items-center justify-center min-w-[40px] min-h-[40px] px-2.5 py-2 rounded-lg bg-[#091826]/65 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label={hud.muted ? 'Activer le son' : 'Couper le son'}
              >
                {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col items-start md:items-end justify-end px-5 sm:px-12 lg:px-16 pb-safe">
            <div className="w-full max-w-lg md:text-right pb-6 sm:pb-10 lg:pb-12">
              <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-semibold tracking-tight text-[#F4F1EA] [text-wrap:balance] drop-shadow-sm">
                Le Phare
              </h1>
              <p className="mt-2.5 text-sm sm:text-lg leading-relaxed text-[#E2E8F0]">
                Guidez les navires jusqu’au port, brûlez la brume avec le laser rouge et repoussez les dangers grâce à l’onde bleue.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center md:justify-end gap-3">
                <button
                  type="button"
                  onClick={handleStart}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-8 py-3 rounded-xl bg-[#F2B84B] text-[#0A1826] text-base font-semibold hover:bg-[#F7C766] active:scale-[0.98] transition-all duration-150 shadow-lg shadow-black/30 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#091826] focus-visible:ring-[#F2B84B]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Lancer le jeu</span>
                </button>

                {(savedStats.highScore > 0 || savedStats.totalRescued > 0) && (
                  <div className="flex flex-wrap items-center md:justify-end gap-x-2.5 gap-y-1 font-mono-tabular text-xs sm:text-sm text-[#D9E4EA]">
                    <span>Record {formatScore(savedStats.highScore)}</span>
                    <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                    <span>Nuit max {savedStats.bestNight}</span>
                    {savedStats.totalRescued > 0 && (
                      <>
                        <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                        <span>{savedStats.totalRescued} sauvés</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Pause Overlay */}
      {isPaused && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-5 bg-[#06111C]/74 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-[#0D2032] border border-white/12 p-6 text-center shadow-2xl shadow-black/45">
            <h2 className="font-editorial text-3xl font-bold text-[#F4F1EA]">Pause</h2>
            <p className="mt-2 text-sm text-[#CBD6DE]">
              Nuit {hud.night} · {hud.nightLabel} · {formatScore(hud.score)} pts
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleTogglePause}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full px-6 py-2.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-semibold hover:bg-[#F7C766] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Reprendre</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenGuide}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Guide</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                >
                  {hud.muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
                  <span>{hud.muted ? 'Son off' : 'Son on'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] w-full px-6 py-2.5 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Recommencer</span>
              </button>

              <button
                type="button"
                onClick={handleReturnToGameMenu}
                className="min-h-[42px] w-full px-4 py-2 text-sm text-[#C6D3DC] hover:text-[#F4F1EA] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B] rounded-xl"
              >
                Menu du jeu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sponsored Ad Card shown immediately on Game Over with zero flash */}
      {isGameOver && activeSponsoredAd && !sponsoredDismissed && (
        <SponsoredInterstitialModal
          ad={activeSponsoredAd}
          score={hud.score}
          night={hud.night}
          onDismiss={() => setSponsoredDismissed(true)}
        />
      )}

      {/* Game Over Modal */}
      {showGameOverSummary && (
        <div className="fixed inset-0 z-30 flex items-start sm:items-center justify-center p-3 sm:p-5 bg-[#06111C]/78 backdrop-blur-sm overflow-y-auto no-scrollbar">
          <div className="w-full max-w-[392px] my-auto rounded-2xl bg-[#0D2032] border border-white/12 p-5 sm:p-6 text-center shadow-2xl shadow-black/45">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-grad-sunset">Naufrage</h2>
            <p className="mt-1 text-xs sm:text-sm text-[#CBD6DE]">
              {hud.isNewRecord ? 'Nouveau record personnel.' : 'Partie terminée.'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-y-3 gap-x-5 py-3.5 border-y border-white/10 text-left">
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Score final</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F2B84B]">
                  {formatScore(hud.score)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Record</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F4F1EA]">
                  {formatScore(hud.highScore)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Navires sauvés</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#F4F1EA]">
                  {hud.rescuedTotal}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Nuit atteinte</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#F4F1EA]">
                  {hud.night}
                </div>
              </div>
            </div>

            {/* Separate square cards for Cosmos earned and XP earned */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#F2B84B]/10 border border-[#F2B84B]/30 px-3 py-3.5 flex flex-col items-center justify-center">
                <div className="text-[11px] font-medium text-[#E5C98B]">Cosmos</div>
                <div
                  className={`mt-1 inline-flex items-center justify-center gap-1.5 font-display font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#F2B84B] transition-transform duration-200 ${
                    displayedCosmos === earnedCosmos && earnedCosmos > 0 ? 'scale-105' : 'scale-100'
                  }`}
                >
                  <span>+{displayedCosmos.toLocaleString('fr-FR')}</span>
                  <CosmosCoin size={21} glow />
                </div>
              </div>

              <div className="rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 px-3 py-3.5 flex flex-col items-center justify-center">
                <div className="text-[11px] font-medium text-[#93D5F7]">XP</div>
                <div className="mt-1 font-display font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#7DD3FC]">
                  +{earnedXp.toLocaleString('fr-FR')} XP
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-col sm:flex-row items-center gap-2">
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:flex-1 px-5 py-2 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-semibold hover:bg-[#F7C766] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={handleReturnToGameMenu}
                className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                Menu du jeu
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}
