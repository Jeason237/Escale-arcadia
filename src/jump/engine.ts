import type { JumpHudSnapshot } from './types';

type PlatKind = 'solid' | 'moving' | 'fragile';

interface Platform {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: PlatKind;
  vx: number;
  broken?: boolean;
  hasSpring?: boolean;
  hasStar?: boolean;
  starTaken?: boolean;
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

class JumpAudio {
  public muted = false;
  private ctx: AudioContext | null = null;
  public unlock(): void {
    if (this.muted) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch { /* ignore */ }
  }
  private tone(freq: number, endFreq: number, dur: number, vol = 0.06, type: OscillatorType = 'sine'): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch { /* ignore */ }
  }
  public playBounce(): void { this.tone(260, 480, 0.09, 0.055); }
  public playSpring(): void { this.tone(360, 960, 0.22, 0.08, 'triangle'); }
  public playStar(): void { this.tone(680, 1120, 0.12, 0.07); }
  public playBreak(): void { this.tone(220, 100, 0.1, 0.05, 'square'); }
  public playFall(): void { this.tone(280, 80, 0.34, 0.09, 'sawtooth'); }
}

export const jumpAudio = new JumpAudio();

/** Reward formula normalized with Le Phare, Marée Vive, and Blocs Cosmos */
export function computeJumpRewards(params: {
  altitude: number;
  stars: number;
}): { cosmos: number; xp: number } {
  if (params.altitude < 200 && params.stars < 4) return { cosmos: 0, xp: 0 };
  const cosmos = Math.floor(((params.altitude + params.stars * 80) * 1.5) / 2600);
  const rawXp =
    (Math.floor(params.altitude / 380) + Math.floor(params.stars * 0.4)) * 3;
  const xp = Math.max(6, rawXp);
  return { cosmos, xp };
}

