import { brickAudio } from './audio';
import type { BrickHudSnapshot } from './types';

type PowerKind = 'multi' | 'wide' | 'laser' | 'life';

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  color: string;
  glow: string;
  hitFlash: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  trail: Array<{ x: number; y: number }>;
}

interface Capsule {
  x: number;
  y: number;
  vy: number;
  kind: PowerKind;
}

interface LaserBeam {
  x: number;
  y: number;
  vy: number;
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

const BRICK_PALETTE = [
  { color: '#FB7185', glow: 'rgba(251,113,133,0.45)' },
  { color: '#FB923C', glow: 'rgba(251,146,60,0.45)' },
  { color: '#FACC15', glow: 'rgba(250,204,21,0.42)' },
  { color: '#34D399', glow: 'rgba(52,211,153,0.42)' },
  { color: '#38BDF8', glow: 'rgba(56,189,248,0.45)' },
  { color: '#A78BFA', glow: 'rgba(167,139,250,0.45)' },
];

/** Reward formula normalized with the platform economy (~80–130 Cosmos/h, ~1 000–1 300 XP/h) */
export function computeBrickRewards(params: {
  score: number;
  wave: number;
  bricksBroken: number;
}): { cosmos: number; xp: number } {
  if (params.score < 220 && params.bricksBroken < 10) return { cosmos: 0, xp: 0 };
  const waveBonus = Math.max(0, params.wave - 1);
  const cosmos = Math.floor(
    ((params.score + params.bricksBroken * 20 + waveBonus * 320) * 1.5) / 1200,
  );
  const rawXp =
    (Math.floor(params.score / 550) +
      Math.floor(params.bricksBroken * 0.28) +
      waveBonus * 3) *
    2;
  const xp = Math.max(6, rawXp);
  return { cosmos, xp };
}

export class BrickBreakerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (hud: BrickHudSnapshot) => void;
  private onGameOver: (hud: BrickHudSnapshot) => void;

  private width = 360;
  private height = 560;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private running = false;
  private paused = false;
  private dead = false;
  private resizeObserver: ResizeObserver | null = null;

  private score = 0;
  private wave = 1;
  private lives = 3;
  private bricksBroken = 0;
  private combo = 0;
  private comboTimer = 0;

  private paddleX = 180;
  private paddleTargetX = 180;
  private paddleBaseW = 92;
  private paddleH = 14;
  private wideTimer = 0;
  private laserTimer = 0;
  private laserCooldown = 0;

  private balls: Ball[] = [];
  private bricks: Brick[] = [];
  private capsules: Capsule[] = [];
  private lasers: LaserBeam[] = [];
  private particles: Particle[] = [];
  private shakeTimer = 0;
  private hudAccum = 0;
  private keys = { left: false, right: false };

