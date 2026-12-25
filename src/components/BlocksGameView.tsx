import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Flame,
  Grid3x3,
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
import blocsCoverImg from '../assets/images/blocs_cosmos_cover.webp';
import { blocksAudio } from '../blocks/audio';
import {
  applyPlacement,
  canPieceFitAnywhere,
  canPlacePiece,
  computeBlocksRewards,
  createEmptyGrid,
  generateSmartTray,
  getPreviewClearingLines,
  hasAnyValidMove,
  type ClearedCell,
} from '../blocks/engine';
import {
  BLOCK_COLOR_META,
  BOARD_SIZE,
  loadBlocksSave,
  persistBlocksSave,
  type BlockColorId,
  type BlockGrid,
  type BlocksGameState,
  type BlocksSaveStats,
  type TrayPiece,
} from '../blocks/types';
import { useAuth } from '../contexts/AuthContext';
import { awardXp } from '../game/xpStore';
import { recordCloudGameRun } from '../lib/supabaseService';
import { CosmicBackdrop } from './CosmicBackdrop';
import { CosmosCoin } from './CosmosCoin';
import { SponsoredInterstitialModal } from './SponsoredInterstitialModal';

interface BlocksGameViewProps {
  onExitToHub: () => void;
}

interface AnchorPos {
  row: number;
  col: number;
}

interface ActiveDragMeta {
  piece: TrayPiece;
  isTouch: boolean;
  startX: number;
  startY: number;
  moved: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

interface FlashLine {
  kind: 'row' | 'col';
  index: number;
  life: number;
  maxLife: number;
}

interface FloatingBanner {
  id: number;
  text: string;
  subtext?: string;
  color: string;
}

const BOARD_PAD = 6;
const BOARD_GAP = 3;

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

const PiecePreview = memo(function PiecePreview({
  piece,
  cellPx,
  dimmed = false,
}: {
  piece: TrayPiece;
  cellPx: number;
  dimmed?: boolean;
}) {
  const meta = BLOCK_COLOR_META[piece.color];
  return (
    <div
      className={`relative ${dimmed ? 'opacity-30 grayscale' : 'opacity-100'}`}
      style={{
        width: piece.cols * cellPx + Math.max(0, piece.cols - 1) * 2,
        height: piece.rows * cellPx + Math.max(0, piece.rows - 1) * 2,
      }}
    >
      {piece.cells.map(([r, c], idx) => (
        <div
          key={idx}
          className="absolute rounded-[5px]"
          style={{
            width: cellPx,
            height: cellPx,
            top: r * (cellPx + 2),
            left: c * (cellPx + 2),
            background: meta.fill,
            borderTop: dimmed ? 'none' : `1px solid ${meta.light}`,
            borderBottom: dimmed ? 'none' : `2px solid ${meta.dark}`,
          }}
        />
      ))}
    </div>
  );
});

const BoardCell = memo(function BoardCell({
  row,
  col,
  cellColor,
  previewColor,
  willClear,
  onSelect,
}: {
  row: number;
  col: number;
  cellColor: BlockColorId | null;
  previewColor: BlockColorId | null;
  willClear: boolean;
  onSelect: (r: number, c: number) => void;
}) {
  const meta = cellColor
    ? BLOCK_COLOR_META[cellColor]
    : previewColor
      ? BLOCK_COLOR_META[previewColor]
      : null;

  return (
    <button
      type="button"
      aria-label={`Case ${row + 1}, ${col + 1}`}
      onClick={() => onSelect(row, col)}
      className={`relative h-full w-full rounded-[6px] ${
        !cellColor && !previewColor
          ? 'bg-[#101C36]/80 border border-white/[0.045]'
          : ''
      } ${willClear ? 'ring-2 ring-[#FFE082] brightness-125' : ''}`}
      style={
        cellColor && meta
          ? {
              background: meta.fill,
              borderTop: willClear ? '1px solid #FFF7D6' : `1px solid ${meta.light}`,
              borderBottom: willClear ? '2px solid #F59E0B' : `2px solid ${meta.dark}`,
            }
          : previewColor && meta
            ? {
                background: meta.fill,
                opacity: 0.45,
                border: `1px solid ${meta.light}`,
              }
            : undefined
      }
    />
  );
});

export function BlocksGameView({ onExitToHub }: BlocksGameViewProps) {
  const { user, isAdmin, refreshProfile } = useAuth();
  const [save, setSave] = useState<BlocksSaveStats>(() => {
    const loaded = loadBlocksSave();
    blocksAudio.muted = loaded.muted;
    return loaded;
  });

  const [gameState, setGameState] = useState<BlocksGameState>('TITLE_MENU');
  const [grid, setGrid] = useState<BlockGrid>(() => createEmptyGrid());
  const [tray, setTray] = useState<TrayPiece[]>([]);
  const [score, setScore] = useState(0);
  const [linesCleared, setLinesCleared] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [isNewRecord, setIsNewRecord] = useState(false);

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [draggingPiece, setDraggingPiece] = useState<TrayPiece | null>(null);
  const [hoverAnchor, setHoverAnchor] = useState<AnchorPos | null>(null);
  const [shakeBoard, setShakeBoard] = useState(false);
  const [banners, setBanners] = useState<FloatingBanner[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideReturnState, setGuideReturnState] = useState<BlocksGameState | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  // End-of-run rewards & sponsored ad
  const [activeSponsoredAd, setActiveSponsoredAd] = useState<PromotedAd | null>(null);
  const [sponsoredDismissed, setSponsoredDismissed] = useState(false);
  const [gameOverResolved, setGameOverResolved] = useState(false);
  const [earnedCosmos, setEarnedCosmos] = useState(0);
  const [displayedCosmos, setDisplayedCosmos] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const boardRectRef = useRef<DOMRect | null>(null);
  const floatingRef = useRef<HTMLDivElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const flashLinesRef = useRef<FlashLine[]>([]);
  const fxRafRef = useRef<number | null>(null);
  const bannerSeqRef = useRef(1);
  const rewardsAwardedRef = useRef(false);
  const dragMetaRef = useRef<ActiveDragMeta | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const hoverAnchorRef = useRef<AnchorPos | null>(null);
  const gridRef = useRef<BlockGrid>(grid);
  const trayRef = useRef<TrayPiece[]>(tray);
  const scoreRef = useRef(score);
  const linesRef = useRef(linesCleared);
  const comboRef = useRef(combo);
  const maxComboRef = useRef(maxCombo);
  const cellMetricRef = useRef(32);

  gridRef.current = grid;
  trayRef.current = tray;
  scoreRef.current = score;
  linesRef.current = linesCleared;
  comboRef.current = combo;
  maxComboRef.current = maxCombo;

  const [cellMetric, setCellMetric] = useState(32);

  const refreshBoardRect = useCallback(() => {
    const el = boardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0) {
      boardRectRef.current = rect;
      const metric = (rect.width - BOARD_PAD * 2 - (BOARD_SIZE - 1) * BOARD_GAP) / BOARD_SIZE;
      cellMetricRef.current = metric;
      setCellMetric(metric);
    }
  }, []);

