import { snakeAudio } from './audio';
import type { GridPoint, SnakeDir, SnakeHudSnapshot } from './types';

export const BOARD_COLS = 16;
export const BOARD_ROWS = 16;

const DIR_VEC: Record<SnakeDir, GridPoint> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<SnakeDir, SnakeDir> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingScore {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface BonusOrb extends GridPoint {
  life: number;
  maxLife: number;
}

interface Asteroid extends GridPoint {
  seed: number;
  spawnAnim: number;
}

/** Balanced reward formula aligned with Le Phare, Marée Vive, and Blocs Cosmos */
export function computeSnakeRewards(params: {
  score: number;
  length: number;
  starsCollected: number;
}): { cosmos: number; xp: number } {
  const qualified = params.score >= 120 || params.starsCollected >= 3;
  if (!qualified) return { cosmos: 0, xp: 0 };

  const cosmos = Math.max(
    1,
    Math.floor((params.score + params.starsCollected * 85) / (850 * 1.5)),
  );
  const rawXp =
    (Math.floor(params.score / 150) + Math.floor(params.starsCollected * 0.9)) * 3;
  const xp = Math.max(8, Math.floor(rawXp / 1.5));
  return { cosmos, xp };
}

function pointKey(x: number, y: number): string {
  return `${x}:${y}`;
}

export class SnakeNebulaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (hud: SnakeHudSnapshot) => void;
  private onGameOver: (hud: SnakeHudSnapshot) => void;

  private rafId: number | null = null;
  private lastTs = 0;
  private running = false;
  private paused = false;
  private ended = false;
  private time = 0;

  private snake: GridPoint[] = [];
  private prevHead: GridPoint = { x: 6, y: 8 };
  private prevTail: GridPoint = { x: 4, y: 8 };
  private grewThisStep = false;
  private dir: SnakeDir = 'right';
  private dirQueue: SnakeDir[] = [];
  private moveAccum = 0;
  private stepInterval = 0.195; // Comfortable starting pace (~5.1 cells/sec)
  private pendingGrowth = 0;
  private coyoteTimer = 0; // Brief forgiveness window before wall/asteroid crash

  private food: GridPoint = { x: 11, y: 8 };
  private bonusOrb: BonusOrb | null = null;
  private asteroids: Asteroid[] = [];
  private particles: Particle[] = [];
  private floatingScores: FloatingScore[] = [];

  private score = 0;
  private starsCollected = 0;
  private level = 1;
  private combo = 0;
  private comboTimer = 0;
  private flashLevel = 0;
  private eatPulse = 0;
  private lastHudEmit = 0;
  private shakeTimer = 0;
  private crashReported = false;

  constructor(
    canvas: HTMLCanvasElement,
    onHud: (hud: SnakeHudSnapshot) => void,
    onGameOver: (hud: SnakeHudSnapshot) => void,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Impossible d’initialiser le canvas Snake Nebula.');
    }
    this.ctx = context;
    this.onHud = onHud;
    this.onGameOver = onGameOver;
    this.resetWorld();
    this.renderFrame();
  }

  private resetWorld(): void {
    this.snake = [
      { x: 6, y: 8 },
      { x: 5, y: 8 },
      { x: 4, y: 8 },
    ];
    this.prevHead = { x: 6, y: 8 };
    this.prevTail = { x: 4, y: 8 };
    this.grewThisStep = false;
    this.dir = 'right';
    this.dirQueue = [];
    this.moveAccum = 0;
    this.stepInterval = 0.195;
    this.pendingGrowth = 0;
    this.coyoteTimer = 0;

    this.bonusOrb = null;
    this.asteroids = [];
    this.particles = [];
    this.floatingScores = [];
    this.score = 0;
    this.starsCollected = 0;
    this.level = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.flashLevel = 0;
    this.eatPulse = 0;
    this.shakeTimer = 0;
    this.ended = false;
    this.crashReported = false;
    this.food = this.pickFreeCell(false);
    this.emitHud(true);
  }

  public start(): void {
    this.resetWorld();
    this.running = true;
    this.paused = false;
    this.lastTs = performance.now();
    this.ensureLoop();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused && this.running && !this.ended) {
      this.lastTs = performance.now();
      this.ensureLoop();
    }
  }

  public queueDirection(nextDir: SnakeDir): void {
    if (!this.running || this.paused || this.ended) return;

    const reference =
      this.dirQueue.length > 0 ? this.dirQueue[this.dirQueue.length - 1] : this.dir;
    if (nextDir === reference || OPPOSITE[reference] === nextDir) return;

    if (this.dirQueue.length < 3) {
      this.dirQueue.push(nextDir);
    } else {
      this.dirQueue[2] = nextDir;
    }

    // Coyote rescue: if the player is against a wall/asteroid, execute the safe turn immediately!
    if (this.coyoteTimer > 0 && this.dirQueue.length > 0) {
      const candidate = this.dirQueue[0];
      if (!this.wouldCollide(candidate)) {
        this.coyoteTimer = 0;
        this.moveAccum = 0;
        this.stepSimulation();
        return;
      }
    }

    // Early-turn responsiveness: when already >=55% into the current cell, execute turn immediately
    if (
      this.dirQueue.length === 1 &&
      this.moveAccum >= this.stepInterval * 0.55 &&
      !this.wouldCollide(nextDir)
    ) {
      this.moveAccum = 0;
      this.stepSimulation();
    }
  }

  public dispose(): void {
    this.running = false;
    this.ended = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private ensureLoop(): void {
    if (this.rafId !== null) return;
    const loop = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;

      if (!this.paused) {
        if (this.running && !this.ended) {
          this.update(dt);
        } else {
          // Keep post-crash particles, floating texts, and screen shake alive smoothly
          this.time += dt;
          this.updateParticles(dt);
          this.updateFloatingScores(dt);
          if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        }
      }

      this.renderFrame();

      const hasFx =
        this.particles.length > 0 || this.floatingScores.length > 0 || this.shakeTimer > 0;
      if ((this.running && !this.paused && !this.ended) || (!this.paused && this.ended && hasFx)) {
        this.rafId = window.requestAnimationFrame(loop);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = window.requestAnimationFrame(loop);
  }

  private getSnapshot(): SnakeHudSnapshot {
    return {
      score: this.score,
      length: this.snake.length,
      starsCollected: this.starsCollected,
      level: this.level,
      combo: this.combo,
      bonusTimeLeft: this.bonusOrb ? Math.max(0, this.bonusOrb.life / this.bonusOrb.maxLife) : 0,
    };
  }

  private emitHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 75) return;
    this.lastHudEmit = now;
    this.onHud(this.getSnapshot());
  }

  private pickFreeCell(keepSafeFromHead: boolean): GridPoint {
    const blocked = new Set<string>();
    for (const seg of this.snake) blocked.add(pointKey(seg.x, seg.y));
    for (const ast of this.asteroids) blocked.add(pointKey(ast.x, ast.y));
    if (this.food) blocked.add(pointKey(this.food.x, this.food.y));
    if (this.bonusOrb) blocked.add(pointKey(this.bonusOrb.x, this.bonusOrb.y));

    const head = this.snake[0];
    const candidates: GridPoint[] = [];
    for (let y = 0; y < BOARD_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        if (blocked.has(pointKey(x, y))) continue;
        if (keepSafeFromHead && head) {
          if (x === 0 || y === 0 || x === BOARD_COLS - 1 || y === BOARD_ROWS - 1) continue;
          const dist = Math.abs(x - head.x) + Math.abs(y - head.y);
          if (dist < 4) continue;
        }
        candidates.push({ x, y });
      }
    }

    if (candidates.length === 0) {
      for (let y = 0; y < BOARD_ROWS; y++) {
        for (let x = 0; x < BOARD_COLS; x++) {
          if (!blocked.has(pointKey(x, y))) return { x, y };
        }
      }
      return { x: 1, y: 1 };
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private wouldCollide(candidateDir: SnakeDir): boolean {
    const head = this.snake[0];
    const vec = DIR_VEC[candidateDir];
    const nx = head.x + vec.x;
    const ny = head.y + vec.y;
    if (nx < 0 || ny < 0 || nx >= BOARD_COLS || ny >= BOARD_ROWS) return true;
    for (const ast of this.asteroids) {
      if (ast.x === nx && ast.y === ny) return true;
    }
    const checkLen = this.pendingGrowth > 0 ? this.snake.length : this.snake.length - 1;
    for (let i = 0; i < checkLen; i++) {
      if (this.snake[i].x === nx && this.snake[i].y === ny) return true;
    }
    return false;
  }

  private spawnBurst(gx: number, gy: number, color: string, count: number): void {
    const w = this.canvas.clientWidth || 320;
    const cell = w / BOARD_COLS;
    const cx = (gx + 0.5) * cell;
    const cy = (gy + 0.5) * cell;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.45;
      const speed = 65 + Math.random() * 145;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + Math.random() * 4.5,
        color: i % 3 === 0 ? '#FFF7D6' : color,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.22,
      });
    }
  }

  private spawnFloatingScore(gx: number, gy: number, text: string, color: string): void {
    const w = this.canvas.clientWidth || 320;
    const cell = w / BOARD_COLS;
    this.floatingScores.push({
      x: (gx + 0.5) * cell,
      y: (gy + 0.25) * cell,
      text,
      color,
      life: 0,
      maxLife: 0.65,
    });
  }

  private updateParticles(dt: number): void {
    const next: Particle[] = [];
    for (const p of this.particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      next.push(p);
    }
    this.particles = next;
  }

  private updateFloatingScores(dt: number): void {
    const next: FloatingScore[] = [];
    for (const fs of this.floatingScores) {
      fs.life += dt;
      if (fs.life >= fs.maxLife) continue;
      fs.y -= 36 * dt;
      next.push(fs);
    }
    this.floatingScores = next;
  }

  private update(dt: number): void {
    this.time += dt;
    this.updateParticles(dt);
    this.updateFloatingScores(dt);

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.flashLevel > 0) this.flashLevel = Math.max(0, this.flashLevel - dt * 2.2);
    if (this.eatPulse > 0) this.eatPulse = Math.max(0, this.eatPulse - dt * 4.5);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    if (this.bonusOrb) {
      this.bonusOrb.life -= dt;
      if (this.bonusOrb.life <= 0) {
        this.bonusOrb = null;
      }
    }

    for (const ast of this.asteroids) {
      if (ast.spawnAnim < 1) {
        ast.spawnAnim = Math.min(1, ast.spawnAnim + dt * 3.5);
      }
    }

    // Active coyote forgiveness window right before dying to wall/asteroid
    if (this.coyoteTimer > 0) {
      this.coyoteTimer -= dt;
      if (this.coyoteTimer <= 0) {
        this.triggerCrash();
      }
      this.emitHud(false);
      return;
    }

    this.moveAccum += dt;
    let steps = 0;
    while (this.moveAccum >= this.stepInterval && steps < 2 && !this.ended && this.coyoteTimer <= 0) {
      this.moveAccum -= this.stepInterval;
      this.stepSimulation();
      steps += 1;
    }

    this.emitHud(false);
  }

  private stepSimulation(): void {
    if (this.dirQueue.length > 0) {
      const candidate = this.dirQueue.shift()!;
      if (OPPOSITE[this.dir] !== candidate) {
        this.dir = candidate;
      }
    }

    const head = this.snake[0];
    const vec = DIR_VEC[this.dir];
    const nextHead: GridPoint = { x: head.x + vec.x, y: head.y + vec.y };

    // Wall or asteroid collision → brief coyote grace window (110ms) so last-millisecond turns save you!
    const hitsWall =
      nextHead.x < 0 || nextHead.y < 0 || nextHead.x >= BOARD_COLS || nextHead.y >= BOARD_ROWS;
    const hitsAsteroid = this.asteroids.some((a) => a.x === nextHead.x && a.y === nextHead.y);
    const checkLen = this.pendingGrowth > 0 ? this.snake.length : this.snake.length - 1;
    let hitsSelf = false;
    for (let i = 0; i < checkLen; i++) {
      if (this.snake[i].x === nextHead.x && this.snake[i].y === nextHead.y) {
        hitsSelf = true;
        break;
      }
    }

    if (hitsWall || hitsAsteroid || hitsSelf) {
      if (this.coyoteTimer <= 0) {
        this.coyoteTimer = 0.11;
        this.moveAccum = this.stepInterval; // Hold visually at the edge
        return;
      }
      this.triggerCrash();
      return;
    }

    this.coyoteTimer = 0;
    this.prevHead = { ...head };
    this.prevTail = { ...this.snake[this.snake.length - 1] };

    // Advance snake
    this.snake.unshift(nextHead);
    if (this.pendingGrowth > 0) {
      this.pendingGrowth -= 1;
      this.grewThisStep = true;
    } else {
      this.snake.pop();
      this.grewThisStep = false;
    }

    // Star orb pickup
    if (nextHead.x === this.food.x && nextHead.y === this.food.y) {
      this.starsCollected += 1;
      this.combo = Math.min(6, this.combo + 1);
      this.comboTimer = 4.2;
      const pts = 50 + (this.level - 1) * 15 + (this.combo - 1) * 12;
      this.score += pts;
      this.pendingGrowth += 1;
      this.eatPulse = 1;
      this.spawnBurst(this.food.x, this.food.y, '#34D399', 14);
      this.spawnFloatingScore(this.food.x, this.food.y, `+${pts}`, '#6EE7B7');
      snakeAudio.playEat(this.combo);

      const nextLevel = Math.min(12, 1 + Math.floor(this.starsCollected / 5));
      if (nextLevel > this.level) {
        this.level = nextLevel;
        this.stepInterval = Math.max(0.08, 0.195 - (this.level - 1) * 0.0105);
        this.flashLevel = 1;
        snakeAudio.playLevelUp();

        if (this.asteroids.length < Math.min(7, this.level - 1)) {
          const spot = this.pickFreeCell(true);
          this.asteroids.push({ x: spot.x, y: spot.y, seed: Math.random() * 10, spawnAnim: 0 });
        }
      }

      if (!this.bonusOrb && this.starsCollected >= 3 && this.starsCollected % 4 === 0) {
        const bPos = this.pickFreeCell(false);
        this.bonusOrb = { x: bPos.x, y: bPos.y, life: 7.5, maxLife: 7.5 };
      }

      this.food = this.pickFreeCell(false);
      this.emitHud(true);
    }

    // Rare golden comet pickup
    if (this.bonusOrb && nextHead.x === this.bonusOrb.x && nextHead.y === this.bonusOrb.y) {
      const pts = 180 + (this.level - 1) * 25;
      this.starsCollected += 2;
      this.score += pts;
      this.pendingGrowth += 2;
      this.combo = Math.min(6, this.combo + 2);
      this.comboTimer = 5;
      this.eatPulse = 1;
      this.spawnBurst(this.bonusOrb.x, this.bonusOrb.y, '#FDE047', 20);
      this.spawnFloatingScore(this.bonusOrb.x, this.bonusOrb.y, `+${pts}`, '#FDE047');
      this.bonusOrb = null;
      snakeAudio.playComet();
      this.emitHud(true);
    }
  }

  private triggerCrash(): void {
    if (this.crashReported) return;
    this.crashReported = true;
    this.ended = true;
    this.running = false;
    this.shakeTimer = 0.28;
    const head = this.snake[0];
    this.spawnBurst(head.x, head.y, '#FB7185', 26);
    snakeAudio.playCrash();
    this.ensureLoop(); // Ensure post-crash explosion animates smoothly!
    this.onGameOver(this.getSnapshot());
  }

  private renderFrame(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w <= 0 || h <= 0) return;

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (this.shakeTimer > 0) {
      const mag = (this.shakeTimer / 0.28) * 6;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    const cell = w / BOARD_COLS;

    // Deep cosmic background
    ctx.fillStyle = '#070E1A';
    ctx.fillRect(0, 0, w, h);

    // Crisp subtle alternating nebula grid
    for (let y = 0; y < BOARD_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? 'rgba(18, 40, 62, 0.52)' : 'rgba(11, 24, 42, 0.52)';
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }

    // Coyote edge danger pulse (gives instant tactile feedback when about to hit wall!)
    if (this.coyoteTimer > 0) {
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
    } else if (this.flashLevel > 0) {
      ctx.strokeStyle = `rgba(52, 211, 153, ${this.flashLevel * 0.75})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
    }

    // Crystalline asteroids
    for (const ast of this.asteroids) {
      const cx = (ast.x + 0.5) * cell;
      const cy = (ast.y + 0.5) * cell;
      const r = cell * 0.4 * Math.min(1, ast.spawnAnim);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ast.seed);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        const rr = i % 2 === 0 ? r : r * 0.8;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = '#334155';
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-r * 0.35, -r * 0.2);
      ctx.lineTo(r * 0.15, -r * 0.45);
      ctx.lineTo(r * 0.3, r * 0.1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(203, 213, 225, 0.32)';
      ctx.fill();
      ctx.restore();
    }

    // Star orb (pulsing emerald crystal orb)
    {
      const cx = (this.food.x + 0.5) * cell;
      const cy = (this.food.y + 0.5) * cell;
      const pulse = 0.92 + Math.sin(this.time * 7) * 0.1;
      const r = cell * 0.34 * pulse;

      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#34D399';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx - r * 0.28, cy - r * 0.28, r * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = '#ECFDF5';
      ctx.fill();
    }

    // Rare golden comet orb with countdown ring
    if (this.bonusOrb) {
      const cx = (this.bonusOrb.x + 0.5) * cell;
      const cy = (this.bonusOrb.y + 0.5) * cell;
      const pulse = 1 + Math.sin(this.time * 11) * 0.12;
      const r = cell * 0.36 * pulse;
      const pct = Math.max(0, this.bonusOrb.life / this.bonusOrb.maxLife);

      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.55, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.24)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, cell * 0.48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx - r * 0.25, cy - r * 0.25, r * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = '#FEF9C3';
      ctx.fill();
    }

    // TRUE CORNER-ACCURATE SMOOTH RIBBON INTERPOLATION (zero diagonal corner cutting!)
    const alpha =
      this.ended || this.coyoteTimer > 0
        ? 1
        : Math.min(1, Math.max(0, this.moveAccum / this.stepInterval));

    const pathPts: Array<{ x: number; y: number }> = [];
    const headGrid = this.snake[0];
    const headX = (this.prevHead.x + (headGrid.x - this.prevHead.x) * alpha + 0.5) * cell;
    const headY = (this.prevHead.y + (headGrid.y - this.prevHead.y) * alpha + 0.5) * cell;
    pathPts.push({ x: headX, y: headY });

    // Anchor every interior joint strictly on grid cell centers so bends stay razor-crisp
    for (let i = 1; i < this.snake.length; i++) {
      pathPts.push({
        x: (this.snake[i].x + 0.5) * cell,
        y: (this.snake[i].y + 0.5) * cell,
      });
    }

    // Smoothly retract tail unless we grew this tick
    if (!this.grewThisStep && this.snake.length >= 2) {
      const tailGrid = this.snake[this.snake.length - 1];
      const tx = (this.prevTail.x + (tailGrid.x - this.prevTail.x) * alpha + 0.5) * cell;
      const ty = (this.prevTail.y + (tailGrid.y - this.prevTail.y) * alpha + 0.5) * cell;
      pathPts.push({ x: tx, y: ty });
    }

    // 1. Outer emerald ambient glow ribbon
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pathPts[0].x, pathPts[0].y);
    for (let i = 1; i < pathPts.length; i++) {
      ctx.lineTo(pathPts[i].x, pathPts[i].y);
    }
    ctx.strokeStyle = this.ended ? 'rgba(251, 113, 133, 0.25)' : 'rgba(52, 211, 153, 0.22)';
    ctx.lineWidth = cell * 0.98;
    ctx.stroke();

    // 2. Gradient-like layered continuous body segments (tail → head)
    const bodyWidth = cell * 0.68;
    const segCount = Math.max(1, pathPts.length - 1);
    for (let i = segCount - 1; i >= 0; i--) {
      const p1 = pathPts[i];
      const p2 = pathPts[i + 1];
      const t = 1 - i / segCount; // 0 = tail, 1 = head
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      if (this.ended) {
        ctx.strokeStyle = '#FB7185';
      } else if (t > 0.66) {
        ctx.strokeStyle = '#34D399';
      } else if (t > 0.33) {
        ctx.strokeStyle = '#14B8A6';
      } else {
        ctx.strokeStyle = '#0EA5E9';
      }
      ctx.lineWidth = bodyWidth * (0.72 + 0.28 * t);
      ctx.stroke();

      // Subtle glossy spine highlight
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = bodyWidth * 0.26;
      ctx.stroke();
    }

    // 3. Expressive luminous head with eat-pulse and eyes
    const headR = cell * (0.42 + this.eatPulse * 0.08);
    ctx.beginPath();
    ctx.arc(headX, headY, headR, 0, Math.PI * 2);
    ctx.fillStyle = this.ended ? '#FB7185' : '#6EE7B7';
    ctx.fill();

    const vec = DIR_VEC[this.dir];
    const perpX = -vec.y;
    const perpY = vec.x;
    const forward = cell * 0.13;
    const side = cell * 0.16;

    for (const s of [-1, 1]) {
      const ex = headX + vec.x * forward + perpX * side * s;
      const ey = headY + vec.y * forward + perpY * side * s;
      ctx.beginPath();
      ctx.arc(ex, ey, cell * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = '#041410';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + vec.x * 1.4, ey + vec.y * 1.4, cell * 0.036, 0, Math.PI * 2);
      ctx.fillStyle = '#FEF9C3';
      ctx.fill();
    }

    // 4. Particles (zero shadowBlur for locked 60/120fps)
    for (const p of this.particles) {
      const t = 1 - p.life / p.maxLife;
      const s = p.size * (0.4 + 0.6 * t);
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Floating score callouts
    ctx.font = `700 ${Math.round(cell * 0.48)}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    for (const fs of this.floatingScores) {
      const t = 1 - fs.life / fs.maxLife;
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.fillStyle = fs.color;
      ctx.fillText(fs.text, fs.x, fs.y);
    }
    ctx.globalAlpha = 1;
  }
}
