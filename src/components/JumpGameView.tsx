import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Compass,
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
import jumpCoverImg from '../assets/images/jump_cosmos_cover.webp';
import { useAuth } from '../contexts/AuthContext';
import { awardXp } from '../game/xpStore';
import { computeJumpRewards, jumpAudio, JumpCosmosEngine } from '../jump/engine';
import {
  loadJumpSave,
  persistJumpSave,
  type JumpGameState,
  type JumpHudSnapshot,
  type JumpSaveStats,
} from '../jump/types';
import { recordCloudGameRun } from '../lib/supabaseService';
import { CosmicBackdrop } from './CosmicBackdrop';
import { CosmosCoin } from './CosmosCoin';
import { SponsoredInterstitialModal } from './SponsoredInterstitialModal';

interface JumpGameViewProps {
  onExitToHub: () => void;
}

const INITIAL_HUD: JumpHudSnapshot = { score: 0, altitude: 0, stars: 0 };

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

export function JumpGameView({ onExitToHub }: JumpGameViewProps) {
  const { user, isAdmin, refreshProfile } = useAuth();
  const [save, setSave] = useState<JumpSaveStats>(() => {
    const loaded = loadJumpSave();
    jumpAudio.muted = loaded.muted;
    return loaded;
  });

  const [gameState, setGameState] = useState<JumpGameState>('TITLE_MENU');
  const [hud, setHud] = useState<JumpHudSnapshot>(INITIAL_HUD);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideReturnState, setGuideReturnState] = useState<JumpGameState | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  const [activeSponsoredAd, setActiveSponsoredAd] = useState<PromotedAd | null>(null);
  const [sponsoredDismissed, setSponsoredDismissed] = useState(false);
  const [gameOverResolved, setGameOverResolved] = useState(false);
  const [earnedCosmos, setEarnedCosmos] = useState(0);
  const [displayedCosmos, setDisplayedCosmos] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<JumpCosmosEngine | null>(null);
  const rewardsAwardedRef = useRef(false);
  const dragPointerRef = useRef<{ id: number; lastX: number } | null>(null);

  const finalizeGameOver = useCallback(
    (finalHud: JumpHudSnapshot) => {
      if (rewardsAwardedRef.current) return;
      rewardsAwardedRef.current = true;
      setHud(finalHud);

      const { cosmos, xp } = computeJumpRewards({
        altitude: finalHud.altitude,
        stars: finalHud.stars,
      });

      if (cosmos > 0) addCosmos(cosmos);
      awardXp('jump', xp);

      if (user) {
        void recordCloudGameRun({
          game: 'jump',
          score: finalHud.score,
          night: finalHud.altitude,
          coins: finalHud.stars,
          cosmosEarned: cosmos,
          xpEarned: xp,
        }).then(() => refreshProfile());
      }

      setSave((prev) => {
        setIsNewRecord(finalHud.score > prev.highScore);
        const entry = {
          id: `jmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          score: finalHud.score,
          altitude: finalHud.altitude,
          stars: finalHud.stars,
          date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
        };
        const nextLb =
          finalHud.score > 0
            ? [...prev.leaderboard, entry]
                .sort((a, b) => b.score - a.score || b.altitude - a.altitude)
                .slice(0, 12)
            : prev.leaderboard;
        const next: JumpSaveStats = {
          ...prev,
          highScore: Math.max(prev.highScore, finalHud.score),
          bestAltitude: Math.max(prev.bestAltitude, finalHud.altitude),
          totalStars: prev.totalStars + finalHud.stars,
          gamesPlayed: prev.gamesPlayed + 1,
          leaderboard: nextLb,
        };
        persistJumpSave(next);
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || gameState === 'TITLE_MENU') return;
    if (engineRef.current) return;
    const engine = new JumpCosmosEngine(
      canvas,
      (snap) => setHud(snap),
      (finalSnap) => finalizeRef.current(finalSnap),
    );
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [gameState === 'TITLE_MENU']);

  useEffect(() => {
    engineRef.current?.setPaused(gameState === 'PAUSED');
  }, [gameState]);

  const startNewGame = () => {
    jumpAudio.unlock();
    rewardsAwardedRef.current = false;
    setIsNewRecord(false);
    setActiveSponsoredAd(null);
    setSponsoredDismissed(false);
    setGameOverResolved(false);
    setEarnedCosmos(0);
    setDisplayedCosmos(0);
    setEarnedXp(0);
    setGuideOpen(false);
    setHud(INITIAL_HUD);
    setGameState('PLAYING');
    if (engineRef.current) engineRef.current.start();
  };

  const toggleMute = () => {
    setSave((prev) => {
      const nextMuted = !prev.muted;
      jumpAudio.muted = nextMuted;
      const next = { ...prev, muted: nextMuted };
      persistJumpSave(next);
      return next;
    });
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
    const step = (now: number) => {
      if (!startTime) startTime = now;
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayedCosmos(Math.round(eased * earnedCosmos));
      if (progress < 1) rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [earnedCosmos, showGameOverSummary]);

  const isTitle = gameState === 'TITLE_MENU';

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#060914] text-[#F4F1EA] select-none touch-none">
      {isTitle ? (
        <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
          {!coverFailed ? (
            <img
              src={jumpCoverImg}
              alt=""
              loading="eager"
              decoding="sync"
              onError={() => setCoverFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#065F46] via-[#0F172A] to-[#060914]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#060914]/96 via-[#060914]/48 to-[#060914]/22" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#060914]/16 to-[#060914]/74" />
        </div>
      ) : (
        <CosmicBackdrop />
      )}

      {isTitle && (
        <section className="fixed inset-0 z-30 flex flex-col justify-between overflow-y-auto no-scrollbar">
          <div className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-8 pt-safe">
            <button
              type="button"
              onClick={onExitToHub}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/76 border border-white/12 text-xs sm:text-sm text-[#E2E8F0] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Escale</span>
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setGuideReturnState('TITLE_MENU');
                  setGuideOpen(true);
                }}
                className="flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                <span>Guide</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={save.muted ? 'Activer le son' : 'Couper le son'}
                className="flex items-center justify-center min-w-[40px] min-h-[40px] px-2.5 py-2 rounded-lg bg-[#0D101B]/72 text-[#D9E4EA] hover:bg-white/10 transition-colors"
              >
                {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col items-start md:items-end justify-end px-5 sm:px-12 lg:px-16 pb-safe">
            <div className="w-full max-w-lg md:text-right pb-6 sm:pb-10 lg:pb-12">
              <h1 className="font-editorial text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-[#FAF8F4]">
                Jump{' '}
                <span className="font-script font-bold text-[1.12em] text-grad-sunset pr-1">
                  Cosmos
                </span>
              </h1>
              <p className="mt-2.5 text-sm sm:text-lg leading-relaxed text-[#E2E8F0]">
                Bondissez de plateforme en plateforme, prenez les ressorts dorés et grimpez le plus haut possible.
              </p>
              <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center md:justify-end gap-3">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-8 py-3 rounded-xl bg-[#34D399] text-[#022C22] text-base font-semibold hover:bg-[#6EE7B7] active:scale-[0.98] transition-all shadow-lg shadow-black/35"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Lancer le jeu</span>
                </button>
                {save.highScore > 0 && (
                  <div className="flex flex-wrap items-center md:justify-end gap-x-2.5 font-mono-tabular text-xs sm:text-sm text-[#E2E8F0]">
                    <span>Record {formatNum(save.highScore)} pts</span>
                    <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                    <span>{formatNum(save.bestAltitude)} m</span>
                  </div>
                )}
              </div>
              <p className="mt-4 text-xs text-[#E2E8F0]/75">
                Glissez pour diriger, flèches ou boutons · Les bords se rejoignent
              </p>
            </div>
          </div>
        </section>
      )}

      {!isTitle && (
        <div
          className="relative z-10 h-full w-full touch-none"
          onPointerDown={(e) => {
            dragPointerRef.current = { id: e.pointerId, lastX: e.clientX };
            engineRef.current?.setDragActive(true);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore pointer capture error
            }
          }}
          onPointerMove={(e) => {
            const drag = dragPointerRef.current;
            if (!drag || drag.id !== e.pointerId) return;
            const dx = e.clientX - drag.lastX;
            drag.lastX = e.clientX;
            engineRef.current?.addDragDelta(dx);
          }}
          onPointerUp={(e) => {
            if (dragPointerRef.current?.id === e.pointerId) {
              dragPointerRef.current = null;
              engineRef.current?.setDragActive(false);
            }
          }}
          onPointerCancel={(e) => {
            if (dragPointerRef.current?.id === e.pointerId) {
              dragPointerRef.current = null;
              engineRef.current?.setDragActive(false);
            }
          }}
        >
          <canvas ref={canvasRef} className="block h-full w-full touch-none" />

          {gameState === 'PLAYING' && (
            <>
              <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-3 sm:px-6 pt-safe">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 rounded-xl bg-[#0D101B]/82 backdrop-blur-md border border-white/12 px-3 py-2 shadow-lg">
                    <div>
                      <div className="text-[10px] text-[#CBD6DE]">Score</div>
                      <div className="font-mono-tabular text-sm sm:text-lg font-semibold leading-none text-[#F4F1EA]">
                        {formatNum(hud.score)}
                      </div>
                    </div>
                    <div className="h-6 w-px bg-white/12" aria-hidden="true" />
                    <div>
                      <div className="text-[10px] text-[#CBD6DE]">Altitude</div>
                      <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#6EE7B7]">
                        {formatNum(hud.altitude)} m
                      </div>
                    </div>
                    <div className="h-6 w-px bg-white/12" aria-hidden="true" />
                    <div>
                      <div className="text-[10px] text-[#CBD6DE]">Étoiles</div>
                      <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#FDE047]">
                        {hud.stars}
                      </div>
                    </div>
                  </div>
                  <div className="pointer-events-auto flex items-center gap-1.5">
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={toggleMute}
                      aria-label={save.muted ? 'Activer le son' : 'Couper le son'}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/80 border border-white/12 text-[#D9E4EA] hover:bg-[#191E2F]"
                    >
                      {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setGameState('PAUSED')}
                      aria-label="Pause"
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/80 border border-white/12 text-[#D9E4EA] hover:bg-[#191E2F]"
                    >
                      <Pause className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </header>

              <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-center justify-between px-4 pb-safe mb-2 sm:hidden">
                <button
                  type="button"
                  aria-label="Gauche"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.setSteer(-1);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    engineRef.current?.setSteer(0);
                  }}
                  onPointerLeave={() => engineRef.current?.setSteer(0)}
                  onPointerCancel={() => engineRef.current?.setSteer(0)}
                  className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0D101B]/65 border border-white/14 text-[#E2E8F0] active:bg-white/20"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  aria-label="Droite"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.setSteer(1);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    engineRef.current?.setSteer(0);
                  }}
                  onPointerLeave={() => engineRef.current?.setSteer(0)}
                  onPointerCancel={() => engineRef.current?.setSteer(0)}
                  className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0D101B]/65 border border-white/14 text-[#E2E8F0] active:bg-white/20"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {gameState === 'PAUSED' && !guideOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-[#07080E]/78 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-[#111524] border border-white/12 p-6 text-center shadow-2xl">
            <h2 className="font-editorial text-3xl font-bold text-[#F4F1EA]">Pause</h2>
            <p className="mt-2 font-mono-tabular text-sm text-[#CBD6DE]">
              {formatNum(hud.score)} pts · {formatNum(hud.altitude)} m · {hud.stars} étoiles
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full rounded-xl bg-[#34D399] text-[#022C22] text-sm font-semibold hover:bg-[#6EE7B7]"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Reprendre</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGuideReturnState('PAUSED');
                  setGuideOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                <span>Guide</span>
              </button>
              <button
                type="button"
                onClick={startNewGame}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Recommencer</span>
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="min-h-[42px] w-full text-sm text-[#C6D3DC] hover:text-[#F4F1EA]"
              >
                Menu du jeu
              </button>
            </div>
          </div>
        </div>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07080E]/86 backdrop-blur-sm"
          onClick={() => {
            setGuideOpen(false);
            if (guideReturnState === 'PAUSED') setGameState('PAUSED');
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#111524] border border-white/14 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#0D101B]/85">
              <h2 className="font-editorial text-xl font-bold text-[#F4F1EA]">Guide · Jump Cosmos</h2>
              <button
                type="button"
                onClick={() => {
                  setGuideOpen(false);
                  if (guideReturnState === 'PAUSED') setGameState('PAUSED');
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D9E4EA] hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3 text-sm text-[#CBD6DE]">
              <p className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 mt-0.5 text-[#34D399] shrink-0" />
                <span>Le saut est automatique ! Dirigez votre astronaute en glissant le doigt, avec la souris, les flèches ou les boutons gauche/droite.</span>
              </p>
              <p className="flex items-start gap-2.5">
                <Compass className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" />
                <span>Plateformes <strong className="text-[#6EE7B7]">vertes</strong> fixes, <strong className="text-[#7DD3FC]">bleues</strong> mobiles, <strong className="text-[#C4B5FD]">violettes</strong> fragiles. Les <strong className="text-[#FDE047]">ressorts</strong> propulsent vers le haut !</span>
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setGuideOpen(false);
                  if (guideReturnState === 'PAUSED') setGameState('PAUSED');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#34D399] text-[#022C22] text-sm font-semibold hover:bg-[#6EE7B7]"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}

      {gameState === 'GAME_OVER' && activeSponsoredAd && !sponsoredDismissed && (
        <SponsoredInterstitialModal
          ad={activeSponsoredAd}
          score={hud.score}
          night={hud.altitude}
          statLine={`${formatNum(hud.altitude)} m · ${hud.stars} étoiles`}
          onDismiss={() => setSponsoredDismissed(true)}
        />
      )}

      {showGameOverSummary && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#07080E]/82 backdrop-blur-sm">
          <div className="w-full max-w-[392px] rounded-2xl bg-[#111524] border border-white/12 p-6 text-center shadow-2xl">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-grad-sunset">
              Partie terminée
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#CBD6DE]">
              {isNewRecord ? 'Nouveau record personnel.' : 'Chute hors de l’orbite.'}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 py-3.5 border-y border-white/10 text-left">
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Score</div>
                <div className="font-mono-tabular text-xl font-semibold text-[#F2B84B]">{formatNum(hud.score)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Record</div>
                <div className="font-mono-tabular text-xl font-semibold text-[#F4F1EA]">{formatNum(save.highScore)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Altitude</div>
                <div className="font-mono-tabular text-lg font-semibold text-[#6EE7B7]">{formatNum(hud.altitude)} m</div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Étoiles</div>
                <div className="font-mono-tabular text-lg font-semibold text-[#F4F1EA]">{hud.stars}</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#F2B84B]/10 border border-[#F2B84B]/30 px-3 py-3.5 flex flex-col items-center">
                <div className="text-[11px] font-medium text-[#E5C98B]">Cosmos</div>
                <div className="mt-1 inline-flex items-center gap-1.5 font-mono-tabular text-xl font-bold text-[#F2B84B]">
                  <CosmosCoin size={18} />
                  <span>+{formatNum(displayedCosmos)}</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 px-3 py-3.5 flex flex-col items-center">
                <div className="text-[11px] font-medium text-[#BAE6FD]">XP</div>
                <div className="mt-1 font-mono-tabular text-xl font-bold text-[#7DD3FC]">
                  +{formatNum(earnedXp)} XP
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-col sm:flex-row items-center gap-2">
              <button
                type="button"
                onClick={startNewGame}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:flex-1 px-5 py-2 rounded-xl bg-[#34D399] text-[#022C22] text-sm font-semibold hover:bg-[#6EE7B7] transition-colors duration-150 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 whitespace-nowrap"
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
