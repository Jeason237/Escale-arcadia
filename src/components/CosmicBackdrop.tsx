import { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  twinkleSpeed: number;
  driftSpeed: number;
  color: string;
}

const SOFT_STAR_COLORS = ['#E2E8F0', '#CBD5E1', '#BAE6FD', '#FEF3C7'];

function createStars(count: number): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: Math.random(),
      y: Math.random(),
      radius: 0.6 + Math.random() * 1.1,
      baseAlpha: 0.16 + Math.random() * 0.32,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.4 + Math.random() * 0.85,
      driftSpeed: 0.001 + Math.random() * 0.0022,
      color: SOFT_STAR_COLORS[i % SOFT_STAR_COLORS.length],
    });
  }
  return stars;
}

export function CosmicBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const stars = createStars(34);
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let rafId: number | null = null;
    let lastDraw = 0;
    let elapsed = 0;
    const minFrameMs = 46; // ~22fps ambient drift — buttery calm and ultra light

    const resize = () => {
      width = Math.max(320, window.innerWidth);
      height = Math.max(320, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (dt: number) => {
      elapsed += dt;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < stars.length; i++) {
        const star = stars[i];
        if (!reducedMotion) {
          star.y -= star.driftSpeed * dt;
          if (star.y < -0.02) {
            star.y = 1.02;
            star.x = Math.random();
          }
        }
        const twinkle = reducedMotion
          ? 0.85
          : 0.65 + 0.35 * Math.sin(elapsed * star.twinkleSpeed + star.phase);
        ctx.globalAlpha = star.baseAlpha * twinkle;
        ctx.fillStyle = star.color;
        ctx.beginPath();
        ctx.arc(star.x * width, star.y * height, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    resize();
    drawFrame(0);
    window.addEventListener('resize', resize, { passive: true });

    if (!reducedMotion) {
      const tick = (now: number) => {
        rafId = requestAnimationFrame(tick);
        if (document.hidden) {
          lastDraw = now;
          return;
        }
        if (lastDraw && now - lastDraw < minFrameMs) return;
        const dt = lastDraw ? Math.min(0.1, (now - lastDraw) / 1000) : 0.016;
        lastDraw = now;
        drawFrame(dt);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{
        backgroundImage:
          'radial-gradient(circle at 22% 14%, rgba(56, 189, 248, 0.09) 0%, rgba(6, 12, 24, 0) 52%), radial-gradient(circle at 85% 82%, rgba(242, 184, 75, 0.06) 0%, rgba(6, 12, 24, 0) 44%), linear-gradient(180deg, #060C18 0%, #070F1F 55%, #040812 100%)',
      }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
