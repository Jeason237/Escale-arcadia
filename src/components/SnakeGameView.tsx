import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Flame,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { addCosmos, pickSponsoredAdForRun, type PromotedAd } from '../ads/adStore';
import snakeCoverImg from '../assets/images/snake_nebula_cover.webp';
import { useAuth } from '../contexts/AuthContext';
import { awardXp } from '../game/xpStore';
import { recordCloudGameRun } from '../lib/supabaseService';
import { snakeAudio } from '../snake/audio';
import { computeSnakeRewards, SnakeNebulaEngine } from '../snake/engine';
import {
  loadSnakeSave,
  persistSnakeSave,
  type SnakeDir,
  type SnakeGameState,
  type SnakeHudSnapshot,
  type SnakeSaveStats,
} from '../snake/types';
import { CosmicBackdrop } from './CosmicBackdrop';
import { CosmosCoin } from './CosmosCoin';
import { SponsoredInterstitialModal } from './SponsoredInterstitialModal';

interface SnakeGameViewProps {
  onExitToHub: () => void;
}

const INITIAL_HUD: SnakeHudSnapshot = {
  score: 0,
  length: 3,
  starsCollected: 0,
  level: 1,
  combo: 0,
  bonusTimeLeft: 0,
};

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

export function SnakeGameView({ onExitToHub }: SnakeGameViewProps) {
  const { user, isAdmin, refreshProfile } = useAuth();
  const [save, setSave] = useState<SnakeSaveStats>(() => {
    const loaded = loadSnakeSave();
    snakeAudio.muted = loaded.muted;
    return loaded;
  });

  const [gameState, setGameState] = useState<SnakeGameState>('TITLE_MENU');
  const [hud, setHud] = useState<SnakeHudSnapshot>(INITIAL_HUD);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideReturnState, setGuideReturnState] = useState<SnakeGameState | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  // End-of-run rewards & sponsored ad
  const [activeSponsoredAd, setActiveSponsoredAd] = useState<PromotedAd | null>(null);
  const [sponsoredDismissed, setSponsoredDismissed] = useState(false);
  const [gameOverResolved, setGameOverResolved] = useState(false);
  const [earnedCosmos, setEarnedCosmos] = useState(0);
  const [displayedCosmos, setDisplayedCosmos] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SnakeNebulaEngine | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const rewardsAwardedRef = useRef(false);

  const finalizeGameOver = useCallback(
    (finalHud: SnakeHudSnapshot) => {
      if (rewardsAwardedRef.current) return;
      rewardsAwardedRef.current = true;
      setHud(finalHud);

      const { cosmos, xp } = computeSnakeRewards({
        score: finalHud.score,
        length: finalHud.length,
        starsCollected: finalHud.starsCollected,
      });

      if (cosmos > 0) addCosmos(cosmos);
      awardXp('snake', xp);

      if (user) {
        void recordCloudGameRun({
          game: 'snake',
          score: finalHud.score,
          distance: finalHud.length,
          night: finalHud.level,
          coins: finalHud.starsCollected,
          cosmosEarned: cosmos,
          xpEarned: xp,
        }).then(() => refreshProfile());
      }

      setSave((prev) => {
        const brokeRecord = finalHud.score > prev.highScore;
        setIsNewRecord(brokeRecord);
        const entry = {
          id: `snk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          score: finalHud.score,
          length: finalHud.length,
          stars: finalHud.starsCollected,
          level: finalHud.level,
          date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
        };
        const nextLeaderboard =
          finalHud.score > 0
            ? [...prev.leaderboard, entry]
                .sort((a, b) => b.score - a.score || b.length - a.length)
                .slice(0, 12)
            : prev.leaderboard;
        const next: SnakeSaveStats = {
          ...prev,
          highScore: Math.max(prev.highScore, finalHud.score),
          bestLength: Math.max(prev.bestLength, finalHud.length),
          bestLevel: Math.max(prev.bestLevel, finalHud.level),
          totalStars: prev.totalStars + finalHud.starsCollected,
          gamesPlayed: prev.gamesPlayed + 1,
          leaderboard: nextLeaderboard,
        };
        persistSnakeSave(next);
        return next;
      });

      const ad = isAdmin ? null : pickSponsoredAdForRun();
      setActiveSponsoredAd(ad);
      setSponsoredDismissed(false);
      setEarnedCosmos(cosmos);
      setDisplayedCosmos(0);
      setEarnedXp(xp);
      setGameOverResolved(true);
      setGameState('GAME_OVER');
    },
    [isAdmin, refreshProfile, user],
  );

  const finalizeRef = useRef(finalizeGameOver);
  finalizeRef.current = finalizeGameOver;

  // Mount / unmount engine when leaving TITLE_MENU
  useEffect(() => {
    if (gameState === 'TITLE_MENU') return;
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) return;
    const engine = new SnakeNebulaEngine(
      canvas,
      (snapshot) => setHud(snapshot),
      (snapshot) => {
        window.setTimeout(() => {
          finalizeRef.current(snapshot);
        }, 280);
      },
    );
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [gameState === 'TITLE_MENU']);

  useEffect(() => {
    if (gameState === 'PLAYING') {
      engineRef.current?.setPaused(false);
    } else if (gameState === 'PAUSED') {
      engineRef.current?.setPaused(true);
    }
  }, [gameState]);

  const startNewGame = useCallback(() => {
    snakeAudio.unlock();
    rewardsAwardedRef.current = false;
    setIsNewRecord(false);
    setHud(INITIAL_HUD);
    setActiveSponsoredAd(null);
    setSponsoredDismissed(false);
    setGameOverResolved(false);
    setEarnedCosmos(0);
    setDisplayedCosmos(0);
    setEarnedXp(0);
    setGuideOpen(false);
    setGuideReturnState(null);

    if (engineRef.current) {
      engineRef.current.start();
    }
    setGameState('PLAYING');
  }, []);

  const handleReturnToTitle = useCallback(() => {
    engineRef.current?.dispose();
    engineRef.current = null;
    setGuideOpen(false);
    setGuideReturnState(null);
    setGameState('TITLE_MENU');
  }, []);

  const handleOpenGuide = () => {
    setGuideReturnState(gameState);
    setGuideOpen(true);
    if (gameState === 'PLAYING') setGameState('PAUSED');
  };

  const handleCloseGuide = () => {
    setGuideOpen(false);
    if (guideReturnState === 'PLAYING') setGameState('PLAYING');
    setGuideReturnState(null);
  };

  const toggleMute = () => {
    setSave((prev) => {
      const nextMuted = !prev.muted;
      snakeAudio.muted = nextMuted;
      const next = { ...prev, muted: nextMuted };
      persistSnakeSave(next);
      return next;
    });
  };

  const sendDirection = useCallback((dir: SnakeDir) => {
    snakeAudio.unlock();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(6);
      }
    } catch {
      // ignore unsupported vibration API
    }
    engineRef.current?.queueDirection(dir);
  }, []);

  // Keyboard arrows / WASD
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      let dir: SnakeDir | null = null;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dir = 'up';
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dir = 'down';
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dir = 'left';
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dir = 'right';
      else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setGameState('PAUSED');
        return;
      }
      if (dir) {
        e.preventDefault();
        sendDirection(dir);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, sendDirection]);

  // Ultra-responsive touch swipe with pointer capture (14px threshold for instant zig-zags)
  const handleSwipeStart = (e: React.PointerEvent<HTMLElement>) => {
    if (gameState !== 'PLAYING') return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore unsupported capture
    }
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleSwipeMove = (e: React.PointerEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    if (!start || gameState !== 'PLAYING') return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      sendDirection(dx > 0 ? 'right' : 'left');
    } else {
      sendDirection(dy > 0 ? 'down' : 'up');
    }
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleSwipeEnd = () => {
    swipeStartRef.current = null;
  };

  const showGameOverSummary =
    gameState === 'GAME_OVER' && gameOverResolved && (!activeSponsoredAd || sponsoredDismissed);

  useEffect(() => {
    if (!showGameOverSummary) return;
    if (earnedCosmos <= 0) {
      setDisplayedCosmos(0);
      return;
    }
    let rafId = 0;
    let startTime = 0;
    const duration = Math.min(1800, Math.max(850, earnedCosmos * 18));
    setDisplayedCosmos(0);

    const step = (now: number) => {
      if (!startTime) startTime = now;
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayedCosmos(Math.round(eased * earnedCosmos));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [earnedCosmos, showGameOverSummary]);

  const isTitle = gameState === 'TITLE_MENU';
  const isPlaying = gameState === 'PLAYING';
  const isPaused = gameState === 'PAUSED';

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#050C14] text-[#F4F1EA] select-none touch-none">
      {/* Background */}
      {isTitle ? (
        <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
          {!coverFailed ? (
            <img
              src={snakeCoverImg}
              alt=""
              loading="eager"
              decoding="sync"
              onError={() => setCoverFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#064E3B] via-[#0B1D2E] to-[#050C14]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#050C14]/96 via-[#050C14]/48 to-[#050C14]/22" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#050C14]/16 to-[#050C14]/74" />
        </div>
      ) : (
        <CosmicBackdrop />
      )}

      {/* Title Screen — Uniform with Escale Arcadia games */}
      {isTitle && (
        <section className="fixed inset-0 z-30 flex flex-col justify-between overflow-y-auto no-scrollbar">
          <div className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-8 pt-safe">
            <button
              type="button"
              onClick={onExitToHub}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/76 border border-white/12 text-xs sm:text-sm text-[#E2E8F0] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Escale</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenGuide}
                className="flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                <span>Guide</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex items-center justify-center min-w-[40px] min-h-[40px] px-2.5 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                aria-label={save.muted ? 'Activer le son' : 'Couper le son'}
              >
                {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col items-start md:items-end justify-end px-5 sm:px-12 lg:px-16 pb-safe">
            <div className="w-full max-w-lg md:text-right pb-6 sm:pb-10 lg:pb-12">
              <h1 className="font-editorial text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-[#FAF8F4] [text-wrap:balance] drop-shadow-sm">
                Snake{' '}
                <span className="font-script font-bold text-[1.12em] text-[#34D399] pr-1">
                  Nebula
                </span>
              </h1>
              <p className="mt-2.5 text-sm sm:text-lg leading-relaxed text-[#E2E8F0]">
                Pilotez votre serpent d’énergie à travers la nébuleuse. Avalez étoiles et comètes dorées, évitez les astéroïdes de cristal et décrochez des Cosmos.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center md:justify-end gap-3">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-8 py-3 rounded-xl bg-[#34D399] text-[#051A13] text-base font-semibold hover:bg-[#6EE7B7] active:scale-[0.98] transition-all duration-150 shadow-lg shadow-black/35 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0B12] focus-visible:ring-[#34D399]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Lancer le jeu</span>
                </button>

                {save.highScore > 0 && (
                  <div className="flex flex-wrap items-center md:justify-end gap-x-2.5 gap-y-1 font-mono-tabular text-xs sm:text-sm text-[#E2E8F0]">
                    <span>Record {formatNum(save.highScore)} pts</span>
                    <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                    <span>Long. {formatNum(save.bestLength)}</span>
                  </div>
                )}
              </div>

              <p className="mt-4 text-xs text-[#E2E8F0]/75">
                Glissez pour tourner ou utilisez la croix · Gains Cosmos &amp; XP en fin de partie
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Active Gameplay HUD */}
      {isPlaying && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-3 sm:px-6 pt-safe">
          <div className="flex items-start justify-between gap-2">
            <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#0D101B]/78 backdrop-blur-md border border-white/12 px-3 sm:px-3.5 py-2 shadow-lg shadow-black/30">
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Score</div>
                <div className="font-mono-tabular text-sm sm:text-lg font-semibold leading-none text-[#F4F1EA]">
                  {formatNum(hud.score)}
                </div>
              </div>
              <div className="h-6 w-px bg-white/12" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Record</div>
                <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#F2B84B]">
                  {formatNum(Math.max(save.highScore, hud.score))}
                </div>
              </div>
              <div className="h-6 w-px bg-white/12" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Long.</div>
                <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#34D399]">
                  {formatNum(hud.length)}
                </div>
              </div>
              <div className="h-6 w-px bg-white/12" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Niv.</div>
                <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#7DD3FC]">
                  {hud.level}
                </div>
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/76 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                aria-label={save.muted ? 'Activer le son' : 'Couper le son'}
              >
                {save.muted ? (
                  <VolumeX className="w-[18px] h-[18px]" />
                ) : (
                  <Volume2 className="w-[18px] h-[18px]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setGameState('PAUSED')}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/76 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                aria-label="Pause"
              >
                <Pause className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Active Arena & Ergonomic D-pad */}
      {!isTitle && (
        <main
          aria-label="Zone de jeu Snake Nebula"
          onPointerDown={handleSwipeStart}
          onPointerMove={handleSwipeMove}
          onPointerUp={handleSwipeEnd}
          onPointerCancel={handleSwipeEnd}
          className="relative z-10 flex h-full w-full flex-col items-center justify-center px-3 sm:px-6 pt-20 pb-safe gap-3"
        >
          {/* Optional live bonus status */}
          <div className="h-5 flex items-center justify-center gap-3 text-xs font-mono-tabular">
            {hud.combo >= 2 && (
              <span className="inline-flex items-center gap-1 font-bold text-[#FDBA74]">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                Combo ×{hud.combo}
              </span>
            )}
            {hud.bonusTimeLeft > 0 && (
              <span className="inline-flex items-center gap-1 font-bold text-[#FDE047]">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Comète active !
              </span>
            )}
          </div>

          <div className="relative w-full max-w-[min(94vw,420px,54dvh)] aspect-square rounded-2xl border-2 border-[#34D399]/35 bg-[#070E1A] overflow-hidden shadow-2xl shadow-black/55">
            <canvas
              ref={canvasRef}
              className="block h-full w-full touch-none"
              aria-label="Arène Snake Nebula"
            />
          </div>

          {/* Ergonomic rapid-tap directional pad */}
          <div className="grid grid-cols-3 gap-2 w-[204px] sm:w-[216px] shrink-0">
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                sendDirection('up');
              }}
              aria-label="Aller en haut"
              className="flex h-14 items-center justify-center rounded-xl border border-white/14 bg-[#0D101B]/88 text-[#D9E4EA] active:bg-[#34D399]/30 active:text-[#6EE7B7] active:scale-95 transition-transform touch-none"
            >
              <ArrowUp className="w-6 h-6" />
            </button>
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                sendDirection('left');
              }}
              aria-label="Aller à gauche"
              className="flex h-14 items-center justify-center rounded-xl border border-white/14 bg-[#0D101B]/88 text-[#D9E4EA] active:bg-[#34D399]/30 active:text-[#6EE7B7] active:scale-95 transition-transform touch-none"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                sendDirection('down');
              }}
              aria-label="Aller en bas"
              className="flex h-14 items-center justify-center rounded-xl border border-white/14 bg-[#0D101B]/88 text-[#D9E4EA] active:bg-[#34D399]/30 active:text-[#6EE7B7] active:scale-95 transition-transform touch-none"
            >
              <ArrowDown className="w-6 h-6" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                sendDirection('right');
              }}
              aria-label="Aller à droite"
              className="flex h-14 items-center justify-center rounded-xl border border-white/14 bg-[#0D101B]/88 text-[#D9E4EA] active:bg-[#34D399]/30 active:text-[#6EE7B7] active:scale-95 transition-transform touch-none"
            >
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>
        </main>
      )}

      {/* Pause Overlay */}
      {isPaused && !guideOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-[#07080E]/78 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="snake-pause-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#111524] border border-white/12 p-6 text-center shadow-2xl shadow-black/50">
            <h2 id="snake-pause-title" className="font-editorial text-3xl font-bold text-[#F4F1EA]">
              Pause
            </h2>
            <p className="mt-2 font-mono-tabular text-sm text-[#CBD6DE]">
              {formatNum(hud.score)} pts · Long. {formatNum(hud.length)} · Niv. {hud.level}
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full px-6 py-2.5 rounded-xl bg-[#34D399] text-[#051A13] text-sm font-semibold hover:bg-[#6EE7B7] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Reprendre</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenGuide}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Guide</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                >
                  {save.muted ? (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{save.muted ? 'Son off' : 'Son on'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={startNewGame}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] w-full px-6 py-2.5 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Recommencer</span>
              </button>

              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[42px] w-full px-4 py-2 text-sm text-[#C6D3DC] hover:text-[#F4F1EA] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] rounded-xl"
              >
                Menu du jeu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guide Modal */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07080E]/86 backdrop-blur-sm"
          onClick={handleCloseGuide}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="snake-guide-title"
            className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-2xl bg-[#111524] border border-white/14 shadow-2xl shadow-black/55 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#0D101B]/85 shrink-0">
              <div>
                <h2 id="snake-guide-title" className="font-editorial text-xl font-bold text-[#F4F1EA]">
                  Guide · Snake Nebula
                </h2>
                <p className="text-xs text-[#9BB0BE]">Serpent lumineux spatial</p>
              </div>
              <button
                type="button"
                onClick={handleCloseGuide}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                aria-label="Fermer le guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-5 text-xs sm:text-sm">
              <section>
                <h3 className="font-display text-base font-semibold text-[#34D399]">
                  Fonctionnalités
                </h3>
                <div className="mt-2 divide-y divide-white/10">
                  <div className="flex items-start gap-3 py-2.5">
                    <Sparkles className="w-4 h-4 mt-0.5 text-[#34D399] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Étoiles &amp; Comètes dorées</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Les <strong className="text-[#6EE7B7]">étoiles émeraude</strong> vous font grandir et enchaîner les combos. Les <strong className="text-[#FDE047]">comètes dorées</strong> apparaissent temporairement et offrent +180 pts bonus.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 py-2.5">
                    <Flame className="w-4 h-4 mt-0.5 text-[#FB923C] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Niveaux &amp; Astéroïdes</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Toutes les 5 étoiles, vous passez au niveau supérieur : le serpent accélère légèrement et un <strong className="text-[#CBD6DE]">astéroïde cristallin</strong> apparaît à distance sûre de votre tête.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 py-2.5">
                    <Compass className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Pièces Cosmos &amp; XP</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        À partir de 120 pts ou 3 étoiles collectées, vos <strong className="text-[#F2B84B]">Cosmos</strong> et votre <strong className="text-[#7DD3FC]">XP</strong> sont calculés sur la même échelle généreuse que les autres jeux d’Escale Arcadia.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="pt-2 border-t border-white/10">
                <h3 className="font-display text-base font-semibold text-[#F2B84B]">Astuces</h3>
                <ul className="mt-2.5 space-y-2 leading-relaxed text-[#CBD6DE]">
                  <li>
                    <strong className="text-[#F4F1EA]">Contrôle fluide :</strong> glissez n’importe où sur l’écran ou tapotez la croix directionnelle en bas. Les virages rapides sont mis en file d’attente pour ne jamais rater un tournant.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Gardez vos bords ouverts :</strong> longez l’extérieur en spirale quand le serpent devient long pour éviter de vous enfermer.
                  </li>
                </ul>
              </section>
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-[#0D101B]/85 shrink-0">
              <button
                type="button"
                onClick={handleCloseGuide}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#34D399] text-[#051A13] text-sm font-semibold hover:bg-[#6EE7B7] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sponsored Ad Card */}
      {gameState === 'GAME_OVER' && activeSponsoredAd && !sponsoredDismissed && (
        <SponsoredInterstitialModal
          ad={activeSponsoredAd}
          score={hud.score}
          night={hud.level}
          statLine={`Longueur ${formatNum(hud.length)} · Niv. ${hud.level} · Score ${formatNum(hud.score)}`}
          onDismiss={() => setSponsoredDismissed(true)}
        />
      )}

      {/* Game Over Summary */}
      {showGameOverSummary && (
        <div
          className="fixed inset-0 z-40 flex items-start sm:items-center justify-center p-3 sm:p-5 bg-[#07080E]/80 backdrop-blur-sm overflow-y-auto no-scrollbar"
          role="dialog"
          aria-modal="true"
          aria-labelledby="snake-gameover-title"
        >
          <div className="w-full max-w-[392px] my-auto rounded-2xl bg-[#111524] border border-white/12 p-5 sm:p-6 text-center shadow-2xl shadow-black/50">
            <h2
              id="snake-gameover-title"
              className="font-editorial text-2xl sm:text-3xl font-bold text-[#34D399]"
            >
              Partie terminée
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#CBD6DE]">
              {isNewRecord
                ? 'Nouveau record personnel.'
                : 'Collision dans la nébuleuse.'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-y-3 gap-x-5 py-3.5 border-y border-white/10 text-left">
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Score</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F2B84B]">
                  {formatNum(hud.score)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Record</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F4F1EA]">
                  {formatNum(save.highScore)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Longueur</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#34D399]">
                  {formatNum(hud.length)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Niveau atteint</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#7DD3FC]">
                  Niv. {hud.level}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#F2B84B]/10 border border-[#F2B84B]/30 px-3 py-3.5 flex flex-col items-center justify-center">
                <div className="text-[11px] font-medium text-[#E5C98B]">Cosmos</div>
                <div
                  className={`mt-1 inline-flex items-center justify-center gap-1.5 font-display font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#F2B84B] transition-transform duration-200 ${
                    displayedCosmos === earnedCosmos && earnedCosmos > 0 ? 'scale-105' : 'scale-100'
                  }`}
                >
                  <span>+{formatNum(displayedCosmos)}</span>
                  <CosmosCoin size={21} glow />
                </div>
              </div>

              <div className="rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 px-3 py-3.5 flex flex-col items-center justify-center">
                <div className="text-[11px] font-medium text-[#93D5F7]">XP</div>
                <div className="mt-1 font-display font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#7DD3FC]">
                  +{formatNum(earnedXp)} XP
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-col sm:flex-row items-center gap-2">
              <button
                type="button"
                onClick={startNewGame}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:flex-1 px-5 py-2 rounded-xl bg-[#34D399] text-[#051A13] text-sm font-semibold hover:bg-[#6EE7B7] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                Menu du jeu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