export class JumpCosmosEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (hud: JumpHudSnapshot) => void;
  private onGameOver: (hud: JumpHudSnapshot) => void;

  private width = 360;
  private height = 560;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private running = false;
  private paused = false;
  private dead = false;
  private resizeObserver: ResizeObserver | null = null;

  private px = 180;
  private py = 400;
  private vx = 0;
  private vy = 0;
  private facing = 1;
  private dragShiftX = 0;
  private dragActive = false;
  private moveDir = 0; // -1, 0, 1

  private rawAltitude = 0;
  private altitude = 0;
  private startY = 440;
  private starsTaken = 0;
  private score = 0;
  private lastFragile = false;

  private platforms: Platform[] = [];
  private particles: Particle[] = [];
  private hudAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHud: (hud: JumpHudSnapshot) => void,
    onGameOver: (hud: JumpHudSnapshot) => void,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D non disponible');
    this.ctx = ctx;
    this.onHud = onHud;
    this.onGameOver = onGameOver;

    this.resize();
    this.resetWorld();
    this.draw();

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
      this.draw();
    });
    if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      this.moveDir = -1;
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      this.moveDir = 1;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    if ((e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') && this.moveDir === -1) this.moveDir = 0;
    if ((e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') && this.moveDir === 1) this.moveDir = 0;
  };

  public setDragActive(active: boolean): void {
    this.dragActive = active;
    if (!active) this.dragShiftX = 0;
  }

  public addDragDelta(deltaClientX: number): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const scaled = (deltaClientX / rect.width) * this.width * 1.28;
    this.dragShiftX += scaled;
    if (Math.abs(scaled) > 0.5) {
      this.facing = scaled >= 0 ? 1 : -1;
    }
  }

  public setSteer(dir: -1 | 0 | 1): void {
    this.moveDir = dir;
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
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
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
  }

  private getPlatWidth(): number {
    return Math.min(92, Math.max(66, Math.round(this.width * 0.2)));
  }

  private resetWorld(): void {
    this.platforms = [];
    this.particles = [];
    this.rawAltitude = 0;
    this.altitude = 0;
    this.starsTaken = 0;
    this.score = 0;
    this.moveDir = 0;
    this.dragShiftX = 0;
    this.dragActive = false;
    this.lastFragile = false;

    const baseW = this.getPlatWidth();
    this.startY = this.height - 90;
    this.px = this.width / 2;
    this.py = this.startY - 26;
    this.vx = 0;
    this.vy = -590;

    // Guaranteed safe ground platform
    this.platforms.push({
      x: this.width / 2 - (baseW + 30) / 2,
      y: this.startY,
      w: baseW + 30,
      h: 14,
      kind: 'solid',
      vx: 0,
    });

    let y = this.startY - 68;
    while (y > -120) {
      this.spawnPlatformAt(y);
      y -= 56 + Math.random() * 28;
    }
  }

  private spawnPlatformAt(y: number): void {
    const w = this.getPlatWidth();
    const x = 14 + Math.random() * Math.max(10, this.width - w - 28);
    const diff = Math.min(1, this.altitude / 2600);
    const roll = Math.random();
    let kind: PlatKind =
      roll < 0.14 + diff * 0.22 ? 'moving' : roll < 0.24 + diff * 0.18 ? 'fragile' : 'solid';
    if (this.lastFragile && kind === 'fragile') kind = 'solid';
    this.lastFragile = kind === 'fragile';
    const hasSpring = kind === 'solid' && Math.random() < 0.16;
    const hasStar = !hasSpring && Math.random() < 0.26;

    this.platforms.push({
      x,
      y,
      w,
      h: 13,
      kind,
      vx: kind === 'moving' ? (Math.random() < 0.5 ? 1 : -1) * (65 + Math.random() * 55 + diff * 55) : 0,
      hasSpring,
      hasStar,
      starTaken: false,
    });
  }

  private emitHud(): void {
    this.onHud({
      score: this.score,
      altitude: this.altitude,
      stars: this.starsTaken,
    });
  }

  private spawnParticles(x: number, y: number, color: string, count = 8): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.24 + Math.random() * 0.22,
        maxLife: 0.46,
        size: 2.2 + Math.random() * 2.8,
        color,
      });
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (now: number) => {
      this.rafId = null;
      if (!this.running) return;
      const dt = Math.min(0.033, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      if (!this.paused) this.update(dt);
      this.draw();
      if (!this.dead || this.particles.length > 0) {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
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

    // Silky horizontal steering: relative drag + responsive velocity interpolation
    if (this.dragActive && Math.abs(this.dragShiftX) > 0.05) {
      const step = this.dragShiftX * (1 - Math.exp(-26 * dt));
      this.dragShiftX -= step;
      this.px += step;
      const instantVx = Math.max(-520, Math.min(520, step / Math.max(0.008, dt)));
      this.vx += (instantVx - this.vx) * (1 - Math.exp(-16 * dt));
    } else if (this.moveDir !== 0) {
      const targetVx = this.moveDir * 390;
      this.vx += (targetVx - this.vx) * (1 - Math.exp(-18 * dt));
      this.facing = this.moveDir;
    } else {
      this.vx *= Math.exp(-7.5 * dt);
      if (Math.abs(this.vx) < 2) this.vx = 0;
    }

    const prevY = this.py;
    const gravity = 1140;
    this.vy += gravity * dt;
    this.px += this.vx * dt;
    this.py += this.vy * dt;

    // Wrap around edges
    if (this.px < -14) this.px += this.width + 28;
    if (this.px > this.width + 14) this.px -= this.width + 28;

    // Move platforms
    for (const p of this.platforms) {
      if (p.kind === 'moving' && !p.broken) {
        p.x += p.vx * dt;
        if (p.x < 8) {
          p.x = 8;
          p.vx = Math.abs(p.vx);
        } else if (p.x + p.w > this.width - 8) {
          p.x = this.width - p.w - 8;
          p.vx = -Math.abs(p.vx);
        }
      }
      // Collect star
      if (p.hasStar && !p.starTaken && !p.broken) {
        const sx = p.x + p.w / 2;
        const sy = p.y - 24;
        const dx = this.px - sx;
        const dy = this.py - sy;
        if (dx * dx + dy * dy <= 28 * 28) {
          p.starTaken = true;
          this.starsTaken += 1;
          this.score += 45;
          jumpAudio.playStar();
          this.spawnParticles(sx, sy, '#FDE047', 10);
        }
      }
    }

    // Bounce check (only when falling)
    if (this.vy > 0) {
      const footPrev = prevY + 18;
      const footNow = this.py + 18;
      for (const p of this.platforms) {
        if (p.broken) continue;
        if (
          this.px + 12 >= p.x &&
          this.px - 12 <= p.x + p.w &&
          footPrev <= p.y + 8 &&
          footNow >= p.y
        ) {
          this.py = p.y - 18;
          if (p.kind === 'fragile') {
            p.broken = true;
            this.vy = -575;
            jumpAudio.playBreak();
            this.spawnParticles(p.x + p.w / 2, p.y, '#C4B5FD', 9);
          } else if (p.hasSpring) {
            this.vy = -900;
            jumpAudio.playSpring();
            this.spawnParticles(p.x + p.w / 2, p.y, '#FDE047', 12);
          } else {
            this.vy = -600;
            jumpAudio.playBounce();
            this.spawnParticles(this.px, p.y, '#34D399', 5);
          }
          break;
        }
      }
    }

    // Camera scroll upward when rising above 42% viewport height
    const camLine = this.height * 0.42;
    if (this.py < camLine) {
      const shift = camLine - this.py;
      this.py = camLine;
      this.rawAltitude += shift * 0.35;
      this.altitude = Math.floor(this.rawAltitude);
      this.score = Math.max(this.score, this.altitude + this.starsTaken * 45);
      for (const p of this.platforms) {
        p.y += shift;
      }
    }

    // Recycle below viewport & spawn above
    this.platforms = this.platforms.filter((p) => p.y < this.height + 40);
    let topY = this.height;
    for (const p of this.platforms) {
      if (p.y < topY) topY = p.y;
    }
    while (topY > -80) {
      const gap = 58 + Math.random() * Math.min(48, 28 + this.altitude / 180);
      topY -= gap;
      this.spawnPlatformAt(topY);
    }

    // Fall out
    if (this.py > this.height + 48) {
      this.dead = true;
      jumpAudio.playFall();
      this.emitHud();
      this.onGameOver({
        score: this.score,
        altitude: this.altitude,
        stars: this.starsTaken,
      });
      return;
    }

    this.hudAccum += dt;
    if (this.hudAccum >= 0.08) {
      this.hudAccum = 0;
      this.emitHud();
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Platforms
    for (const p of this.platforms) {
      if (p.broken) continue;
      ctx.fillStyle =
        p.kind === 'moving' ? '#38BDF8' : p.kind === 'fragile' ? '#A78BFA' : '#34D399';
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 6);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.roundRect(p.x + 3, p.y + 2, p.w - 6, 4, 2);
      ctx.fill();

      if (p.hasSpring) {
        const sx = p.x + p.w / 2;
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(sx - 10, p.y - 8, 20, 8, 3);
        ctx.fill();
      }
      if (p.hasStar && !p.starTaken) {
        const sx = p.x + p.w / 2;
        const sy = p.y - 24 + Math.sin(performance.now() * 0.007 + p.x) * 3;
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(sx, sy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFBEB';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Cosmic Jumper Sprite
    if (!this.dead) {
      ctx.save();
      ctx.translate(this.px, this.py);
      ctx.scale(this.facing, 1);

      // Flame jet when soaring fast upward
      if (this.vy < -650) {
        ctx.fillStyle = '#FB923C';
        ctx.beginPath();
        ctx.moveTo(-7, 15);
        ctx.lineTo(0, 32 + Math.random() * 8);
        ctx.lineTo(7, 15);
        ctx.closePath();
        ctx.fill();
      }

      // Legs
      ctx.fillStyle = '#7DD3FC';
      ctx.fillRect(-9, 10, 6, 8);
      ctx.fillRect(3, 10, 6, 8);

      // Suit body
      ctx.fillStyle = '#F4F1EA';
      ctx.beginPath();
      ctx.roundRect(-13, -10, 26, 23, 9);
      ctx.fill();

      // Helmet visor
      ctx.fillStyle = '#0EA5E9';
      ctx.beginPath();
      ctx.roundRect(-2, -6, 13, 10, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(1, -4, 4, 2.5);

      ctx.restore();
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
  }
}
