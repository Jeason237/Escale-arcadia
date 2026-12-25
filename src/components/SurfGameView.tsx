import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Compass,
  Heart,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sun,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { addCosmos, pickSponsoredAdForRun, type PromotedAd } from '../ads/adStore';
import { useAuth } from '../contexts/AuthContext';
import { awardXp } from '../game/xpStore';
import { recordCloudGameRun } from '../lib/supabaseService';
import { SurfGameEngine } from '../surf/engine';
import type { SurfHudSnapshot } from '../surf/types';
import surfVolcanicCoverImg from '../assets/images/surf_maree_vive_cover.webp';
import { CosmosCoin } from './CosmosCoin';
import { SponsoredInterstitialModal } from './SponsoredInterstitialModal';

const SURF_COVER = surfVolcanicCoverImg;

const INITIAL_HUD: SurfHudSnapshot = {
  state: 'TITLE_MENU',
  distance: 0,
  bestDistance: 0,
  score: 0,
  highScore: 0,
  isNewRecord: false,
  lives: 3,
  maxLives: 3,
  coins: 0,
  orbsCollected: 0,
  obstaclesDestroyed: 0,
  hasShield: false,
  shieldTimer: 0,
  boostTimer: 0,
  boostCountdown: 0,
  sharkProximity: 0.2,
  speedKmh: 36,
  muted: false,
};

interface SurfGameViewProps {
  onExitToHub: () => void;
}

