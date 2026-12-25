import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { addCosmos, pickSponsoredAdForRun, type PromotedAd } from '../ads/adStore';
import cosmos2048CoverImg from '../assets/images/cosmos_2048_cover.webp';
import { cosmos2048Audio } from '../cosmos2048/audio';
import {
  cloneTiles,
  compute2048Rewards,
  createInitialTiles,
  getMaxTile,
  hasValidMoves,
  moveTiles,
  spawnRandomTile,
} from '../cosmos2048/engine';
import {
  getTileTierMeta,
  GRID_SIZE,
  loadCosmos2048Save,
  persistCosmos2048Save,
  type Cosmos2048GameState,
  type Cosmos2048SaveStats,
  type Direction,
  type TileEntity,
} from '../cosmos2048/types';
import { useAuth } from '../contexts/AuthContext';
import { awardXp } from '../game/xpStore';
import { recordCloudGameRun } from '../lib/supabaseService';
import { CosmicBackdrop } from './CosmicBackdrop';
import { CosmosCoin } from './CosmosCoin';
import { SponsoredInterstitialModal } from './SponsoredInterstitialModal';

interface Cosmos2048ViewProps {
  onExitToHub: () => void;
}

interface FloatingDelta {
  id: number;
  text: string;
  color: string;
}

interface UndoSnapshot {
  tiles: TileEntity[];
  score: number;
  moves: number;
}

const PROGRESS_TIERS = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048] as const;

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

function getTileFontClass(value: number): string {
  if (value >= 1024) return 'text-[clamp(1.2rem,5.2vw,1.65rem)]';
  if (value >= 128) return 'text-[clamp(1.4rem,6vw,1.95rem)]';
  return 'text-[clamp(1.65rem,7vw,2.25rem)]';
}

function tilePositionStyle(row: number, col: number): React.CSSProperties {
  return {
    width: 'calc((100% - 24px) / 4)',
    height: 'calc((100% - 24px) / 4)',
    transform: `translate3d(calc(${col} * (100% + 8px)), calc(${row} * (100% + 8px)), 0)`,
  };
}

