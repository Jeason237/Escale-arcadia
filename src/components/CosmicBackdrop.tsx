import { useEffect, useRef } from 'react';

interface Star {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  radius: number;
  baseAlpha: number;
  phase: number;
  twinkleSpeed: number;
  driftSpeed: number;
  color: string;
  glow: string;
}

interface PlanetSpec {
  nx: number;
  ny: number;
  rRatio: number;
  minR: number;
  maxR: number;
  coreColor: string;
  midColor: string;
  rimColor: string;
  glowRgba: string;
  opacity: number;
  hasRing?: boolean;
  ringTilt?: number;
  ringColor?: string;
  bobPhase: number;
}

const SOFT_STAR_COLORS = ['#E2E8F0', '#CBD5E1', '#BAE6FD', '#FEF3C7'];

function createStars(count: number): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const color = SOFT_STAR_COLORS[i % SOFT_STAR_COLORS.length];
    stars.push({
      x: Math.random(),
      y: Math.random(),
      radius: 0.55 + Math.random() * 1.15,
      baseAlpha: 0.16 + Math.random() * 0.34,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.4 + Math.random() * 0.9,
      driftSpeed: 0.001 + Math.random() * 0.0025,
      color,
      glow: 'rgba(186, 230, 253, 0.25)',
    });
  }
  return stars;
}

export function CosmicBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const stars = createStars(72);
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    const resize = () => {
      width = Math.max(320, window.innerWidth);
      height = Math.max(320, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (dt: number) => {
      elapsed += dt;

      // Calm deep-midnight gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#060C18');
      bgGrad.addColorStop(0.55, '#070F1F');
      bgGrad.addColorStop(1, '#040812');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle off-center cool ambient haze
      const topGlow = ctx.createRadialGradient(
        width * 0.22,
        height * 0.14,
        10,
        width * 0.22,
        height * 0.14,
        Math.max(width, height) * 0.55,
      );
      topGlow.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
      topGlow.addColorStop(1, 'rgba(6, 12, 24, 0)');
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, width, height);

      const warmGlow = ctx.createRadialGradient(
        width * 0.85,
        height * 0.82,
        10,
        width * 0.85,
        height * 0.82,
        Math.max(width, height) * 0.45,
      );
      warmGlow.addColorStop(0, 'rgba(242, 184, 75, 0.05)');
      warmGlow.addColorStop(1, 'rgba(6, 12, 24, 0)');
      ctx.fillStyle = warmGlow;
      ctx.fillRect(0, 0, width, height);

      // Quiet drifting stars
      for (const star of stars) {
        if (!reducedMotion) {
          star.y -= star.driftSpeed * dt;
          if (star.y < -0.02) {
            star.y = 1.02;
            star.x = Math.random();
          }
        }

        const sx = star.x * width;
        const sy = star.y * height;
        const twinkle = reducedMotion
          ? 0.85
          : 0.65 + 0.35 * Math.sin(elapsed * star.twinkleSpeed + star.phase);
        const alpha = star.baseAlpha * twinkle;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.color;
        ctx.beginPath();
        ctx.arc(sx, sy, star.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    resize();
    window.addEventListener('resize', resize);

    if (reducedMotion) {
      drawFrame(0);
    } else {
      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        drawFrame(dt);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