export function SurfGameView({ onExitToHub }: SurfGameViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SurfGameEngine | null>(null);

  const [hud, setHud] = useState<SurfHudSnapshot>(INITIAL_HUD);
  const [guideOpen, setGuideOpen] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [activeSponsoredAd, setActiveSponsoredAd] = useState<PromotedAd | null>(null);
  const [sponsoredDismissed, setSponsoredDismissed] = useState(false);
  const [gameOverResolved, setGameOverResolved] = useState(false);

  const [earnedCosmos, setEarnedCosmos] = useState(0);
  const [displayedCosmos, setDisplayedCosmos] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
  const { user, isAdmin, refreshProfile } = useAuth();
  const prevStateRef = useRef<SurfHudSnapshot['state']>('TITLE_MENU');
  const cosmosAwardedRef = useRef(false);

  const handleSurfHud = (snapshot: SurfHudSnapshot) => {
    const prev = prevStateRef.current;
    prevStateRef.current = snapshot.state;

    if (snapshot.state === 'GAME_OVER' && prev !== 'GAME_OVER' && !cosmosAwardedRef.current) {
      cosmosAwardedRef.current = true;
      const ad = isAdmin ? null : pickSponsoredAdForRun();
      const qualified = snapshot.distance >= 180 || snapshot.coins >= 4;
      const earned = !qualified
        ? 0
        : Math.floor(((snapshot.coins * 95 + snapshot.distance) * 1.5) / 2700);
      if (earned > 0) {
        addCosmos(earned);
      }
      const rawXp =
        (Math.floor(snapshot.distance / 360) +
          Math.floor(snapshot.coins * 0.25) +
          Math.floor(snapshot.obstaclesDestroyed * 0.75)) *
        3;
      const xpGain = snapshot.distance < 180 ? 0 : Math.max(6, rawXp);
      awardXp('surf', xpGain);

      if (user) {
        void recordCloudGameRun({
          game: 'surf',
          score: snapshot.score,
          distance: snapshot.distance,
          coins: snapshot.coins,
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
      setEarnedCosmos(0);
      setDisplayedCosmos(0);
      setEarnedXp(0);
      setActiveSponsoredAd(null);
      setSponsoredDismissed(false);
      setGameOverResolved(false);
    }

    setHud(snapshot);
  };

  const handleSurfHudRef = useRef(handleSurfHud);
  handleSurfHudRef.current = handleSurfHud;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new SurfGameEngine(canvas, (snapshot) => {
      handleSurfHudRef.current(snapshot);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const showGameOverSummary =
    hud.state === 'GAME_OVER' && gameOverResolved && (!activeSponsoredAd || sponsoredDismissed);

  useEffect(() => {
    if (!showGameOverSummary) return;
    if (earnedCosmos <= 0) {
      setDisplayedCosmos(0);
      return;
    }

    let rafId = 0;
    let startTime = 0;
    const duration = Math.min(2000, Math.max(950, earnedCosmos * 14));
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

    const delayId = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(step);
    }, 180);

    return () => {
      window.clearTimeout(delayId);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [showGameOverSummary, earnedCosmos]);

  const handleStart = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGuideOpen(false);
    engineRef.current?.startNewGame();
  };

  const handleTogglePause = () => {
    if (hud.state === 'PLAYING') {
      engineRef.current?.setPaused(true);
    } else if (hud.state === 'PAUSED') {
      setGuideOpen(false);
      engineRef.current?.setPaused(false);
    }
  };

  const handleOpenGuide = () => {
    setGuideOpen(true);
  };

  const handleCloseGuide = () => {
    setGuideOpen(false);
  };

  const handleReturnToTitle = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGuideOpen(false);
    engineRef.current?.returnToTitle();
  };

  const formatNum = (n: number) => n.toLocaleString('fr-FR');
  const isTitle = hud.state === 'TITLE_MENU';
  const isPlaying = hud.state === 'PLAYING';
  const isPaused = hud.state === 'PAUSED' && !guideOpen;

  return (
    <div className="fixed inset-0 z-30 bg-[#0A0B12] text-[#F4F1EA] overflow-hidden select-none touch-none">
      {/* Full-bleed Volcanic Surf Title Artwork Backdrop */}
      <div
        aria-hidden={!isTitle}
        className={`fixed inset-0 z-0 bg-[#0A0B12] transition-opacity duration-300 ${
          isTitle ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {!coverFailed ? (
          <img
            src={SURF_COVER}
            alt="Surfeur glissant sur une vague d’obsidienne bordée de coulées de lave volcanique"
            loading="eager"
            decoding="sync"
            onError={() => setCoverFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#7C2D12] via-[#1F1218] to-[#08090F]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#07080E]/96 via-[#07080E]/48 to-[#07080E]/22" />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#07080E]/16 to-[#07080E]/74" />
      </div>

      {/* Live 2D Volcanic Surf Canvas */}
      <canvas
        ref={canvasRef}
        className={`relative z-10 block h-full w-full cursor-ew-resize touch-none ${
          isTitle ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        aria-label="Zone de jeu Marée Vive"
      />

      {/* Active Gameplay HUD — Top-only, no shark bar, with 3 lives */}
      {isPlaying && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-3 sm:px-6 pt-safe">
          <div className="flex items-start justify-between gap-2">
            {/* Left: Distance, Cosmos, 3 Lives, Optional Shield */}
            <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3 rounded-xl bg-[#0D101B]/78 backdrop-blur-md border border-white/12 px-3 sm:px-3.5 py-2 shadow-lg shadow-black/30">
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Distance</div>
                <div className="font-mono-tabular text-sm sm:text-lg font-semibold leading-none text-[#F4F1EA]">
                  {formatNum(hud.distance)} m
                </div>
              </div>
              <div className="h-6 w-px bg-white/12" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-[#CBD6DE]">Pièces</div>
                <div className="inline-flex items-center gap-1 font-mono-tabular text-sm sm:text-base font-semibold leading-none text-[#F2B84B]">
                  <CosmosCoin size={14} />
                  <span>{hud.coins}</span>
                </div>
              </div>
              <div className="h-6 w-px bg-white/12" aria-hidden="true" />
              <div
                className="flex items-center gap-1"
                aria-label={`${hud.lives} vies sur ${hud.maxLives}`}
              >
                {Array.from({ length: hud.maxLives }, (_, idx) => {
                  const active = idx < hud.lives;
                  return (
                    <Heart
                      key={idx}
                      className={`w-4 h-4 transition-all duration-200 ${
                        active
                          ? 'text-[#FB7185] fill-[#FB7185] drop-shadow-[0_0_6px_rgba(251,113,133,0.45)]'
                          : 'text-white/25 fill-transparent scale-90'
                      }`}
                      aria-hidden="true"
                    />
                  );
                })}
              </div>
            </div>

            {/* Right controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/76 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label={hud.muted ? 'Activer le son' : 'Couper le son'}
              >
                {hud.muted ? <VolumeX className="w-[18px] h-[18px]" /> : <Volume2 className="w-[18px] h-[18px]" />}
              </button>
              <button
                type="button"
                onClick={handleTogglePause}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D101B]/76 backdrop-blur-md border border-white/12 text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-[#191E2F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label="Pause"
              >
                <Pause className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>

          {(hud.boostTimer > 0 || (hud.hasShield && hud.shieldTimer > 0)) && (
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {hud.boostTimer > 0 && (
                <div className="w-full max-w-[180px] sm:max-w-[205px] px-3 py-1.5 rounded-lg bg-[#0D101B]/82 backdrop-blur-sm border border-[#F2B84B]/40">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] leading-none">
                    <Sun className="w-3 h-3 text-[#FDE047] shrink-0" aria-hidden="true" />
                    <span className="font-display font-semibold text-[#FEF08A]">Vitesse Turbo</span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FDE047] transition-[width] duration-75"
                      style={{ width: `${Math.max(0, Math.min(100, Math.round(hud.boostTimer * 100)))}%` }}
                    />
                  </div>
                </div>
              )}

              {hud.hasShield && hud.shieldTimer > 0 && (
                <div className="w-full max-w-[180px] sm:max-w-[205px] px-3 py-1.5 rounded-lg bg-[#0D101B]/82 backdrop-blur-sm border border-[#67E8F9]/40">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] leading-none">
                    <Shield className="w-3 h-3 text-[#67E8F9] shrink-0" aria-hidden="true" />
                    <span className="font-display font-semibold text-[#CFFAFE]">Bouclier</span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#06B6D4] to-[#67E8F9] transition-[width] duration-75"
                      style={{ width: `${Math.max(0, Math.min(100, Math.round(hud.shieldTimer * 100)))}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {hud.boostCountdown > 0 && (
            <div className="mt-6 flex items-center justify-center pointer-events-none">
              <div
                aria-live="polite"
                className="relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-full border-2 border-white/70 bg-transparent"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-2 rounded-full border border-white/35"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 top-1/2 h-px -translate-y-1/2 bg-white/25"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-y-3 left-1/2 w-px -translate-x-1/2 bg-white/25"
                />
                <span className="relative font-mono-tabular text-5xl sm:text-6xl font-black leading-none text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]">
                  {hud.boostCountdown}
                </span>
              </div>
            </div>
          )}
        </header>
      )}

      {/* Title Menu — Harmonized with Le Phare & Volcanic Coast */}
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
                onClick={() => engineRef.current?.toggleMute()}
                className="flex items-center justify-center min-w-[40px] min-h-[40px] px-2.5 py-2 rounded-lg bg-[#0D101B]/72 text-xs sm:text-sm text-[#D9E4EA] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                aria-label={hud.muted ? 'Activer le son' : 'Couper le son'}
              >
                {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col items-start md:items-end justify-end px-5 sm:px-12 lg:px-16 pb-safe">
            <div className="w-full max-w-lg md:text-right pb-6 sm:pb-10 lg:pb-12">
              <h1 className="font-editorial text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-[#FAF8F4] [text-wrap:balance] drop-shadow-sm">
                Marée{' '}
                <span className="font-script font-bold text-[1.12em] text-grad-sunset pr-1">
                  Vive
                </span>
              </h1>
              <p className="mt-2.5 text-sm sm:text-lg leading-relaxed text-[#E2E8F0]">
                Surfez au cœur d’une côte volcanique baignée de coulées de lave, esquivez les récifs de basalte et distancez le requin des abysses.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center md:justify-end gap-3">
                <button
                  type="button"
                  onClick={handleStart}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-8 py-3 rounded-xl bg-[#F2B84B] text-[#0A1826] text-base font-semibold hover:bg-[#F7C766] active:scale-[0.98] transition-all duration-150 shadow-lg shadow-black/35 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0B12] focus-visible:ring-[#F2B84B]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Lancer le jeu</span>
                </button>

                {(hud.bestDistance > 0 || hud.highScore > 0) && (
                  <div className="flex flex-wrap items-center md:justify-end gap-x-2.5 gap-y-1 font-mono-tabular text-xs sm:text-sm text-[#E2E8F0]">
                    <span>Record {formatNum(hud.bestDistance)} m</span>
                    <span aria-hidden="true" className="text-[#8CA1B0]">·</span>
                    <span>{formatNum(hud.highScore)} pts</span>
                  </div>
                )}
              </div>

              <p className="mt-4 text-xs text-[#E2E8F0]/75">
                Glissez à gauche ou à droite pour diriger · Les orbes s’activent automatiquement
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Pause Overlay — Aligned with Le Phare */}
      {isPaused && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-5 bg-[#07080E]/78 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-[#111524] border border-white/12 p-6 text-center shadow-2xl shadow-black/50">
            <h2 className="font-editorial text-3xl font-bold text-[#F4F1EA]">Pause</h2>
            <p className="mt-2 font-mono-tabular text-sm text-[#CBD6DE]">
              {formatNum(hud.distance)} m · {hud.coins} pièces · {hud.speedKmh} km/h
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
                  onClick={() => engineRef.current?.toggleMute()}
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
                onClick={handleReturnToTitle}
                className="min-h-[42px] w-full px-4 py-2 text-sm text-[#C6D3DC] hover:text-[#F4F1EA] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B] rounded-xl"
              >
                Menu du jeu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guide Modal — Structured Sticky Header / Scrollable Body / Sticky Footer */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07080E]/86 backdrop-blur-sm"
          onClick={handleCloseGuide}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="surf-guide-title"
            className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-2xl bg-[#111524] border border-white/14 shadow-2xl shadow-black/55 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#0D101B]/85 shrink-0">
              <div>
                <h2 id="surf-guide-title" className="font-editorial text-xl font-bold text-[#F4F1EA]">
                  Guide · Marée Vive
                </h2>
                <p className="text-xs text-[#9BB0BE]">Glisse sur la côte volcanique</p>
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
                    <Waves className="w-4 h-4 mt-0.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Glisse &amp; Esquive</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Glissez votre doigt à gauche ou à droite (ou utilisez les flèches) entre les falaises de basalte et de lave en fusion.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Shield className="w-4 h-4 mt-0.5 text-[#67E8F9] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Bouclier d’onde</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        L’<strong className="text-[#67E8F9]">orbe cyan</strong> s’active immédiatement au passage avec une barre de durée visible à l’écran : il protège la planche contre un choc et repousse le requin tant que la barre n’est pas vide.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Sun className="w-4 h-4 mt-0.5 text-[#FDE047] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Vitesse Turbo</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        L’<strong className="text-[#FDE047]">orbe solaire</strong> propulse la planche, pulvérise les récifs et aimante les pièces voisines, puis déclenche un ralentissement avec décompte <strong className="text-[#F4F1EA]">3 · 2 · 1</strong> pour reprendre le rythme en sécurité.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Heart className="w-4 h-4 mt-0.5 text-[#FB7185] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">3 Vies &amp; Viande</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Vous disposez de <strong className="text-[#FB7185]">3 vies</strong> : chaque impact contre un récif vous coûte 1 vie et rapproche le requin. Ramassez la <strong className="text-[#FDA4AF]">viande</strong> sur l’eau pour récupérer <strong className="text-[#F4F1EA]">+1 vie</strong> et repousser le requin (ou gagner +150 pts si vos vies sont pleines).
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <AlertTriangle className="w-4 h-4 mt-0.5 text-[#FB7185] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Récifs de basalte &amp; pics de magma</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Évitez les blocs volcaniques fissurés de lave : à 0 vie, le requin des abysses vous rattrape.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-2.5">
                    <Compass className="w-4 h-4 mt-0.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-[#F4F1EA]">Pièces Cosmos &amp; XP</div>
                      <p className="mt-0.5 leading-relaxed text-[#CBD6DE]">
                        Chaque pièce collectée et chaque distance franchie augmentent vos gains de <strong className="text-[#F2B84B]">Cosmos</strong> et votre <strong className="text-[#7DD3FC]">XP</strong> dans Escale Arcadia.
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
                    <strong className="text-[#F4F1EA]">Concentrez-vous sur la glisse :</strong> tous les orbes s’activent automatiquement dès que vous les touchez, sans aucun bouton à presser.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Ramassez la viande :</strong> ne manquez pas les morceaux de viande quand il vous manque un cœur pour garder le requin à distance.
                  </li>
                  <li>
                    <strong className="text-[#F4F1EA]">Profitez de Vitesse Turbo :</strong> pendant l’accélération solaire, foncez droit sur les récifs pour gagner des points bonus tout en attirant les pièces, puis profitez du décompte 3 · 2 · 1 ralenti pour vous replacer.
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
      {hud.state === 'GAME_OVER' && activeSponsoredAd && !sponsoredDismissed && (
        <SponsoredInterstitialModal
          ad={activeSponsoredAd}
          score={hud.score}
          night={Math.max(1, Math.floor(hud.distance / 100) + 1)}
          statLine={`${formatNum(hud.distance)} m · Score ${formatNum(hud.score)}`}
          onDismiss={() => setSponsoredDismissed(true)}
        />
      )}

      {/* Game Over Summary — Harmonized with Le Phare */}
      {showGameOverSummary && (
        <div className="fixed inset-0 z-30 flex items-start sm:items-center justify-center p-3 sm:p-5 bg-[#07080E]/80 backdrop-blur-sm overflow-y-auto no-scrollbar">
          <div className="w-full max-w-[392px] my-auto rounded-2xl bg-[#111524] border border-white/12 p-5 sm:p-6 text-center shadow-2xl shadow-black/50">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-grad-sunset">
              Hapé par la vague
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#CBD6DE]">
              {hud.isNewRecord ? 'Nouveau record personnel.' : 'Le requin vous a rattrapé.'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-y-3 gap-x-5 py-3.5 border-y border-white/10 text-left">
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Distance</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F2B84B]">
                  {formatNum(hud.distance)} m
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Record</div>
                <div className="mt-0.5 font-mono-tabular text-xl font-semibold text-[#F4F1EA]">
                  {formatNum(hud.bestDistance)} m
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Score final</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#F4F1EA]">
                  {formatNum(hud.score)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9BB0BE]">Pièces</div>
                <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-[#F4F1EA]">
                  {hud.coins}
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
                onClick={handleStart}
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