  useEffect(() => {
    refreshBoardRect();
    const raf = window.requestAnimationFrame(refreshBoardRect);
    window.addEventListener('resize', refreshBoardRect);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', refreshBoardRect);
    };
  }, [gameState, refreshBoardRect]);

  const spawnBanner = useCallback((text: string, subtext?: string, color = '#F2B84B') => {
    const id = bannerSeqRef.current++;
    setBanners((prev) => [...prev.slice(-1), { id, text, subtext, color }]);
    window.setTimeout(() => {
      setBanners((prev) => prev.filter((b) => b.id !== id));
    }, 1050);
  }, []);

  // High-FPS particle & flash canvas loop (no ctx.shadowBlur for smooth mobile rendering)
  const ensureFxLoop = useCallback(() => {
    if (fxRafRef.current !== null) return;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const canvas = fxCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) {
        fxRafRef.current = null;
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Flash lines
      const nextFlash: FlashLine[] = [];
      const cell = (w - BOARD_PAD * 2 - BOARD_GAP * (BOARD_SIZE - 1)) / BOARD_SIZE;
      for (const fl of flashLinesRef.current) {
        fl.life += dt;
        if (fl.life >= fl.maxLife) continue;
        const t = 1 - fl.life / fl.maxLife;

        ctx.globalAlpha = t * 0.65;
        ctx.fillStyle = t > 0.55 ? '#FFF3C4' : '#38BDF8';

        if (fl.kind === 'row') {
          const y = BOARD_PAD + fl.index * (cell + BOARD_GAP);
          ctx.fillRect(BOARD_PAD, y, w - BOARD_PAD * 2, cell);
        } else {
          const x = BOARD_PAD + fl.index * (cell + BOARD_GAP);
          ctx.fillRect(x, BOARD_PAD, cell, h - BOARD_PAD * 2);
        }
        nextFlash.push(fl);
      }
      flashLinesRef.current = nextFlash;

      // Crisp GPU-friendly particles (zero shadowBlur)
      const nextParticles: Particle[] = [];
      for (const p of particlesRef.current) {
        p.life += dt;
        if (p.life >= p.maxLife) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 280 * dt;
        p.vx *= 0.96;
        const t = 1 - p.life / p.maxLife;
        const s = p.size * (0.4 + 0.6 * t);

        ctx.globalAlpha = t * p.alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        nextParticles.push(p);
      }
      ctx.globalAlpha = 1;
      particlesRef.current = nextParticles;

      if (particlesRef.current.length > 0 || flashLinesRef.current.length > 0) {
        fxRafRef.current = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
        fxRafRef.current = null;
      }
    };

    fxRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    return () => {
      if (fxRafRef.current !== null) {
        window.cancelAnimationFrame(fxRafRef.current);
      }
    };
  }, []);

  const spawnClearEffects = useCallback(
    (clearedCells: ClearedCell[], clearedRows: number[], clearedCols: number[]) => {
      const rect = boardRectRef.current;
      const w = rect ? rect.width : boardRef.current?.clientWidth ?? 0;
      if (w <= 0) return;
      const cell = (w - BOARD_PAD * 2 - BOARD_GAP * (BOARD_SIZE - 1)) / BOARD_SIZE;

      for (const r of clearedRows) {
        flashLinesRef.current.push({ kind: 'row', index: r, life: 0, maxLife: 0.28 });
      }
      for (const c of clearedCols) {
        flashLinesRef.current.push({ kind: 'col', index: c, life: 0, maxLife: 0.28 });
      }

      const perCell = clearedRows.length + clearedCols.length >= 2 ? 3 : 2;
      for (const item of clearedCells) {
        const cx = BOARD_PAD + item.col * (cell + BOARD_GAP) + cell / 2;
        const cy = BOARD_PAD + item.row * (cell + BOARD_GAP) + cell / 2;
        const hex = BLOCK_COLOR_META[item.color].hex;
        for (let i = 0; i < perCell; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 70 + Math.random() * 185;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 60,
            size: 4 + Math.random() * 4.5,
            color: i === 0 ? '#FFF3C4' : hex,
            alpha: 0.92,
            life: 0,
            maxLife: 0.36 + Math.random() * 0.22,
          });
        }
      }

      ensureFxLoop();
    },
    [ensureFxLoop],
  );

  const finalizeGameOver = useCallback(
    (finalScore: number, finalLines: number, finalMaxCombo: number) => {
      if (rewardsAwardedRef.current) return;
      rewardsAwardedRef.current = true;
      blocksAudio.playGameOver();

      const { cosmos, xp } = computeBlocksRewards({
        score: finalScore,
        linesCleared: finalLines,
        maxCombo: finalMaxCombo,
      });

      if (cosmos > 0) addCosmos(cosmos);
      awardXp('blocks', xp);

      if (user) {
        void recordCloudGameRun({
          game: 'blocks',
          score: finalScore,
          distance: finalLines,
          coins: finalMaxCombo,
          cosmosEarned: cosmos,
          xpEarned: xp,
        }).then(() => refreshProfile());
      }

      setSave((prev) => {
        const brokeRecord = finalScore > prev.highScore;
        setIsNewRecord(brokeRecord);
        const entry = {
          id: `bp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          score: finalScore,
          lines: finalLines,
          maxCombo: finalMaxCombo,
          date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
        };
        const nextLeaderboard =
          finalScore > 0
            ? [...prev.leaderboard, entry]
                .sort((a, b) => b.score - a.score || b.lines - a.lines)
                .slice(0, 12)
            : prev.leaderboard;
        const next: BlocksSaveStats = {
          ...prev,
          highScore: Math.max(prev.highScore, finalScore),
          bestLines: Math.max(prev.bestLines, finalLines),
          totalLines: prev.totalLines + finalLines,
          gamesPlayed: prev.gamesPlayed + 1,
          leaderboard: nextLeaderboard,
        };
        persistBlocksSave(next);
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

  const startNewGame = useCallback(() => {
    blocksAudio.unlock();
    const empty = createEmptyGrid();
    setGrid(empty);
    setTray(generateSmartTray(empty));
    setScore(0);
    setLinesCleared(0);
    setCombo(0);
    setMaxCombo(0);
    setIsNewRecord(false);
    setSelectedUid(null);
    setDraggingPiece(null);
    setHoverAnchor(null);
    dragMetaRef.current = null;
    hoverAnchorRef.current = null;
    setBanners([]);
    particlesRef.current = [];
    flashLinesRef.current = [];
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
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setDraggingPiece(null);
    setHoverAnchor(null);
    dragMetaRef.current = null;
    hoverAnchorRef.current = null;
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
      blocksAudio.muted = nextMuted;
      const next = { ...prev, muted: nextMuted };
      persistBlocksSave(next);
      return next;
    });
  };

  const commitPlacement = useCallback(
    (piece: TrayPiece, row: number, col: number) => {
      const curGrid = gridRef.current;
      if (!canPlacePiece(curGrid, piece, row, col)) {
        blocksAudio.playInvalid();
        return false;
      }

      const result = applyPlacement(curGrid, piece, row, col, comboRef.current);
      const nextScore = scoreRef.current + result.pointsGained;
      const nextLines = linesRef.current + result.linesCleared;
      const nextMaxCombo = Math.max(maxComboRef.current, result.nextCombo);

      setGrid(result.nextGrid);
      setScore(nextScore);
      setLinesCleared(nextLines);
      setCombo(result.nextCombo);
      setMaxCombo(nextMaxCombo);
      setSelectedUid(null);

      if (result.linesCleared > 0) {
        if (result.isPerfectClear) {
          blocksAudio.playPerfectClear();
          spawnBanner('PARFAIT !', `+${formatNum(result.pointsGained)} pts`, '#34D399');
        } else {
          blocksAudio.playClear(result.linesCleared, result.nextCombo);
          const label =
            result.linesCleared >= 4
              ? 'MEGA !'
              : result.linesCleared === 3
                ? 'TRIPLE !'
                : result.linesCleared === 2
                  ? 'DOUBLE !'
                  : result.nextCombo >= 2
                    ? `COMBO ×${result.nextCombo}`
                    : `+${formatNum(result.pointsGained)}`;
          const sub =
            result.linesCleared >= 2 || result.nextCombo >= 2
              ? `+${formatNum(result.pointsGained)} pts${result.nextCombo >= 2 && result.linesCleared >= 2 ? ` · ×${result.nextCombo}` : ''}`
              : undefined;
          spawnBanner(label, sub, result.linesCleared >= 2 ? '#38BDF8' : '#F2B84B');
        }

        spawnClearEffects(result.clearedCells, result.clearedRows, result.clearedCols);
        if (result.linesCleared >= 2 || result.isPerfectClear) {
          setShakeBoard(true);
          window.setTimeout(() => setShakeBoard(false), 180);
        }
      } else {
        blocksAudio.playPlace();
      }

      const updatedTray = trayRef.current.map((p) =>
        p.uid === piece.uid ? { ...p, used: true } : p,
      );
      const allUsed = updatedTray.every((p) => p.used);
      const nextTray = allUsed ? generateSmartTray(result.nextGrid) : updatedTray;
      if (allUsed) {
        blocksAudio.playRefill();
      }
      setTray(nextTray);

      if (!hasAnyValidMove(result.nextGrid, nextTray)) {
        window.setTimeout(() => {
          finalizeGameOver(nextScore, nextLines, nextMaxCombo);
        }, result.linesCleared > 0 ? 460 : 300);
      }

      return true;
    },
    [finalizeGameOver, spawnBanner, spawnClearEffects],
  );

  // Fast anchor resolver using cached boardRectRef (zero layout thrash during drag)
  const resolveAnchor = useCallback(
    (piece: TrayPiece, clientX: number, clientY: number, isTouch: boolean): AnchorPos | null => {
      const rect = boardRectRef.current;
      if (!rect || rect.width <= 0) return null;
      const curGrid = gridRef.current;
      const cell = (rect.width - BOARD_PAD * 2 - BOARD_GAP * (BOARD_SIZE - 1)) / BOARD_SIZE;
      const step = cell + BOARD_GAP;

      const visualCenterY = isTouch ? clientY - Math.max(58, cell * 1.95) : clientY;
      const visualCenterX = clientX;

      const pieceWidth = piece.cols * cell + Math.max(0, piece.cols - 1) * BOARD_GAP;
      const pieceHeight = piece.rows * cell + Math.max(0, piece.rows - 1) * BOARD_GAP;

      const topLeftX = visualCenterX - pieceWidth / 2;
      const topLeftY = visualCenterY - pieceHeight / 2;

      const rawCol = Math.round((topLeftX - rect.left - BOARD_PAD) / step);
      const rawRow = Math.round((topLeftY - rect.top - BOARD_PAD) / step);

      if (canPlacePiece(curGrid, piece, rawRow, rawCol)) {
        return { row: rawRow, col: rawCol };
      }

      if (
        visualCenterX >= rect.left - cell &&
        visualCenterX <= rect.right + cell &&
        visualCenterY >= rect.top - cell &&
        visualCenterY <= rect.bottom + cell
      ) {
        let best: { r: number; c: number; dist: number } | null = null;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = rawRow + dr;
            const cc = rawCol + dc;
            if (canPlacePiece(curGrid, piece, rr, cc)) {
              const targetX = rect.left + BOARD_PAD + cc * step;
              const targetY = rect.top + BOARD_PAD + rr * step;
              const dist = Math.hypot(topLeftX - targetX, topLeftY - targetY);
              if (dist < step * 1.08 && (!best || dist < best.dist)) {
                best = { r: rr, c: cc, dist };
              }
            }
          }
        }
        if (best) return { row: best.r, col: best.c };
      }

      return null;
    },
    [],
  );

  const applyFloatingTransform = useCallback((clientX: number, clientY: number, isTouch: boolean) => {
    const el = floatingRef.current;
    if (!el) return;
    const visualY = isTouch ? clientY - Math.max(58, cellMetricRef.current * 1.95) : clientY;
    el.style.transform = `translate3d(${clientX}px, ${visualY}px, 0) translate(-50%, -50%) scale(1.04)`;
  }, []);

  const cancelActiveDrag = useCallback(() => {
    if (dragCleanupRef.current) {
      dragCleanupRef.current();
      dragCleanupRef.current = null;
    }
    dragMetaRef.current = null;
    hoverAnchorRef.current = null;
    setHoverAnchor(null);
    setDraggingPiece(null);
  }, []);

  // Ensure any active drag listeners are cleaned up on unmount or when leaving PLAYING
  useEffect(() => {
    if (gameState !== 'PLAYING') {
      cancelActiveDrag();
    }
  }, [cancelActiveDrag, gameState]);

  useEffect(() => {
    return () => {
      if (dragCleanupRef.current) {
        dragCleanupRef.current();
        dragCleanupRef.current = null;
      }
    };
  }, []);

  // Animate Cosmos counter on Game Over summary (matches SurfGameView)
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

  const selectedPiece = selectedUid
    ? tray.find((p) => p.uid === selectedUid && !p.used) ?? null
    : null;

  const previewData = useMemo(() => {
    const map = new Map<string, BlockColorId>();
    if (!draggingPiece || !hoverAnchor) {
      return { map, clearRows: new Set<number>(), clearCols: new Set<number>() };
    }
    const { rows, cols } = getPreviewClearingLines(
      grid,
      draggingPiece,
      hoverAnchor.row,
      hoverAnchor.col,
    );
    for (const [dr, dc] of draggingPiece.cells) {
      map.set(`${hoverAnchor.row + dr}:${hoverAnchor.col + dc}`, draggingPiece.color);
    }
    return { map, clearRows: new Set(rows), clearCols: new Set(cols) };
  }, [draggingPiece, grid, hoverAnchor]);

  const handlePiecePointerDown = (piece: TrayPiece, e: React.PointerEvent<HTMLButtonElement>) => {
    if (gameState !== 'PLAYING' || piece.used) return;
    e.preventDefault();
    blocksAudio.unlock();
    blocksAudio.playPickup();

    // Clean up any previous stray drag listener immediately
    if (dragCleanupRef.current) {
      dragCleanupRef.current();
      dragCleanupRef.current = null;
    }

    // Refresh cached rect once on drag start so anchor math stays pixel-accurate
    const el = boardRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        boardRectRef.current = rect;
        cellMetricRef.current =
          (rect.width - BOARD_PAD * 2 - (BOARD_SIZE - 1) * BOARD_GAP) / BOARD_SIZE;
      }
    }

    const isTouch = e.pointerType === 'touch';
    const meta: ActiveDragMeta = {
      piece,
      isTouch,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    dragMetaRef.current = meta;

    const handleMove = (ev: PointerEvent) => {
      const current = dragMetaRef.current;
      if (!current) return;
      if (!current.moved && Math.hypot(ev.clientX - current.startX, ev.clientY - current.startY) > 6) {
        current.moved = true;
      }
      applyFloatingTransform(ev.clientX, ev.clientY, current.isTouch);

      const nextAnchor = current.moved
        ? resolveAnchor(current.piece, ev.clientX, ev.clientY, current.isTouch)
        : null;
      const prevAnchor = hoverAnchorRef.current;
      const changed =
        prevAnchor?.row !== nextAnchor?.row || prevAnchor?.col !== nextAnchor?.col;
      if (changed) {
        hoverAnchorRef.current = nextAnchor;
        setHoverAnchor(nextAnchor);
      }
    };

    const detach = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      dragCleanupRef.current = null;
    };

    const handleUp = (ev: PointerEvent) => {
      const current = dragMetaRef.current;
      detach();
      dragMetaRef.current = null;
      hoverAnchorRef.current = null;
      setHoverAnchor(null);
      setDraggingPiece(null);
      if (!current) return;

      // Only drop on release if the player actually dragged; a gentle tap simply selects the piece
      if (current.moved) {
        const anchor = resolveAnchor(current.piece, ev.clientX, ev.clientY, current.isTouch);
        if (anchor) {
          commitPlacement(current.piece, anchor.row, anchor.col);
          return;
        }
      }
      setSelectedUid(current.piece.uid);
    };

    const handleCancel = () => {
      detach();
      dragMetaRef.current = null;
      hoverAnchorRef.current = null;
      setHoverAnchor(null);
      setDraggingPiece(null);
    };

    // Attach synchronously so fast taps/flicks never lose pointerup
    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    dragCleanupRef.current = detach;

    hoverAnchorRef.current = null;
    setSelectedUid(piece.uid);
    setHoverAnchor(null);
    setDraggingPiece(piece);

    window.requestAnimationFrame(() => {
      if (dragMetaRef.current === meta) {
        applyFloatingTransform(e.clientX, e.clientY, isTouch);
      }
    });
  };

  const handleGridCellClick = useCallback(
    (row: number, col: number) => {
      if (gameState !== 'PLAYING') return;
      const piece = selectedUid ? trayRef.current.find((p) => p.uid === selectedUid && !p.used) : null;
      if (!piece) return;
      commitPlacement(piece, row, col);
    },
    [commitPlacement, gameState, selectedUid],
  );

  const trayCellPx = Math.max(15, Math.min(22, Math.floor(cellMetric * 0.62)));
  const floatingCellPx = Math.max(24, Math.min(40, Math.round(cellMetric * 0.94)));
  const isTitle = gameState === 'TITLE_MENU';
  const isPlaying = gameState === 'PLAYING';
  const isPaused = gameState === 'PAUSED';

  const initialVisualY =
    draggingPiece && dragMetaRef.current
      ? dragMetaRef.current.isTouch
        ? dragMetaRef.current.startY - Math.max(58, cellMetricRef.current * 1.95)
        : dragMetaRef.current.startY
      : 0;
  const initialVisualX = draggingPiece && dragMetaRef.current ? dragMetaRef.current.startX : 0;

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#07080E] text-[#F4F1EA] select-none touch-none">
      {/* Background: Full-bleed cover on Title Screen, deep cosmic backdrop during play */}
      {isTitle ? (
        <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
          {!coverFailed ? (
            <img
              src={blocsCoverImg}
              alt=""
              loading="eager"
              decoding="sync"
              onError={() => setCoverFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#1E1B4B] via-[#0B1228] to-[#07080E]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#07080E]/96 via-[#07080E]/48 to-[#07080E]/22" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#07080E]/16 to-[#07080E]/74" />
        </div>
      ) : (
        <CosmicBackdrop />
      )}

      {/* Title Screen — Harmonized with Marée Vive & Le Phare */}
      {isTitle && (
        <section className="fixed inset-0 z-30 flex flex-col justify-between overflow-y-auto no-scrollbar">
          <div className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-8 pt-safe">
            <button
              type="button"
              onClick={onExitToHub}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/76 border border-white/12 text-xs sm:text-sm text-[#E2E8F0] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Escale</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenGuide}
                className="flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                <span>Guide</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex items-center justify-center min-w-[40px] min-h-[40px] px-2.5 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label={save.muted ? 'Activer le son' : 'Couper le son'}
              >
                {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col items-start md:items-end justify-end px-5 sm:px-12 lg:px-16 pb-safe">
            <div className="w-full max-w-lg md:text-right pb-6 sm:pb-10 lg:pb-12">
              <h1 className="font-editorial text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-[#FAF8F4] [text-wrap:balance] drop-shadow-sm">
                Blocs{' '}
                <span className="font-script font-bold text-[1.12em] text-grad-sunset pr-1">
                  Cosmos
                </span>
              </h1>
              <p className="mt-2.5 text-sm sm:text-lg leading-relaxed text-[#E2E8F0]">
                Assemblez des formes néon sur une grille 10×10, faites exploser lignes et colonnes et enchaînez les combos pour décrocher des Cosmos.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center md:justify-end gap-3">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-8 py-3 rounded-xl bg-[#F2B84B] text-[#0A1826] text-base font-semibold hover:bg-[#F7C766] active:scale-[0.98] transition-all duration-150 shadow-lg shadow-black/35 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0B12] focus-visible:ring-[#F2B84B]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Lancer le jeu</span>
                </button>

                {save.highScore > 0 && (
                  <div className="flex flex-wrap items-center md:justify-end gap-x-2.5 gap-y-1 font-mono-tabular text-xs sm:text-sm text-[#E2E8F0]">
                    <span>Record {formatNum(save.highScore)} pts</span>
                    <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                    <span>{formatNum(save.totalLines)} lignes</span>
                  </div>
                )}
              </div>

              <p className="mt-4 text-xs text-[#E2E8F0]/75">
                Glissez une forme sur la grille ou touchez-la pour la poser · Gains Cosmos &amp; XP en fin de partie
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Active Gameplay HUD — Top-only, harmonized with Marée Vive & Le Phare */}
      {isPlaying && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-3 sm:px-6 pt-safe">
          <div className="flex items-start justify-between gap-2">
            {/* Left: Score, Record, Lines & optional Combo */}
            <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#0D101B]/78 backdrop-blur-md border border-white/12 px-3 sm:px-3.5 py-2 shadow-lg shadow-black/30">
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Score</div>
                <div className="font-mono-tabular text-sm sm:text-lg font-semibold leading-none text-[#F4F1EA]">
                  {formatNum(score)}
                </div>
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
                <div className="text-[10px] text-[#CBD6DE]">Lignes</div>
                <div className="font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#7DD3FC]">
                  {formatNum(linesCleared)}
                </div>
              </div>
              {combo >= 2 && (
                <>
                  <div className="h-6 w-px bg-white/12" aria-hidden="true" />
                  <div className="inline-flex items-center gap-1 font-mono-tabular text-sm font-bold leading-none text-[#FDBA74]">
                    <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>×{combo}</span>
                  </div>
                </>
              )}
            </div>

            {/* Right controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/76 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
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
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/76 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label="Pause"
              >
                <Pause className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Active Board & Piece Tray */}
      {!isTitle && (
        <main
          aria-label="Zone de jeu Blocs Cosmos"
          className="relative z-10 flex h-full w-full flex-col items-center justify-between px-3 sm:px-6 pt-20 sm:pt-[76px] pb-safe"
        >
          {/* Main 10x10 Cosmic Grid — no backdrop-blur inside for max FPS */}
          <div className="flex flex-1 min-h-0 w-full flex-col items-center justify-center gap-2.5">
            <div className="relative w-full max-w-[min(94vw,430px,58dvh)] aspect-square">
              <div
                ref={boardRef}
                className={`relative grid h-full w-full grid-cols-10 grid-rows-10 gap-[3px] rounded-2xl border border-[#38BDF8]/25 bg-[#080E1E]/95 p-[6px] shadow-2xl shadow-black/50 ${
                  shakeBoard ? 'translate-y-[2px] scale-[0.992]' : ''
                }`}
              >
                {grid.map((rowArr, r) =>
                  rowArr.map((cell, c) => {
                    const key = `${r}:${c}`;
                    const previewColor = previewData.map.get(key) ?? null;
                    const willClear =
                      previewData.clearRows.has(r) || previewData.clearCols.has(c);

                    return (
                      <BoardCell
                        key={key}
                        row={r}
                        col={c}
                        cellColor={cell}
                        previewColor={previewColor}
                        willClear={willClear}
                        onSelect={handleGridCellClick}
                      />
                    );
                  }),
                )}

                {/* GPU-friendly shatter particles & clear flashes canvas overlay */}
                <canvas
                  ref={fxCanvasRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full rounded-2xl"
                />

                {/* Floating callout banners (DOUBLE!, COMBO x3, PARFAIT!) */}
                {banners.map((banner) => (
                  <div
                    key={banner.id}
                    className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center z-20"
                  >
                    <div
                      className="font-editorial text-3xl sm:text-4xl font-bold drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
                      style={{ color: banner.color }}
                    >
                      {banner.text}
                    </div>
                    {banner.subtext && (
                      <div className="mt-0.5 rounded-lg bg-[#07080E]/85 px-2.5 py-0.5 font-mono-tabular text-xs font-bold text-[#FAF8F4]">
                        {banner.subtext}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {selectedPiece && !draggingPiece && isPlaying && (
              <p className="text-[11px] font-medium text-[#F2B84B]">
                Touchez une case de la grille pour poser la forme
              </p>
            )}
          </div>

          {/* Piece Tray (3 pieces) — flat solid card surface for crisp 60fps dragging */}
          <footer className="mx-auto w-full max-w-[min(94vw,430px)] pb-3 sm:pb-4 shrink-0">
            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/12 bg-[#0D101B]/92 p-2.5 min-h-[100px] sm:min-h-[114px] items-center justify-items-center shadow-lg shadow-black/35">
              {tray.map((piece) => {
                const fits = !piece.used && canPieceFitAnywhere(grid, piece);
                const isDraggingThis = draggingPiece?.uid === piece.uid;
                const isSelected = selectedUid === piece.uid && !draggingPiece;

                return (
                  <button
                    key={piece.uid}
                    type="button"
                    disabled={piece.used || !isPlaying}
                    onPointerDown={(e) => handlePiecePointerDown(piece, e)}
                    aria-label={piece.used ? 'Forme déjà placée' : 'Déplacer une forme'}
                    className={`flex h-full w-full min-h-[78px] items-center justify-center rounded-xl touch-none ${
                      piece.used
                        ? 'opacity-0 pointer-events-none'
                        : isSelected
                          ? 'bg-white/[0.08] ring-2 ring-[#F2B84B]/80'
                          : 'active:bg-white/[0.06]'
                    } ${isDraggingThis ? 'opacity-20 scale-90' : ''}`}
                  >
                    {!piece.used && (
                      <PiecePreview piece={piece} cellPx={trayCellPx} dimmed={!fits} />
                    )}
                  </button>
                );
              })}
            </div>
          </footer>

          {/* Floating dragged piece — moved directly via DOM transform ref (zero React re-renders!) */}
          {draggingPiece && (
            <div
              ref={floatingRef}
              aria-hidden="true"
              className="pointer-events-none fixed left-0 top-0 z-50 will-change-transform"
              style={{
                transform: `translate3d(${initialVisualX}px, ${initialVisualY}px, 0) translate(-50%, -50%) scale(1.04)`,
              }}
            >
              <PiecePreview piece={draggingPiece} cellPx={floatingCellPx} />
            </div>
          )}
        </main>
      )}

      {/* Pause Overlay — Aligned with Marée Vive & Le Phare */}
      {isPaused && !guideOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-[#07080E]/78 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="blocks-pause-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#111524] border border-white/12 p-6 text-center shadow-2xl shadow-black/50">
            <h2 id="blocks-pause-title" className="font-editorial text-3xl font-bold text-[#F4F1EA]">
              Pause
            </h2>
            <p className="mt-2 font-mono-tabular text-sm text-[#CBD6DE]">
              {formatNum(score)} pts · {formatNum(linesCleared)} lignes · max ×{Math.max(1, maxCombo)}
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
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
                  onClick={toggleMute}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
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
                className="inline-flex items-center justify-center gap-2 min-h-[46px] w-full px-6 py-2.5 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Recommencer</span>
              </button>

              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[42px] w-full px-4 py-2 text-sm text-[#C6D3DC] hover:text-[#F4F1EA] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B] rounded-xl"
              >
                Menu du jeu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guide Modal — Sticky Header / Scrollable Body / Sticky Footer */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07080E]/86 backdrop-blur-sm"
          onClick={handleCloseGuide}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="blocks-guide-title"
            className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-2xl bg-[#111524] border border-white/14 shadow-2xl shadow-black/55 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#0D101B]/85 shrink-0">
              <div>
                <h2 id="blocks-guide-title" className="font-editorial text-xl font-bold text-[#F4F1EA]">
                  Guide · Blocs Cosmos
                </h2>
                <p className="text-xs text-[#9BB0BE]">Puzzle spatial 10×10</p>
              </div>
              <button
                type="button"
                onClick={handleCloseGuide}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label="Fermer le guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-5 text-xs sm:text-sm">
              <section>
                <h3 className="font-display text-base font-semibold text-[#FDBA74]">
                  Fonctionnalités
                </h3>
                <div className="mt-2 divide-y divide-white/10">
                  <div className="flex items-start gap-3 py-2.5">
                    <Grid3x3 className="w-4 h-4 mt-0.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Grille 10×10 &amp; Glisser-déposer</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Glissez l’une des <strong className="text-[#F4F1EA]">3 formes</strong> proposées en bas vers la grille (ou touchez la forme puis une case). Une fois les 3 posées, une nouvelle série apparaît automatiquement.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Sparkles className="w-4 h-4 mt-0.5 text-[#FDE047] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Lignes &amp; Colonnes explosives</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Dès qu’une <strong className="text-[#7DD3FC]">ligne</strong> ou une <strong className="text-[#7DD3FC]">colonne</strong> est entièrement remplie, elle disparaît instantanément. Les lignes prêtes à exploser s’illuminent en doré pendant que vous survolez la grille.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Flame className="w-4 h-4 mt-0.5 text-[#FB923C] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Combos &amp; Bonus Parfait</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Effacez plusieurs lignes en un seul coup ou sur des coups consécutifs pour faire monter votre <strong className="text-[#FDBA74]">combo</strong>. Vider complètement la grille accorde un bonus <strong className="text-[#34D399]">PARFAIT (+500 pts)</strong>.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Compass className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Pièces Cosmos &amp; XP</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        À la fin de chaque partie qualifiée (250 pts ou 2 lignes), vos <strong className="text-[#F2B84B]">Cosmos</strong> et votre <strong className="text-[#7DD3FC]">XP</strong> sont calculés sur la même échelle équilibrée que <strong className="text-[#F4F1EA]">Le Phare</strong> et <strong className="text-[#F4F1EA]">Marée Vive</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="pt-2 border-t border-white/10">
                <h3 className="font-display text-base font-semibold text-[#F2B84B]">
                  Astuces
                </h3>
                <ul className="mt-2.5 space-y-2 leading-relaxed text-[#CBD6DE]">
                  <li>
                    <strong className="text-[#F4F1EA]">Gardez de l’espace pour les grands blocs :</strong> réservez toujours une zone libre de 3×3 ou une ligne ouverte pour les carrés et les barres de 5.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Anticipez les 3 pièces :</strong> vérifiez l’ordre dans lequel poser les trois formes avant d’en déposer une seule afin de créer des doubles ou triples suppressions.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Précision tactile :</strong> sur mobile, la forme s’affiche légèrement au-dessus de votre doigt pour ne jamais masquer la case visée.
                  </li>
                </ul>
              </section>
            </div>

            {/* Sticky Footer */}
            <div className="px-5 py-3.5 border-t border-white/10 bg-[#0D101B]/85 shrink-0">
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

      {/* Sponsored Ad Card shown first on Game Over when promoted ads exist */}
      {gameState === 'GAME_OVER' && activeSponsoredAd && !sponsoredDismissed && (
        <SponsoredInterstitialModal
          ad={activeSponsoredAd}
          score={score}
          night={Math.max(1, linesCleared)}
          statLine={`${formatNum(linesCleared)} lignes · Score ${formatNum(score)}`}
          onDismiss={() => setSponsoredDismissed(true)}
        />
      )}

      {/* Game Over Summary — Harmonized with Marée Vive & Le Phare */}
      {showGameOverSummary && (
        <div
          className="fixed inset-0 z-40 flex items-start sm:items-center justify-center p-3 sm:p-5 bg-[#07080E]/80 backdrop-blur-sm overflow-y-auto no-scrollbar"
          role="dialog"
          aria-modal="true"
          aria-labelledby="blocks-gameover-title"
        >
          <div className="w-full max-w-[392px] my-auto rounded-2xl bg-[#111524] border border-white/12 p-5 sm:p-6 text-center shadow-2xl shadow-black/50">
            <h2
              id="blocks-gameover-title"
              className="font-editorial text-2xl sm:text-3xl font-bold text-grad-sunset"
            >
              Partie terminée
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#CBD6DE]">
              {isNewRecord
                ? 'Nouveau record personnel.'
                : 'Plus aucune forme ne peut entrer dans la grille.'}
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
                <div className="text-[11px] text-[#9BB0BE]">Lignes</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#F4F1EA]">
                  {formatNum(linesCleared)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Max combo</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#F4F1EA]">
                  ×{Math.max(1, maxCombo)}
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
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:flex-1 px-5 py-2 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-semibold hover:bg-[#F7C766] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl border border-white/15 text-[#F4F1EA] text-sm font-medium hover:bg-white/10 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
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