export function Cosmos2048View({ onExitToHub }: Cosmos2048ViewProps) {
  const { user, isAdmin, refreshProfile } = useAuth();
  const [save, setSave] = useState<Cosmos2048SaveStats>(() => {
    const loaded = loadCosmos2048Save();
    cosmos2048Audio.muted = loaded.muted;
    return loaded;
  });

  const [gameState, setGameState] = useState<Cosmos2048GameState>('TITLE_MENU');
  const [tiles, setTiles] = useState<TileEntity[]>(() => createInitialTiles());
  const [ghostTiles, setGhostTiles] = useState<TileEntity[]>([]);
  const [score, setScore] = useState(0);
  const [moves, setMoves] = useState(0);
  const [undoSnap, setUndoSnap] = useState<UndoSnapshot | null>(null);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [winBannerOpen, setWinBannerOpen] = useState(false);
  const [reached2048, setReached2048] = useState(false);
  const [deltas, setDeltas] = useState<FloatingDelta[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideReturnState, setGuideReturnState] = useState<Cosmos2048GameState | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  // End-of-run rewards & sponsored ad
  const [activeSponsoredAd, setActiveSponsoredAd] = useState<PromotedAd | null>(null);
  const [sponsoredDismissed, setSponsoredDismissed] = useState(false);
  const [gameOverResolved, setGameOverResolved] = useState(false);
  const [earnedCosmos, setEarnedCosmos] = useState(0);
  const [displayedCosmos, setDisplayedCosmos] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);

  const tilesRef = useRef<TileEntity[]>(tiles);
  const scoreRef = useRef(score);
  const movesRef = useRef(moves);
  const reached2048Ref = useRef(reached2048);
  const gameStateRef = useRef(gameState);
  const winBannerOpenRef = useRef(winBannerOpen);
  const rewardsAwardedRef = useRef(false);
  const swipeStateRef = useRef<{ x: number; y: number; fired: boolean; pointerId: number } | null>(
    null,
  );
  const deltaSeqRef = useRef(1);
  const ghostTimerRef = useRef<number | null>(null);
  const gameOverTimerRef = useRef<number | null>(null);

  tilesRef.current = tiles;
  scoreRef.current = score;
  movesRef.current = moves;
  reached2048Ref.current = reached2048;
  gameStateRef.current = gameState;
  winBannerOpenRef.current = winBannerOpen;

  const maxTile = getMaxTile(tiles);

  const clearTimers = useCallback(() => {
    if (ghostTimerRef.current !== null) {
      window.clearTimeout(ghostTimerRef.current);
      ghostTimerRef.current = null;
    }
    if (gameOverTimerRef.current !== null) {
      window.clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const spawnDelta = useCallback((text: string, color = '#38BDF8') => {
    const id = deltaSeqRef.current++;
    setDeltas((prev) => [...prev.slice(-1), { id, text, color }]);
    window.setTimeout(() => {
      setDeltas((prev) => prev.filter((d) => d.id !== id));
    }, 640);
  }, []);

  const finalizeGameOver = useCallback(
    (finalScore: number, finalMaxTile: number, finalMoves: number) => {
      if (rewardsAwardedRef.current) return;
      rewardsAwardedRef.current = true;
      clearTimers();
      setGhostTiles([]);
      cosmos2048Audio.playGameOver();

      const { cosmos, xp } = compute2048Rewards({
        score: finalScore,
        maxTile: finalMaxTile,
        moves: finalMoves,
      });

      if (cosmos > 0) addCosmos(cosmos);
      awardXp('cosmos2048', xp);

      if (user) {
        void recordCloudGameRun({
          game: 'cosmos2048',
          score: finalScore,
          distance: finalMaxTile,
          coins: finalMoves,
          cosmosEarned: cosmos,
          xpEarned: xp,
        }).then(() => refreshProfile());
      }

      setSave((prev) => {
        const brokeRecord = finalScore > prev.highScore;
        setIsNewRecord(brokeRecord);
        const entry = {
          id: `c2k_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          score: finalScore,
          maxTile: finalMaxTile,
          moves: finalMoves,
          date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
        };
        const nextLeaderboard =
          finalScore > 0
            ? [...prev.leaderboard, entry]
                .sort((a, b) => b.score - a.score || b.maxTile - a.maxTile)
                .slice(0, 12)
            : prev.leaderboard;
        const next: Cosmos2048SaveStats = {
          ...prev,
          highScore: Math.max(prev.highScore, finalScore),
          bestTile: Math.max(prev.bestTile, finalMaxTile),
          gamesPlayed: prev.gamesPlayed + 1,
          wins2048: prev.wins2048 + (finalMaxTile >= 2048 ? 1 : 0),
          leaderboard: nextLeaderboard,
        };
        persistCosmos2048Save(next);
        return next;
      });

      const ad = isAdmin ? null : pickSponsoredAdForRun();
      setActiveSponsoredAd(ad);
      setSponsoredDismissed(false);
      setEarnedCosmos(cosmos);
      setDisplayedCosmos(0);
      setEarnedXp(xp);
      setGameOverResolved(true);
      setWinBannerOpen(false);
      setGameState('GAME_OVER');
    },
    [clearTimers, isAdmin, refreshProfile, user],
  );

  const performMove = useCallback(
    (dir: Direction) => {
      if (gameStateRef.current !== 'PLAYING' || winBannerOpenRef.current) return;
      cosmos2048Audio.unlock();

      const currentTiles = tilesRef.current;
      const prevSnap: UndoSnapshot = {
        tiles: cloneTiles(currentTiles),
        score: scoreRef.current,
        moves: movesRef.current,
      };

      const res = moveTiles(currentTiles, dir);
      if (!res.moved) return;

      if (ghostTimerRef.current !== null) {
        window.clearTimeout(ghostTimerRef.current);
        ghostTimerRef.current = null;
      }

      const withSpawn = spawnRandomTile(res.tiles);
      const nextScore = scoreRef.current + res.scoreGained;
      const nextMoves = movesRef.current + 1;
      const nextMaxTile = getMaxTile(withSpawn);

      setUndoSnap(prevSnap);
      setGhostTiles(res.ghosts);
      setTiles(withSpawn);
      setScore(nextScore);
      setMoves(nextMoves);

      if (res.ghosts.length > 0) {
        ghostTimerRef.current = window.setTimeout(() => {
          setGhostTiles([]);
          ghostTimerRef.current = null;
        }, 125);
      }

      if (res.mergeCount > 0) {
        cosmos2048Audio.playMerge(res.highestMerged, res.mergeCount);
        spawnDelta(
          `+${formatNum(res.scoreGained)}`,
          res.highestMerged >= 256 ? '#FDE047' : '#7DD3FC',
        );
      } else {
        cosmos2048Audio.playSlide();
      }

      if (!reached2048Ref.current && nextMaxTile >= 2048) {
        setReached2048(true);
        reached2048Ref.current = true;
        cosmos2048Audio.playWin2048();
        setWinBannerOpen(true);
        return;
      }

      if (!hasValidMoves(withSpawn)) {
        if (gameOverTimerRef.current !== null) window.clearTimeout(gameOverTimerRef.current);
        gameOverTimerRef.current = window.setTimeout(() => {
          finalizeGameOver(nextScore, nextMaxTile, nextMoves);
        }, 380);
      }
    },
    [finalizeGameOver, spawnDelta],
  );

  const handleUndo = useCallback(() => {
    if (!undoSnap || gameStateRef.current !== 'PLAYING') return;
    clearTimers();
    setGhostTiles([]);
    cosmos2048Audio.unlock();
    cosmos2048Audio.playUndo();
    setTiles(undoSnap.tiles);
    setScore(undoSnap.score);
    setMoves(undoSnap.moves);
    setUndoSnap(null);
  }, [clearTimers, undoSnap]);

  const startNewGame = useCallback(() => {
    clearTimers();
    cosmos2048Audio.unlock();
    setTiles(createInitialTiles());
    setGhostTiles([]);
    setScore(0);
    setMoves(0);
    setUndoSnap(null);
    setIsNewRecord(false);
    setWinBannerOpen(false);
    setReached2048(false);
    reached2048Ref.current = false;
    setDeltas([]);
    rewardsAwardedRef.current = false;
    setActiveSponsoredAd(null);
    setSponsoredDismissed(false);
    setGameOverResolved(false);
    setEarnedCosmos(0);
    setDisplayedCosmos(0);
    setEarnedXp(0);
    setGuideOpen(false);
    setGuideReturnState(null);
    setGameState('PLAYING');
  }, [clearTimers]);

  const handleReturnToTitle = useCallback(() => {
    clearTimers();
    setGhostTiles([]);
    setGuideOpen(false);
    setGuideReturnState(null);
    setWinBannerOpen(false);
    setGameState('TITLE_MENU');
  }, [clearTimers]);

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
      cosmos2048Audio.muted = nextMuted;
      const next = { ...prev, muted: nextMuted };
      persistCosmos2048Save(next);
      return next;
    });
  };

  // Keyboard arrows / WASD support
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      let dir: Direction | null = null;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dir = 'up';
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dir = 'down';
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dir = 'left';
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dir = 'right';
      else if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        handleUndo();
        return;
      } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setGameState('PAUSED');
        return;
      }
      if (dir) {
        e.preventDefault();
        performMove(dir);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, handleUndo, performMove]);

  // Crisp instant swipe handler (fires as soon as drag exceeds 16px, one move per swipe gesture)
  const handleSwipeStart = (e: React.PointerEvent<HTMLElement>) => {
    if (gameState !== 'PLAYING' || winBannerOpen) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore unsupported capture
    }
    swipeStateRef.current = { x: e.clientX, y: e.clientY, fired: false, pointerId: e.pointerId };
  };

  const handleSwipeMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = swipeStateRef.current;
    if (!s || s.fired || s.pointerId !== e.pointerId || gameState !== 'PLAYING' || winBannerOpen) {
      return;
    }
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    s.fired = true;
    if (Math.abs(dx) > Math.abs(dy)) {
      performMove(dx > 0 ? 'right' : 'left');
    } else {
      performMove(dy > 0 ? 'down' : 'up');
    }
  };

  const handleSwipeEnd = (e: React.PointerEvent<HTMLElement>) => {
    const s = swipeStateRef.current;
    if (s && s.pointerId === e.pointerId) {
      swipeStateRef.current = null;
    }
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
  const nextGoalTile = PROGRESS_TIERS.find((v) => v > maxTile) ?? 4096;

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#060914] text-[#F4F1EA] select-none touch-none">
      {/* Background: Full-bleed cover on Title Screen, deep cosmic backdrop during play */}
      {isTitle ? (
        <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
          {!coverFailed ? (
            <img
              src={cosmos2048CoverImg}
              alt=""
              loading="eager"
              decoding="sync"
              onError={() => setCoverFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#0C4A6E] via-[#0B1633] to-[#060914]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#060914]/96 via-[#060914]/48 to-[#060914]/22" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#060914]/16 to-[#060914]/74" />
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
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/76 border border-white/12 text-xs sm:text-sm text-[#E2E8F0] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Escale</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenGuide}
                className="flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                <span>Guide</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex items-center justify-center min-w-[40px] min-h-[40px] px-2.5 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                aria-label={save.muted ? 'Activer le son' : 'Couper le son'}
              >
                {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col items-start md:items-end justify-end px-5 sm:px-12 lg:px-16 pb-safe">
            <div className="w-full max-w-lg md:text-right pb-6 sm:pb-10 lg:pb-12">
              <h1 className="font-editorial text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-[#FAF8F4] [text-wrap:balance] drop-shadow-sm">
                2048{' '}
                <span className="font-script font-bold text-[1.12em] text-grad-ocean pr-1">
                  Cosmos
                </span>
              </h1>
              <p className="mt-2.5 text-sm sm:text-lg leading-relaxed text-[#E2E8F0]">
                Glissez pour fusionner deux chiffres identiques (2+2=4, 4+4=8…). Atteignez 2048 pour forger le Soleil et gagner Cosmos &amp; XP.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center md:justify-end gap-3">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-8 py-3 rounded-xl bg-[#38BDF8] text-[#041322] text-base font-semibold hover:bg-[#7DD3FC] active:scale-[0.98] transition-all duration-150 shadow-lg shadow-black/35 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0B12] focus-visible:ring-[#38BDF8]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Lancer le jeu</span>
                </button>

                {save.highScore > 0 && (
                  <div className="flex flex-wrap items-center md:justify-end gap-x-2.5 gap-y-1 font-mono-tabular text-xs sm:text-sm text-[#E2E8F0]">
                    <span>Record {formatNum(save.highScore)} pts</span>
                    <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                    <span>Max {formatNum(save.bestTile)}</span>
                  </div>
                )}
              </div>

              <p className="mt-4 text-xs text-[#E2E8F0]/75">
                Glissez n’importe où sur la grille ou utilisez les flèches · Gains Cosmos &amp; XP
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Active Gameplay HUD */}
      {isPlaying && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-3 sm:px-6 pt-safe">
          <div className="flex items-start justify-between gap-2">
            <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#0D101B]/82 backdrop-blur-md border border-white/12 px-3 sm:px-3.5 py-2 shadow-lg shadow-black/30">
              <div className="relative">
                <div className="text-[10px] text-[#CBD6DE]">Score</div>
                <div className="font-mono-tabular text-sm sm:text-lg font-semibold leading-none text-[#F4F1EA]">
                  {formatNum(score)}
                </div>
                {deltas.map((d) => (
                  <span
                    key={d.id}
                    className="animate-delta-float pointer-events-none absolute left-0 -bottom-5 font-mono-tabular text-xs font-extrabold whitespace-nowrap drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
                    style={{ color: d.color }}
                  >
                    {d.text}
                  </span>
                ))}
              </div>
              <div className="h-6 w-px bg-white/12" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Record</div>
                <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#F2B84B]">
                  {formatNum(Math.max(save.highScore, score))}
                </div>
              </div>
              <div className="h-6 w-px bg-white/12" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Objectif</div>
                <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#7DD3FC]">
                  {formatNum(nextGoalTile)}
                </div>
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!undoSnap}
                className={`flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/80 backdrop-blur-md border border-white/12 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  undoSnap
                    ? 'text-[#7DD3FC] hover:text-[#FAF8F4] hover:bg-[#191E2F]'
                    : 'text-white/25 cursor-not-allowed'
                }`}
                aria-label="Annuler le dernier coup"
                title="Annuler (Z)"
              >
                <Undo2 className="w-[17px] h-[17px]" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/80 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/80 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                aria-label="Pause"
              >
                <Pause className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main 4x4 Cosmic Board — pure CSS percentage alignment (zero resize jitter or misalignment) */}
      {!isTitle && (
        <main
          aria-label="Zone de jeu 2048 Cosmos"
          onPointerDown={handleSwipeStart}
          onPointerMove={handleSwipeMove}
          onPointerUp={handleSwipeEnd}
          onPointerCancel={handleSwipeEnd}
          className="relative z-10 flex h-full w-full flex-col items-center justify-center px-4 sm:px-6 pt-20 pb-safe gap-3.5"
        >
          {/* Intuitive visual progression bar: shows unlocked numbers & next goal */}
          <div className="w-full max-w-[min(92vw,410px)] flex items-center justify-between gap-1 px-1">
            {PROGRESS_TIERS.slice(0, 10).map((val) => {
              const unlocked = maxTile >= val;
              const isNext = val === nextGoalTile;
              const meta = getTileTierMeta(val);
              return (
                <div
                  key={val}
                  title={meta.name}
                  className={`flex-1 h-6 rounded-md flex items-center justify-center font-mono-tabular text-[9px] sm:text-[10px] font-bold transition-all ${
                    unlocked
                      ? 'text-white border border-white/25'
                      : isNext
                        ? 'bg-[#38BDF8]/15 text-[#7DD3FC] border border-[#38BDF8]/55'
                        : 'bg-white/[0.04] text-white/25 border border-white/[0.05]'
                  }`}
                  style={unlocked ? { background: meta.bg, color: meta.text } : undefined}
                >
                  {val >= 1024 ? `${val / 1024}k` : val}
                </div>
              );
            })}
          </div>

          {/* Crystal-clear 4x4 board */}
          <div className="relative w-full max-w-[min(92vw,410px,56dvh)] aspect-square rounded-2xl border border-[#38BDF8]/30 bg-[#080F22] p-2 shadow-2xl shadow-black/60 touch-none">
            {/* Inner coordinate space — exact 4x4 grid with 8px gap */}
            <div className="relative h-full w-full">
              {/* Static background slots */}
              <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-2">
                {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-[#111E3A]/90 border border-white/[0.05]"
                  />
                ))}
              </div>

              {/* Sliding ghost layer (tiles traveling to merge target) */}
              <div className="pointer-events-none absolute inset-0 z-10">
                {ghostTiles.map((tile) => {
                  const meta = getTileTierMeta(tile.value);
                  return (
                    <div
                      key={`g_${tile.id}`}
                      className="absolute left-0 top-0 transition-transform duration-[110ms] ease-out will-change-transform"
                      style={tilePositionStyle(tile.row, tile.col)}
                    >
                      <div
                        className="flex h-full w-full items-center justify-center rounded-xl"
                        style={{
                          background: meta.bg,
                          border: `1.5px solid ${meta.border}`,
                        }}
                      >
                        <span
                          className={`font-display font-mono-tabular font-extrabold leading-none ${getTileFontClass(
                            tile.value,
                          )}`}
                          style={{ color: meta.text }}
                        >
                          {tile.value}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Active tiles layer (outer wrapper handles slide; inner handles spawn/merge pop) */}
              <div className="pointer-events-none absolute inset-0 z-20">
                {tiles.map((tile) => {
                  const meta = getTileTierMeta(tile.value);
                  return (
                    <div
                      key={tile.id}
                      className="absolute left-0 top-0 transition-transform duration-[110ms] ease-out will-change-transform"
                      style={tilePositionStyle(tile.row, tile.col)}
                    >
                      <div
                        className={`flex h-full w-full flex-col items-center justify-center rounded-xl ${
                          tile.isMerged
                            ? 'animate-tile-merge'
                            : tile.isNew
                              ? 'animate-tile-spawn'
                              : ''
                        }`}
                        style={{
                          background: meta.bg,
                          border: `1.5px solid ${meta.border}`,
                          boxShadow: meta.glow,
                        }}
                      >
                        <span
                          className={`font-display font-mono-tabular font-extrabold leading-none ${getTileFontClass(
                            tile.value,
                          )}`}
                          style={{ color: meta.text }}
                        >
                          {tile.value}
                        </span>
                        {tile.value >= 128 && (
                          <span
                            className="mt-1 text-[9px] font-bold tracking-wide uppercase leading-none opacity-85"
                            style={{ color: meta.subText }}
                          >
                            {meta.name}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Crisp minimal hint (disappears once the player understands swiping) */}
          <p className="text-[11px] font-medium text-[#9BB0BE] text-center min-h-[16px]">
            {moves < 2
              ? 'Glissez dans une direction pour fusionner 2+2, 4+4…'
              : `${formatNum(moves)} coups · Meilleure tuile : ${formatNum(maxTile)} (${getTileTierMeta(maxTile).name})`}
          </p>

          {/* Compact horizontal arrow fallback bar (minimal height, high precision) */}
          <div className="flex items-center justify-center gap-2 w-full max-w-[min(92vw,320px)] shrink-0">
            {(
              [
                { dir: 'left', icon: ArrowLeft, label: 'Gauche' },
                { dir: 'up', icon: ArrowUp, label: 'Haut' },
                { dir: 'down', icon: ArrowDown, label: 'Bas' },
                { dir: 'right', icon: ArrowRight, label: 'Droite' },
              ] as const
            ).map(({ dir, icon: Icon, label }) => (
              <button
                key={dir}
                type="button"
                onClick={() => performMove(dir)}
                aria-label={`Glisser vers ${label}`}
                className="flex-1 h-11 flex items-center justify-center rounded-xl border border-white/12 bg-[#0D101B]/85 text-[#D9E4EA] hover:bg-white/12 hover:text-[#FAF8F4] active:bg-[#38BDF8]/25 active:text-[#7DD3FC] active:scale-95 transition-all"
              >
                <Icon className="w-5 h-5" />
              </button>
            ))}
          </div>
        </main>
      )}

      {/* Milestone 2048 Reached Modal */}
      {winBannerOpen && isPlaying && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-[#060914]/82 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cosmos2048-win-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#111524] border border-[#FDE047]/40 p-6 text-center shadow-2xl shadow-black/60">
            <Trophy className="mx-auto w-9 h-9 text-[#FDE047]" aria-hidden="true" />
            <h2
              id="cosmos2048-win-title"
              className="mt-2 font-editorial text-3xl font-bold text-grad-sunset"
            >
              2048 atteint !
            </h2>
            <p className="mt-2 text-sm text-[#CBD6DE]">
              Vous avez forgé le Soleil. Continuez pour viser la Supernova (4096) et gonfler vos gains Cosmos !
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setWinBannerOpen(false);
                  if (!hasValidMoves(tilesRef.current)) {
                    finalizeGameOver(scoreRef.current, getMaxTile(tilesRef.current), movesRef.current);
                  }
                }}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] w-full px-6 py-2.5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-semibold hover:bg-[#7DD3FC] transition-colors"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Continuer</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  finalizeGameOver(scoreRef.current, getMaxTile(tilesRef.current), movesRef.current)
                }
                className="min-h-[42px] w-full px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors"
              >
                Terminer et encaisser
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {isPaused && !guideOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-[#07080E]/78 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cosmos2048-pause-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#111524] border border-white/12 p-6 text-center shadow-2xl shadow-black/50">
            <h2 id="cosmos2048-pause-title" className="font-editorial text-3xl font-bold text-[#F4F1EA]">
              Pause
            </h2>
            <p className="mt-2 font-mono-tabular text-sm text-[#CBD6DE]">
              {formatNum(score)} pts · Tuile {formatNum(maxTile)} · {formatNum(moves)} coups
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full px-6 py-2.5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-semibold hover:bg-[#7DD3FC] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Reprendre</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenGuide}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Guide</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
                className="inline-flex items-center justify-center gap-2 min-h-[46px] w-full px-6 py-2.5 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Recommencer</span>
              </button>

              <button
                type="button"
                onClick={() => finalizeGameOver(score, maxTile, moves)}
                className="min-h-[42px] w-full px-4 py-2 text-sm text-[#7DD3FC] hover:text-[#FAF8F4] transition-colors rounded-xl"
              >
                Terminer et encaisser
              </button>

              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[42px] w-full px-4 py-2 text-sm text-[#C6D3DC] hover:text-[#F4F1EA] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded-xl"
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
            aria-labelledby="cosmos2048-guide-title"
            className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-2xl bg-[#111524] border border-white/14 shadow-2xl shadow-black/55 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#0D101B]/85 shrink-0">
              <div>
                <h2 id="cosmos2048-guide-title" className="font-editorial text-xl font-bold text-[#F4F1EA]">
                  Guide · 2048 Cosmos
                </h2>
                <p className="text-xs text-[#9BB0BE]">Comment jouer facilement</p>
              </div>
              <button
                type="button"
                onClick={handleCloseGuide}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                aria-label="Fermer le guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-5 text-xs sm:text-sm">
              <section>
                <h3 className="font-display text-base font-semibold text-[#7DD3FC]">
                  Règle simple
                </h3>
                <div className="mt-2 divide-y divide-white/10">
                  <div className="flex items-start gap-3 py-2.5">
                    <Sparkles className="w-4 h-4 mt-0.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">2 + 2 = 4, 4 + 4 = 8…</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Glissez le doigt dans une direction (ou utilisez les flèches) : toutes les tuiles glissent ensemble. Quand <strong className="text-[#F4F1EA]">deux nombres identiques</strong> se touchent, ils fusionnent en un seul plus grand jusqu’à <strong className="text-[#FDE047]">2048</strong> !
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 py-2.5">
                    <Undo2 className="w-4 h-4 mt-0.5 text-[#C4B5FD] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Annulation rapide</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Un mauvais glissement ? Touchez le bouton <strong className="text-[#F4F1EA]">Annuler</strong> en haut à droite (ou touche <strong className="text-[#F4F1EA]">Z</strong>) pour revenir d’un coup en arrière.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 py-2.5">
                    <Compass className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Pièces Cosmos &amp; XP</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        À partir de 120 pts ou d’une tuile 32, chaque palier atteint (64, 128, 256, 512, 1024, 2048) ajoute un bonus généreux de <strong className="text-[#F2B84B]">Cosmos</strong> et d’<strong className="text-[#7DD3FC]">XP</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="pt-2 border-t border-white/10">
                <h3 className="font-display text-base font-semibold text-[#F2B84B]">Astuces</h3>
                <ul className="mt-2.5 space-y-2 leading-relaxed text-[#CBD6DE]">
                  <li>
                    <strong className="text-[#F4F1EA]">Gardez le plus gros chiffre dans un coin :</strong> ne glissez presque jamais dans la direction opposée à votre coin favori.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Alignez par ordre décroissant :</strong> rangez 128 → 64 → 32 → 16 sur la même ligne pour fusionner en chaîne.
                  </li>
                </ul>
              </section>
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-[#0D101B]/85 shrink-0">
              <button
                type="button"
                onClick={handleCloseGuide}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-semibold hover:bg-[#7DD3FC] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
          score={score}
          night={Math.max(1, Math.round(Math.log2(Math.max(2, maxTile))))}
          statLine={`Tuile max ${formatNum(maxTile)} · Score ${formatNum(score)}`}
          onDismiss={() => setSponsoredDismissed(true)}
        />
      )}

      {/* Game Over Summary */}
      {showGameOverSummary && (
        <div
          className="fixed inset-0 z-40 flex items-start sm:items-center justify-center p-3 sm:p-5 bg-[#07080E]/80 backdrop-blur-sm overflow-y-auto no-scrollbar"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cosmos2048-gameover-title"
        >
          <div className="w-full max-w-[392px] my-auto rounded-2xl bg-[#111524] border border-white/12 p-5 sm:p-6 text-center shadow-2xl shadow-black/50">
            <h2
              id="cosmos2048-gameover-title"
              className="font-editorial text-2xl sm:text-3xl font-bold text-grad-ocean"
            >
              Partie terminée
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#CBD6DE]">
              {isNewRecord
                ? 'Nouveau record personnel.'
                : maxTile >= 2048
                  ? 'Soleil forgé avec brio.'
                  : 'Plus aucune fusion disponible.'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-y-3 gap-x-5 py-3.5 border-y border-white/10 text-left">
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Score</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F2B84B]">
                  {formatNum(score)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Record</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F4F1EA]">
                  {formatNum(save.highScore)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Tuile max</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#7DD3FC]">
                  {formatNum(maxTile)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Coups</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#F4F1EA]">
                  {formatNum(moves)}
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
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:flex-1 px-5 py-2 rounded-xl bg-[#38BDF8] text-[#041322] text-sm font-semibold hover:bg-[#7DD3FC] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
