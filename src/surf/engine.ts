import { SurfAudio } from './audio';
import {
  loadSurfSave,
  persistSurfSave,
  type SurfGameState,
  type SurfHudSnapshot,
  type SurfObstacleKind,
  type SurfOrbKind,
  type SurfSaveStats,
} from './types';

interface WakePoint {
  x: number;
  y: number;
  spread: number;
  alpha: number;
  gold: boolean;
}

interface ScarfNode {
  x: number;
  y: number;
}

interface SwellWave {
  x: number;
  y: number;
  width: number;
  amp: number;
  speedMult: number;
  alpha: number;
  phase: number;
}

interface Glint {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
}

interface CurrentRibbon {
  x: number;
  y: number;
  len: number;
  phase: number;
  alpha: number;
  isLava: boolean;
}

interface EmberSpark {
  x: number;
  y: number;
  vy: number;
  vx: number;
  r: number;
  alpha: number;
  phase: number;
}

interface Obstacle {
  id: number;
  kind: SurfObstacleKind;
  x: number;
  y: number;
  radius: number;
  angle: number;
  spin: number;
  phase: number;
  seed: number;
  points: Array<{ a: number; r: number }>;
  cracks: Array<{ a1: number; r1: number; a2: number; r2: number }>;
}

interface MagicOrb {
  id: number;
  kind: SurfOrbKind;
  x: number;
  y: number;
  radius: number;
  phase: number;
}

interface SurfCoin {
  id: number;
  x: number;
  y: number;
  phase: number;
  magnetized: boolean;
}

interface MeatPickup {
  id: number;
  x: number;
  y: number;
  phase: number;
  magnetized: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
}

interface Shockwave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  color: string;
  width: number;
}

interface FloatingLabel {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const TAU = Math.PI * 2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const k = clamp(t, 0, 1);
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, k));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k));
  const bl = Math.round(lerp(a & 255, b & 255, k));
  return `rgb(${r}, ${g}, ${bl})`;
}

