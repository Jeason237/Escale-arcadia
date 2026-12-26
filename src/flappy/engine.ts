import { flappyAudio } from './audio';
import type { FlappyHudSnapshot } from './types';

interface Gate {
  x: number;
  gapY: number;
  gapH: number;
  passed: boolean;
  starY?: number;
  starTaken?: boolean;
  hue: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface BgStar {
  nx: number;
  ny: number;
  r: number;
  speed: number;
  alpha: number;
}

/** Reward formula normalized with the platform economy (~90–150 Cosmos/h, ~1 000–1 450 XP/h) */
export function computeFlappyRewards(params: {
  gates: number;
  stars: number;
}): { cosmos: number; xp: number } {
  if (params.gates < 4 && params.stars < 3) return { cosmos: 0, xp: 0 };
  const cosmos = Math.floor((params.gates * 110 + params.stars * 85) / 2300);
  const rawXp =
    (Math.floor(params.gates * 0.24) + Math.floor(params.stars * 0.18)) * 2;
  const xp = Math.max(6, rawXp);
  return { cosmos, xp };
}

export class FlappyStellaireEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (hud: FlappyHudSnapshot) => void;
  private onGameOver: (hud: FlappyHudSnapshot) => void;

  private width = 360;
  private height = 560;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private running = false;
  private paused = false;
  private dead = false;
  private resizeObserver: ResizeObserver | null = null;

  private birdX = 110;
  private birdY = 260;
  private birdVy = 0;
  private birdR = 14;
  private wingPhase = 0;
  private startedGravity = false;
  private trail: Array<{ x: number; y: number }> = [];

  private score = 0;
  private gatesPassed = 0;
  private starsTaken = 0;
  private level = 1;

  private gates: Gate[] = [];
  private gateSpawnTimer = 0;
  private particles: Particle[] = [];
  private bgStars: BgStar[] = [];
  private shakeTimer = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHud: (hud: FlappyHudSnapshot) => void,
    onGameOver: (hud: FlappyHudSnapshot) => void,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D non disponible');
    this.ctx = ctx;
    this.onHud = onHud;
    this.onGameOver = onGameOver;

    for (let i = 0; i < 40; i++) {
      this.bgStars.push({
        nx: Math.random(),
        ny: Math.random(),
        r: 0.7 + Math.random() * 1.4,
        speed: 0.04 + Math.random() * 0.09,
        alpha: 0.25 + Math.random() * 0.5,
      });
    }