  constructor(
    canvas: HTMLCanvasElement,
    onHud: (hud: BrickHudSnapshot) => void,
    onGameOver: (hud: BrickHudSnapshot) => void,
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
      this.clampPaddle();
      this.draw();
    });
    if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = true;
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
  };

  public setPointerX(clientX: number): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    this.paddleTargetX = ((clientX - rect.left) / rect.width) * this.width;
    this.clampPaddle();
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
    this.paddleBaseW = Math.min(116, Math.max(82, Math.round(this.width * 0.24)));
  }

  private getPaddleWidth(): number {
    return this.wideTimer > 0 ? Math.min(this.width * 0.44, this.paddleBaseW * 1.48) : this.paddleBaseW;
  }

  private getPaddleY(): number {
    return this.height - Math.max(54, Math.min(82, this.height * 0.1));
  }

  private clampPaddle(): void {
    const half = this.getPaddleWidth() / 2;
    this.paddleTargetX = Math.max(half + 6, Math.min(this.width - half - 6, this.paddleTargetX));
    this.paddleX = Math.max(half + 6, Math.min(this.width - half - 6, this.paddleX));
  }

  private resetWorld(): void {
    this.score = 0;
    this.wave = 1;
    this.lives = 3;
    this.bricksBroken = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.wideTimer = 0;
    this.laserTimer = 0;
    this.laserCooldown = 0;
    this.capsules = [];
    this.lasers = [];
    this.particles = [];
    this.paddleX = this.width / 2;
    this.paddleTargetX = this.width / 2;
    this.spawnWave(1);
    this.spawnBallOnPaddle();
  }

  private spawnBallOnPaddle(): void {
    const speed = Math.min(470, 310 + (this.wave - 1) * 24);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.48;
    this.balls = [
      {
        x: this.paddleX,
        y: this.getPaddleY() - 18,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: 7.5,
        trail: [],
      },
    ];
  }

  private spawnWave(wave: number): void {
    const cols = this.width >= 520 ? 7 : 6;
    const rows = Math.min(5, 3 + Math.floor((wave - 1) / 2));
    const padX = 18;
    const gap = 9;
    const brickW = (this.width - padX * 2 - gap * (cols - 1)) / cols;
    const brickH = Math.min(26, Math.max(20, Math.round(this.height * 0.036)));
    const topY = Math.max(82, Math.round(this.height * 0.145));

    const pattern = (wave - 1) % 4;
    const bricks: Brick[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Clean spaced silhouettes per wave
        if (pattern === 1 && (r + c) % 2 === 1 && r > 0 && r < rows - 1) continue;
        if (pattern === 2 && Math.abs(c - (cols - 1) / 2) > r + 1.4) continue;
        if (pattern === 3 && r % 2 === 1 && (c === 0 || c === cols - 1)) continue;

        const pal = BRICK_PALETTE[(r + wave - 1) % BRICK_PALETTE.length];
        const hp = r === 0 && wave >= 3 ? 2 : 1;
        bricks.push({
          x: padX + c * (brickW + gap),
          y: topY + r * (brickH + gap),
          w: brickW,
          h: brickH,
          hp,
          maxHp: hp,
          color: pal.color,
          glow: pal.glow,
          hitFlash: 0,
        });
      }
    }

    this.bricks = bricks;
  }

  private emitHud(): void {
    this.onHud({
      score: this.score,
      wave: this.wave,
      lives: this.lives,
      bricksLeft: this.bricks.length,
      bricksBroken: this.bricksBroken,
      wideLeft: Math.max(0, Math.ceil(this.wideTimer)),
      laserLeft: Math.max(0, Math.ceil(this.laserTimer)),
      ballsCount: this.balls.length,
      combo: this.combo,
    });
  }

  private spawnParticles(x: number, y: number, color: string, count = 5): void {
    const budget = Math.max(0, 48 - this.particles.length);
    const total = Math.min(count, budget);
    for (let i = 0; i < total; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.22 + Math.random() * 0.18,
        maxLife: 0.4,
        size: 2 + Math.random() * 2.2,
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

  private hitBrick(index: number): void {
    const b = this.bricks[index];
    if (!b) return;
    b.hp -= 1;
    b.hitFlash = 0.14;
    if (b.hp <= 0) {
      this.bricks.splice(index, 1);
      this.bricksBroken += 1;
      this.combo = Math.min(12, this.combo + 1);
      this.comboTimer = 2.0;
      const mult = 1 + Math.floor(this.combo / 3);
      this.score += (20 + (b.maxHp - 1) * 15) * mult;
      this.spawnParticles(b.x + b.w / 2, b.y + b.h / 2, b.color, 5);
      brickAudio.playBrick(this.combo);

      // Controlled capsule drop (max 2 on screen so playfield stays clean)
      if (this.capsules.length < 2 && Math.random() < 0.11) {
        const roll = Math.random();
        const kind: PowerKind =
          roll < 0.34 ? 'multi' : roll < 0.66 ? 'wide' : roll < 0.88 ? 'laser' : 'life';
        this.capsules.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, vy: 138, kind });
      }
    } else {
      this.score += 12;
      this.spawnParticles(b.x + b.w / 2, b.y + b.h / 2, '#FAF8F4', 3);
      brickAudio.playBrick(1);
    }
  }

  private applyPowerup(kind: PowerKind): void {
    brickAudio.playPowerup();
    this.score += 35;
    if (kind === 'wide') {
      this.wideTimer = Math.max(this.wideTimer, 9);
      this.clampPaddle();
    } else if (kind === 'laser') {
      this.laserTimer = Math.max(this.laserTimer, 6.5);
    } else if (kind === 'life') {
      this.lives = Math.min(5, this.lives + 1);
    } else if (kind === 'multi') {
      const base = this.balls[0];
      if (base && this.balls.length < 3) {
        const spd = Math.hypot(base.vx, base.vy) || 320;
        const baseA = Math.atan2(base.vy, base.vx);
        const offsets = this.balls.length === 1 ? [-0.34, 0.34] : [0.32];
        for (const offset of offsets) {
          this.balls.push({
            x: base.x,
            y: base.y,
            vx: Math.cos(baseA + offset) * spd,
            vy: Math.sin(baseA + offset) * spd,
            r: base.r,
            trail: [],
          });
        }
      } else {
        this.score += 60;
      }
    }
  }

  private update(dt: number): void {
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Update particles even after death
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 120 * dt;
      }
    }

    if (this.dead) return;

    if (this.wideTimer > 0) this.wideTimer = Math.max(0, this.wideTimer - dt);
    if (this.laserTimer > 0) {
      this.laserTimer = Math.max(0, this.laserTimer - dt);
      this.laserCooldown -= dt;
      if (this.laserCooldown <= 0 && this.lasers.length < 6) {
        this.laserCooldown = 0.62;
        const pw = this.getPaddleWidth();
        const py = this.getPaddleY();
        this.lasers.push({ x: this.paddleX - pw * 0.34, y: py - 6, vy: -560 });
        this.lasers.push({ x: this.paddleX + pw * 0.34, y: py - 6, vy: -560 });
        brickAudio.playLaser();
      }
    }

    // Paddle control
    const keySpeed = 480;
    if (this.keys.left) this.paddleTargetX -= keySpeed * dt;
    if (this.keys.right) this.paddleTargetX += keySpeed * dt;
    this.paddleX += (this.paddleTargetX - this.paddleX) * Math.min(1, dt * 22);
    this.clampPaddle();

    // Update brick hit flashes
    for (const b of this.bricks) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
    }

    // Update lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.y += l.vy * dt;
      if (l.y < -12) {
        this.lasers.splice(i, 1);
        continue;
      }
      for (let j = this.bricks.length - 1; j >= 0; j--) {
        const b = this.bricks[j];
        if (l.x >= b.x && l.x <= b.x + b.w && l.y >= b.y && l.y <= b.y + b.h) {
          this.lasers.splice(i, 1);
          this.hitBrick(j);
          break;
        }
      }
    }

    // Update capsules
    const pw = this.getPaddleWidth();
    const py = this.getPaddleY();
    for (let i = this.capsules.length - 1; i >= 0; i--) {
      const cap = this.capsules[i];
      cap.y += cap.vy * dt;
      if (cap.y > this.height + 24) {
        this.capsules.splice(i, 1);
        continue;
      }
      if (
        cap.y + 11 >= py &&
        cap.y - 11 <= py + this.paddleH &&
        cap.x >= this.paddleX - pw / 2 - 12 &&
        cap.x <= this.paddleX + pw / 2 + 12
      ) {
        this.applyPowerup(cap.kind);
        this.capsules.splice(i, 1);
      }
    }

    // Update balls
    for (let bi = this.balls.length - 1; bi >= 0; bi--) {
      const ball = this.balls[bi];
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 4) ball.trail.shift();

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Wall bounces
      if (ball.x - ball.r < 0) {
        ball.x = ball.r;
        ball.vx = Math.abs(ball.vx);
      } else if (ball.x + ball.r > this.width) {
        ball.x = this.width - ball.r;
        ball.vx = -Math.abs(ball.vx);
      }
      if (ball.y - ball.r < 0) {
        ball.y = ball.r;
        ball.vy = Math.abs(ball.vy);
      }

      // Paddle bounce
      if (
        ball.vy > 0 &&
        ball.y + ball.r >= py &&
        ball.y - ball.r <= py + this.paddleH &&
        ball.x >= this.paddleX - pw / 2 - ball.r * 0.5 &&
        ball.x <= this.paddleX + pw / 2 + ball.r * 0.5
      ) {
        ball.y = py - ball.r;
        const speed = Math.min(510, Math.hypot(ball.vx, ball.vy) * 1.008);
        const rel = Math.max(-0.92, Math.min(0.92, (ball.x - this.paddleX) / (pw / 2)));
        const angle = -Math.PI / 2 + rel * 1.05;
        ball.vx = Math.cos(angle) * speed;
        ball.vy = Math.sin(angle) * speed;
        brickAudio.playPaddle();
      }

      // Brick collisions
      for (let j = this.bricks.length - 1; j >= 0; j--) {
        const b = this.bricks[j];
        const closestX = Math.max(b.x, Math.min(ball.x, b.x + b.w));
        const closestY = Math.max(b.y, Math.min(ball.y, b.y + b.h));
        const dx = ball.x - closestX;
        const dy = ball.y - closestY;
        if (dx * dx + dy * dy <= ball.r * ball.r) {
          if (Math.abs(dx) > Math.abs(dy)) {
            ball.vx = -ball.vx;
          } else {
            ball.vy = -ball.vy;
          }
          // Anti-horizontal lock
          const spd = Math.hypot(ball.vx, ball.vy) || 330;
          if (Math.abs(ball.vy) < spd * 0.24) {
            const signY = ball.vy >= 0 ? 1 : -1;
            const signX = ball.vx >= 0 ? 1 : -1;
            ball.vy = signY * spd * 0.28;
            ball.vx = signX * Math.sqrt(Math.max(1, spd * spd - ball.vy * ball.vy));
          }
          this.hitBrick(j);
          break;
        }
      }

      // Lost ball
      if (ball.y - ball.r > this.height + 16) {
        this.balls.splice(bi, 1);
      }
    }

    if (this.balls.length === 0) {
      this.lives -= 1;
      this.combo = 0;
      this.shakeTimer = 0.24;
      brickAudio.playLoseLife();
      if (this.lives <= 0) {
        this.dead = true;
        brickAudio.playGameOver();
        this.emitHud();
        this.onGameOver({
          score: this.score,
          wave: this.wave,
          lives: 0,
          bricksLeft: this.bricks.length,
          bricksBroken: this.bricksBroken,
          wideLeft: 0,
          laserLeft: 0,
          ballsCount: 0,
          combo: 0,
        });
        return;
      }
      this.wideTimer = 0;
      this.laserTimer = 0;
      this.spawnBallOnPaddle();
    }

    // Wave cleared!
    if (this.bricks.length === 0) {
      this.wave += 1;
      this.score += 180 + this.wave * 40;
      this.lives = Math.min(5, this.lives + 1);
      brickAudio.playWaveClear();
      this.spawnWave(this.wave);
      this.spawnBallOnPaddle();
      this.spawnParticles(this.width / 2, this.height * 0.3, '#FDE047', 18);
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

    ctx.save();
    if (this.shakeTimer > 0) {
      const mag = (this.shakeTimer / 0.24) * 5;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // Bricks
    for (const b of this.bricks) {
      ctx.fillStyle = b.hitFlash > 0 ? '#FFFFFF' : b.color;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 6);
      ctx.fill();

      // Gloss highlight strip
      ctx.fillStyle = 'rgba(255,255,255,0.26)';
      ctx.beginPath();
      ctx.roundRect(b.x + 2, b.y + 2, b.w - 4, Math.max(4, b.h * 0.28), 3);
      ctx.fill();

      if (b.hp > 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.roundRect(b.x + 6, b.y + b.h - 5, b.w - 12, 2.5, 1.5);
        ctx.fill();
      }
    }

    // Power-up capsules
    for (const cap of this.capsules) {
      const bg =
        cap.kind === 'multi'
          ? '#38BDF8'
          : cap.kind === 'wide'
            ? '#34D399'
            : cap.kind === 'laser'
              ? '#FB7185'
              : '#FACC15';
      const label =
        cap.kind === 'multi' ? '×3' : cap.kind === 'wide' ? '↔' : cap.kind === 'laser' ? '⚡' : '+1';
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(cap.x - 16, cap.y - 10, 32, 20, 8);
      ctx.fill();
      ctx.fillStyle = '#04121F';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cap.x, cap.y + 0.5);
    }

    // Lasers
    ctx.fillStyle = '#FDA4AF';
    for (const l of this.lasers) {
      ctx.fillRect(l.x - 2, l.y - 10, 4, 14);
    }

    // Paddle
    const pw = this.getPaddleWidth();
    const py = this.getPaddleY();
    const pg = ctx.createLinearGradient(this.paddleX - pw / 2, py, this.paddleX + pw / 2, py);
    if (this.laserTimer > 0) {
      pg.addColorStop(0, '#FB7185');
      pg.addColorStop(0.5, '#FDE047');
      pg.addColorStop(1, '#FB7185');
    } else if (this.wideTimer > 0) {
      pg.addColorStop(0, '#10B981');
      pg.addColorStop(0.5, '#6EE7B7');
      pg.addColorStop(1, '#10B981');
    } else {
      pg.addColorStop(0, '#38BDF8');
      pg.addColorStop(0.5, '#A78BFA');
      pg.addColorStop(1, '#38BDF8');
    }
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.roundRect(this.paddleX - pw / 2, py, pw, this.paddleH, 7);
    ctx.fill();

    // Balls + trails
    for (const ball of this.balls) {
      for (let i = 0; i < ball.trail.length; i++) {
        const t = ball.trail[i];
        const ratio = (i + 1) / ball.trail.length;
        ctx.globalAlpha = ratio * 0.35;
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(t.x, t.y, ball.r * (0.4 + ratio * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFF7D6';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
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