export class SurfGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (hud: SurfHudSnapshot) => void;
  private audio: SurfAudio;
  private save: SurfSaveStats;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private width = 960;
  private height = 640;
  private dpr = 1;
  private laneLeft = 40;
  private laneRight = 920;

  private state: SurfGameState = 'TITLE_MENU';
  private distance = 0;
  private score = 0;
  private isNewRecord = false;
  private readonly maxLives = 3;
  private lives = 3;
  private bonusScore = 0;
  private coinsCollected = 0;
  private orbsCollected = 0;
  private obstaclesDestroyed = 0;
  private speed = 195; // px/s forward scroll
  private baseSpeed = 195;

  // Surfer physics
  private surferX = 480;
  private surferY = 320;
  private surferVx = 0;
  private targetX: number | null = null;
  private steerPointerId: number | null = null;
  private keys = new Set<string>();
  private bankAngle = 0; // -0.55..0.55 rad visual board tilt
  private hitStun = 0;
  private invulnTimer = 0;
  private hasShield = false;
  private shieldTimer = 0;
  private readonly shieldDuration = 7.5;
  private boostTimer = 0;
  private readonly boostDuration = 3.5;
  private boostRecoveryTimer = 0;
  private readonly boostRecoveryDuration = 3.0;
  private worldScroll = 0;

  // Pursuing shark state
  private sharkX = 480;
  private sharkY = 520;
  private sharkAngle = -Math.PI * 0.5;
  private sharkSwimPhase = 0;
  private sharkProximity = 0.25; // 0 = far/safe, 1 = jaws right behind
  private sharkLungeTimer = 0;
  private sharkWarnPulse = 0;

  // Entities & visuals
  private nextId = 1;
  private wake: WakePoint[] = [];
  private scarf: ScarfNode[] = [];
  private swells: SwellWave[] = [];
  private glints: Glint[] = [];
  private ribbons: CurrentRibbon[] = [];
  private embers: EmberSpark[] = [];
  private obstacles: Obstacle[] = [];
  private orbs: MagicOrb[] = [];
  private coins: SurfCoin[] = [];
  private meats: MeatPickup[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private labels: FloatingLabel[] = [];

  private obstacleTimer = 1.45;
  private orbTimer = 7.5;
  private coinTimer = 3.4;
  private meatTimer = 11.5;
  private wakeTimer = 0;
  private shakeTime = 0;
  private shakeMag = 0;
  private flashAlpha = 0;
  private flashColor = '#F97316';

  constructor(canvas: HTMLCanvasElement, onHud: (hud: SurfHudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.onHud = onHud;
    this.save = loadSurfSave();
    this.audio = new SurfAudio(this.save.muted);

    this.resize();
    this.initAmbient();
    this.resetWorld();
    this.bindEvents();
    this.emitHud();

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private resize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, rect.width || window.innerWidth);
    this.height = Math.max(360, rect.height || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Keep playable volcanic sea corridor comfortably wide while framing surfer & shark cleanly inside
    const maxPlayWidth = Math.min(this.width, 920);
    const minShore = this.width >= 640 ? 72 : 34;
    const sidePad = Math.max(minShore, (this.width - maxPlayWidth) * 0.5 + 34);
    this.laneLeft = sidePad;
    this.laneRight = this.width - sidePad;

    this.surferY = clamp(this.height - 172, Math.round(this.height * 0.64), this.height - 148);
    this.surferX = clamp(this.surferX, this.laneLeft + 34, this.laneRight - 34);
  };

  private initAmbient(): void {
    this.swells = [];
    for (let i = 0; i < 20; i++) {
      this.swells.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        width: rand(80, 200),
        amp: rand(5, 12),
        speedMult: rand(0.75, 1.15),
        alpha: rand(0.1, 0.24),
        phase: Math.random() * TAU,
      });
    }

    this.glints = [];
    for (let i = 0; i < 42; i++) {
      this.glints.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: rand(1.5, 3.8),
        phase: Math.random() * TAU,
        speed: rand(1.8, 3.8),
      });
    }

    this.ribbons = [];
    for (let i = 0; i < 12; i++) {
      this.ribbons.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        len: rand(120, 230),
        phase: Math.random() * TAU,
        alpha: rand(0.12, 0.28),
        isLava: i % 2 === 0,
      });
    }

    this.embers = [];
    for (let i = 0; i < 28; i++) {
      this.embers.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vy: rand(22, 68),
        vx: rand(-16, 16),
        r: rand(1.3, 2.8),
        alpha: rand(0.35, 0.85),
        phase: Math.random() * TAU,
      });
    }
  }

  private resetWorld(): void {
    this.distance = 0;
    this.score = 0;
    this.isNewRecord = false;
    this.lives = this.maxLives;
    this.bonusScore = 0;
    this.coinsCollected = 0;
    this.orbsCollected = 0;
    this.obstaclesDestroyed = 0;
    this.baseSpeed = 195;
    this.speed = 195;

    this.surferX = this.width * 0.5;
    this.surferY = clamp(this.height - 172, Math.round(this.height * 0.64), this.height - 148);
    this.surferVx = 0;
    this.targetX = null;
    this.bankAngle = 0;
    this.hitStun = 0;
    this.invulnTimer = 0;
    this.hasShield = false;
    this.shieldTimer = 0;
    this.boostTimer = 0;
    this.boostRecoveryTimer = 0;

    this.sharkProximity = 0.2;
    this.sharkX = this.surferX + rand(-24, 24);
    this.sharkY = this.getSharkTargetY();
    this.sharkAngle = -Math.PI * 0.5;
    this.sharkLungeTimer = 0;

    this.wake = [];
    this.scarf = Array.from({ length: 7 }, (_, i) => ({ x: this.surferX, y: this.surferY + i * 6 }));
    this.obstacles = [];
    this.orbs = [];
    this.coins = [];
    this.meats = [];
    this.particles = [];
    this.shockwaves = [];
    this.labels = [];

    this.obstacleTimer = 1.45;
    this.orbTimer = 7.5;
    this.coinTimer = 3.4;
    this.meatTimer = 11.5;
    this.shakeTime = 0;
    this.flashAlpha = 0;
  }

  private getSharkTargetY(): number {
    // Keep both surfer and shark tucked at the bottom-back with a tight gap and full tail inside frame
    const maxVisibleSharkY = Math.max(this.surferY + 62, this.height - 72);
    const farY = Math.min(maxVisibleSharkY, this.surferY + 96);
    const nearY = this.surferY + 48;
    return lerp(farY, nearY, clamp(this.sharkProximity, 0, 1.06));
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.state === 'PAUSED') {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        this.setPaused(false);
      }
      return;
    }
    if (this.state !== 'PLAYING') {
      if ((e.code === 'Space' || e.code === 'Enter') && this.state === 'TITLE_MENU') {
        e.preventDefault();
        this.startNewGame();
      }
      return;
    }
    this.keys.add(e.code);
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      this.setPaused(true);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.state !== 'PLAYING') return;
    this.steerPointerId = e.pointerId;
    const rect = this.canvas.getBoundingClientRect();
    this.targetX = clamp(e.clientX - rect.left, this.laneLeft + 34, this.laneRight - 34);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.state !== 'PLAYING' || e.pointerId !== this.steerPointerId) return;
    const rect = this.canvas.getBoundingClientRect();
    this.targetX = clamp(e.clientX - rect.left, this.laneLeft + 34, this.laneRight - 34);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.steerPointerId) {
      this.steerPointerId = null;
    }
  };

  public startNewGame(): void {
    this.save = loadSurfSave();
    this.keys.clear();
    this.steerPointerId = null;
    this.audio.unlock();
    this.resetWorld();
    this.state = 'PLAYING';
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (paused && this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.keys.clear();
      this.steerPointerId = null;
      this.audio.setSpeedIntensity(0, false);
      this.emitHud();
    } else if (!paused && this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.lastTime = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.state = 'TITLE_MENU';
    this.steerPointerId = null;
    this.resetWorld();
    this.audio.setSpeedIntensity(0, false);
    this.emitHud();
  }

  public toggleMute(): boolean {
    const muted = this.audio.toggleMute();
    this.save.muted = muted;
    persistSurfSave(this.save);
    this.emitHud();
    return muted;
  }

  public dispose(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.audio.dispose();
  }

  private loop = (now: number): void => {
    const dt = clamp((now - this.lastTime) / 1000, 0, 0.05);
    this.lastTime = now;

    this.update(dt);
    this.render();

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    if (this.state === 'PAUSED') return;

    this.elapsed += dt;
    this.sharkSwimPhase += dt * (this.state === 'PLAYING' ? 7.8 + this.sharkProximity * 3.5 : 4.2);

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.1);

    if (this.state !== 'PLAYING') {
      // Gentle scenic attract wave cruising on Title / Game Over screen
      const scroll = 110;
      this.updateAmbient(dt, scroll);
      this.surferX = this.width * 0.5 + Math.sin(this.elapsed * 0.85) * Math.min(90, this.width * 0.16);
      const vx = Math.cos(this.elapsed * 0.85) * 75;
      this.bankAngle = lerp(this.bankAngle, clamp(vx / 380, -0.42, 0.42), clamp(dt * 8, 0, 1));
      this.sharkX = lerp(this.sharkX, this.surferX + Math.sin(this.elapsed * 0.6) * 20, dt * 2.5);
      this.sharkY = Math.min(this.height - 72, this.surferY + 94) + Math.sin(this.elapsed * 1.1) * 6;
      this.sharkAngle = -Math.PI * 0.5 + Math.sin(this.elapsed * 1.4) * 0.08;
      this.updateWake(dt, scroll);
      this.updateScarf(dt, scroll);
      this.updateParticles(dt);
      return;
    }

    // Active run progression: smooth opening (195 px/s) that accelerates progressively without overwhelming spikes
    this.baseSpeed = 195 + 435 * (1 - 1 / (1 + this.distance / 2200));
    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.max(0, this.shieldTimer - dt);
      if (this.shieldTimer === 0) {
        this.hasShield = false;
      }
    }
    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - dt);
      if (this.boostTimer === 0) {
        this.boostRecoveryTimer = this.boostRecoveryDuration;
        this.invulnTimer = Math.max(this.invulnTimer, 0.35);
      }
    } else if (this.boostRecoveryTimer > 0) {
      this.boostRecoveryTimer = Math.max(0, this.boostRecoveryTimer - dt);
    }
    if (this.hitStun > 0) this.hitStun = Math.max(0, this.hitStun - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    const speedMult =
      this.boostTimer > 0
        ? 1.38
        : this.boostRecoveryTimer > 0
          ? 0.45
          : this.hitStun > 0
            ? 0.52
            : 1.0;
    const targetSpeed = this.baseSpeed * speedMult;
    this.speed = lerp(this.speed, targetSpeed, clamp(dt * 5.2, 0, 1));

    const normSpeed = clamp((this.speed - 185) / 445, 0, 1);
    this.audio.setSpeedIntensity(normSpeed, true);

    // Distance & score accumulation
    this.worldScroll += this.speed * dt;
    this.distance += this.speed * dt * 0.14;
    this.score = Math.floor(
      this.distance * 10 +
        this.coinsCollected * 35 +
        this.orbsCollected * 60 +
        this.obstaclesDestroyed * 80 +
        this.bonusScore,
    );

    // Surfer horizontal carving physics scale proportionally with wave speed
    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.keys.has('KeyQ');
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    const baseVx = 395 + (this.baseSpeed - 195) * 0.45;
    const maxVx =
      this.boostTimer > 0 ? baseVx * 1.18 : this.boostRecoveryTimer > 0 ? baseVx * 0.85 : baseVx;

    if (left || right) {
      this.targetX = null;
      const dir = (right ? 1 : 0) - (left ? 1 : 0);
      this.surferVx = lerp(this.surferVx, dir * maxVx, clamp(dt * 10.5, 0, 1));
    } else if (this.targetX !== null) {
      const diff = this.targetX - this.surferX;
      const desiredVx = clamp(diff * 8.2, -maxVx * 1.15, maxVx * 1.15);
      this.surferVx = lerp(this.surferVx, desiredVx, clamp(dt * 14, 0, 1));
    } else {
      this.surferVx *= Math.pow(0.06, dt);
    }

    this.surferX = clamp(this.surferX + this.surferVx * dt, this.laneLeft + 34, this.laneRight - 34);
    const targetBank = clamp(this.surferVx / 620, -0.52, 0.52);
    this.bankAngle = lerp(this.bankAngle, targetBank, clamp(dt * 11, 0, 1));

    // Spray & glowing ember droplets when carving sharply!
    if (Math.abs(this.surferVx) > 210 && Math.random() < dt * 30) {
      const side = Math.sign(this.surferVx);
      this.particles.push({
        x: this.surferX - side * 12 + rand(-4, 4),
        y: this.surferY + 14 + rand(-4, 4),
        vx: -side * rand(55, 130),
        vy: this.speed * 0.25 + rand(20, 60),
        r: rand(1.6, 3.6),
        alpha: 0.85,
        life: 0.38,
        maxLife: 0.38,
        color: this.boostTimer > 0 ? '#FEF08A' : Math.random() < 0.45 ? '#FDBA74' : '#A5F3FC',
        drag: 0.9,
      });
    }

    this.updateAmbient(dt, this.speed);
    this.updateWake(dt, this.speed);
    this.updateScarf(dt, this.speed);
    this.updateSpawners(dt);
    this.updateObstacles(dt);
    this.updateOrbs(dt);
    this.updateCoins(dt);
    this.updateMeats(dt);
    this.updateShark(dt);
    this.updateParticles(dt);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updateAmbient(dt: number, scroll: number): void {
    if (this.state !== 'PLAYING') {
      this.worldScroll += scroll * dt;
    }

    for (const s of this.swells) {
      s.y += scroll * s.speedMult * 0.85 * dt;
      s.phase += dt * 1.4;
      if (s.y > this.height + 40) {
        s.y = -35;
        s.x = Math.random() * this.width;
        s.width = rand(80, 200);
      }
    }

    for (const g of this.glints) {
      g.y += scroll * 0.55 * dt;
      if (g.y > this.height + 16) {
        g.y = -12;
        g.x = Math.random() * this.width;
      }
    }

    for (const r of this.ribbons) {
      r.y += scroll * 0.92 * dt;
      r.phase += dt * 1.2;
      if (r.y - r.len > this.height + 40) {
        r.y = -30;
        r.x = Math.random() * this.width;
      }
    }

    for (const em of this.embers) {
      em.y -= em.vy * dt;
      em.y += scroll * 0.25 * dt;
      em.x += (em.vx + Math.sin(this.elapsed * 3 + em.phase) * 14) * dt;
      if (em.y < -16 || em.y > this.height + 20) {
        em.y = this.height + rand(0, 24);
        em.x = Math.random() * this.width;
      }
    }
  }

  private updateWake(dt: number, scroll: number): void {
    this.wakeTimer -= dt;
    if (this.wakeTimer <= 0) {
      this.wakeTimer = 0.028;
      this.wake.push({
        x: this.surferX,
        y: this.surferY + 20,
        spread: 9 + Math.abs(this.bankAngle) * 14,
        alpha: 0.72,
        gold: this.boostTimer > 0,
      });
    }

    for (let i = this.wake.length - 1; i >= 0; i--) {
      const p = this.wake[i];
      p.y += scroll * 0.86 * dt;
      p.spread += dt * (46 + scroll * 0.05);
      p.alpha -= dt * 0.95;
      if (p.alpha <= 0 || p.y > this.height + 40) {
        this.wake.splice(i, 1);
      }
    }
  }

  private updateScarf(dt: number, scroll: number): void {
    if (this.scarf.length === 0) return;
    const anchorX = this.surferX + Math.sin(this.bankAngle) * 2;
    const anchorY = this.surferY - 4;
    this.scarf[0].x = anchorX;
    this.scarf[0].y = anchorY;

    for (let i = 1; i < this.scarf.length; i++) {
      const prev = this.scarf[i - 1];
      const curr = this.scarf[i];
      curr.y += scroll * 0.12 * dt;
      curr.x += Math.sin(this.elapsed * 11 + i * 0.8) * 18 * dt;
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 1;
      const segLen = 5.5;
      curr.x = prev.x + (dx / dist) * segLen;
      curr.y = prev.y + (dy / dist) * segLen;
    }
  }

  private updateSpawners(dt: number): void {
    // Obstacles begin sparse & calm (1.56s), then progressively tighten with readable carving corridors
    this.obstacleTimer -= dt;
    if (this.obstacleTimer <= 0) {
      const progression = 1 - 1 / (1 + this.distance / 1350);
      const minGap = Math.max(0.48, 1.56 - 1.04 * progression);
      this.obstacleTimer = rand(minGap * 0.86, minGap * 1.24);

      let spawnCount = 1;
      if (this.distance > 1600 && Math.random() < clamp((this.distance - 1600) / 2800, 0.1, 0.24)) {
        spawnCount = 3;
      } else if (this.distance > 420 && Math.random() < clamp((this.distance - 420) / 1400, 0.12, 0.45)) {
        spawnCount = 2;
      }

      const chosenXs: number[] = [];
      for (let i = 0; i < spawnCount; i++) {
        let x = rand(this.laneLeft + 36, this.laneRight - 36);
        for (let tries = 0; tries < 7; tries++) {
          const tooClose = chosenXs.some((cx) => Math.abs(cx - x) < 116);
          if (!tooClose) break;
          x = rand(this.laneLeft + 36, this.laneRight - 36);
        }
        chosenXs.push(x);
        this.spawnObstacle(x, -55 - i * rand(38, 82));
      }
    }

    // Orbs: Shield & Speed only
    this.orbTimer -= dt;
    if (this.orbTimer <= 0) {
      this.orbTimer = rand(8.6, 13.0);
      const kind: SurfOrbKind = Math.random() < 0.5 ? 'arcane' : 'solar';
      this.orbs.push({
        id: this.nextId++,
        kind,
        x: rand(this.laneLeft + 46, this.laneRight - 46),
        y: -44,
        radius: 17,
        phase: Math.random() * TAU,
      });
    }

    // Curved coin slalom arc — proportional cadence
    this.coinTimer -= dt;
    if (this.coinTimer <= 0) {
      this.coinTimer = rand(5.8, 8.8);
      const count = Math.floor(rand(2, 5));
      const baseX = rand(this.laneLeft + 75, this.laneRight - 75);
      const curveDir = baseX > this.width * 0.5 ? -1 : 1;
      for (let i = 0; i < count; i++) {
        const cx = clamp(
          baseX + Math.sin(i * 0.65) * 44 * curveDir,
          this.laneLeft + 38,
          this.laneRight - 38,
        );
        this.coins.push({
          id: this.nextId++,
          x: cx,
          y: -40 - i * 44,
          phase: i * 0.55,
          magnetized: false,
        });
      }
    }

    // Collectible meat to restore lives & appease/nudge shark slightly
    this.meatTimer -= dt;
    if (this.meatTimer <= 0) {
      const needsHeal = this.lives < this.maxLives;
      this.meatTimer = needsHeal ? rand(9.0, 13.0) : rand(14.5, 20.0);
      this.meats.push({
        id: this.nextId++,
        x: rand(this.laneLeft + 46, this.laneRight - 46),
        y: -44,
        phase: Math.random() * TAU,
        magnetized: false,
      });
    }
  }

  private spawnObstacle(x: number, y: number): void {
    // Starts mostly calm basalt reefs (10%), with incandescent magma spires scaling progressively with distance
    const magmaChance = clamp(0.1 + this.distance * 0.00028, 0.1, 0.54);
    const kind: SurfObstacleKind = Math.random() < magmaChance ? 'magma' : 'basalt';
    const radius = kind === 'basalt' ? rand(22, 33) : rand(20, 29);

    const numPts = 9;
    const points: Array<{ a: number; r: number }> = [];
    for (let i = 0; i < numPts; i++) {
      const a = (i / numPts) * TAU;
      const variance = rand(0.75, 1.18);
      points.push({ a, r: radius * variance });
    }

    // Internal magma fissure lines for rich volcanic surface texture
    const numCracks = kind === 'magma' ? 4 : 2;
    const cracks: Array<{ a1: number; r1: number; a2: number; r2: number }> = [];
    for (let c = 0; c < numCracks; c++) {
      const a1 = rand(0, TAU);
      cracks.push({
        a1,
        r1: rand(0.08, 0.28) * radius,
        a2: a1 + rand(-0.6, 0.6),
        r2: rand(0.55, 0.88) * radius,
      });
    }

    this.obstacles.push({
      id: this.nextId++,
      kind,
      x,
      y,
      radius,
      angle: Math.random() * TAU,
      spin: 0,
      phase: Math.random() * TAU,
      seed: Math.random() * 100,
      points,
      cracks,
    });
  }

  private updateObstacles(dt: number): void {
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.y += this.speed * dt;
      o.angle += o.spin * dt;
      o.phase += dt * 3.2;

      if (o.y > this.height + 90) {
        this.obstacles.splice(i, 1);
        continue;
      }

      const d = Math.hypot(o.x - this.surferX, o.y - this.surferY);
      const hitDist = o.radius * 0.78 + 13;
      if (d < hitDist) {
        if (this.boostTimer > 0) {
          // Turbo golden surge smashes obstacles right out of the water!
          this.destroyObstacle(i, '#F2B84B');
          continue;
        }
        if (this.invulnTimer > 0) continue;

        if (this.hasShield && this.shieldTimer > 0) {
          this.hasShield = false;
          this.shieldTimer = 0;
          this.invulnTimer = 1.1;
          this.sharkProximity = Math.max(0.08, this.sharkProximity - 0.25);
          this.flashColor = '#38BDF8';
          this.flashAlpha = 0.45;
          this.audio.playHit(true);
          this.addShake(0.22, 6);
          this.shockwaves.push({
            x: this.surferX,
            y: this.surferY,
            r: 16,
            maxR: 120,
            alpha: 0.9,
            color: '#67E8F9',
            width: 4,
          });
          this.destroyObstacle(i, '#67E8F9');
          this.spawnLabel(this.surferX, this.surferY - 34, 'Bouclier !', '#67E8F9');
          continue;
        }

        // Clipped obstacle: lose 1 life (of 3), splash hard, and the shark surges closer!
        this.obstacles.splice(i, 1);
        this.lives = Math.max(0, this.lives - 1);
        this.hitStun = 0.65;
        this.invulnTimer = 1.05;
        const lostLives = this.maxLives - this.lives;
        this.sharkProximity = clamp(
          lostLives >= 3 ? 1.04 : lostLives === 2 ? 0.78 : 0.5,
          this.sharkProximity,
          1.05,
        );
        this.sharkLungeTimer = 0.55;
        this.flashColor = '#FB7185';
        this.flashAlpha = 0.38;
        this.addShake(0.32, 9);
        this.audio.playHit(false);
        this.spawnParticles(this.surferX, this.surferY, 18, '#E0F7FA', 165);
        this.spawnParticles(this.surferX, this.surferY, 8, '#FB7185', 110);
        this.spawnLabel(
          this.surferX,
          this.surferY - 34,
          this.lives > 0 ? `-1 Vie (${this.lives}/${this.maxLives})` : 'Hapé !',
          '#FB7185',
        );
        this.emitHud();

        if (this.lives <= 0) {
          this.triggerWipeout();
          return;
        }
      }
    }
  }

  private destroyObstacle(index: number, accentColor: string): void {
    const o = this.obstacles[index];
    if (!o) return;
    this.obstacles.splice(index, 1);
    this.obstaclesDestroyed += 1;
    this.audio.playObstacleBlast();
    this.addShake(0.18, 5.5);
    this.spawnParticles(o.x, o.y, 18, accentColor, 170);
    this.spawnParticles(o.x, o.y, 14, '#E0F7FA', 130);
    this.shockwaves.push({
      x: o.x,
      y: o.y,
      r: 10,
      maxR: o.radius * 2.4,
      alpha: 0.85,
      color: accentColor,
      width: 3.5,
    });
  }

  private updateOrbs(dt: number): void {
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      orb.phase += dt * 4.2;

      const dx = this.surferX - orb.x;
      const dy = this.surferY - orb.y;
      const dist = Math.hypot(dx, dy);

      // Gentle grace pull so carving past magic orbs feels crisp and responsive
      if (dist < 68) {
        const pull = 340;
        orb.x += (dx / (dist || 1)) * pull * dt;
        orb.y += (dy / (dist || 1)) * pull * dt;
      } else {
        orb.y += this.speed * 0.9 * dt;
      }

      if (orb.y > this.height + 50) {
        this.orbs.splice(i, 1);
        continue;
      }

      if (dist < orb.radius + 26) {
        this.orbs.splice(i, 1);
        this.orbsCollected += 1;
        this.audio.playOrb(orb.kind);

        if (orb.kind === 'arcane') {
          this.hasShield = true;
          this.shieldTimer = this.shieldDuration;
          this.sharkProximity = Math.max(0.05, this.sharkProximity - 0.2);
          this.spawnParticles(orb.x, orb.y, 18, '#67E8F9', 140);
          this.shockwaves.push({
            x: this.surferX,
            y: this.surferY,
            r: 14,
            maxR: 95,
            alpha: 0.85,
            color: '#67E8F9',
            width: 3,
          });
          this.spawnLabel(orb.x, orb.y - 24, 'Bouclier d’onde', '#67E8F9');
        } else {
          this.boostTimer = this.boostDuration;
          this.boostRecoveryTimer = 0;
          this.sharkProximity = Math.max(0.04, this.sharkProximity - 0.34);
          this.spawnParticles(orb.x, orb.y, 22, '#FDE047', 165);
          this.shockwaves.push({
            x: this.surferX,
            y: this.surferY,
            r: 12,
            maxR: 115,
            alpha: 0.88,
            color: '#F2B84B',
            width: 3.5,
          });
          this.flashColor = '#F2B84B';
          this.flashAlpha = 0.25;
          this.spawnLabel(orb.x, orb.y - 24, 'Vitesse Turbo !', '#FDE047');
        }
        this.emitHud();
      }
    }
  }

  private updateCoins(dt: number): void {
    const magnetRange = this.boostTimer > 0 ? 175 : 58;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.phase += dt * 4.5;

      const dx = this.surferX - c.x;
      const dy = this.surferY - c.y;
      const dist = Math.hypot(dx, dy);

      if (dist < magnetRange || c.magnetized) {
        c.magnetized = true;
        const pull = 580;
        c.x += (dx / (dist || 1)) * pull * dt;
        c.y += (dy / (dist || 1)) * pull * dt;
      } else {
        c.y += this.speed * dt;
      }

      if (c.y > this.height + 40) {
        this.coins.splice(i, 1);
        continue;
      }

      if (Math.hypot(c.x - this.surferX, c.y - this.surferY) < 28) {
        this.coins.splice(i, 1);
        this.coinsCollected += 1;
        this.audio.playCoin();
        this.spawnParticles(c.x, c.y, 7, '#FDE047', 85);
      }
    }
  }

  private updateMeats(dt: number): void {
    for (let i = this.meats.length - 1; i >= 0; i--) {
      const m = this.meats[i];
      m.phase += dt * 4.0;

      const dx = this.surferX - m.x;
      const dy = this.surferY - m.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 64 || m.magnetized) {
        m.magnetized = true;
        const pull = 380;
        m.x += (dx / (dist || 1)) * pull * dt;
        m.y += (dy / (dist || 1)) * pull * dt;
      } else {
        m.y += this.speed * 0.92 * dt;
      }

      if (m.y > this.height + 50) {
        this.meats.splice(i, 1);
        continue;
      }

      if (dist < 30) {
        this.meats.splice(i, 1);
        this.audio.playMeat();
        this.spawnParticles(m.x, m.y, 16, '#FB7185', 135);
        this.spawnParticles(m.x, m.y, 8, '#FEF3C7', 95);
        this.shockwaves.push({
          x: this.surferX,
          y: this.surferY,
          r: 12,
          maxR: 92,
          alpha: 0.85,
          color: '#FDA4AF',
          width: 3,
        });

        if (this.lives < this.maxLives) {
          this.lives += 1;
          this.sharkProximity = Math.max(0.14, this.sharkProximity - 0.24);
          this.spawnLabel(m.x, m.y - 24, '+1 Vie !', '#FDA4AF');
        } else {
          this.bonusScore += 150;
          this.sharkProximity = Math.max(0.12, this.sharkProximity - 0.16);
          this.spawnLabel(m.x, m.y - 24, 'Viande +150', '#FDE047');
        }
        this.emitHud();
      }
    }
  }

  private updateShark(dt: number): void {
    // Shark closeness reflects remaining lives and eases back slightly during clean carving
    if (this.sharkLungeTimer > 0) {
      this.sharkLungeTimer = Math.max(0, this.sharkLungeTimer - dt);
    } else if (this.hitStun <= 0) {
      const lostLives = this.maxLives - this.lives;
      const baseTension = clamp(0.16 + lostLives * 0.24 + this.distance * 0.00012, 0.16, 0.78);
      if (this.sharkProximity > baseTension) {
        this.sharkProximity = Math.max(baseTension, this.sharkProximity - dt * 0.08);
      } else {
        this.sharkProximity = Math.min(baseTension, this.sharkProximity + dt * 0.04);
      }
    }

    const desiredY = this.getSharkTargetY() + Math.sin(this.elapsed * 2.2) * 8;
    const chaseLag = 2.4 + this.sharkProximity * 2.2;
    this.sharkX = lerp(this.sharkX, this.surferX + Math.sin(this.elapsed * 1.45) * 18, clamp(dt * chaseLag, 0, 1));
    this.sharkY = lerp(this.sharkY, desiredY, clamp(dt * 4.5, 0, 1));

    const angToSurfer = Math.atan2(this.surferY - this.sharkY, this.surferX - this.sharkX);
    this.sharkAngle = lerp(this.sharkAngle, angToSurfer, clamp(dt * 6, 0, 1));
    this.sharkWarnPulse += dt * (4 + this.sharkProximity * 8);
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.r += (s.maxR - s.r) * clamp(dt * 8, 0, 1);
      s.alpha -= dt * 2.2;
      if (s.alpha <= 0.02) {
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.life -= dt;
      l.y += l.vy * dt;
      if (l.life <= 0) {
        this.labels.splice(i, 1);
      }
    }
  }

  private triggerWipeout(): void {
    this.state = 'GAME_OVER';
    this.audio.playSharkBite();
    this.audio.setSpeedIntensity(0, false);
    this.addShake(0.45, 13);
    this.flashColor = '#DC2626';
    this.flashAlpha = 0.45;
    this.spawnParticles(this.surferX, this.surferY, 30, '#E0F7FA', 220);
    this.spawnParticles(this.surferX, this.surferY, 16, '#FB7185', 140);

    const prevHigh = this.save.highScore;
    const prevBestDist = this.save.bestDistance;
    const finalDist = Math.floor(this.distance);
    const finalScore = Math.floor(this.score);
    this.isNewRecord =
      (finalDist > prevBestDist && finalDist > 0) || (finalScore > prevHigh && finalScore > 0);
    const runDate = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
    const nextEntry = {
      id: `surf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      distance: finalDist,
      score: finalScore,
      coins: this.coinsCollected,
      orbs: this.orbsCollected,
      destroyed: this.obstaclesDestroyed,
      date: runDate,
    };
    const nextBoard = [...(this.save.leaderboard || []), nextEntry]
      .sort((a, b) => (b.distance - a.distance) || (b.score - a.score))
      .slice(0, 12);

    this.save = {
      ...this.save,
      highScore: Math.max(this.save.highScore, finalScore),
      bestDistance: Math.max(this.save.bestDistance, finalDist),
      totalCoins: this.save.totalCoins + this.coinsCollected,
      totalOrbs: this.save.totalOrbs + this.orbsCollected,
      leaderboard: nextBoard,
    };
    persistSurfSave(this.save);
    this.emitHud();
  }

  private addShake(duration: number, mag: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  private spawnParticles(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = rand(speed * 0.25, speed);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: rand(1.8, 4.6),
        alpha: 0.92,
        life: rand(0.28, 0.56),
        maxLife: 0.56,
        color,
        drag: 0.92,
      });
    }
  }

  private spawnLabel(x: number, y: number, text: string, color: string): void {
    this.labels.push({
      x,
      y,
      vy: -52,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  private emitHud(): void {
    this.onHud({
      state: this.state,
      distance: Math.floor(this.distance),
      bestDistance: Math.max(this.save.bestDistance, Math.floor(this.distance)),
      score: this.score,
      highScore: Math.max(this.save.highScore, this.score),
      isNewRecord: this.isNewRecord,
      lives: this.lives,
      maxLives: this.maxLives,
      coins: this.coinsCollected,
      orbsCollected: this.orbsCollected,
      obstaclesDestroyed: this.obstaclesDestroyed,
      hasShield: this.hasShield && this.shieldTimer > 0,
      shieldTimer: this.shieldTimer / this.shieldDuration,
      boostTimer: this.boostTimer / this.boostDuration,
      boostCountdown:
        this.boostRecoveryTimer > 0
          ? Math.min(3, Math.max(1, Math.ceil(this.boostRecoveryTimer)))
          : 0,
      sharkProximity: this.sharkProximity,
      speedKmh: Math.round(this.speed * 0.145),
      muted: this.audio.isMuted(),
    });
  }

  // ==================== RENDERING (Refined 2D Vector Craft) ====================

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeTime > 0) {
      const mag = this.shakeMag * (this.shakeTime / 0.35);
      ctx.translate(rand(-mag, mag), rand(-mag, mag));
    }

    this.renderOcean(ctx);
    this.renderShoreMargins(ctx);
    this.renderWake(ctx);
    this.renderCoins(ctx);
    this.renderMeats(ctx);
    this.renderObstacles(ctx);
    this.renderOrbs(ctx);
    this.renderShark(ctx);
    this.renderSurfer(ctx);
    this.renderShockwaves(ctx);
    this.renderParticles(ctx);
    this.renderLabels(ctx);

    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha * 0.32;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.globalAlpha = 1;
    }

    // Subtle red edge warning when shark jaws are dangerously close
    if (this.state === 'PLAYING' && this.sharkProximity > 0.65) {
      const warn = ((this.sharkProximity - 0.65) / 0.35) * (0.25 + 0.12 * Math.sin(this.sharkWarnPulse));
      const g = ctx.createLinearGradient(0, this.height, 0, this.height * 0.68);
      g.addColorStop(0, `rgba(220, 38, 38, ${warn})`);
      g.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, this.height * 0.68, this.width, this.height * 0.32);
    }

    ctx.restore();
  }

  private renderOcean(ctx: CanvasRenderingContext2D): void {
    // Volcanic tide progression: Obsidian Lagoon & Magma -> Burning Caldera -> Deep Incandescent Abyss
    const cycle = clamp(this.distance / 1500, 0, 1);
    let topColor: string;
    let midColor: string;
    let botColor: string;
    if (cycle < 0.45) {
      const k = cycle / 0.45;
      topColor = lerpHex('#121A26', '#211118', k);
      midColor = lerpHex('#182430', '#2E1319', k);
      botColor = lerpHex('#090E16', '#11080E', k);
    } else {
      const k = (cycle - 0.45) / 0.55;
      topColor = lerpHex('#211118', '#140B1F', k);
      midColor = lerpHex('#2E1319', '#241028', k);
      botColor = lerpHex('#11080E', '#080510', k);
    }

    const bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, topColor);
    bg.addColorStop(0.48, midColor);
    bg.addColorStop(1, botColor);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Radiant volcanic caldera horizon glow across upper water
    const calderaGlow = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.04,
      24,
      this.width * 0.5,
      this.height * 0.28,
      Math.max(this.width, this.height) * 0.68,
    );
    calderaGlow.addColorStop(0, 'rgba(251, 146, 60, 0.34)');
    calderaGlow.addColorStop(0.35, 'rgba(220, 38, 38, 0.16)');
    calderaGlow.addColorStop(0.68, 'rgba(14, 116, 144, 0.10)');
    calderaGlow.addColorStop(1, 'rgba(9, 14, 22, 0)');
    ctx.fillStyle = calderaGlow;
    ctx.fillRect(0, 0, this.width, this.height);

    // Molten lava fissures & glowing turquoise thermal currents beneath the surf
    for (const r of this.ribbons) {
      ctx.save();
      const sway = Math.sin(r.phase) * 18;
      if (r.isLava) {
        // Outer molten heat halo
        ctx.strokeStyle = `rgba(234, 88, 12, ${r.alpha * 0.72})`;
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(r.x, r.y - r.len);
        ctx.quadraticCurveTo(r.x + sway, r.y - r.len * 0.5, r.x, r.y);
        ctx.stroke();

        // Bright incandescent lava filament core
        ctx.strokeStyle = `rgba(253, 224, 71, ${r.alpha * 0.85})`;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y - r.len);
        ctx.quadraticCurveTo(r.x + sway, r.y - r.len * 0.5, r.x, r.y);
        ctx.stroke();
      } else {
        // Cool turquoise hydro-current colliding with geothermal heat
        ctx.strokeStyle = `rgba(56, 189, 248, ${r.alpha * 0.75})`;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(r.x, r.y - r.len);
        ctx.quadraticCurveTo(r.x - sway, r.y - r.len * 0.5, r.x, r.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Textured dual-layer relief swells (dark trough + luminous steam-amber crest)
    for (const s of this.swells) {
      ctx.save();
      const crestLift = s.amp * (0.7 + 0.3 * Math.sin(s.phase));
      ctx.lineCap = 'round';

      ctx.strokeStyle = 'rgba(4, 6, 12, 0.35)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(s.x - s.width * 0.5, s.y + 3);
      ctx.quadraticCurveTo(s.x, s.y + 3 - crestLift, s.x + s.width * 0.5, s.y + 3);
      ctx.stroke();

      ctx.strokeStyle = `rgba(253, 186, 116, ${s.alpha * 0.85})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(s.x - s.width * 0.5, s.y);
      ctx.quadraticCurveTo(s.x, s.y - crestLift, s.x + s.width * 0.5, s.y);
      ctx.stroke();
      ctx.restore();
    }

    // Sparkling ember-gold water glints
    for (const g of this.glints) {
      const twinkle = Math.max(0, Math.sin(this.elapsed * g.speed + g.phase));
      if (twinkle < 0.36) continue;
      ctx.fillStyle = `rgba(254, 215, 170, ${(twinkle - 0.36) * 0.52})`;
      ctx.beginPath();
      ctx.ellipse(g.x, g.y, g.size * 2.2, g.size * 0.6, 0, 0, TAU);
      ctx.fill();
    }

    // Drifting glowing volcanic ash & embers rising from the tide
    for (const em of this.embers) {
      const pulse = 0.65 + 0.35 * Math.sin(this.elapsed * 4 + em.phase);
      ctx.fillStyle = `rgba(251, 146, 60, ${em.alpha * pulse})`;
      ctx.beginPath();
      ctx.arc(em.x, em.y, em.r, 0, TAU);
      ctx.fill();
    }
  }

  private renderShoreMargins(ctx: CanvasRenderingContext2D): void {
    // Sculpted obsidian canyon cliffs & pouring molten lava waterfalls framing both shorelines
    const step = 42;
    const scrollOffset = this.worldScroll % (step * 12);

    const drawCliffSide = (isLeft: boolean) => {
      const bankEdge = isLeft ? this.laneLeft : this.laneRight;
      const outerEdge = isLeft ? 0 : this.width;
      const dir = isLeft ? 1 : -1;

      // Ambient molten heat glow bleeding into water along shore edge
      const heatG = ctx.createLinearGradient(outerEdge, 0, bankEdge + dir * 48, 0);
      heatG.addColorStop(0, 'rgba(234, 88, 12, 0.38)');
      heatG.addColorStop(0.65, 'rgba(249, 115, 22, 0.14)');
      heatG.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = heatG;
      if (isLeft) ctx.fillRect(0, 0, bankEdge + 48, this.height);
      else ctx.fillRect(bankEdge - 48, 0, this.width - (bankEdge - 48), this.height);

      // Jagged scrolling basalt cliff polygon
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(outerEdge, -step);
      const pts: Array<{ x: number; y: number }> = [];
      for (let y = -step * 2; y <= this.height + step * 2; y += step) {
        const worldY = y - this.worldScroll;
        const n = Math.sin(worldY * 0.017 + (isLeft ? 0.4 : 2.1)) * 10 +
          Math.cos(worldY * 0.041 + (isLeft ? 1.2 : 4.7)) * 6;
        const px = bankEdge + dir * n;
        pts.push({ x: px, y });
        ctx.lineTo(px, y);
      }
      ctx.lineTo(outerEdge, this.height + step * 2);
      ctx.closePath();

      const rockGrad = ctx.createLinearGradient(outerEdge, 0, bankEdge + dir * 16, 0);
      rockGrad.addColorStop(0, '#07080D');
      rockGrad.addColorStop(0.68, '#171923');
      rockGrad.addColorStop(1, '#2D1A19');
      ctx.fillStyle = rockGrad;
      ctx.fill();

      // Molten lava crust edge & flowing magma streams down the cliff wall
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
        else ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();

      // Glowing lava waterfalls pouring along cliff crevices
      for (let i = 1; i < pts.length - 1; i += 3) {
        const p = pts[i];
        const flowPulse = 0.55 + 0.45 * Math.sin(this.elapsed * 3.5 + i + (isLeft ? 0 : 2));
        ctx.strokeStyle = `rgba(253, 224, 71, ${0.48 * flowPulse})`;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - dir * 18, p.y - 12);
        ctx.quadraticCurveTo(p.x - dir * 6, p.y - 2, p.x + dir * 6, p.y + 8);
        ctx.stroke();
      }

      // Boiling steam foam line meeting the surf corridor
      ctx.strokeStyle = 'rgba(224, 247, 250, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const sx = p.x + dir * (7 + Math.sin(p.y * 0.05 + scrollOffset * 0.02) * 3);
        if (i === 0) ctx.moveTo(sx, p.y);
        else ctx.lineTo(sx, p.y);
      }
      ctx.stroke();
      ctx.restore();
    };

    drawCliffSide(true);
    drawCliffSide(false);
  }

  private renderWake(ctx: CanvasRenderingContext2D): void {
    if (this.wake.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < this.wake.length; i++) {
      const a = this.wake[i - 1];
      const b = this.wake[i];
      const color = b.gold
        ? `rgba(253, 224, 71, ${b.alpha * 0.78})`
        : `rgba(165, 243, 252, ${b.alpha * 0.75})`;

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.6 + (1 - b.alpha) * 4.8;

      // Left curved spray edge
      ctx.beginPath();
      ctx.moveTo(a.x - a.spread, a.y);
      ctx.lineTo(b.x - b.spread, b.y);
      ctx.stroke();

      // Right curved spray edge
      ctx.beginPath();
      ctx.moveTo(a.x + a.spread, a.y);
      ctx.lineTo(b.x + b.spread, b.y);
      ctx.stroke();

      // Inner incandescent steam foam ribbon
      ctx.strokeStyle = b.gold
        ? `rgba(254, 249, 195, ${b.alpha * 0.35})`
        : `rgba(253, 186, 116, ${b.alpha * 0.28})`;
      ctx.lineWidth = b.spread * 0.92;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderSurfer(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(this.surferX, this.surferY);

    // Invulnerability shimmer
    if (this.invulnTimer > 0 && Math.floor(this.elapsed * 16) % 2 === 0) {
      ctx.globalAlpha = 0.65;
    }

    // Flowing crimson/amber scarf waving smoothly behind in world space
    if (this.scarf.length > 1) {
      ctx.save();
      ctx.translate(-this.surferX, -this.surferY);
      ctx.strokeStyle = this.boostTimer > 0 ? '#FEF08A' : '#F43F5E';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(this.scarf[0].x, this.scarf[0].y);
      for (let i = 1; i < this.scarf.length; i++) {
        ctx.lineTo(this.scarf[i].x, this.scarf[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(this.bankAngle);

    // Submerged board shadow
    ctx.fillStyle = 'rgba(4, 22, 36, 0.36)';
    ctx.beginPath();
    ctx.ellipse(3, 6, 13, 30, 0, 0, TAU);
    ctx.fill();

    // Golden boost aura beneath board
    if (this.boostTimer > 0) {
      const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
      glow.addColorStop(0, 'rgba(253, 224, 71, 0.62)');
      glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, TAU);
      ctx.fill();
    }

    // Sleek teardrop surfboard
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.bezierCurveTo(11, -18, 12, 8, 6.5, 25);
    ctx.quadraticCurveTo(0, 29, -6.5, 25);
    ctx.bezierCurveTo(-12, 8, -11, -18, 0, -30);
    ctx.closePath();

    const boardGrad = ctx.createLinearGradient(-10, -28, 10, 26);
    boardGrad.addColorStop(0, '#FFFBEB');
    boardGrad.addColorStop(0.55, '#F59E0B');
    boardGrad.addColorStop(1, '#EA580C');
    ctx.fillStyle = boardGrad;
    ctx.fill();
    ctx.strokeStyle = '#7C2D12';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Center wood stringer + crisp turquoise nose chevron
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -27);
    ctx.lineTo(0, 26);
    ctx.stroke();

    ctx.fillStyle = '#06B6D4';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(6.5, -10);
    ctx.lineTo(0, -14);
    ctx.lineTo(-6.5, -10);
    ctx.closePath();
    ctx.fill();

    // Articulated crouched surfer silhouette
    // Legs in athletic stance
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2.5, 3);
    ctx.lineTo(-5.5, 13);
    ctx.moveTo(2.5, 2);
    ctx.lineTo(5, -6);
    ctx.stroke();

    // Arms balancing dynamically
    const armTilt = this.bankAngle * 9;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-4, -3);
    ctx.quadraticCurveTo(-13, -1 + armTilt * 0.4, -18, 4 + armTilt);
    ctx.moveTo(4, -3);
    ctx.quadraticCurveTo(13, -5 - armTilt * 0.4, 18, -1 - armTilt);
    ctx.stroke();

    // Wetsuit torso
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.ellipse(0, -2, 6.2, 8.8, 0.12, 0, TAU);
    ctx.fill();
    // Subtle sun highlight on shoulders
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, -3.5, 5.2, Math.PI * 1.15, Math.PI * 1.88);
    ctx.stroke();

    // Head with wind-swept hair
    ctx.fillStyle = '#3E2723';
    ctx.beginPath();
    ctx.arc(0, -9.5, 5.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#6D4C41';
    ctx.beginPath();
    ctx.ellipse(-1, -11, 3.2, 2.2, -0.3, 0, TAU);
    ctx.fill();

    // Arcane Wave Shield Bubble
    if (this.hasShield) {
      ctx.rotate(-this.bankAngle);
      const shieldRadius = 36 + Math.sin(this.elapsed * 5) * 2;
      const sg = ctx.createRadialGradient(0, 0, 18, 0, 0, shieldRadius);
      sg.addColorStop(0, 'rgba(103, 232, 249, 0.04)');
      sg.addColorStop(0.75, 'rgba(56, 189, 248, 0.25)');
      sg.addColorStop(1, 'rgba(165, 243, 252, 0.7)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, shieldRadius, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = 'rgba(224, 247, 250, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Subtle counter-rotating energy arc
      ctx.save();
      ctx.rotate(this.elapsed * 1.8);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, shieldRadius + 3.5, 0, Math.PI * 0.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, shieldRadius + 3.5, Math.PI, Math.PI * 1.65);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private renderShark(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(this.sharkX, this.sharkY);
    ctx.rotate(this.sharkAngle + Math.PI * 0.5);

    const wag = Math.sin(this.sharkSwimPhase);
    const scale = 1.0 + this.sharkProximity * 0.14;
    ctx.scale(scale, scale);

    // Sharp steaming V-wake sliced by the shark's dorsal fin
    ctx.strokeStyle = 'rgba(253, 186, 116, 0.56)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.quadraticCurveTo(-24, 10, -40, 44);
    ctx.moveTo(0, -16);
    ctx.quadraticCurveTo(24, 10, 40, 44);
    ctx.stroke();

    // Deep submerged shadow body
    ctx.fillStyle = 'rgba(6, 8, 16, 0.68)';
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.bezierCurveTo(20, -16, 18, 12, wag * 10, 40);
    ctx.bezierCurveTo(-18, 12, -20, -16, 0, -34);
    ctx.fill();

    // Pectoral fins
    ctx.fillStyle = '#18181B';
    ctx.beginPath();
    ctx.moveTo(-12, -4);
    ctx.quadraticCurveTo(-32, 6, -29, 18);
    ctx.quadraticCurveTo(-17, 11, -10, 8);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(12, -4);
    ctx.quadraticCurveTo(32, 6, 29, 18);
    ctx.quadraticCurveTo(17, 11, 10, 8);
    ctx.closePath();
    ctx.fill();

    // Sinuous armored obsidian shark body
    const bodyGrad = ctx.createLinearGradient(-15, -30, 15, 25);
    bodyGrad.addColorStop(0, '#3F3F46');
    bodyGrad.addColorStop(0.5, '#1F2937');
    bodyGrad.addColorStop(1, '#09090B');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -36);
    ctx.bezierCurveTo(16, -20, 16, 6, wag * 6 + 4, 28);
    ctx.lineTo(wag * 14, 52);
    ctx.lineTo(wag * 6 - 4, 28);
    ctx.bezierCurveTo(-16, 6, -16, -20, 0, -36);
    ctx.closePath();
    ctx.fill();

    // Articulated crescent tail fin sweeping side to side
    const tx = wag * 14;
    ctx.fillStyle = '#18181B';
    ctx.beginPath();
    ctx.moveTo(wag * 8, 38);
    ctx.quadraticCurveTo(tx + 18, 52, tx + 22, 64);
    ctx.quadraticCurveTo(tx + 6, 56, tx, 50);
    ctx.quadraticCurveTo(tx - 6, 56, tx - 22, 64);
    ctx.quadraticCurveTo(tx - 18, 52, wag * 8, 38);
    ctx.closePath();
    ctx.fill();

    // Gleaming dorsal fin with ember rim cutting the surface
    ctx.fillStyle = '#09090B';
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.78)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.quadraticCurveTo(5, 0, 1, 12);
    ctx.quadraticCurveTo(-4, 4, 0, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle volcanic magma gill slits
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.72)';
    ctx.lineWidth = 1.3;
    [-1, 1].forEach((s) => {
      for (let g = 0; g < 3; g++) {
        ctx.beginPath();
        ctx.moveTo(s * 8, -14 + g * 4);
        ctx.lineTo(s * 12, -13 + g * 4);
        ctx.stroke();
      }
    });

    // Predatory glowing eyes when dangerously close
    const eyeGlow = this.sharkProximity > 0.55 ? 0.98 : 0.65;
    ctx.fillStyle = this.sharkProximity > 0.65 ? `rgba(251, 113, 133, ${eyeGlow})` : `rgba(251, 146, 60, ${eyeGlow})`;
    ctx.beginPath();
    ctx.arc(-6.5, -24, 2, 0, TAU);
    ctx.arc(6.5, -24, 2, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  private renderObstacles(ctx: CanvasRenderingContext2D): void {
    for (const o of this.obstacles) {
      ctx.save();
      ctx.translate(o.x, o.y);

      const isMagma = o.kind === 'magma';

      // Thermal magma glow beneath superheated spires
      if (isMagma) {
        const heatR = o.radius * 1.85;
        const hg = ctx.createRadialGradient(0, 0, o.radius * 0.35, 0, 0, heatR);
        hg.addColorStop(0, 'rgba(249, 115, 22, 0.38)');
        hg.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, 0, heatR, 0, TAU);
        ctx.fill();
      }

      // Steaming surf-foam collar circling every volcanic reef base
      const foamR = o.radius + 5 + Math.sin(o.phase) * 2.5;
      ctx.strokeStyle = isMagma
        ? `rgba(253, 186, 116, ${0.44 + Math.sin(o.phase) * 0.16})`
        : `rgba(186, 230, 253, ${0.36 + Math.sin(o.phase) * 0.14})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, foamR, 0, TAU);
      ctx.stroke();

      // Deep submerged drop shadow
      ctx.fillStyle = 'rgba(4, 6, 12, 0.55)';
      ctx.beginPath();
      ctx.ellipse(4, 7, o.radius * 1.04, o.radius * 0.92, 0, 0, TAU);
      ctx.fill();

      // Unified sculpted basalt/obsidian body
      const rg = ctx.createRadialGradient(-o.radius * 0.32, -o.radius * 0.32, 2, 0, 0, o.radius * 1.15);
      if (isMagma) {
        rg.addColorStop(0, '#57534E');
        rg.addColorStop(0.5, '#292524');
        rg.addColorStop(1, '#0C0A09');
      } else {
        rg.addColorStop(0, '#475569');
        rg.addColorStop(0.55, '#1E293B');
        rg.addColorStop(1, '#090D16');
      }
      ctx.fillStyle = rg;
      this.drawSmoothClosedBlob(ctx, o.points);
      ctx.fill();

      ctx.strokeStyle = isMagma ? 'rgba(251, 146, 60, 0.82)' : '#64748B';
      ctx.lineWidth = isMagma ? 1.5 : 1.15;
      ctx.stroke();

      // Sculpted basalt top highlight facet
      ctx.fillStyle = isMagma ? 'rgba(254, 215, 170, 0.16)' : 'rgba(203, 213, 225, 0.22)';
      ctx.beginPath();
      ctx.ellipse(-o.radius * 0.22, -o.radius * 0.24, o.radius * 0.42, o.radius * 0.24, -0.5, 0, TAU);
      ctx.fill();

      // Glowing magma fissures running through the volcanic rock texture
      const pulse = 0.72 + 0.28 * Math.sin(o.phase * 1.4);
      ctx.lineCap = 'round';
      for (const c of o.cracks) {
        ctx.strokeStyle = isMagma
          ? `rgba(249, 115, 22, ${0.88 * pulse})`
          : `rgba(234, 88, 12, ${0.42 * pulse})`;
        ctx.lineWidth = isMagma ? 3.2 : 1.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(c.a1) * c.r1, Math.sin(c.a1) * c.r1);
        ctx.lineTo(Math.cos(c.a2) * c.r2, Math.sin(c.a2) * c.r2);
        ctx.stroke();

        if (isMagma) {
          ctx.strokeStyle = `rgba(254, 240, 138, ${0.9 * pulse})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  private drawSmoothClosedBlob(ctx: CanvasRenderingContext2D, pts: Array<{ a: number; r: number }>): void {
    const coords = pts.map((p) => ({ x: Math.cos(p.a) * p.r, y: Math.sin(p.a) * p.r }));
    const n = coords.length;
    const firstMidX = (coords[n - 1].x + coords[0].x) * 0.5;
    const firstMidY = (coords[n - 1].y + coords[0].y) * 0.5;
    ctx.beginPath();
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < n; i++) {
      const next = coords[(i + 1) % n];
      const midX = (coords[i].x + next.x) * 0.5;
      const midY = (coords[i].y + next.y) * 0.5;
      ctx.quadraticCurveTo(coords[i].x, coords[i].y, midX, midY);
    }
    ctx.closePath();
  }

  private renderOrbs(ctx: CanvasRenderingContext2D): void {
    for (const orb of this.orbs) {
      ctx.save();
      ctx.translate(orb.x, orb.y + Math.sin(orb.phase) * 3.5);

      const coreColor = orb.kind === 'arcane' ? '#E0F7FA' : '#FEFCE8';
      const midColor = orb.kind === 'arcane' ? '#22D3EE' : '#F2B84B';
      const outerColor =
        orb.kind === 'arcane' ? 'rgba(56, 189, 248, 0)' : 'rgba(242, 184, 75, 0)';

      // Outer magical halo
      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, orb.radius * 2.1);
      halo.addColorStop(0, coreColor);
      halo.addColorStop(0.35, midColor);
      halo.addColorStop(1, outerColor);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, orb.radius * 2.1, 0, TAU);
      ctx.fill();

      // Rotating arcane orbital ring
      ctx.save();
      ctx.rotate(orb.phase * 0.9);
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 0, orb.radius * 1.15, orb.radius * 0.45, 0.4, 0, TAU);
      ctx.stroke();
      ctx.restore();

      // Crisp inner sphere
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.arc(0, 0, orb.radius * 0.56, 0, TAU);
      ctx.fill();

      // Emblem detail
      if (orb.kind === 'arcane') {
        ctx.strokeStyle = '#0891B2';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, TAU);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(2, -2);
        ctx.lineTo(7, 0);
        ctx.lineTo(2, 2);
        ctx.lineTo(0, 7);
        ctx.lineTo(-2, 2);
        ctx.lineTo(-7, 0);
        ctx.lineTo(-2, -2);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private renderCoins(ctx: CanvasRenderingContext2D): void {
    for (const c of this.coins) {
      ctx.save();
      ctx.translate(c.x, c.y);
      const scaleX = 0.65 + Math.abs(Math.cos(c.phase)) * 0.35;
      ctx.scale(scaleX, 1);

      // Soft warm glow
      ctx.fillStyle = 'rgba(242, 184, 75, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, TAU);
      ctx.fill();

      // Beveled gold coin
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Inner bright cosmos star
      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(1.5, -1.5);
      ctx.lineTo(5, 0);
      ctx.lineTo(1.5, 1.5);
      ctx.lineTo(0, 5);
      ctx.lineTo(-1.5, 1.5);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-1.5, -1.5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  private renderMeats(ctx: CanvasRenderingContext2D): void {
    for (const m of this.meats) {
      ctx.save();
      ctx.translate(m.x, m.y + Math.sin(m.phase) * 3.5);
      ctx.rotate(-0.22 + Math.sin(m.phase * 0.7) * 0.08);

      // Warm appetizing rose-gold glow halo
      const halo = ctx.createRadialGradient(0, 0, 3, 0, 0, 24);
      halo.addColorStop(0, 'rgba(251, 113, 133, 0.45)');
      halo.addColorStop(1, 'rgba(251, 113, 133, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, TAU);
      ctx.fill();

      // Bone handle extending bottom-left
      ctx.fillStyle = '#FEF3C7';
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-17, -3.2, 16, 6.4, 3);
      ctx.fill();
      ctx.stroke();

      // Twin bone end knobs
      ctx.beginPath();
      ctx.arc(-17, -3.2, 3.2, 0, TAU);
      ctx.arc(-17, 3.2, 3.2, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Crisp fat rind around steak cut
      ctx.fillStyle = '#FDE68A';
      ctx.strokeStyle = '#450A0A';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(4, 0, 14, 10.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Juicy seared meat cut
      const meatGrad = ctx.createRadialGradient(2, -2, 2, 4, 0, 12);
      meatGrad.addColorStop(0, '#FB7185');
      meatGrad.addColorStop(0.55, '#DC2626');
      meatGrad.addColorStop(1, '#7F1D1D');
      ctx.fillStyle = meatGrad;
      ctx.beginPath();
      ctx.ellipse(4.5, 0, 11.2, 8.2, 0, 0, TAU);
      ctx.fill();

      // Marbling highlight + center bone cross-section
      ctx.strokeStyle = 'rgba(254, 205, 211, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -3.5);
      ctx.quadraticCurveTo(6, -1, 10.5, -3);
      ctx.stroke();

      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.arc(0, 1.8, 2.4, 0, TAU);
      ctx.fill();

      ctx.restore();
    }
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shockwaves) {
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, s.alpha);
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, (p.life / p.maxLife) * p.alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderLabels(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
    for (const l of this.labels) {
      ctx.globalAlpha = Math.max(0, l.life / l.maxLife);
      ctx.fillStyle = '#041220';
      ctx.fillText(l.text, l.x + 1, l.y + 1);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y);
    }
    ctx.restore();
  }
}