    this.resize();
    this.resetWorld();
    this.draw();

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
      this.birdX = Math.max(76, Math.min(148, this.width * 0.26));
      this.draw();
    });
    if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);
  }

  public start(): void {
    this.dead = false;
    this.paused = false;
    this.running = true;
    this.resetWorld();
    this.emitHud();
    this.lastTs = performance.now();
    this.startLoop();
  }

  public flap(): void {
    if (!this.running || this.paused || this.dead) return;
    flappyAudio.unlock();
    this.startedGravity = true;
    this.birdVy = -Math.max(305, Math.min(370, this.height * 0.54));
    this.wingPhase = 1;
    flappyAudio.playFlap();
    this.spawnParticles(this.birdX - 10, this.birdY + 6, '#7DD3FC', 4);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused && this.running && !this.dead) {
      this.lastTs = performance.now();
      this.startLoop();
    }
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public dispose(): void {
    this.stop();
    this.resizeObserver?.disconnect();
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    this.width = Math.max(280, Math.floor(w));
    this.height = Math.max(360, Math.floor(h));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.birdX = Math.max(76, Math.min(148, this.width * 0.26));
  }

  private resetWorld(): void {
    this.birdY = this.height * 0.46;
    this.birdVy = 0;
    this.startedGravity = false;
    this.trail = [];
    this.score = 0;
    this.gatesPassed = 0;
    this.starsTaken = 0;
    this.level = 1;
    this.gates = [];
    this.particles = [];
    this.gateSpawnTimer = 1.05;
    this.shakeTimer = 0;
  }

  private emitHud(): void {
    this.onHud({
      score: this.score,
      gates: this.gatesPassed,
      stars: this.starsTaken,
      level: this.level,
    });
  }

  private spawnGate(): void {
    const gapH = Math.max(
      126,
      Math.min(198, this.height * 0.31 - Math.min(62, (this.level - 1) * 7)),
    );
    const margin = Math.max(82, gapH * 0.65);
    const minY = margin;
    const maxY = Math.max(minY + 40, this.height - margin);
    const gapY = minY + Math.random() * (maxY - minY);
    const hasStar = Math.random() < 0.58;
    const colors = ['#38BDF8', '#A78BFA', '#34D399', '#F472B6'];
    this.gates.push({
      x: this.width + 58,
      gapY,
      gapH,
      passed: false,
      starY: hasStar ? gapY : undefined,
      starTaken: false,
      hue: colors[this.gates.length % colors.length],
    });
  }

  private spawnParticles(x: number, y: number, color: string, count = 8): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.25 + Math.random() * 0.24,
        maxLife: 0.49,
        size: 2 + Math.random() * 3,
        color,
      });
    }
  }

  private triggerCrash(): void {
    if (this.dead) return;
    this.dead = true;
    this.shakeTimer = 0.28;
    flappyAudio.playCrash();
    this.spawnParticles(this.birdX, this.birdY, '#FB7185', 16);
    this.spawnParticles(this.birdX, this.birdY, '#FDE047', 10);
    this.emitHud();
    this.onGameOver({
      score: this.score,
      gates: this.gatesPassed,
      stars: this.starsTaken,
      level: this.level,
    });
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (now: number) => {
      this.rafId = null;
      if (!this.running) return;
      const dt = Math.min(0.033, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      if (!this.paused) {
        this.update(dt);
      }
      this.draw();
      if (!this.dead || this.particles.length > 0 || this.shakeTimer > 0) {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.wingPhase > 0) this.wingPhase = Math.max(0, this.wingPhase - dt * 4.2);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
      else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }

    if (this.dead) return;

    const speed = Math.min(285, 165 + (this.level - 1) * 14);
    for (const s of this.bgStars) {
      s.nx -= s.speed * dt;
      if (s.nx < -0.02) s.nx = 1.02;
    }

    if (!this.startedGravity) {
      this.birdY = this.height * 0.46 + Math.sin(performance.now() * 0.005) * 9;
      return;
    }

    const gravity = Math.max(820, Math.min(980, this.height * 1.48));
    this.birdVy += gravity * dt;
    this.birdY += this.birdVy * dt;

    this.trail.push({ x: this.birdX, y: this.birdY });
    if (this.trail.length > 10) this.trail.shift();

    // Ceiling / floor check
    if (this.birdY - this.birdR < 0 || this.birdY + this.birdR > this.height) {
      this.triggerCrash();
      return;
    }

    this.gateSpawnTimer -= dt;
    if (this.gateSpawnTimer <= 0) {
      this.spawnGate();
      this.gateSpawnTimer = Math.max(1.38, 1.98 - (this.level - 1) * 0.07);
    }

    const gateW = 52;
    const hitR = this.birdR - 3; // generous forgiving hitbox

    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.x -= speed * dt;

      if (!g.passed && g.x + gateW < this.birdX) {
        g.passed = true;
        this.gatesPassed += 1;
        this.score += 10;
        this.level = 1 + Math.floor(this.gatesPassed / 5);
        flappyAudio.playGate();
        this.emitHud();
      }

      if (g.starY !== undefined && !g.starTaken) {
        const sx = g.x + gateW / 2;
        const dx = this.birdX - sx;
        const dy = this.birdY - g.starY;
        if (dx * dx + dy * dy <= 28 * 28) {
          g.starTaken = true;
          this.starsTaken += 1;
          this.score += 25;
          flappyAudio.playStar();
          this.spawnParticles(sx, g.starY, '#FDE047', 10);
          this.emitHud();
        }
      }

      // Collision with vertical energy gates
      if (this.birdX + hitR > g.x && this.birdX - hitR < g.x + gateW) {
        const topEnd = g.gapY - g.gapH / 2;
        const botStart = g.gapY + g.gapH / 2;
        if (this.birdY - hitR < topEnd || this.birdY + hitR > botStart) {
          this.triggerCrash();
          return;
        }
      }

      if (g.x < -gateW - 30) {
        this.gates.splice(i, 1);
      }
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();
    if (this.shakeTimer > 0) {
      const mag = (this.shakeTimer / 0.28) * 6;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // Drifting parallax stars
    for (const s of this.bgStars) {
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(s.nx * this.width, s.ny * this.height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Gates
    const gateW = 52;
    for (const g of this.gates) {
      const topH = Math.max(0, g.gapY - g.gapH / 2);
      const botY = g.gapY + g.gapH / 2;
      const botH = Math.max(0, this.height - botY);

      ctx.fillStyle = 'rgba(13, 28, 54, 0.9)';
      ctx.strokeStyle = g.hue;
      ctx.lineWidth = 2.5;

      // Top gate
      ctx.beginPath();
      ctx.roundRect(g.x, -8, gateW, topH + 8, 10);
      ctx.fill();
      ctx.stroke();

      // Bottom gate
      ctx.beginPath();
      ctx.roundRect(g.x, botY, gateW, botH + 8, 10);
      ctx.fill();
      ctx.stroke();

      // Glowing rim caps
      ctx.fillStyle = g.hue;
      ctx.fillRect(g.x - 4, topH - 8, gateW + 8, 8);
      ctx.fillRect(g.x - 4, botY, gateW + 8, 8);

      // Bonus star ring
      if (g.starY !== undefined && !g.starTaken) {
        const sx = g.x + gateW / 2;
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, g.starY, 12 + Math.sin(performance.now() * 0.008) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(sx, g.starY, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bird exhaust trail
    for (let i = 0; i < this.trail.length; i++) {
      const t = this.trail[i];
      const ratio = (i + 1) / this.trail.length;
      ctx.globalAlpha = ratio * 0.35;
      ctx.fillStyle = '#7DD3FC';
      ctx.beginPath();
      ctx.arc(t.x - (this.trail.length - i) * 3.5, t.y, 4 * ratio + 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Winged starship bird
    if (!this.dead) {
      ctx.save();
      ctx.translate(this.birdX, this.birdY);
      const tilt = Math.max(-0.48, Math.min(0.75, this.birdVy / 520));
      ctx.rotate(tilt);

      // Wing
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.ellipse(-4, -3 - this.wingPhase * 7, 11, 6, -0.3 - this.wingPhase * 0.6, 0, Math.PI * 2);
      ctx.fill();

      // Body
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 12.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFBEB';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Beak
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.moveTo(14, -3);
      ctx.lineTo(23, 1);
      ctx.lineTo(14, 5);
      ctx.closePath();
      ctx.fill();

      // Eye
      ctx.fillStyle = '#081522';
      ctx.beginPath();
      ctx.arc(7, -3.5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(8, -4.5, 1.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // Prompt before first tap
    if (!this.startedGravity && !this.dead && this.running) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Touchez pour décoller', this.width / 2, this.height * 0.64);
    }

    // Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}
