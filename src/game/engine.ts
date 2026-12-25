import { MaritimeAudio } from './audio';
import { addLeaderboardEntry, loadSaveStats, persistSaveStats } from './storage';
import type {
  BeaconCrate,
  BeamMote,
  Boat,
  BoatKind,
  BossEntity,
  BossHud,
  BossKind,
  Brume,
  DifficultyMode,
  FloatingText,
  GameState,
  HudSnapshot,
  Maelstrom,
  MistBank,
  Particle,
  RainDrop,
  RockOutcrop,
  SaveStats,
  Seagull,
  SeaMine,
  Shockwave,
  SmokePuff,
  UpgradeId,
  UpgradeOption,
  WaveArc,
} from './types';

const CLASSIC_LIGHTHOUSE = {
  stripeColor: '#CF3D2E',
  beamRgb: '242, 184, 75',
  beamCoreRgb: '255, 232, 168',
  moteRgb: '255, 240, 196',
  shockwaveColor: '#F2B84B',
} as const;

const NIGHT_NAMES = [
  'Mer calme',
  'Houle d’ouest',
  'Brume épaisse',
  'Grain nocturne',
  'Grande tempête',
  'Mer d’encre',
];

const PERMANENT_UPGRADE_IDS: UpgradeId[] = ['lens', 'tank', 'horn', 'harbor'];

const BOSS_ORDER: BossKind[] = ['kraken', 'requin', 'leviathan', 'pirate'];

const BOSS_META: Record<BossKind, { name: string; powerLabel: string; color: string; baseHp: number }> = {
  kraken: {
    name: 'Le Kraken',
    powerLabel: 'Tentacules & encre noire',
    color: '#A855F7',
    baseHp: 54,
  },
  requin: {
    name: 'Le Grand Requin',
    powerLabel: 'Charge rapide verrouillée',
    color: '#F43F5E',
    baseHp: 50,
  },
  leviathan: {
    name: 'Le Léviathan',
    powerLabel: 'Invocation de brumes',
    color: '#22D3EE',
    baseHp: 60,
  },
  pirate: {
    name: 'Le Navire Pirate',
    powerLabel: 'Salves de mines',
    color: '#F97316',
    baseHp: 56,
  },
};

const UPGRADE_POOL: Record<
  UpgradeId,
  { title: string; statLabel: string; description: string; details: string; accent: string }
> = {
  lens: {
    title: 'Lentille',
    statLabel: 'Portée · Largeur · Ralentit · Brûlure',
    description: 'Faisceau plus large, qui ralentit davantage brumes et boss.',
    details:
      'Élargit et allonge le faisceau doré, renforce son effet de ralentissement unique sur chaque brume et boss, et accélère la brûlure du Laser rouge.',
    accent: '#F2B84B',
  },
  tank: {
    title: 'Laser',
    statLabel: 'Durée · Recharge',
    description: 'Laser rouge un peu plus long et plus réactif.',
    details:
      'Allonge progressivement la durée active du Laser rouge et réduit son temps de recharge pour multiplier les fenêtres tactiques.',
    accent: '#EF4444',
  },
  horn: {
    title: 'Onde',
    statLabel: 'Recharge · Repousse · Étourdit',
    description: 'Onde sonore plus rapide qui brise l’élan ennemi.',
    details:
      'Accélère la recharge de l’Onde bleue, augmente son recul sur les brumes et les mines et prolonge l’étourdissement tactique sur les menaces et les boss.',
    accent: '#38BDF8',
  },
  harbor: {
    title: 'Port',
    statLabel: 'Quai élargi · Vitesse navires',
    description: 'Port plus accessible, navires plus rapides et +1 vie si blessé.',
    details:
      'Élargit progressivement la zone d’accostage et accélère les navires éclairés. Si vous êtes blessé, cette amélioration vous rend aussi +1 vie.',
    accent: '#34D399',
  },
};

const DIFFICULTY_CFG: Record<
  DifficultyMode,
  {
    scoreMult: number;
    threatRate: number;
    enemySpeed: number;
    boatRate: number;
    targetOffset: number;
    darknessOffset: number;
  }
> = {
  calme: {
    scoreMult: 0.8,
    threatRate: 0.72,
    enemySpeed: 0.82,
    boatRate: 0.92,
    targetOffset: -1,
    darknessOffset: -0.06,
  },
  normal: {
    scoreMult: 1,
    threatRate: 1,
    enemySpeed: 1,
    boatRate: 1,
    targetOffset: 0,
    darknessOffset: 0,
  },
  tempete: {
    scoreMult: 1.35,
    threatRate: 1.32,
    enemySpeed: 1.22,
    boatRate: 1.15,
    targetOffset: 1,
    darknessOffset: 0.06,
  },
};

const TAU = Math.PI * 2;
const COMBO_DURATION = 6.8;

function emptyUpgrades(): Record<UpgradeId, number> {
  return {
    lens: 0,
    tank: 0,
    horn: 0,
    harbor: 0,
  };
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= TAU;
  while (r < -Math.PI) r += TAU;
  return r;
}

function lerpAngle(current: number, target: number, factor: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * factor;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class LighthouseGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private audio: MaritimeAudio;
  private save: SaveStats;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private cx = 640;
  private cy = 360;
  private arenaRadius = 340;
  private islandRadius = 46;
  private baseHarborRadius = 70;
  private harborRadius = 70;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hudEmitTimer = 0;
  private checkpointTimer = 0;
  private hitstopTimer = 0;

  private state: GameState = 'TITLE_MENU';
  private difficulty: DifficultyMode;
  private score = 0;
  private isNewRecord = false;
  private night = 1;
  private nightProgress = 0;
  private nightTarget = 5;
  private lives = 3;
  private readonly maxLives = 3;
  private combo = 0;
  private maxCombo = 0;
  private lastMultiplier = 1;
  private comboTimer = 0;

  private rescuedTotal = 0;
  private brumesCleared = 0;
  private minesCleared = 0;
  private maelstromsCleared = 0;
  private bossesDefeated = 0;
  private lostBoats = 0;
  private runShards = 0;
  private boss: BossEntity | null = null;
  private bossSlowAlpha = 0;
  private lastLeaderboardId: string | null = null;

  private appliedUpgrades: Record<UpgradeId, number> = emptyUpgrades();
  private upgradeChoices: UpgradeOption[] = [];

  private beamAngle = -0.35;
  private targetBeamAngle = -0.35;
  private beamHalfAngle = 0.25;
  private beamReach = 320;
  private oil = 1;
  private oilLockTimer = 0;
  private laserActiveTimer = 0;
  private laserDuration = 3.8;
  private rechargeBoostTimer = 0;
  private focusing = false;
  private pointerDown = false;
  private keyFocus = false;
  private uiFocus = false;
  private focusToggled = false;
  private hornCharge = 1;
  private hasUsedFocus = false;
  private hasUsedHorn = false;
  private hasLitBoat = false;
  private topSafePad = 68;
  private bottomSafePad = 88;
  private globalFlash = 0;
  private seaClearTimer = 0;
  private readonly seaClearDuration = 4.6;
  private lightningFlash = 0;
  private lightningTimer = 11;
  private dawnTimer = 0;
  private dawnBonus = 0;
  private shakeTime = 0;
  private shakeMag = 0;
  private harborPulse = 0;
  private windAngle = -0.25;
  private targetWindAngle = -0.25;
  private smokeTimer = 0;

  private boatSpawnTimer = 0.8;
  private brumeSpawnTimer = 4.2;
  private mineSpawnTimer = 7.5;
  private maelstromSpawnTimer = 16;
  private crateSpawnTimer = 12;
  private seagullSpawnTimer = 5;
  private nextId = 1;

  private boats: Boat[] = [];
  private brumes: Brume[] = [];
  private mines: SeaMine[] = [];
  private maelstroms: Maelstrom[] = [];
  private crates: BeaconCrate[] = [];
  private seagulls: Seagull[] = [];
  private beamMotes: BeamMote[] = [];
  private shockwaves: Shockwave[] = [];
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private mistBanks: MistBank[] = [];
  private smokePuffs: SmokePuff[] = [];
  private rainDrops: RainDrop[] = [];
  private waves: WaveArc[] = [];
  private glints: Array<{ x: number; y: number; phase: number; speed: number; size: number }> = [];
  private cornerRocks: RockOutcrop[] = [];
  private islandPoints: Array<{ a: number; r: number }> = [];

  private keys = new Set<string>();
  private pointerActive = false;
  private touchDevice = false;
  private dormant = true;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Impossible d’initialiser le contexte Canvas 2D.');
    }
    this.ctx = context;

    this.lightCanvas = document.createElement('canvas');
    const lCtx = this.lightCanvas.getContext('2d');
    if (!lCtx) {
      throw new Error('Impossible d’initialiser le calque lumineux.');
    }
    this.lightCtx = lCtx;

    this.onHudUpdate = onHudUpdate;
    this.save = loadSaveStats();
    this.difficulty = 'normal';
    this.audio = new MaritimeAudio(this.save.muted);
    this.touchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

    this.generateIslandShape();
    this.generateCornerRocks();
    this.resize();
    this.seedAmbientWorld();
    this.attachEvents();
    this.emitHud(true);
    if (!this.dormant) {
      this.startLoop();
    }
  }

  private generateIslandShape(): void {
    this.islandPoints = [];
    const steps = 24;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * TAU;
      const wobble = 0.89 + Math.sin(a * 3 + 0.5) * 0.08 + Math.cos(a * 5 - 1.1) * 0.055 + Math.sin(a * 7 + 2.0) * 0.025;
      this.islandPoints.push({ a, r: wobble });
    }
  }

  private generateCornerRocks(): void {
    this.cornerRocks = [
      { angle: -2.42, distFactor: 1.06, radiusFactor: 0.11, seed: 1.1 },
      { angle: -0.68, distFactor: 1.12, radiusFactor: 0.09, seed: 2.3 },
      { angle: 0.78, distFactor: 1.08, radiusFactor: 0.12, seed: 3.7 },
      { angle: 2.36, distFactor: 1.04, radiusFactor: 0.1, seed: 4.9 },
    ];
  }

  private seedAmbientWorld(): void {
    this.waves = [];
    for (let i = 0; i < 42; i++) {
      this.waves.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        width: rand(22, 66),
        speed: rand(8, 22),
        phase: Math.random() * TAU,
        alpha: rand(0.05, 0.15),
      });
    }

    this.glints = [];
    for (let i = 0; i < 46; i++) {
      this.glints.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        phase: Math.random() * TAU,
        speed: rand(1.1, 2.8),
        size: rand(1, 2.4),
      });
    }

    this.beamMotes = [];
    for (let i = 0; i < 24; i++) {
      this.beamMotes.push({
        dist: Math.random(),
        offset: rand(-0.88, 0.88),
        speed: rand(0.04, 0.11),
        size: rand(1.0, 2.6),
        alpha: rand(0.18, 0.55),
        phase: Math.random() * TAU,
      });
    }

    this.mistBanks = [];
    for (let i = 0; i < 9; i++) {
      this.mistBanks.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        rx: rand(130, 280),
        ry: rand(44, 98),
        vx: rand(6, 17) * (Math.random() > 0.5 ? 1 : -1),
        vy: rand(-2, 2),
        alpha: rand(0.032, 0.072),
      });
    }

    this.rainDrops = [];
    for (let i = 0; i < 125; i++) {
      this.rainDrops.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        len: rand(14, 28),
        speed: rand(440, 680),
        alpha: rand(0.12, 0.28),
      });
    }
  }

  private attachEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('focus', this.handleWindowFocus);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('pageshow', this.handlePageShow);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('focus', this.handleWindowFocus);
    window.removeEventListener('pagehide', this.handlePageHide);
    window.removeEventListener('pageshow', this.handlePageShow);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.audio.dispose();
  }

  private handleResize = (): void => {
    this.resize();
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.pointerDown = false;
    this.keyFocus = false;
    this.uiFocus = false;
    if (this.dormant) return;
    if (document.hidden) {
      this.audio.setAppSuspended(true);
      if (this.state === 'PLAYING') {
        this.setPaused(true);
      }
    }
  };

  private handleWindowFocus = (): void => {
    if (!this.dormant && !document.hidden && this.state !== 'TITLE_MENU') {
      this.audio.setAppSuspended(false);
    }
  };

  private handlePageHide = (): void => {
    this.saveRunCheckpoint();
    this.audio.setAppSuspended(true);
    if (!this.dormant && this.state === 'PLAYING') {
      this.setPaused(true);
    }
  };

  private handlePageShow = (): void => {
    if (!this.dormant && !document.hidden && this.state !== 'TITLE_MENU') {
      this.audio.setAppSuspended(false);
    }
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.saveRunCheckpoint();
      this.audio.setAppSuspended(true);
      if (!this.dormant && this.state === 'PLAYING') {
        this.setPaused(true);
      }
    } else if (!this.dormant && this.state !== 'TITLE_MENU') {
      this.audio.setAppSuspended(false);
    }
  };

  private resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
    this.height = Math.max(320, Math.floor(rect?.height ?? window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.lightCanvas.width = Math.max(160, Math.floor(this.width * 0.5));
    this.lightCanvas.height = Math.max(160, Math.floor(this.height * 0.5));

    this.cx = this.width / 2;
    const isNarrow = this.width < 640;
    this.topSafePad = isNarrow ? 72 : 66;
    this.bottomSafePad = isNarrow ? 112 : 96;
    const usableH = Math.max(210, this.height - this.topSafePad - this.bottomSafePad);
    this.cy = this.topSafePad + usableH * 0.5;
    const minDim = Math.min(this.width, usableH);
    this.arenaRadius = Math.max(145, minDim * 0.48);
    this.islandRadius = clamp(minDim * 0.082, 28, 52);
    this.baseHarborRadius = this.islandRadius + (isNarrow ? 20 : 24);
    this.recomputeHarborRadius();
  }

  private recomputeHarborRadius(): void {
    const lv = this.appliedUpgrades.harbor;
    this.harborRadius = this.baseHarborRadius + Math.round(45 * (lv / (lv + 4)));
  }

  private getLensBurnMult(): number {
    const lv = this.appliedUpgrades.lens;
    return 1 + 0.85 * (lv / (lv + 5));
  }

  private getLensConeMult(): number {
    const lv = this.appliedUpgrades.lens;
    return 1 + 0.35 * (lv / (lv + 4));
  }

  private getLensReachMult(): number {
    const lv = this.appliedUpgrades.lens;
    return 1 + 0.28 * (lv / (lv + 4));
  }

  /**
   * Returns a movement/action speed multiplier (lower = stronger slow) when
   * an enemy is held inside the lighthouse beam, scaling with Lentille level.
   * Each threat reacts differently to the simple golden light.
   */
  private getBeamSlowMultiplier(target: 'brume' | BossKind, strength: number): number {
    const lv = this.appliedUpgrades.lens;
    const lvFactor = lv / (lv + 4);
    const profiles: Record<'brume' | BossKind, { baseSlow: number; maxSlow: number }> = {
      // Dark mists recoil strongly from steady golden light
      brume: { baseSlow: 0.36, maxSlow: 0.68 },
      // Massive sea serpent bogged down under sustained illumination
      leviathan: { baseSlow: 0.24, maxSlow: 0.5 },
      // Tentacles and ink rhythm noticeably slowed by the beam
      kraken: { baseSlow: 0.2, maxSlow: 0.44 },
      // Armored ghost galleon moderately slowed in its broadside maneuvers
      pirate: { baseSlow: 0.16, maxSlow: 0.38 },
      // Fast apex predator resists light the most, still meaningfully hindered
      requin: { baseSlow: 0.12, maxSlow: 0.3 },
    };
    const { baseSlow, maxSlow } = profiles[target];
    const focusRatio = clamp(0.45 + 0.55 * strength, 0, 1);
    const slowAmount = (baseSlow + (maxSlow - baseSlow) * lvFactor) * focusRatio;
    return clamp(1 - slowAmount, 0.28, 1);
  }

  private getLaserRegenRate(): number {
    const lv = this.appliedUpgrades.tank;
    return 0.095 * (1 + 0.6 * (lv / (lv + 5)));
  }

  private getHornRegenRate(): number {
    const lv = this.appliedUpgrades.horn;
    return 0.088 * (1 + 0.62 * (lv / (lv + 5)));
  }

  private getHornPowerMult(): number {
    const lv = this.appliedUpgrades.horn;
    return 1 + 0.45 * (lv / (lv + 5));
  }

  private getHarborSpeedMult(): number {
    const lv = this.appliedUpgrades.harbor;
    return 1 + 0.45 * (lv / (lv + 5));
  }

  /** Balanced continuous scaling: keeps later nights tense without outpacing player tools */
  private getMonsterPowerScale(): number {
    const n = Math.max(0, this.night - 1);
    return (1 + n * 0.075) * Math.pow(1.015, n);
  }

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.state === 'PLAYING') {
      e.preventDefault();
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.dormant) return;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (Math.hypot(px - this.cx, py - this.cy) > 6) {
      this.targetBeamAngle = Math.atan2(py - this.cy, px - this.cx);
      this.pointerActive = true;
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.dormant) return;
    this.audio.unlock();
    if (this.state !== 'PLAYING') return;

    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (Math.hypot(px - this.cx, py - this.cy) > 6) {
      this.targetBeamAngle = Math.atan2(py - this.cy, px - this.cx);
      this.pointerActive = true;
    }

    if (e.button === 2) {
      this.triggerFoghorn();
    }
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.dormant) return;
    const code = e.code;
    if (
      ['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code) ||
      (code === 'Enter' && this.state !== 'TITLE_MENU')
    ) {
      e.preventDefault();
    }

    this.keys.add(code);
    this.audio.unlock();

    if (this.state === 'UPGRADE') {
      if (code === 'Digit1' && this.upgradeChoices[0]) this.selectUpgrade(this.upgradeChoices[0].id);
      else if (code === 'Digit2' && this.upgradeChoices[1]) this.selectUpgrade(this.upgradeChoices[1].id);
      else if (code === 'Digit3' && this.upgradeChoices[2]) this.selectUpgrade(this.upgradeChoices[2].id);
      else if (code === 'Digit4' && this.upgradeChoices[3]) this.selectUpgrade(this.upgradeChoices[3].id);
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (this.state === 'PLAYING') {
        this.setPaused(true);
      } else if (this.state === 'PAUSED') {
        this.setPaused(false);
      }
      return;
    }

    if (this.state === 'PLAYING') {
      if (code === 'Space') {
        this.toggleUiFocus();
      } else if (code === 'KeyE' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.triggerFoghorn();
      } else if (code === 'KeyM') {
        this.toggleMute();
      }
    } else if ((this.state === 'TITLE_MENU' || this.state === 'GAME_OVER') && (code === 'Enter' || code === 'Space')) {
      this.startNewGame();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'Space') {
      this.keyFocus = false;
    }
  };

  public setDifficulty(mode: DifficultyMode): void {
    this.difficulty = mode;
    this.save.difficulty = mode;
    persistSaveStats(this.save);
    this.emitHud(true);
  }

  public startNewGame(): void {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.save = loadSaveStats();
    this.audio.unlock();
    this.audio.setAppSuspended(false);
    this.state = 'PLAYING';
    this.score = 0;
    this.isNewRecord = false;
    this.night = 1;
    this.nightProgress = 0;
    this.nightTarget = this.getNightTarget(1);
    this.lives = this.maxLives;
    this.combo = 0;
    this.maxCombo = 0;
    this.lastMultiplier = 1;
    this.comboTimer = 0;
    this.rescuedTotal = 0;
    this.brumesCleared = 0;
    this.minesCleared = 0;
    this.maelstromsCleared = 0;
    this.bossesDefeated = 0;
    this.lostBoats = 0;
    this.runShards = 0;
    this.boss = null;
    this.bossSlowAlpha = 0;
    this.audio.stopBossTheme(true);
    this.lastLeaderboardId = null;

    this.appliedUpgrades = emptyUpgrades();
    this.upgradeChoices = [];
    this.recomputeHarborRadius();

    this.oil = 1;
    this.oilLockTimer = 0;
    this.laserActiveTimer = 0;
    this.rechargeBoostTimer = 0;
    this.laserDuration = this.getLaserDuration();
    this.hornCharge = 1;
    this.focusing = false;
    this.pointerDown = false;
    this.keyFocus = false;
    this.uiFocus = false;
    this.focusToggled = false;
    this.hasUsedFocus = false;
    this.hasUsedHorn = false;
    this.hasLitBoat = false;
    this.globalFlash = 0.28;
    this.seaClearTimer = 0;
    this.lightningFlash = 0;
    this.dawnTimer = 0;
    this.dawnBonus = 0;
    this.shakeTime = 0;
    this.hitstopTimer = 0;
    this.harborPulse = 0;
    this.windAngle = rand(-0.45, 0.45);
    this.targetWindAngle = this.windAngle;

    this.boats = [];
    this.brumes = [];
    this.mines = [];
    this.maelstroms = [];
    this.crates = [];
    this.seagulls = [];
    this.shockwaves = [];
    this.particles = [];
    this.texts = [];
    this.smokePuffs = [];

    this.boatSpawnTimer = 1.6;
    this.brumeSpawnTimer = 5.0;
    this.mineSpawnTimer = 9.0;
    this.maelstromSpawnTimer = 22.0;
    this.crateSpawnTimer = 14.0;
    this.seagullSpawnTimer = 4.0;

    this.spawnBoat(-0.35, 'barque');
    this.spawnBoat(2.15, 'barque');
    this.spawnSeagull();
    this.audio.setSeaIntensity(this.difficulty === 'tempete' ? 0.35 : 0.14);
    this.checkpointTimer = 0;
    this.saveRunCheckpoint();
    this.emitHud(true);
  }

  public selectUpgrade(id: UpgradeId): void {
    if (this.state !== 'UPGRADE') return;
    this.audio.unlock();
    this.appliedUpgrades[id] += 1;

    if (id === 'harbor' && this.lives < this.maxLives) {
      this.lives += 1;
      this.spawnText(this.cx, this.cy - this.islandRadius - 26, 'Port · +1 vie', '#34D399', 1.12);
    } else {
      this.spawnText(this.cx, this.cy - this.islandRadius - 26, `${UPGRADE_POOL[id].title} niv. ${this.appliedUpgrades[id] + 1}`, UPGRADE_POOL[id].accent, 1.05);
    }

    this.recomputeHarborRadius();
    this.upgradeChoices = [];
    this.state = 'PLAYING';
    this.dawnTimer = 2.6;
    this.oil = 1;
    this.laserActiveTimer = 0;
    this.rechargeBoostTimer = 0;
    this.laserDuration = this.getLaserDuration();
    this.hornCharge = 1;
    this.lastTimestamp = performance.now();
    this.audio.playUpgradeSelect();
    if (this.night % 3 === 0 && !this.boss) {
      this.spawnBossForNight(this.night);
    }
    this.saveRunCheckpoint();
    this.emitHud(true);
  }

  public setPlayerName(name: string): void {
    const clean = name.trim().slice(0, 18) || 'Joueur';
    this.save.playerName = clean;
    if (this.lastLeaderboardId) {
      this.save.leaderboard = this.save.leaderboard.map((entry) =>
        entry.id === this.lastLeaderboardId ? { ...entry, name: clean } : entry,
      );
    }
    persistSaveStats(this.save);
    this.emitHud(true);
  }

  public setPaused(paused: boolean): void {
    if (paused && this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.pointerDown = false;
      this.keyFocus = false;
      this.uiFocus = false;
      this.audio.setFocusIntensity(false, false);
      this.audio.setBossThemePaused(true);
      this.saveRunCheckpoint();
      this.emitHud(true);
    } else if (!paused && this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.audio.setBossThemePaused(false);
      this.lastTimestamp = performance.now();
      this.saveRunCheckpoint();
      this.emitHud(true);
    }
  }

  public setDormant(dormant: boolean): void {
    this.dormant = dormant;
    if (dormant) {
      this.keys.clear();
      this.pointerDown = false;
      this.keyFocus = false;
      this.uiFocus = false;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.audio.stopBossTheme(true);
      this.audio.setAppSuspended(true);
    } else {
      this.resize();
      if (this.rafId === null) {
        this.startLoop();
      }
    }
  }

  public returnToTitle(): void {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.clearRunCheckpoint();
    this.state = 'TITLE_MENU';
    this.pointerDown = false;
    this.keyFocus = false;
    this.uiFocus = false;
    this.focusToggled = false;
    this.laserActiveTimer = 0;
    this.focusing = false;
    this.upgradeChoices = [];
    this.boss = null;
    this.bossSlowAlpha = 0;
    this.audio.setFocusIntensity(false, false);
    this.audio.stopBossTheme();
    this.audio.setSeaIntensity(0.12);
    this.audio.setAppSuspended(true);
    if (this.runShards > 0) {
      persistSaveStats(this.save);
    }
    this.emitHud(true);
  }

  private saveRunCheckpoint(): void {
    if (this.state !== 'PLAYING' && this.state !== 'PAUSED' && this.state !== 'UPGRADE') {
      return;
    }
    try {
      const payload = {
        v: 1,
        savedAt: Date.now(),
        state: this.state,
        difficulty: this.difficulty,
        score: this.score,
        isNewRecord: this.isNewRecord,
        night: this.night,
        nightProgress: this.nightProgress,
        nightTarget: this.nightTarget,
        lives: this.lives,
        combo: this.combo,
        maxCombo: this.maxCombo,
        lastMultiplier: this.lastMultiplier,
        comboTimer: this.comboTimer,
        rescuedTotal: this.rescuedTotal,
        brumesCleared: this.brumesCleared,
        minesCleared: this.minesCleared,
        maelstromsCleared: this.maelstromsCleared,
        bossesDefeated: this.bossesDefeated,
        lostBoats: this.lostBoats,
        runShards: this.runShards,
        appliedUpgrades: this.appliedUpgrades,
        upgradeChoices: this.upgradeChoices,
        beamAngle: this.beamAngle,
        targetBeamAngle: this.targetBeamAngle,
        oil: this.oil,
        hornCharge: this.hornCharge,
        rechargeBoostTimer: this.rechargeBoostTimer,
        windAngle: this.windAngle,
        targetWindAngle: this.targetWindAngle,
        elapsed: this.elapsed,
        nextId: this.nextId,
        dawnBonus: this.dawnBonus,
        boatSpawnTimer: this.boatSpawnTimer,
        brumeSpawnTimer: this.brumeSpawnTimer,
        mineSpawnTimer: this.mineSpawnTimer,
        maelstromSpawnTimer: this.maelstromSpawnTimer,
        crateSpawnTimer: this.crateSpawnTimer,
        boats: this.boats,
        brumes: this.brumes,
        mines: this.mines,
        maelstroms: this.maelstroms,
        crates: this.crates,
        boss: this.boss,
      };
      window.sessionStorage.setItem('le_phare_active_run_v1', JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }

  private clearRunCheckpoint(): void {
    try {
      window.sessionStorage.removeItem('le_phare_active_run_v1');
    } catch {
      // ignore
    }
  }

  public restoreSessionRun(): boolean {
    try {
      const raw = window.sessionStorage.getItem('le_phare_active_run_v1');
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || data.v !== 1) return false;
      if (typeof data.savedAt === 'number' && Date.now() - data.savedAt > 6 * 60 * 60 * 1000) {
        this.clearRunCheckpoint();
        return false;
      }
      if (data.state !== 'PLAYING' && data.state !== 'PAUSED' && data.state !== 'UPGRADE') {
        return false;
      }

      this.state = data.state;
      this.difficulty = data.difficulty === 'calme' || data.difficulty === 'tempete' ? data.difficulty : 'normal';
      this.score = Number(data.score) || 0;
      this.isNewRecord = Boolean(data.isNewRecord);
      this.night = Math.max(1, Number(data.night) || 1);
      this.nightProgress = Math.max(0, Number(data.nightProgress) || 0);
      this.nightTarget = Math.max(1, Number(data.nightTarget) || this.getNightTarget(this.night));
      this.lives = clamp(Number(data.lives) || this.maxLives, 1, this.maxLives);
      this.combo = Math.max(0, Number(data.combo) || 0);
      this.maxCombo = Math.max(0, Number(data.maxCombo) || 0);
      this.lastMultiplier = Math.max(1, Number(data.lastMultiplier) || 1);
      this.comboTimer = Math.max(0, Number(data.comboTimer) || 0);
      this.rescuedTotal = Math.max(0, Number(data.rescuedTotal) || 0);
      this.brumesCleared = Math.max(0, Number(data.brumesCleared) || 0);
      this.minesCleared = Math.max(0, Number(data.minesCleared) || 0);
      this.maelstromsCleared = Math.max(0, Number(data.maelstromsCleared) || 0);
      this.bossesDefeated = Math.max(0, Number(data.bossesDefeated) || 0);
      this.lostBoats = Math.max(0, Number(data.lostBoats) || 0);
      this.runShards = Math.max(0, Number(data.runShards) || 0);
      this.appliedUpgrades = data.appliedUpgrades ?? emptyUpgrades();
      this.upgradeChoices = Array.isArray(data.upgradeChoices) ? data.upgradeChoices : [];
      this.recomputeHarborRadius();

      this.beamAngle = typeof data.beamAngle === 'number' ? data.beamAngle : -0.35;
      this.targetBeamAngle = typeof data.targetBeamAngle === 'number' ? data.targetBeamAngle : this.beamAngle;
      this.oil = clamp(typeof data.oil === 'number' && Number.isFinite(data.oil) ? data.oil : 1, 0, 1);
      this.hornCharge = clamp(
        typeof data.hornCharge === 'number' && Number.isFinite(data.hornCharge) ? data.hornCharge : 1,
        0,
        1,
      );
      this.rechargeBoostTimer = clamp(
        typeof data.rechargeBoostTimer === 'number' && Number.isFinite(data.rechargeBoostTimer)
          ? data.rechargeBoostTimer
          : 0,
        0,
        8,
      );
      this.windAngle = typeof data.windAngle === 'number' ? data.windAngle : -0.25;
      this.targetWindAngle = typeof data.targetWindAngle === 'number' ? data.targetWindAngle : this.windAngle;
      this.elapsed = Math.max(0, Number(data.elapsed) || 0);
      this.nextId = Math.max(1, Number(data.nextId) || 1);
      this.dawnBonus = Math.max(0, Number(data.dawnBonus) || 0);
      this.boatSpawnTimer = Math.max(0.2, Number(data.boatSpawnTimer) || 1.2);
      this.brumeSpawnTimer = Math.max(0.5, Number(data.brumeSpawnTimer) || 4);
      this.mineSpawnTimer = Math.max(0.5, Number(data.mineSpawnTimer) || 8);
      this.maelstromSpawnTimer = Math.max(1, Number(data.maelstromSpawnTimer) || 16);
      this.crateSpawnTimer = Math.max(1, Number(data.crateSpawnTimer) || 12);

      this.boats = Array.isArray(data.boats) ? data.boats : [];
      this.brumes = Array.isArray(data.brumes) ? data.brumes : [];
      this.mines = Array.isArray(data.mines) ? data.mines : [];
      this.maelstroms = Array.isArray(data.maelstroms) ? data.maelstroms : [];
      this.crates = Array.isArray(data.crates) ? data.crates : [];
      this.boss = data.boss ?? null;

      this.focusing = false;
      this.focusToggled = false;
      this.laserActiveTimer = 0;
      this.audio.setSeaIntensity(clamp((this.night - 1) * 0.2, 0.14, 1));
      this.emitHud(true);
      return true;
    } catch {
      return false;
    }
  }

  private awardShards(amount: number, persist: boolean): void {
    const safe = Math.max(0, Math.floor(amount));
    if (safe <= 0) return;
    this.runShards += safe;
    this.save.shards += safe;
    if (persist) {
      persistSaveStats(this.save);
    }
  }

  public toggleMute(): void {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.save.muted = next;
    persistSaveStats(this.save);
    this.emitHud(true);
  }

  private getLaserDuration(): number {
    const lv = this.appliedUpgrades.tank;
    return 3.6 * (1 + 0.48 * (lv / (lv + 5)));
  }

  public setUiFocus(_active: boolean): void {
    // Laser now works strictly as a timed cooldown ability like Onde.
  }

  public toggleUiFocus(): void {
    if (this.state !== 'PLAYING') return;
    if (this.laserActiveTimer > 0 || this.oil < 1) return;
    this.audio.unlock();
    this.laserDuration = this.getLaserDuration();
    this.laserActiveTimer = this.laserDuration;
    this.focusing = true;
    this.focusToggled = true;
    this.hasUsedFocus = true;
    this.oil = 1;
    this.globalFlash = Math.max(this.globalFlash, 0.26);
    this.addShake(0.14, 3.2);
    this.spawnText(this.cx, this.cy - this.islandRadius - 26, 'Laser actif', '#F87171', 1.05);
    this.emitHud(true);
  }

  public triggerFoghorn(): void {
    if (this.state !== 'PLAYING' || this.hornCharge < 1) return;
    this.audio.unlock();
    this.hasUsedHorn = true;
    this.hornCharge = 0;
    this.globalFlash = Math.max(this.globalFlash, 0.92);
    this.seaClearTimer = this.seaClearDuration;
    this.addShake(0.28, 7.5);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
    this.audio.playFoghorn();

    const hornBoost = this.getHornPowerMult();
    const monsterPower = this.getMonsterPowerScale();
    const brumeResist = 1 + (monsterPower - 1) * 0.45;
    const stunBonus = 0.85 * (this.appliedUpgrades.horn / (this.appliedUpgrades.horn + 4));
    const maxR = Math.hypot(this.width, this.height) * 0.56 * Math.min(1.25, hornBoost);

    this.shockwaves.push({
      x: this.cx,
      y: this.cy,
      radius: this.islandRadius + 10,
      maxRadius: maxR,
      alpha: 0.94,
      color: '#38BDF8',
      lineWidth: 5.5,
    });
    this.shockwaves.push({
      x: this.cx,
      y: this.cy,
      radius: this.islandRadius - 6,
      maxRadius: maxR * 0.88,
      alpha: 0.62,
      color: '#F4F1EA',
      lineWidth: 2,
    });

    // Tactical Onde: pushes back & stuns all brumes, dissolves only already-weakened brumes
    for (let i = this.brumes.length - 1; i >= 0; i--) {
      const brume = this.brumes[i];
      const dx = brume.x - this.cx;
      const dy = brume.y - this.cy;
      const dist = Math.hypot(dx, dy) || 1;
      const pushForce = clamp(1 - dist / maxR, 0.35, 1) * 290 * hornBoost;
      brume.vx += (dx / dist) * pushForce;
      brume.vy += (dy / dist) * pushForce;
      brume.stunTimer = Math.max(brume.stunTimer, (2.1 + stunBonus) / Math.max(1, brumeResist * 0.72));
      brume.burn += (0.42 * hornBoost) / brumeResist;

      if (brume.burn >= 1) {
        this.spawnParticles(brume.x, brume.y, 14, '#7DD3FC', 110);
        this.spawnParticles(brume.x, brume.y, 8, '#F4F1EA', 75);
        this.brumesCleared += 1;
        this.addScore(Math.round(80 * DIFFICULTY_CFG[this.difficulty].scoreMult));
        this.brumes.splice(i, 1);
      } else {
        this.spawnParticles(brume.x, brume.y, 6, '#7DD3FC', 70);
      }
    }

    for (const mine of this.mines) {
      const dx = mine.x - this.cx;
      const dy = mine.y - this.cy;
      const dist = Math.hypot(dx, dy) || 1;
      const force = clamp(1 - dist / maxR, 0.4, 1) * 310 * hornBoost;
      mine.vx += (dx / dist) * force;
      mine.vy += (dy / dist) * force;
      mine.heat = Math.min(0.92, mine.heat + 0.24 / (1 + (monsterPower - 1) * 0.45));
    }

    for (const swirl of this.maelstroms) {
      swirl.calm = Math.min(1, swirl.calm + (0.48 * hornBoost) / (1 + (monsterPower - 1) * 0.42));
    }

    if (this.boss) {
      const interruptBonus = this.boss.state === 'telegraph' || this.boss.state === 'lunge' ? 0.65 : 0;
      this.boss.stunTimer = Math.max(this.boss.stunTimer, 2.0 + stunBonus * 0.55 + interruptBonus);
      this.boss.inkClouds = [];
      for (const tent of this.boss.tentacles) {
        tent.extend = Math.max(0, tent.extend - 0.65);
        tent.snapped = true;
      }
      if (this.boss.state === 'telegraph' || this.boss.state === 'lunge') {
        this.boss.state = 'recover';
        this.boss.actionTimer = 2.4;
        this.boss.targetBoatId = null;
      }
      // Tactical chip (~10-14% max HP) so Onde feels meaningful and sets up Laser burst windows
      const hornDamage = Math.min(this.boss.maxHp * 0.14, 5.5 * hornBoost * (1 + interruptBonus * 0.45));
      this.damageBoss(hornDamage, true);
    }

    this.spawnText(this.cx, this.cy - this.islandRadius - 26, 'Onde sonore', '#7DD3FC', 1.05);
    this.emitHud(true);
  }

  private getNightTarget(night: number): number {
    const offset = DIFFICULTY_CFG[this.difficulty].targetOffset;
    return Math.max(4, 5 + Math.min(12, Math.round((night - 1) * 1.35)) + offset);
  }

  private getNightLabel(night: number): string {
    return NIGHT_NAMES[(night - 1) % NIGHT_NAMES.length];
  }

  private startLoop(): void {
    if (this.rafId !== null || this.dormant) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      if (this.dormant) {
        this.rafId = null;
        return;
      }
      try {
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
        const dt = clamp(rawDt, 0.001, 0.05);

        this.update(dt);
        this.render();
      } catch {
        // Keep game loop alive on transient frame/context hiccups
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    if (this.state === 'PAUSED') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.elapsed += dt;
    this.updateAmbient(dt);

    if (this.state !== 'PLAYING') {
      this.beamAngle += dt * 0.25;
      this.beamHalfAngle = 0.27;
      this.beamReach = Math.hypot(this.width, this.height) * 0.56;
      return;
    }

    this.updateBeam(dt);
    this.updateTimersAndSpawners(dt);
    this.updateMaelstroms(dt);
    this.updateBoats(dt);
    this.updateBrumes(dt);
    this.updateMines(dt);
    this.updateBoss(dt);
    this.updateCrates(dt);
    this.updateEffects(dt);

    this.checkpointTimer += dt;
    if (this.checkpointTimer >= 0.8) {
      this.checkpointTimer = 0;
      this.saveRunCheckpoint();
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private updateAmbient(dt: number): void {
    this.windAngle = lerpAngle(this.windAngle, this.targetWindAngle, dt * 0.35);
    const storm = this.state === 'PLAYING' ? clamp((this.night - 1) * 0.2, 0, 1) : 0.12;
    const windCos = Math.cos(this.windAngle);
    const windSin = Math.sin(this.windAngle);

    for (const w of this.waves) {
      w.x += w.speed * (1 + storm * 0.6) * (0.7 + Math.max(0, windCos) * 0.6) * dt;
      w.y += windSin * 4 * dt;
      if (w.x - w.width > this.width) {
        w.x = -w.width;
        w.y = Math.random() * this.height;
      }
      if (w.y < -20) w.y = this.height + 10;
      if (w.y > this.height + 20) w.y = -10;
    }

    for (const m of this.mistBanks) {
      m.x += (m.vx + windCos * 8) * (1 + storm * 0.35) * dt;
      m.y += (m.vy + windSin * 5) * dt;
      if (m.x - m.rx > this.width + 60) m.x = -m.rx - 40;
      if (m.x + m.rx < -60) m.x = this.width + m.rx + 40;
      if (m.y - m.ry > this.height + 60) m.y = -m.ry - 40;
      if (m.y + m.ry < -60) m.y = this.height + m.ry + 40;
    }

    for (const mote of this.beamMotes) {
      mote.dist += mote.speed * dt;
      mote.phase += dt * 1.9;
      if (mote.dist > 1) {
        mote.dist = 0.05;
        mote.offset = rand(-0.88, 0.88);
      }
    }

    // Keeper's cottage chimney smoke
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.24;
      const sx = this.cx - this.islandRadius * 0.36;
      const sy = this.cy + this.islandRadius * 0.22;
      this.smokePuffs.push({
        x: sx,
        y: sy,
        vx: windCos * 22 + rand(-4, 4),
        vy: windSin * 18 - rand(6, 14),
        r: rand(3.2, 5.2),
        life: 2.1,
        maxLife: 2.1,
      });
    }
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const p = this.smokePuffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.smokePuffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += dt * 5.2;
    }

    // Ambient seabirds gliding across the harbor
    this.seagullSpawnTimer -= dt;
    if (this.seagullSpawnTimer <= 0 && this.seagulls.length < 3) {
      this.spawnSeagull();
      this.seagullSpawnTimer = rand(7, 14);
    }
    for (let i = this.seagulls.length - 1; i >= 0; i--) {
      const g = this.seagulls[i];
      g.wingPhase += dt * 6.5;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      if (g.x < -80 || g.x > this.width + 80 || g.y < -80 || g.y > this.height + 80) {
        this.seagulls.splice(i, 1);
      }
    }

    // Rain & lightning flashes
    const stormThreshold = this.difficulty === 'tempete' ? 2 : 3;
    if (this.night >= stormThreshold && this.state === 'PLAYING') {
      const rainSpeedMult = 1 + Math.min(0.65, (this.night - stormThreshold) * 0.14);
      for (const r of this.rainDrops) {
        r.x += (windCos * 120 - r.speed * 0.18) * rainSpeedMult * dt;
        r.y += r.speed * rainSpeedMult * dt;
        if (r.y > this.height + 24 || r.x < -30 || r.x > this.width + 30) {
          r.y = -24;
          r.x = Math.random() * (this.width + 180) - 90;
        }
      }

      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.38;
        this.lightningTimer = rand(this.difficulty === 'tempete' ? 8.5 : 12, 18);
        this.audio.playThunder();
      }
    }

    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 1.75);
    this.globalFlash = Math.max(0, this.globalFlash - dt * 0.9);
    if (this.seaClearTimer > 0) {
      this.seaClearTimer = Math.max(0, this.seaClearTimer - dt);
    }
    this.harborPulse = Math.max(0, this.harborPulse - dt * 2.1);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }
  }

  private spawnSeagull(): void {
    const fromLeft = Math.random() > 0.5;
    const x = fromLeft ? -40 : this.width + 40;
    const y = rand(60, this.height - 80);
    const vx = (fromLeft ? 1 : -1) * rand(44, 68);
    const vy = rand(-18, 18);
    this.seagulls.push({
      x,
      y,
      vx,
      vy,
      angle: Math.atan2(vy, vx),
      wingPhase: Math.random() * TAU,
      scale: rand(0.75, 1.15),
      alpha: rand(0.38, 0.72),
    });
  }

  private updateBeam(dt: number): void {
    const rotLeft = this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.keys.has('KeyQ');
    const rotRight = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    if (rotLeft || rotRight) {
      this.pointerActive = false;
      const dir = (rotRight ? 1 : 0) - (rotLeft ? 1 : 0);
      this.targetBeamAngle += dir * 2.85 * dt;
    }

    const followSpeed = this.pointerActive ? 15 : 17;
    this.beamAngle = lerpAngle(this.beamAngle, this.targetBeamAngle, clamp(dt * followSpeed, 0, 1));

    if (this.rechargeBoostTimer > 0) {
      this.rechargeBoostTimer = Math.max(0, this.rechargeBoostTimer - dt);
    }
    const rechargeMult = this.rechargeBoostTimer > 0 ? 1.85 : 1;

    if (this.laserActiveTimer > 0) {
      this.laserActiveTimer = Math.max(0, this.laserActiveTimer - dt);
      this.focusing = true;
      this.focusToggled = true;
      this.oil = clamp(this.laserActiveTimer / Math.max(0.1, this.laserDuration), 0, 1);
      if (this.laserActiveTimer <= 0) {
        this.focusing = false;
        this.focusToggled = false;
        this.oil = 0;
        this.oilLockTimer = 0;
      }
    } else {
      this.focusing = false;
      this.focusToggled = false;
      this.oilLockTimer = 0;
      const laserRegen = this.getLaserRegenRate() * rechargeMult;
      this.oil = Math.min(1, this.oil + dt * laserRegen);
    }

    const targetHalf = (this.focusing ? 0.12 : 0.25) * this.getLensConeMult();
    const maxDiag = Math.hypot(this.width, this.height) * 0.56;
    const targetReach = (this.focusing ? maxDiag * 1.04 : maxDiag * 0.7) * this.getLensReachMult();

    this.beamHalfAngle += (targetHalf - this.beamHalfAngle) * clamp(dt * 12, 0, 1);
    this.beamReach += (targetReach - this.beamReach) * clamp(dt * 10, 0, 1);

    this.hornCharge = Math.min(1, this.hornCharge + dt * this.getHornRegenRate() * rechargeMult);
  }

  private updateTimersAndSpawners(dt: number): void {
    const cfg = DIFFICULTY_CFG[this.difficulty];

    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.lastMultiplier = 1;
        this.comboTimer = 0;
      }
    }

    if (this.dawnTimer > 0) {
      this.dawnTimer = Math.max(0, this.dawnTimer - dt);
    }

    this.boatSpawnTimer -= dt;
    const maxBoats = Math.min(8, 3 + Math.floor(this.night * 0.7 * cfg.boatRate));
    if (this.boatSpawnTimer <= 0 && this.boats.length < maxBoats) {
      const roll = Math.random();
      let kind: BoatKind = 'barque';
      if (this.night >= 2 && roll > 0.76) {
        kind = 'galion';
      } else if (roll > 0.5) {
        kind = 'voilier';
      }
      this.spawnBoat(undefined, kind);
      const baseInterval = Math.max(2.0, (4.3 - this.night * 0.28) / cfg.boatRate);
      this.boatSpawnTimer = rand(baseInterval * 0.8, baseInterval * 1.15);
    }

    this.brumeSpawnTimer -= dt;
    const bossActive = this.boss !== null;
    const maxBrumes = bossActive
      ? Math.min(2, 1 + Math.floor(this.night / 6))
      : Math.min(7, Math.max(1, Math.round((1 + this.night * 0.72) * cfg.threatRate)));
    if (this.brumeSpawnTimer <= 0 && this.brumes.length < maxBrumes) {
      this.spawnBrume();
      const baseInterval = Math.max(3.2, (8.4 - this.night * 0.45) / cfg.threatRate) * (bossActive ? 1.65 : 1);
      this.brumeSpawnTimer = rand(baseInterval * 0.82, baseInterval * 1.2);
    }

    this.mineSpawnTimer -= dt;
    const maxMines = bossActive
      ? Math.min(2, 1 + Math.floor(this.night / 6))
      : this.night === 1 && this.difficulty !== 'tempete'
        ? 1
        : Math.min(4, Math.ceil((0.8 + this.night * 0.55) * cfg.threatRate));
    if (this.mineSpawnTimer <= 0 && this.mines.length < maxMines && this.elapsed > 7) {
      this.spawnMine();
      const baseInterval = Math.max(5.5, (12.4 - this.night * 0.62) / cfg.threatRate) * (bossActive ? 1.5 : 1);
      this.mineSpawnTimer = rand(baseInterval * 0.85, baseInterval * 1.2);
    }

    // Maelstroms appear from Nuit 3+ (or Nuit 2 in Tempête)
    const swirlNight = this.difficulty === 'tempete' ? 2 : 3;
    if (this.night >= swirlNight) {
      this.maelstromSpawnTimer -= dt;
      const maxSwirls = bossActive ? 1 : this.night >= 6 ? 2 : 1;
      if (this.maelstromSpawnTimer <= 0 && this.maelstroms.length < maxSwirls) {
        this.spawnMaelstrom();
        this.maelstromSpawnTimer = rand(20, 28);
      }
    }

    this.crateSpawnTimer -= dt;
    if (this.crateSpawnTimer <= 0 && this.crates.length < 1) {
      this.spawnCrate();
      this.crateSpawnTimer = rand(14, 21);
    }
  }

  private getSpawnPointOutside(margin = 34): { x: number; y: number; angle: number } {
    const angle = Math.random() * TAU;
    const rx = Math.max(100, this.width * 0.5 - margin);
    const ry = Math.max(90, (this.height - this.topSafePad - this.bottomSafePad) * 0.5 - margin * 0.35);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dist = Math.min(
      Math.abs(cos) > 0.01 ? rx / Math.abs(cos) : Infinity,
      Math.abs(sin) > 0.01 ? ry / Math.abs(sin) : Infinity,
      Math.max(this.arenaRadius * 1.12, 190),
    );
    const x = clamp(this.cx + cos * dist, margin, this.width - margin);
    const y = clamp(this.cy + sin * dist, this.topSafePad + 16, this.height - this.bottomSafePad - 18);
    return { x, y, angle };
  }

  private spawnBoat(forcedAngle?: number, kind: BoatKind = 'barque'): void {
    const pos =
      forcedAngle !== undefined
        ? {
            x: clamp(this.cx + Math.cos(forcedAngle) * this.arenaRadius * 0.9, 36, this.width - 36),
            y: clamp(this.cy + Math.sin(forcedAngle) * this.arenaRadius * 0.85, this.topSafePad + 20, this.height - this.bottomSafePad - 22),
            angle: forcedAngle,
          }
        : this.getSpawnPointOutside(36);

    for (let i = 0; i < 6; i++) {
      const tooClose = this.boats.some((b) => Math.hypot(b.x - pos.x, b.y - pos.y) < 76);
      if (!tooClose) break;
      const alt = this.getSpawnPointOutside(40);
      pos.x = alt.x;
      pos.y = alt.y;
    }

    const toCenter = Math.atan2(this.cy - pos.y, this.cx - pos.x);
    const radius = kind === 'galion' ? 19 : kind === 'voilier' ? 13 : 14;
    const hp = kind === 'galion' ? 2 : 1;

    this.boats.push({
      id: this.nextId++,
      kind,
      x: pos.x,
      y: pos.y,
      vx: Math.cos(toCenter) * 14,
      vy: Math.sin(toCenter) * 14,
      angle: toCenter,
      radius,
      lit: 0,
      focusedLit: false,
      guidedTime: 0,
      wobblePhase: Math.random() * TAU,
      flagPhase: Math.random() * TAU,
      hp,
      maxHp: hp,
      wake: [],
      spawnAlpha: 0,
    });
  }

  private spawnBrume(): void {
    const pos = this.getSpawnPointOutside(28);
    this.brumes.push({
      id: this.nextId++,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: 17,
      burn: 0,
      stunTimer: 0,
      lit: 0,
      phase: Math.random() * TAU,
      targetBoatId: null,
    });
  }

  private spawnMine(): void {
    const cfg = DIFFICULTY_CFG[this.difficulty];
    const pos = this.getSpawnPointOutside(46);
    const toCenter = Math.atan2(this.cy - pos.y, this.cx - pos.x);
    const driftAngle = toCenter + rand(-0.6, 0.6);
    const speed = (rand(15, 24) + Math.min(14, this.night * 1.4)) * cfg.enemySpeed;

    this.mines.push({
      id: this.nextId++,
      x: pos.x,
      y: pos.y,
      vx: Math.cos(driftAngle) * speed,
      vy: Math.sin(driftAngle) * speed,
      radius: 15,
      heat: 0,
      phase: Math.random() * TAU,
      angle: Math.random() * TAU,
      spin: rand(-0.7, 0.7),
      lit: 0,
    });
  }

  private spawnMaelstrom(): void {
    const angle = Math.random() * TAU;
    const dist = rand(this.harborRadius + 68, Math.max(this.harborRadius + 82, this.arenaRadius * 0.72));
    const x = clamp(this.cx + Math.cos(angle) * dist, 56, this.width - 56);
    const y = clamp(this.cy + Math.sin(angle) * dist, this.topSafePad + 28, this.height - this.bottomSafePad - 30);

    this.maelstroms.push({
      id: this.nextId++,
      x,
      y,
      radius: 24,
      pullRadius: 112,
      spin: 0,
      calm: 0,
      life: 19,
      maxLife: 19,
      phase: Math.random() * TAU,
    });
  }

  private spawnCrate(): void {
    const angle = Math.random() * TAU;
    const dist = rand(this.harborRadius + 52, Math.max(this.harborRadius + 68, this.arenaRadius * 0.76));
    const x = clamp(this.cx + Math.cos(angle) * dist, 48, this.width - 48);
    const y = clamp(this.cy + Math.sin(angle) * dist, this.topSafePad + 24, this.height - this.bottomSafePad - 26);

    this.crates.push({
      id: this.nextId++,
      x,
      y,
      radius: 15,
      life: 16,
      maxLife: 16,
      charge: 0,
      phase: Math.random() * TAU,
    });
  }

  private isInBeam(x: number, y: number, entityRadius = 0): { inBeam: boolean; strength: number; dist: number } {
    const dx = x - this.cx;
    const dy = y - this.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > this.beamReach + entityRadius) {
      return { inBeam: false, strength: 0, dist };
    }
    if (dist < this.islandRadius * 0.8) {
      return { inBeam: true, strength: 1, dist };
    }
    const ang = Math.atan2(dy, dx);
    const diff = Math.abs(normalizeAngle(ang - this.beamAngle));
    const angularPadding = Math.atan2(entityRadius * 0.85, Math.max(dist, 20));
    const limit = this.beamHalfAngle + angularPadding;
    if (diff <= limit) {
      const centerFactor = 1 - clamp(diff / Math.max(limit, 0.001), 0, 1) * 0.35;
      const distFactor = 1 - clamp(dist / this.beamReach, 0, 1) * 0.25;
      return { inBeam: true, strength: centerFactor * distFactor, dist };
    }
    return { inBeam: false, strength: 0, dist };
  }

  private updateMaelstroms(dt: number): void {
    const lensBurn = this.getLensBurnMult();
    const swirlResist = 1 + (this.getMonsterPowerScale() - 1) * 0.42;

    for (let i = this.maelstroms.length - 1; i >= 0; i--) {
      const s = this.maelstroms[i];
      s.life -= dt;
      s.phase += dt * 2.5;
      s.spin += dt * (2.6 - s.calm * 1.4);

      if (s.life <= 0) {
        this.maelstroms.splice(i, 1);
        continue;
      }

      const hit = this.isInBeam(s.x, s.y, s.radius + 6);
      if (hit.inBeam && this.focusing) {
        s.calm += (dt * 1.15 * lensBurn * hit.strength) / swirlResist;
        if (Math.random() < dt * 16) {
          this.particles.push({
            x: s.x + rand(-s.radius, s.radius),
            y: s.y + rand(-s.radius, s.radius),
            vx: rand(-38, 38),
            vy: rand(-38, 38),
            size: rand(2, 4),
            alpha: 0.9,
            life: 0.42,
            maxLife: 0.42,
            color: '#67E8F9',
            drag: 0.94,
          });
        }
      } else {
        s.calm = Math.max(0, s.calm - dt * 0.24);
      }

      if (s.calm >= 1) {
        this.maelstromsCleared += 1;
        const earned = Math.round(150 * DIFFICULTY_CFG[this.difficulty].scoreMult);
        this.addScore(earned);
        this.rechargeBoostTimer = Math.min(6.0, this.rechargeBoostTimer + 0.9);
        this.spawnParticles(s.x, s.y, 18, '#67E8F9', 105);
        this.shockwaves.push({
          x: s.x,
          y: s.y,
          radius: 12,
          maxRadius: 72,
          alpha: 0.72,
          color: '#67E8F9',
          lineWidth: 2.2,
        });
        this.spawnText(s.x, s.y - 8, `Tourbillon calmé · +${earned}`, '#67E8F9', 0.96);
        this.audio.playMaelstromCalm();
        this.maelstroms.splice(i, 1);
        continue;
      }

      // Gently pull & swirl nearby boats and mines
      const strength = 1 - s.calm * 0.7;
      for (const b of this.boats) {
        const dx = s.x - b.x;
        const dy = s.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < s.pullRadius && d > 8) {
          const factor = (1 - d / s.pullRadius) * strength;
          const nx = dx / d;
          const ny = dy / d;
          // Tangential swirl + subtle inward pull
          b.vx += (nx * 46 - ny * 62) * factor * dt;
          b.vy += (ny * 46 + nx * 62) * factor * dt;
        }
      }
      for (const m of this.mines) {
        const dx = s.x - m.x;
        const dy = s.y - m.y;
        const d = Math.hypot(dx, dy);
        if (d < s.pullRadius && d > 10) {
          const factor = (1 - d / s.pullRadius) * strength;
          m.vx += ((dx / d) * 30 - (dy / d) * 40) * factor * dt;
          m.vy += ((dy / d) * 30 + (dx / d) * 40) * factor * dt;
        }
      }
    }
  }

  private updateBoats(dt: number): void {
    const harborAngle = Math.PI * 0.14;
    const jettyX = this.cx + Math.cos(harborAngle) * (this.islandRadius + 10);
    const jettyY = this.cy + Math.sin(harborAngle) * (this.islandRadius + 10);
    const harborSpeedBonus = this.getHarborSpeedMult();

    for (let i = this.boats.length - 1; i >= 0; i--) {
      const b = this.boats[i];
      b.spawnAlpha = Math.min(1, b.spawnAlpha + dt * 2.4);
      b.wobblePhase += dt * 3.2;
      b.flagPhase += dt * 7.5;

      const beamHit = this.isInBeam(b.x, b.y, b.radius + 6);
      const isLit = beamHit.inBeam || this.globalFlash > 0.22;
      b.focusedLit = beamHit.inBeam && this.focusing;

      if (isLit) {
        b.lit = Math.min(1, b.lit + dt * 4.5);
        b.guidedTime += dt;
        if (beamHit.inBeam) this.hasLitBoat = true;
      } else {
        b.lit = Math.max(0, b.lit - dt * 1.4);
      }

      const toCenterAngle = Math.atan2(this.cy - b.y, this.cx - b.x);
      const baseSpeed = b.kind === 'voilier' ? 30 : b.kind === 'galion' ? 19 : 24;
      const nightSpeedBoost = 1 + Math.min(0.45, (this.night - 1) * 0.07);

      let desiredAngle: number;
      let speed: number;

      const distToCenter = Math.hypot(this.cx - b.x, this.cy - b.y);
      if (b.lit > 0.15 || distToCenter < this.harborRadius + 40) {
        desiredAngle = distToCenter > this.harborRadius + 65 ? toCenterAngle : Math.atan2(jettyY - b.y, jettyX - b.x);
        const focusMult = b.focusedLit ? 2.55 : 1.85;
        speed = baseSpeed * nightSpeedBoost * harborSpeedBonus * (1 + Math.max(0.25, b.lit) * (focusMult - 1));
      } else {
        const veer = Math.sin(this.elapsed * 0.7 + b.id * 1.7) * 0.85 + 0.42;
        desiredAngle = toCenterAngle + veer;
        speed = baseSpeed * 0.58;
      }

      b.angle = lerpAngle(b.angle, desiredAngle, clamp(dt * (b.lit > 0.2 ? 5.4 : 1.6), 0, 1));
      const tvx = Math.cos(b.angle) * speed;
      const tvy = Math.sin(b.angle) * speed;
      b.vx += (tvx - b.vx) * clamp(dt * 3.8, 0, 1);
      b.vy += (tvy - b.vy) * clamp(dt * 3.8, 0, 1);

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      const pad = 26;
      if (b.x < pad) { b.x = pad; b.vx = Math.abs(b.vx) * 0.6; }
      if (b.x > this.width - pad) { b.x = this.width - pad; b.vx = -Math.abs(b.vx) * 0.6; }
      if (b.y < this.topSafePad + 12) { b.y = this.topSafePad + 12; b.vy = Math.abs(b.vy) * 0.6; }
      if (b.y > this.height - this.bottomSafePad - 14) { b.y = this.height - this.bottomSafePad - 14; b.vy = -Math.abs(b.vy) * 0.6; }

      if (Math.random() < dt * (b.lit > 0.2 ? 26 : 11)) {
        b.wake.push({
          x: b.x - Math.cos(b.angle) * (b.radius * 0.85),
          y: b.y - Math.sin(b.angle) * (b.radius * 0.85),
          alpha: b.lit > 0.2 ? 0.58 : 0.28,
          gold: b.lit > 0.35,
          size: b.kind === 'galion' ? 3.2 : 2.1,
        });
        if (b.wake.length > 18) b.wake.shift();
      }
      for (let w = b.wake.length - 1; w >= 0; w--) {
        b.wake[w].alpha -= dt * 0.85;
        if (b.wake[w].alpha <= 0) b.wake.splice(w, 1);
      }

      if (Math.hypot(b.x - this.cx, b.y - this.cy) <= this.harborRadius + b.radius * 0.45) {
        this.rescueBoat(b);
        this.boats.splice(i, 1);
      }
    }
  }

  private rescueBoat(boat: Boat): void {
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = COMBO_DURATION;

    const basePts = boat.kind === 'galion' ? 350 : boat.kind === 'voilier' ? 180 : 100;
    const mult = Math.min(5, 1 + Math.floor((this.combo - 1) / 2));
    const earned = Math.round(basePts * mult * DIFFICULTY_CFG[this.difficulty].scoreMult);
    this.addScore(earned);

    if (mult > this.lastMultiplier) {
      this.lastMultiplier = mult;
      this.shockwaves.push({
        x: this.cx,
        y: this.cy,
        radius: this.islandRadius + 14,
        maxRadius: this.harborRadius + 120,
        alpha: 0.72,
        color: '#FDE68A',
        lineWidth: 2.6,
      });
      this.audio.playComboMilestone();
    }

    this.rescuedTotal += 1;
    this.nightProgress += 1;
    this.awardShards(boat.kind === 'galion' ? 2 : 1, false);
    this.harborPulse = 1;
    const surgeSeconds = boat.kind === 'voilier' ? 1.45 : boat.kind === 'galion' ? 1.8 : 0.95;
    this.rechargeBoostTimer = Math.min(6.0, this.rechargeBoostTimer + surgeSeconds);

    if (boat.kind === 'galion' && this.lives < this.maxLives) {
      this.lives += 1;
      this.spawnText(boat.x, boat.y - 28, '+1 flamme', '#6EE7B7', 1.15);
    }

    const kindLabel = boat.kind === 'galion' ? 'Galion · ' : boat.kind === 'voilier' ? 'Voilier · ' : '';
    const label = mult > 1 ? `${kindLabel}+${earned}  ×${mult}` : `${kindLabel}+${earned}`;
    this.spawnText(boat.x, boat.y - 8, label, '#F2B84B', boat.kind === 'galion' ? 1.18 : 1.0);
    this.spawnParticles(boat.x, boat.y, boat.kind === 'galion' ? 22 : 13, '#F2B84B', 105);
    this.shockwaves.push({
      x: boat.x,
      y: boat.y,
      radius: 10,
      maxRadius: boat.kind === 'galion' ? 74 : 56,
      alpha: 0.76,
      color: '#F2B84B',
      lineWidth: 2.2,
    });

    this.audio.playBoatRescue(this.combo, boat.kind === 'galion');

    if (this.nightProgress >= this.nightTarget && !this.boss) {
      this.advanceNight();
    }
    this.emitHud(true);
  }

  private advanceNight(): void {
    const completedNight = this.night;
    const bonus = Math.round(250 * completedNight * DIFFICULTY_CFG[this.difficulty].scoreMult);
    this.addScore(bonus);
    this.night += 1;
    this.nightProgress = 0;
    this.nightTarget = this.getNightTarget(this.night);
    this.dawnBonus = bonus;
    this.globalFlash = Math.max(this.globalFlash, 0.9);
    this.oil = 1;
    this.hornCharge = 1;
    this.targetWindAngle = rand(-0.65, 0.65);

    this.awardShards(3, false);
    if (this.night > this.save.bestNight) {
      this.save.bestNight = this.night;
    }
    persistSaveStats(this.save);

    // Always offer the exact same 4 permanent abilities every night
    this.upgradeChoices = PERMANENT_UPGRADE_IDS.map((id) => ({
      id,
      title: UPGRADE_POOL[id].title,
      statLabel:
        id === 'harbor' && this.lives < this.maxLives
          ? 'Port +10 px · +1 vie'
          : UPGRADE_POOL[id].statLabel,
      description: UPGRADE_POOL[id].description,
      details: UPGRADE_POOL[id].details,
      level: this.appliedUpgrades[id] + 1,
      accent: UPGRADE_POOL[id].accent,
    }));

    this.state = 'UPGRADE';
    this.pointerDown = false;
    this.keyFocus = false;
    this.uiFocus = false;
    this.focusToggled = false;
    this.laserActiveTimer = 0;
    this.focusing = false;
    this.audio.setFocusIntensity(false, false);
    this.audio.playDawnChord();
    this.audio.setSeaIntensity(clamp((this.night - 1) * 0.2, 0.14, 1));
    this.saveRunCheckpoint();
    this.emitHud(true);
  }

  private updateBrumes(dt: number): void {
    let anyBurning = false;
    const lensBurn = this.getLensBurnMult();
    const brumeResist = 1 + (this.getMonsterPowerScale() - 1) * 0.45;
    const cfg = DIFFICULTY_CFG[this.difficulty];

    for (let i = this.brumes.length - 1; i >= 0; i--) {
      const m = this.brumes[i];
      m.phase += dt * 4.2;
      if (m.stunTimer > 0) m.stunTimer -= dt;

      const beamHit = this.isInBeam(m.x, m.y, m.radius + 4);
      m.lit = beamHit.inBeam ? Math.min(1, m.lit + dt * 5) : Math.max(0, m.lit - dt * 2.2);

      if (beamHit.inBeam && this.focusing) {
        anyBurning = true;
        m.burn += (dt * 1.48 * lensBurn * beamHit.strength) / brumeResist;
        const dx = m.x - this.cx;
        const dy = m.y - this.cy;
        const d = Math.hypot(dx, dy) || 1;
        m.vx += (dx / d) * (95 / Math.sqrt(brumeResist)) * dt;
        m.vy += (dy / d) * (95 / Math.sqrt(brumeResist)) * dt;

        if (Math.random() < dt * 26) {
          this.particles.push({
            x: m.x + rand(-m.radius, m.radius),
            y: m.y + rand(-m.radius, m.radius),
            vx: rand(-38, 38),
            vy: rand(-58, 12),
            size: rand(2, 4.5),
            alpha: 0.92,
            life: 0.45,
            maxLife: 0.45,
            color: '#F2B84B',
            drag: 0.94,
          });
        }
      } else if (beamHit.inBeam) {
        // Golden beam only suppresses regeneration & slows brumes slightly — never auto-kills
        m.burn = Math.max(0, m.burn - dt * 0.08);
      } else {
        m.burn = Math.max(0, m.burn - dt * 0.34);
      }

      if (m.burn >= 1) {
        this.brumesCleared += 1;
        const earned = Math.round(80 * cfg.scoreMult);
        this.addScore(earned);
        this.rechargeBoostTimer = Math.min(6.0, this.rechargeBoostTimer + 0.45);
        this.spawnParticles(m.x, m.y, 16, '#F4F1EA', 110);
        this.spawnParticles(m.x, m.y, 10, '#F2B84B', 78);
        this.spawnText(m.x, m.y - 6, `+${earned}`, '#E8E2D5', 0.92);
        this.audio.playBrumeDissolve();
        this.brumes.splice(i, 1);
        continue;
      }

      let targetBoat: Boat | null = null;
      let bestDist = Infinity;
      for (const b of this.boats) {
        const d = Math.hypot(b.x - m.x, b.y - m.y);
        if (d < bestDist) {
          bestDist = d;
          targetBoat = b;
        }
      }

      if (m.stunTimer <= 0 && targetBoat) {
        const ang = Math.atan2(targetBoat.y - m.y, targetBoat.x - m.x);
        const litSlow = beamHit.inBeam ? this.getBeamSlowMultiplier('brume', beamHit.strength) : 1;
        const speed = (28 + Math.min(22, (this.night - 1) * 2.2)) * cfg.enemySpeed * litSlow;
        m.vx += (Math.cos(ang) * speed - m.vx) * clamp(dt * 2.2, 0, 1);
        m.vy += (Math.sin(ang) * speed - m.vy) * clamp(dt * 2.2, 0, 1);
      } else {
        m.vx *= Math.pow(0.25, dt);
        m.vy *= Math.pow(0.25, dt);
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;

      const dCenter = Math.hypot(m.x - this.cx, m.y - this.cy);
      if (dCenter < this.harborRadius + 16 && dCenter > 0.1) {
        const nx = (m.x - this.cx) / dCenter;
        const ny = (m.y - this.cy) / dCenter;
        m.x = this.cx + nx * (this.harborRadius + 16);
        m.y = this.cy + ny * (this.harborRadius + 16);
        m.vx += nx * 40 * dt;
        m.vy += ny * 40 * dt;
      }

      for (let j = this.boats.length - 1; j >= 0; j--) {
        const b = this.boats[j];
        if (Math.hypot(b.x - m.x, b.y - m.y) < b.radius + m.radius - 4) {
          this.damageBoat(j, 'Brume');
          this.spawnParticles(m.x, m.y, 12, '#94A3B8', 85);
          this.brumes.splice(i, 1);
          break;
        }
      }
    }

    this.audio.setFocusIntensity(this.focusing, anyBurning);
  }

  private updateMines(dt: number): void {
    const heatMult = this.getLensBurnMult();
    const mineResist = 1 + (this.getMonsterPowerScale() - 1) * 0.45;

    for (let i = this.mines.length - 1; i >= 0; i--) {
      const mine = this.mines[i];
      mine.phase += dt * 3.4;
      mine.angle += mine.spin * dt;

      const beamHit = this.isInBeam(mine.x, mine.y, mine.radius + 4);
      mine.lit = beamHit.inBeam ? Math.min(1, mine.lit + dt * 5) : Math.max(0, mine.lit - dt * 1.8);

      if (beamHit.inBeam && this.focusing) {
        mine.heat += (dt * 1.35 * heatMult * beamHit.strength) / mineResist;
        if (Math.random() < dt * 20) {
          this.particles.push({
            x: mine.x + rand(-10, 10),
            y: mine.y + rand(-10, 10),
            vx: rand(-48, 48),
            vy: rand(-48, 48),
            size: rand(1.8, 3.6),
            alpha: 0.95,
            life: 0.35,
            maxLife: 0.35,
            color: '#F97316',
            drag: 0.92,
          });
        }
      } else {
        mine.heat = Math.max(0, mine.heat - dt * 0.45);
      }

      if (mine.heat >= 1) {
        this.detonateMine(i, true);
        continue;
      }

      const spd = Math.hypot(mine.vx, mine.vy);
      if (spd > 38) {
        mine.vx *= Math.pow(0.28, dt);
        mine.vy *= Math.pow(0.28, dt);
      }
      mine.x += mine.vx * dt;
      mine.y += mine.vy * dt;

      const dCenter = Math.hypot(mine.x - this.cx, mine.y - this.cy);
      if (dCenter < this.harborRadius + 24 && dCenter > 0.1) {
        const nx = (mine.x - this.cx) / dCenter;
        const ny = (mine.y - this.cy) / dCenter;
        mine.x = this.cx + nx * (this.harborRadius + 24);
        mine.y = this.cy + ny * (this.harborRadius + 24);
        const dot = mine.vx * nx + mine.vy * ny;
        mine.vx -= 2 * dot * nx;
        mine.vy -= 2 * dot * ny;
      }

      if (
        mine.x < -70 ||
        mine.x > this.width + 70 ||
        mine.y < -70 ||
        mine.y > this.height + 70
      ) {
        this.mines.splice(i, 1);
        continue;
      }

      let exploded = false;
      for (let j = this.boats.length - 1; j >= 0; j--) {
        const b = this.boats[j];
        if (Math.hypot(b.x - mine.x, b.y - mine.y) < b.radius + mine.radius - 3) {
          this.damageBoat(j, 'Mine');
          this.detonateMine(i, false);
          exploded = true;
          break;
        }
      }
      if (exploded) continue;
    }
  }

  private detonateMine(index: number, safe: boolean): void {
    const mine = this.mines[index];
    if (!mine) return;
    this.mines.splice(index, 1);

    const blastMult = 1 + 0.35 * (this.appliedUpgrades.lens / (this.appliedUpgrades.lens + 5));
    this.addShake(safe ? 0.2 : 0.35, safe ? 5.5 : 9.5);
    this.hitstopTimer = Math.max(this.hitstopTimer, safe ? 0.036 : 0.05);
    this.audio.playMineBoom(safe);
    this.shockwaves.push({
      x: mine.x,
      y: mine.y,
      radius: 8,
      maxRadius: (safe ? 92 : 76) * blastMult,
      alpha: 0.92,
      color: safe ? '#F59E0B' : '#CF3D2E',
      lineWidth: 3.5,
    });
    this.spawnParticles(mine.x, mine.y, 26, '#F59E0B', 155);
    this.spawnParticles(mine.x, mine.y, 12, '#CF3D2E', 105);

    if (safe) {
      this.minesCleared += 1;
      const earned = Math.round(120 * DIFFICULTY_CFG[this.difficulty].scoreMult);
      this.addScore(earned);
      this.spawnText(mine.x, mine.y - 8, `+${earned}`, '#F2B84B', 1.0);

      const radius = 115 * blastMult;
      const brumeResist = 1 + (this.getMonsterPowerScale() - 1) * 0.45;
      for (let k = this.brumes.length - 1; k >= 0; k--) {
        if (Math.hypot(this.brumes[k].x - mine.x, this.brumes[k].y - mine.y) < radius) {
          this.brumes[k].burn += (0.85 * blastMult) / brumeResist;
          this.spawnParticles(this.brumes[k].x, this.brumes[k].y, 10, '#F4F1EA', 90);
          if (this.brumes[k].burn >= 1) {
            this.brumes.splice(k, 1);
            this.brumesCleared += 1;
            this.addScore(Math.round(80 * DIFFICULTY_CFG[this.difficulty].scoreMult));
          }
        }
      }
      for (const other of this.mines) {
        if (Math.hypot(other.x - mine.x, other.y - mine.y) < radius * 1.05) {
          other.heat = Math.min(1, other.heat + 0.65);
        }
      }

      // Tactical reward: detonating mines near a Boss deals real burst blast damage
      if (
        this.boss &&
        Math.hypot(this.boss.x - mine.x, this.boss.y - mine.y) < radius + this.boss.radius + 18
      ) {
        const blastDmg = Math.min(this.boss.maxHp * 0.16, 7.5 + this.boss.cycle * 1.5);
        this.boss.stunTimer = Math.max(this.boss.stunTimer, 0.85);
        this.damageBoss(blastDmg, true);
      }
    }
  }

  private updateCrates(dt: number): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.life -= dt;
      c.phase += dt * 3;
      if (c.life <= 0) {
        this.crates.splice(i, 1);
        continue;
      }

      const hit = this.isInBeam(c.x, c.y, c.radius + 8);
      if (hit.inBeam) {
        c.charge += dt * (this.focusing ? 3.2 : 1.7);
      } else {
        c.charge = Math.max(0, c.charge - dt * 0.5);
      }

      if (c.charge >= 1) {
        const earned = Math.round(200 * DIFFICULTY_CFG[this.difficulty].scoreMult);
        this.addScore(earned);
        this.rechargeBoostTimer = Math.max(this.rechargeBoostTimer, 5.5);
        this.globalFlash = Math.max(this.globalFlash, 0.62);
        this.spawnParticles(c.x, c.y, 18, '#F2B84B', 110);
        this.spawnText(c.x, c.y - 10, `+${earned} · Recharge ×2`, '#F2B84B', 1.0);
        this.audio.playCratePickup();
        this.crates.splice(i, 1);
      }
    }
  }

  private damageBoat(boatIndex: number, cause: string): void {
    const boat = this.boats[boatIndex];
    if (!boat) return;

    boat.hp -= 1;
    if (boat.hp > 0) {
      this.spawnText(boat.x, boat.y - 12, 'Coque touchée', '#F59E0B', 0.95);
      this.spawnParticles(boat.x, boat.y, 10, '#E8E2D5', 80);
      this.addShake(0.18, 4);
      return;
    }

    this.boats.splice(boatIndex, 1);
    this.lostBoats += 1;
    this.combo = 0;
    this.lastMultiplier = 1;
    this.comboTimer = 0;
    this.lives = Math.max(0, this.lives - 1);
    this.addShake(0.32, 8.5);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
    this.spawnParticles(boat.x, boat.y, 18, '#CF3D2E', 100);
    this.spawnParticles(boat.x, boat.y, 12, '#D9E4EA', 85);
    this.spawnText(boat.x, boat.y - 10, `${cause} · Navire perdu`, '#F87171', 1.0);
    this.audio.playBoatLost();

    if (this.lives <= 0) {
      this.state = 'GAME_OVER';
      this.pointerDown = false;
      this.keyFocus = false;
      this.uiFocus = false;
      this.audio.setFocusIntensity(false, false);
      this.audio.stopBossTheme();

      this.save.totalRescued += this.rescuedTotal;
      this.save.totalBosses += this.bossesDefeated;
      if (this.score > this.save.highScore) {
        this.save.highScore = this.score;
        this.isNewRecord = true;
      }
      if (this.night > this.save.bestNight) {
        this.save.bestNight = this.night;
      }
      this.save = addLeaderboardEntry(this.save, {
        name: this.save.playerName,
        score: this.score,
        night: this.night,
        difficulty: this.difficulty,
        bossesDefeated: this.bossesDefeated,
        rescued: this.rescuedTotal,
      });
      this.lastLeaderboardId =
        this.save.leaderboard.find(
          (entry) =>
            entry.score === this.score &&
            entry.night === this.night &&
            entry.rescued === this.rescuedTotal,
        )?.id ?? null;
      persistSaveStats(this.save);
      this.clearRunCheckpoint();
    } else {
      this.saveRunCheckpoint();
    }

    this.emitHud(true);
  }

  private spawnBossForNight(night: number): void {
    const bossIndex = Math.max(0, Math.floor(night / 3) - 1);
    const kind = BOSS_ORDER[bossIndex % BOSS_ORDER.length];
    const cycle = Math.floor(bossIndex / BOSS_ORDER.length) + 1;
    const meta = BOSS_META[kind];
    const diffMult = this.difficulty === 'calme' ? 0.8 : this.difficulty === 'tempete' ? 1.24 : 1;
    // Coherent progressive scaling targeting 2-3 tactical Onde+Laser cycles per boss
    const bossScale = Math.pow(1.14, bossIndex) * (1 + bossIndex * 0.08);
    const maxHp = Math.round(meta.baseHp * bossScale * diffMult);
    const orbitAngle = Math.random() * TAU;
    const orbitR = clamp(this.arenaRadius * 0.72, 132, Math.min(this.width, this.height) * 0.36);
    const x = clamp(this.cx + Math.cos(orbitAngle) * orbitR, 58, this.width - 58);
    const y = clamp(this.cy + Math.sin(orbitAngle) * orbitR, this.topSafePad + 54, this.height - this.bottomSafePad - 54);

    const tentacles =
      kind === 'kraken'
        ? Array.from({ length: 6 }, (_, i) => ({
            angleOffset: (i / 6) * TAU,
            extend: 0,
            phase: i * 1.15,
            targetX: x,
            targetY: y,
            snapped: false,
          }))
        : [];

    this.boss = {
      kind,
      cycle,
      x,
      y,
      angle: orbitAngle + Math.PI * 0.5,
      orbitAngle,
      orbitDir: Math.random() > 0.5 ? 1 : -1,
      radius: kind === 'requin' ? 32 : kind === 'leviathan' ? 36 : kind === 'pirate' ? 35 : 34,
      hp: maxHp,
      maxHp,
      phase: 0,
      hitFlash: 0,
      stunTimer: 0,
      actionTimer: kind === 'requin' ? 4.2 : kind === 'kraken' ? 3.8 : kind === 'pirate' ? 4.0 : 4.6,
      state: 'orbit',
      targetX: x,
      targetY: y,
      targetBoatId: null,
      tentacles,
      inkClouds: [],
      spawnAlpha: 0,
    };

    this.audio.startBossTheme(kind);
    this.addShake(0.35, 6);
    this.globalFlash = Math.max(this.globalFlash, 0.35);
    this.spawnText(
      this.cx,
      this.cy - this.islandRadius - 30,
      `${meta.name} · Cycle ${cycle}`,
      meta.color,
      1.18,
    );
  }

  private damageBoss(amount: number, fromHorn = false): void {
    const boss = this.boss;
    if (!boss || amount <= 0) return;
    boss.hp = Math.max(0, boss.hp - amount);
    boss.hitFlash = Math.min(1, boss.hitFlash + (fromHorn ? 0.95 : 0.35));
    if (fromHorn) {
      this.spawnParticles(boss.x, boss.y, 18, BOSS_META[boss.kind].color, 130);
    }
    if (boss.hp <= 0) {
      this.defeatBoss();
    }
  }

  private defeatBoss(): void {
    const boss = this.boss;
    if (!boss) return;
    const meta = BOSS_META[boss.kind];
    const bonus = Math.round(boss.cycle * 600 * DIFFICULTY_CFG[this.difficulty].scoreMult);
    this.bossesDefeated += 1;
    this.addScore(bonus);
    this.awardShards(12 * boss.cycle, true);
    this.laserActiveTimer = 0;
    this.focusing = false;
    this.focusToggled = false;
    this.rechargeBoostTimer = Math.max(this.rechargeBoostTimer, 6.0);
    if (this.lives < this.maxLives) {
      this.lives += 1;
    }

    this.globalFlash = Math.max(this.globalFlash, 0.92);
    this.addShake(0.45, 9.5);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
    this.spawnParticles(boss.x, boss.y, 34, meta.color, 180);
    this.spawnParticles(boss.x, boss.y, 24, '#F2B84B', 145);
    this.shockwaves.push({
      x: boss.x,
      y: boss.y,
      radius: 14,
      maxRadius: Math.hypot(this.width, this.height) * 0.48,
      alpha: 0.95,
      color: meta.color,
      lineWidth: 5,
    });
    this.spawnText(boss.x, boss.y - 16, `${meta.name} vaincu · +${bonus}`, '#F2B84B', 1.15);
    this.audio.stopBossTheme();
    this.audio.playBossDefeat();

    this.boss = null;
    if (this.nightProgress < this.nightTarget) {
      this.nightProgress = Math.min(this.nightTarget, this.nightProgress + 3);
    }
    if (this.nightProgress >= this.nightTarget) {
      this.advanceNight();
    }
    this.emitHud(true);
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;

    const bossEncounter = Math.max(0, Math.floor(this.night / 3) - 1);
    const cycleSpeed = 0.85 + bossEncounter * 0.12;
    const cfg = DIFFICULTY_CFG[this.difficulty];
    const lensBurn = this.getLensBurnMult();

    boss.phase += dt * 3.0;
    boss.spawnAlpha = Math.min(1, boss.spawnAlpha + dt * 1.4);
    boss.hitFlash = Math.max(0, boss.hitFlash - dt * 3.6);
    if (boss.stunTimer > 0) boss.stunTimer = Math.max(0, boss.stunTimer - dt);

    // Beam damage & differentiated golden-light slow against boss
    const beamHit = this.isInBeam(boss.x, boss.y, boss.radius + 10);
    const bossSlowMult = beamHit.inBeam ? this.getBeamSlowMultiplier(boss.kind, beamHit.strength) : 1;
    this.bossSlowAlpha = beamHit.inBeam
      ? Math.min(1, this.bossSlowAlpha + dt * 4.5)
      : Math.max(0, this.bossSlowAlpha - dt * 2.8);

    if (beamHit.inBeam && this.focusing) {
      const vulnMult =
        boss.stunTimer > 0 || boss.state === 'lunge' || boss.state === 'recover'
          ? 1.55
          : 0.85;
      const dmg = dt * 3.4 * lensBurn * vulnMult * beamHit.strength;
      this.damageBoss(dmg, false);
      if (!this.boss) {
        this.bossSlowAlpha = 0;
        return;
      }
      if (Math.random() < dt * 22) {
        this.particles.push({
          x: boss.x + rand(-boss.radius, boss.radius),
          y: boss.y + rand(-boss.radius, boss.radius),
          vx: rand(-55, 55),
          vy: rand(-55, 55),
          size: rand(2.2, 4.6),
          alpha: 0.95,
          life: 0.36,
          maxLife: 0.36,
          color: BOSS_META[boss.kind].color,
          drag: 0.92,
        });
      }
    } else if (beamHit.inBeam) {
      this.damageBoss(dt * 0.22 * beamHit.strength, false);
      if (!this.boss) {
        this.bossSlowAlpha = 0;
        return;
      }
    }

    // Update drifting ink clouds (Kraken)
    for (let i = boss.inkClouds.length - 1; i >= 0; i--) {
      const ink = boss.inkClouds[i];
      ink.life -= dt;
      if (ink.life <= 0) {
        boss.inkClouds.splice(i, 1);
      } else {
        const hitInk = this.isInBeam(ink.x, ink.y, ink.r * 0.65);
        if (hitInk.inBeam && this.focusing) {
          ink.life -= dt * 2.8;
        }
      }
    }

    const orbitR = clamp(this.arenaRadius * 0.7, 128, Math.min(this.width, this.height) * 0.35);
    const pickNearestBoat = (fromX: number, fromY: number): Boat | null => {
      let best: Boat | null = null;
      let bestD = Infinity;
      for (const b of this.boats) {
        const d = Math.hypot(b.x - fromX, b.y - fromY);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      return best;
    };

    if (boss.kind === 'kraken') {
      if (boss.stunTimer <= 0) {
        boss.orbitAngle += boss.orbitDir * 0.28 * cycleSpeed * cfg.enemySpeed * bossSlowMult * dt;
        const tx = clamp(this.cx + Math.cos(boss.orbitAngle) * orbitR, 62, this.width - 62);
        const ty = clamp(this.cy + Math.sin(boss.orbitAngle) * orbitR, this.topSafePad + 56, this.height - this.bottomSafePad - 56);
        const dx = tx - boss.x;
        const dy = ty - boss.y;
        boss.x += dx * clamp(dt * 2.2 * bossSlowMult, 0, 1);
        boss.y += dy * clamp(dt * 2.2 * bossSlowMult, 0, 1);
        boss.angle = Math.atan2(this.cy - boss.y, this.cx - boss.x);

        boss.actionTimer -= dt * (0.55 + 0.45 * bossSlowMult);
        if (boss.actionTimer <= 0) {
          boss.actionTimer = Math.max(4.0, 7.6 - (boss.cycle - 1) * 0.6);
          if (boss.inkClouds.length < 1 + Math.min(2, boss.cycle - 1)) {
            const inkTarget = pickNearestBoat(boss.x, boss.y);
            const ix = inkTarget ? boss.x * 0.45 + inkTarget.x * 0.55 : boss.x;
            const iy = inkTarget ? boss.y * 0.45 + inkTarget.y * 0.55 : boss.y;
            boss.inkClouds.push({
              x: clamp(ix, 72, this.width - 72),
              y: clamp(iy, this.topSafePad + 64, this.height - this.bottomSafePad - 64),
              r: rand(46, 62),
              life: 5.5,
              maxLife: 5.5,
            });
          }
        }
      }

      // Tentacles reach toward nearest boat (slowed down while illuminated)
      const prey = pickNearestBoat(boss.x, boss.y);
      for (const tent of boss.tentacles) {
        tent.phase += dt * (2.0 + (boss.cycle - 1) * 0.3) * bossSlowMult;
        if (boss.stunTimer > 0) {
          tent.extend = Math.max(0, tent.extend - dt * 1.8);
          continue;
        }
        const restA = boss.angle + tent.angleOffset;
        const baseX = boss.x + Math.cos(restA) * 86;
        const baseY = boss.y + Math.sin(restA) * 86;
        if (prey && Math.hypot(prey.x - boss.x, prey.y - boss.y) < 145 && !tent.snapped) {
          tent.targetX += (prey.x - tent.targetX) * clamp(dt * 2.0 * cycleSpeed * bossSlowMult, 0, 1);
          tent.targetY += (prey.y - tent.targetY) * clamp(dt * 2.0 * cycleSpeed * bossSlowMult, 0, 1);
          tent.extend = Math.min(1, tent.extend + dt * 0.52 * cycleSpeed * bossSlowMult);
        } else {
          tent.snapped = false;
          tent.targetX += (baseX - tent.targetX) * clamp(dt * 2.2 * bossSlowMult, 0, 1);
          tent.targetY += (baseY - tent.targetY) * clamp(dt * 2.2 * bossSlowMult, 0, 1);
          tent.extend = Math.max(0.28, tent.extend - dt * 0.6);
        }
        // Damage boat if extended tentacle tip strikes it
        if (tent.extend > 0.72 && prey) {
          const tipX = boss.x + (tent.targetX - boss.x) * tent.extend;
          const tipY = boss.y + (tent.targetY - boss.y) * tent.extend;
          if (Math.hypot(prey.x - tipX, prey.y - tipY) < prey.radius + 9) {
            const idx = this.boats.findIndex((b) => b.id === prey.id);
            if (idx >= 0) {
              this.damageBoat(idx, 'Kraken');
              tent.extend = 0;
              tent.snapped = true;
            }
          }
        }
      }
    } else if (boss.kind === 'requin') {
      if (boss.stunTimer > 0) {
        boss.state = 'recover';
        boss.actionTimer = Math.max(boss.actionTimer, 1.3);
      } else if (boss.state === 'orbit') {
        boss.orbitAngle += boss.orbitDir * 0.44 * cycleSpeed * cfg.enemySpeed * bossSlowMult * dt;
        const tx = clamp(this.cx + Math.cos(boss.orbitAngle) * (orbitR * 1.02), 54, this.width - 54);
        const ty = clamp(this.cy + Math.sin(boss.orbitAngle) * (orbitR * 1.02), this.topSafePad + 54, this.height - this.bottomSafePad - 54);
        const moveAng = Math.atan2(ty - boss.y, tx - boss.x);
        boss.angle = lerpAngle(boss.angle, moveAng, clamp(dt * 5.2 * bossSlowMult, 0, 1));
        boss.x += (tx - boss.x) * clamp(dt * 2.6 * bossSlowMult, 0, 1);
        boss.y += (ty - boss.y) * clamp(dt * 2.6 * bossSlowMult, 0, 1);

        boss.actionTimer -= dt * (0.65 + 0.35 * bossSlowMult);
        if (boss.actionTimer <= 0 && this.boats.length > 0) {
          const target = pickNearestBoat(boss.x, boss.y);
          if (target) {
            boss.state = 'telegraph';
            boss.targetBoatId = target.id;
            boss.targetX = target.x;
            boss.targetY = target.y;
            boss.actionTimer = Math.max(1.15, 1.95 - (boss.cycle - 1) * 0.14);
          } else {
            boss.actionTimer = 2.0;
          }
        }
      } else if (boss.state === 'telegraph') {
        const tracked = this.boats.find((b) => b.id === boss.targetBoatId);
        if (tracked) {
          boss.targetX = tracked.x;
          boss.targetY = tracked.y;
        }
        const aim = Math.atan2(boss.targetY - boss.y, boss.targetX - boss.x);
        boss.angle = lerpAngle(boss.angle, aim, clamp(dt * 8 * bossSlowMult, 0, 1));
        boss.actionTimer -= dt * (0.72 + 0.28 * bossSlowMult);
        if (boss.actionTimer <= 0) {
          boss.state = 'lunge';
          boss.actionTimer = 0.85;
        }
      } else if (boss.state === 'lunge') {
        // Golden light slightly reins in even the shark's dash
        const spd = (155 + (boss.cycle - 1) * 28) * cfg.enemySpeed * bossSlowMult;
        boss.x = clamp(boss.x + Math.cos(boss.angle) * spd * dt, 40, this.width - 40);
        boss.y = clamp(boss.y + Math.sin(boss.angle) * spd * dt, this.topSafePad + 36, this.height - this.bottomSafePad - 36);
        boss.actionTimer -= dt;

        // Avoid smashing through lighthouse center island
        const dc = Math.hypot(boss.x - this.cx, boss.y - this.cy);
        if (dc < this.islandRadius + boss.radius) {
          const nx = (boss.x - this.cx) / (dc || 1);
          const ny = (boss.y - this.cy) / (dc || 1);
          boss.x = this.cx + nx * (this.islandRadius + boss.radius);
          boss.y = this.cy + ny * (this.islandRadius + boss.radius);
          boss.state = 'recover';
          boss.actionTimer = 2.2;
        } else {
          for (let j = this.boats.length - 1; j >= 0; j--) {
            const b = this.boats[j];
            if (Math.hypot(b.x - boss.x, b.y - boss.y) < b.radius + boss.radius * 0.72) {
              this.damageBoat(j, 'Grand Requin');
              boss.state = 'recover';
              boss.actionTimer = 2.6;
              break;
            }
          }
          if (boss.actionTimer <= 0) {
            boss.state = 'recover';
            boss.actionTimer = Math.max(1.6, 2.6 - (boss.cycle - 1) * 0.22);
          }
        }
      } else {
        boss.actionTimer -= dt;
        if (boss.actionTimer <= 0) {
          boss.state = 'orbit';
          boss.actionTimer = Math.max(3.4, 5.4 - (boss.cycle - 1) * 0.4);
          boss.orbitAngle = Math.atan2(boss.y - this.cy, boss.x - this.cx);
        }
      }
    } else if (boss.kind === 'pirate') {
      // Le Navire Pirate : broadside orbits and launches drifting mines/cannonballs
      if (boss.stunTimer <= 0) {
        boss.orbitAngle += boss.orbitDir * 0.34 * cycleSpeed * cfg.enemySpeed * bossSlowMult * dt;
        const tx = clamp(this.cx + Math.cos(boss.orbitAngle) * (orbitR * 1.04), 60, this.width - 60);
        const ty = clamp(this.cy + Math.sin(boss.orbitAngle) * (orbitR * 1.04), this.topSafePad + 54, this.height - this.bottomSafePad - 54);
        const moveAng = Math.atan2(ty - boss.y, tx - boss.x);
        boss.angle = lerpAngle(boss.angle, moveAng, clamp(dt * 4.5 * bossSlowMult, 0, 1));
        boss.x += (tx - boss.x) * clamp(dt * 2.5 * bossSlowMult, 0, 1);
        boss.y += (ty - boss.y) * clamp(dt * 2.5 * bossSlowMult, 0, 1);

        boss.actionTimer -= dt * (0.62 + 0.38 * bossSlowMult);
        if (boss.actionTimer <= 0) {
          boss.actionTimer = Math.max(3.8, 6.8 - (boss.cycle - 1) * 0.55);
          const cap = Math.min(4, 1 + boss.cycle);
          if (this.mines.length < cap) {
            const target = pickNearestBoat(boss.x, boss.y);
            const aimX = target ? target.x : this.cx;
            const aimY = target ? target.y : this.cy;
            const shotAng = Math.atan2(aimY - boss.y, aimX - boss.x);
            const count = boss.cycle >= 2 ? 2 : 1;
            for (let k = 0; k < count; k++) {
              const spread = count > 1 ? (k === 0 ? -0.22 : 0.22) : 0;
              const spd = (44 + (boss.cycle - 1) * 8) * cfg.enemySpeed;
              this.mines.push({
                id: this.nextId++,
                x: boss.x + Math.cos(shotAng + spread) * 26,
                y: boss.y + Math.sin(shotAng + spread) * 26,
                vx: Math.cos(shotAng + spread) * spd,
                vy: Math.sin(shotAng + spread) * spd,
                radius: 13,
                heat: 0,
                phase: Math.random() * TAU,
                angle: Math.random() * TAU,
                spin: rand(-1.5, 1.5),
                lit: 0.7,
              });
            }
            this.spawnParticles(
              boss.x + Math.cos(shotAng) * 26,
              boss.y + Math.sin(shotAng) * 26,
              14,
              '#F97316',
              115,
            );
            this.addShake(0.14, 3);
            this.audio.playMineBoom(true);
          }
        }
      }
    } else {
      // Le Léviathan : orbits smoothly and summons brumes
      if (boss.stunTimer <= 0) {
        boss.orbitAngle += boss.orbitDir * 0.3 * cycleSpeed * cfg.enemySpeed * bossSlowMult * dt;
        const wobbleR = orbitR + Math.sin(boss.phase * 0.8) * 26;
        const tx = clamp(this.cx + Math.cos(boss.orbitAngle) * wobbleR, 60, this.width - 60);
        const ty = clamp(this.cy + Math.sin(boss.orbitAngle) * wobbleR, this.topSafePad + 54, this.height - this.bottomSafePad - 54);
        const moveAng = Math.atan2(ty - boss.y, tx - boss.x);
        boss.angle = lerpAngle(boss.angle, moveAng, clamp(dt * 4 * bossSlowMult, 0, 1));
        boss.x += (tx - boss.x) * clamp(dt * 2.2 * bossSlowMult, 0, 1);
        boss.y += (ty - boss.y) * clamp(dt * 2.2 * bossSlowMult, 0, 1);

        boss.actionTimer -= dt * (0.52 + 0.48 * bossSlowMult);
        if (boss.actionTimer <= 0) {
          boss.actionTimer = Math.max(4.2, 7.8 - (boss.cycle - 1) * 0.6);
          const cap = Math.min(5, 2 + boss.cycle);
          if (this.brumes.length < cap) {
            const count = boss.cycle >= 2 ? 2 : 1;
            for (let k = 0; k < count; k++) {
              this.brumes.push({
                id: this.nextId++,
                x: boss.x + rand(-24, 24),
                y: boss.y + rand(-24, 24),
                vx: rand(-35, 35),
                vy: rand(-35, 35),
                radius: 17,
                burn: 0,
                stunTimer: 0.35,
                lit: 0.4,
                phase: Math.random() * TAU,
                targetBoatId: null,
              });
            }
            this.spawnParticles(boss.x, boss.y, 12, '#22D3EE', 95);
          }
        }
      }
    }

    // Contact hazard if boss body hits a boat (non-lunge safety check)
    if (boss.stunTimer <= 0 && boss.kind !== 'requin') {
      for (let j = this.boats.length - 1; j >= 0; j--) {
        const b = this.boats[j];
        if (Math.hypot(b.x - boss.x, b.y - boss.y) < b.radius + boss.radius * 0.72) {
          this.damageBoat(j, BOSS_META[boss.kind].name);
          boss.stunTimer = 1.1;
          break;
        }
      }
    }
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.save.highScore) {
      this.save.highScore = this.score;
      this.isNewRecord = true;
      persistSaveStats(this.save);
    }
  }

  private addShake(duration: number, magnitude: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeMag = Math.max(this.shakeMag, magnitude);
  }

  private spawnParticles(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = rand(speed * 0.28, speed);
      const life = rand(0.35, 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: rand(2, 4.8),
        alpha: 1,
        life,
        maxLife: life,
        color,
        drag: rand(0.89, 0.96),
      });
    }
  }

  private spawnText(x: number, y: number, text: string, color: string, scale = 1): void {
    const safeX = clamp(x, 76, this.width - 76);
    let safeY = clamp(y, this.topSafePad + 22, this.height - this.bottomSafePad - 22);

    // Push upward/downward gently so simultaneous popups never collide
    for (let attempt = 0; attempt < 6; attempt++) {
      const overlaps = this.texts.some(
        (t) => Math.abs(t.x - safeX) < 110 && Math.abs(t.y - safeY) < 26,
      );
      if (!overlaps) break;
      safeY -= 26;
      if (safeY < this.topSafePad + 22) {
        safeY = clamp(y + 28 * (attempt + 1), this.topSafePad + 22, this.height - this.bottomSafePad - 22);
      }
    }

    // Cap simultaneous floating labels so the sea stays crisp and readable
    if (this.texts.length >= 6) {
      this.texts.shift();
    }

    this.texts.push({
      x: safeX,
      y: safeY,
      vy: -26,
      text,
      color,
      life: 1.15,
      maxLife: 1.15,
      scale,
    });
  }

  private updateEffects(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += (s.maxRadius - s.radius) * clamp(dt * 4.4, 0, 1) + dt * 110;
      s.alpha = Math.max(0, 1 - s.radius / s.maxRadius);
      if (s.radius >= s.maxRadius) {
        this.shockwaves.splice(i, 1);
      }
    }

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
      p.alpha = p.life / p.maxLife;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.45, dt);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeTime > 0) {
      const mag = this.shakeMag * (this.shakeTime / 0.35);
      ctx.translate(rand(-mag, mag), rand(-mag, mag));
    }

    this.renderOcean(ctx);
    this.renderCornerRocks(ctx);
    this.renderHarborCompass(ctx);
    this.renderMaelstroms(ctx);
    this.renderBeamGlow(ctx);
    this.renderCrates(ctx);
    this.renderBoats(ctx);
    this.renderMines(ctx);
    this.renderBrumes(ctx);
    this.renderBoss(ctx);
    this.renderShockwaves(ctx);
    this.renderParticles(ctx);
    this.renderMist(ctx);
    this.renderLightingVeil(ctx);
    this.renderIslandAndLighthouse(ctx);
    this.renderSeagulls(ctx);
    this.renderCompassTicks(ctx);
    this.renderRain(ctx);
    this.renderVignette(ctx);
    this.renderFloatingTexts(ctx);

    ctx.restore();
  }

  private renderOcean(ctx: CanvasRenderingContext2D): void {
    const diag = Math.hypot(this.width, this.height) * 0.62;
    const bg = ctx.createRadialGradient(this.cx, this.cy, this.islandRadius * 0.8, this.cx, this.cy, diag);
    bg.addColorStop(0, '#1A4058');
    bg.addColorStop(0.22, '#133248');
    bg.addColorStop(0.55, '#0C2134');
    bg.addColorStop(1, '#06121E');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Coastal shallow turquoise shelf around the lighthouse islet
    const shelf = ctx.createRadialGradient(this.cx, this.cy, this.islandRadius * 0.9, this.cx, this.cy, this.harborRadius + 65);
    shelf.addColorStop(0, 'rgba(42, 118, 128, 0.28)');
    shelf.addColorStop(0.55, 'rgba(28, 86, 108, 0.14)');
    shelf.addColorStop(1, 'rgba(18, 56, 78, 0)');
    ctx.fillStyle = shelf;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.harborRadius + 65, 0, TAU);
    ctx.fill();

    // Subtle concentric swell rings radiating around the rocky island
    ctx.strokeStyle = 'rgba(217, 228, 234, 0.05)';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 4; i++) {
      const phase = (this.elapsed * 0.2 + i * 0.25) % 1;
      const r = this.islandRadius + 14 + phase * 195;
      ctx.globalAlpha = (1 - phase) * 0.4;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, r, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Gentle moonlit shimmer flecks across the sea
    for (const g of this.glints) {
      const twinkle = Math.max(0, Math.sin(this.elapsed * g.speed + g.phase));
      if (twinkle < 0.35) continue;
      ctx.fillStyle = `rgba(212, 230, 240, ${(twinkle - 0.35) * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(g.x, g.y, g.size * 2.4, g.size * 0.55, 0, 0, TAU);
      ctx.fill();
    }

    // Gentle drifting wave crests across the archipelago
    ctx.lineCap = 'round';
    for (const w of this.waves) {
      const sway = Math.sin(this.elapsed * 1.4 + w.phase) * 4;
      ctx.strokeStyle = `rgba(186, 214, 230, ${w.alpha})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y + sway);
      ctx.quadraticCurveTo(w.x + w.width * 0.5, w.y + sway - 4.5, w.x + w.width, w.y + sway);
      ctx.stroke();
    }
  }

  private renderCornerRocks(ctx: CanvasRenderingContext2D): void {
    const diag = Math.min(this.width, this.height) * 0.62;
    for (const rock of this.cornerRocks) {
      const rx = this.cx + Math.cos(rock.angle) * diag * rock.distFactor;
      const ry = this.cy + Math.sin(rock.angle) * diag * rock.distFactor;
      const rr = Math.max(24, this.islandRadius * (0.85 + rock.radiusFactor * 2));

      // Shallow teal aura
      const shelf = ctx.createRadialGradient(rx, ry, rr * 0.6, rx, ry, rr * 1.9);
      shelf.addColorStop(0, 'rgba(38, 108, 118, 0.2)');
      shelf.addColorStop(1, 'rgba(38, 108, 118, 0)');
      ctx.fillStyle = shelf;
      ctx.beginPath();
      ctx.arc(rx, ry, rr * 1.9, 0, TAU);
      ctx.fill();

      // Shoreline foam
      const foam = 1 + Math.sin(this.elapsed * 1.9 + rock.seed) * 0.06;
      ctx.strokeStyle = 'rgba(217, 228, 234, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, rr * 1.18 * foam, 0, TAU);
      ctx.stroke();

      // Dark granite silhouette
      ctx.fillStyle = '#0C1B28';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        const mod = 0.8 + Math.sin(a * 3 + rock.seed) * 0.18;
        const px = rx + Math.cos(a) * rr * mod;
        const py = ry + Math.sin(a) * rr * mod;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  private renderHarborCompass(ctx: CanvasRenderingContext2D): void {
    const pulse = 1 + this.harborPulse * 0.14;
    const r = this.harborRadius * pulse;

    ctx.save();
    // Soft nautical chart compass ticks etched gently around the harbor
    ctx.strokeStyle = `rgba(242, 184, 75, ${0.14 + this.harborPulse * 0.25})`;
    ctx.lineWidth = 1;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      const major = i % 9 === 0;
      const r1 = r + 5;
      const r2 = r + (major ? 14 : 9);
      ctx.beginPath();
      ctx.moveTo(this.cx + Math.cos(a) * r1, this.cy + Math.sin(a) * r1);
      ctx.lineTo(this.cx + Math.cos(a) * r2, this.cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Active safe harbor ring
    ctx.setLineDash([7, 9]);
    ctx.lineDashOffset = -this.elapsed * 10;
    ctx.strokeStyle = `rgba(242, 184, 75, ${0.28 + this.harborPulse * 0.45})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, r, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private renderCompassTicks(ctx: CanvasRenderingContext2D): void {
    if (this.state !== 'PLAYING') return;
    const tickR = this.harborRadius + 18;
    ctx.save();

    // Unlit incoming boats show a subtle warm brass chevron tick
    for (const b of this.boats) {
      const dist = Math.hypot(b.x - this.cx, b.y - this.cy);
      if (dist < this.harborRadius + 90 || b.lit > 0.35) continue;
      const a = Math.atan2(b.y - this.cy, b.x - this.cx);
      const px = this.cx + Math.cos(a) * tickR;
      const py = this.cy + Math.sin(a) * tickR;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(242, 184, 75, 0.72)';
      ctx.beginPath();
      ctx.moveTo(4.5, 0);
      ctx.lineTo(-2.5, -3);
      ctx.lineTo(-1, 0);
      ctx.lineTo(-2.5, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Active drifting mines show a faint vermilion dot tick
    for (const m of this.mines) {
      const a = Math.atan2(m.y - this.cy, m.x - this.cx);
      const px = this.cx + Math.cos(a) * (tickR + 2);
      const py = this.cy + Math.sin(a) * (tickR + 2);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.65)';
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, TAU);
      ctx.fill();
    }

    // Active brumes (ombres) show a soft mint-emerald dot tick so they stay trackable at every night
    for (const br of this.brumes) {
      const a = Math.atan2(br.y - this.cy, br.x - this.cx);
      const px = this.cx + Math.cos(a) * (tickR + 1);
      const py = this.cy + Math.sin(a) * (tickR + 1);
      ctx.fillStyle = 'rgba(110, 231, 183, 0.78)';
      ctx.beginPath();
      ctx.arc(px, py, 2.3, 0, TAU);
      ctx.fill();
    }

    // Active maelstroms show a soft cyan-teal arc tick
    for (const s of this.maelstroms) {
      const a = Math.atan2(s.y - this.cy, s.x - this.cx);
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, tickR + 2, a - 0.08, a + 0.08);
      ctx.stroke();
    }

    // Active boss bearing marker
    if (this.boss) {
      const a = Math.atan2(this.boss.y - this.cy, this.boss.x - this.cx);
      const px = this.cx + Math.cos(a) * (tickR + 4);
      const py = this.cy + Math.sin(a) * (tickR + 4);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.fillStyle = BOSS_META[this.boss.kind].color;
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-4, -4.5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private renderMaelstroms(ctx: CanvasRenderingContext2D): void {
    for (const s of this.maelstroms) {
      const fade = Math.min(1, s.life / 2.2) * (1 - s.calm * 0.45);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = fade;

      // Subtle pull zone halo
      const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, s.pullRadius);
      grad.addColorStop(0, 'rgba(6, 26, 38, 0.72)');
      grad.addColorStop(0.32, 'rgba(20, 88, 108, 0.25)');
      grad.addColorStop(1, 'rgba(20, 88, 108, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, s.pullRadius, 0, TAU);
      ctx.fill();

      // Rotating logarithmic spiral arms
      ctx.rotate(s.spin);
      ctx.strokeStyle = s.calm > 0.15 ? 'rgba(165, 243, 252, 0.72)' : 'rgba(103, 232, 249, 0.48)';
      ctx.lineCap = 'round';
      for (let arm = 0; arm < 4; arm++) {
        ctx.save();
        ctx.rotate((arm / 4) * TAU);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let t = 0; t <= 16; t++) {
          const frac = t / 16;
          const r = 6 + frac * (s.radius * 1.9);
          const ang = frac * 2.4;
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          if (t === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Dark abyssal eye
      ctx.fillStyle = '#04101A';
      ctx.beginPath();
      ctx.arc(0, 0, 8 + Math.sin(s.phase) * 1.5, 0, TAU);
      ctx.fill();

      // Calm progress ring while focused
      if (s.calm > 0.03) {
        ctx.rotate(-s.spin);
        ctx.strokeStyle = `rgba(103, 232, 249, ${0.5 + s.calm * 0.5})`;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius + 9, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * s.calm);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderBeamGlow(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const a1 = this.beamAngle - this.beamHalfAngle;
    const a2 = this.beamAngle + this.beamHalfAngle;

    const grad = ctx.createRadialGradient(this.cx, this.cy, this.islandRadius * 0.35, this.cx, this.cy, this.beamReach);
    if (this.focusing) {
      grad.addColorStop(0, 'rgba(255, 196, 196, 0.72)');
      grad.addColorStop(0.28, 'rgba(239, 68, 68, 0.46)');
      grad.addColorStop(0.74, 'rgba(220, 38, 38, 0.18)');
      grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    } else {
      grad.addColorStop(0, `rgba(${CLASSIC_LIGHTHOUSE.beamRgb}, 0.36)`);
      grad.addColorStop(0.32, `rgba(${CLASSIC_LIGHTHOUSE.beamRgb}, 0.18)`);
      grad.addColorStop(0.78, `rgba(${CLASSIC_LIGHTHOUSE.beamRgb}, 0.055)`);
      grad.addColorStop(1, `rgba(${CLASSIC_LIGHTHOUSE.beamRgb}, 0)`);
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(this.cx, this.cy);
    ctx.arc(this.cx, this.cy, this.beamReach, a1, a2);
    ctx.closePath();
    ctx.fill();

    // Inner bright core ray
    const coreHalf = this.beamHalfAngle * (this.focusing ? 0.48 : 0.4);
    const coreGrad = ctx.createRadialGradient(this.cx, this.cy, this.islandRadius * 0.25, this.cx, this.cy, this.beamReach * 0.94);
    coreGrad.addColorStop(0, this.focusing ? 'rgba(255, 228, 230, 0.85)' : `rgba(${CLASSIC_LIGHTHOUSE.beamCoreRgb}, 0.24)`);
    coreGrad.addColorStop(1, this.focusing ? 'rgba(239, 68, 68, 0)' : `rgba(${CLASSIC_LIGHTHOUSE.beamRgb}, 0)`);
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.moveTo(this.cx, this.cy);
    ctx.arc(this.cx, this.cy, this.beamReach * 0.94, this.beamAngle - coreHalf, this.beamAngle + coreHalf);
    ctx.closePath();
    ctx.fill();

    // Crimson pulse arcs when Laser is active so its distinction is unmistakable
    if (this.focusing) {
      for (let i = 0; i < 3; i++) {
        const waveFrac = (this.elapsed * 2.3 + i / 3) % 1;
        const wr = this.islandRadius * 0.7 + waveFrac * this.beamReach * 0.78;
        const wa = (1 - waveFrac) * 0.56;
        ctx.strokeStyle = `rgba(254, 202, 202, ${wa})`;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, wr, this.beamAngle - this.beamHalfAngle * 0.9, this.beamAngle + this.beamHalfAngle * 0.9);
        ctx.stroke();
      }
    }

    // Drifting dust / embers inside the beam
    for (const mote of this.beamMotes) {
      const dist = this.islandRadius * 0.7 + mote.dist * (this.beamReach * 0.85);
      const ang = this.beamAngle + mote.offset * this.beamHalfAngle + Math.sin(mote.phase) * 0.02;
      const mx = this.cx + Math.cos(ang) * dist;
      const my = this.cy + Math.sin(ang) * dist;
      const fade = Math.sin(mote.dist * Math.PI);
      ctx.fillStyle = this.focusing
        ? `rgba(254, 202, 202, ${mote.alpha * fade * 1.3})`
        : `rgba(${CLASSIC_LIGHTHOUSE.moteRgb}, ${mote.alpha * fade * 0.8})`;
      ctx.beginPath();
      ctx.arc(mx, my, mote.size, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  private renderBoats(ctx: CanvasRenderingContext2D): void {
    for (const b of this.boats) {
      for (const w of b.wake) {
        ctx.fillStyle = w.gold
          ? `rgba(242, 184, 75, ${w.alpha * 0.65})`
          : `rgba(217, 228, 234, ${w.alpha * 0.58})`;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.size + (1 - w.alpha) * 3.8, 0, TAU);
        ctx.fill();
      }

      ctx.save();
      ctx.globalAlpha = b.spawnAlpha;
      ctx.translate(b.x, b.y);
      const bob = Math.sin(b.wobblePhase) * 0.05;
      ctx.rotate(b.angle + bob);

      // Shadow
      ctx.fillStyle = 'rgba(4, 12, 20, 0.45)';
      ctx.beginPath();
      ctx.ellipse(-1, 3, b.radius * 1.16, b.radius * 0.66, 0, 0, TAU);
      ctx.fill();

      if (b.kind === 'barque') {
        ctx.fillStyle = b.lit > 0.2 ? '#A66A3E' : '#5D3C27';
        ctx.strokeStyle = b.lit > 0.2 ? '#EDD09A' : '#8A6345';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.quadraticCurveTo(5, 9, -13, 6.5);
        ctx.lineTo(-14, -6.5);
        ctx.quadraticCurveTo(5, -9, 15, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = b.lit > 0.2 ? '#C99562' : '#734F35';
        ctx.fillRect(-7, -5, 3, 10);
        ctx.fillRect(0, -5.5, 3, 11);
      } else if (b.kind === 'voilier') {
        ctx.fillStyle = b.lit > 0.2 ? '#ECE7DA' : '#8896A3';
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(17, 0);
        ctx.quadraticCurveTo(4, 7.5, -13, 4.5);
        ctx.lineTo(-13, -4.5);
        ctx.quadraticCurveTo(4, -7.5, 17, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Billowing sail
        ctx.fillStyle = b.lit > 0.2 ? '#FFFBF0' : '#B5C2CC';
        ctx.beginPath();
        ctx.moveTo(-2, -1);
        ctx.quadraticCurveTo(7, 12, -10, 9.5);
        ctx.closePath();
        ctx.fill();

        // Tiny vermilion pennant reacting to wind
        const flutter = Math.sin(b.flagPhase) * 2;
        ctx.strokeStyle = '#CF3D2E';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.lineTo(-9, flutter);
        ctx.stroke();
      } else {
        ctx.fillStyle = b.lit > 0.2 ? '#91552B' : '#4E2F1A';
        ctx.strokeStyle = '#F2B84B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.quadraticCurveTo(10, 12.5, -19, 9.5);
        ctx.lineTo(-20, -9.5);
        ctx.quadraticCurveTo(10, -12.5, 22, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Twin billowing cream sails
        ctx.fillStyle = b.lit > 0.2 ? '#FCF5E4' : '#9AA9B5';
        ctx.beginPath();
        ctx.roundRect(-10, -9.5, 5.2, 19, 2);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(2, -11.5, 5.6, 23, 2);
        ctx.fill();

        // Gold banner pennant
        const flutter = Math.sin(b.flagPhase) * 2.5;
        ctx.strokeStyle = '#F2B84B';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(-6, flutter);
        ctx.stroke();

        if (b.hp < b.maxHp) {
          ctx.fillStyle = '#F87171';
          ctx.beginPath();
          ctx.arc(-13, 0, 2.6, 0, TAU);
          ctx.fill();
        }
      }

      // Bow lantern glow
      const lanternX = b.kind === 'galion' ? 16 : 10;
      const glowR = b.lit > 0.2 ? 14 : 8;
      const lg = ctx.createRadialGradient(lanternX, 0, 0, lanternX, 0, glowR);
      lg.addColorStop(0, 'rgba(255, 232, 168, 0.96)');
      lg.addColorStop(1, 'rgba(242, 184, 75, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lanternX, 0, glowR, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#FFF3C4';
      ctx.beginPath();
      ctx.arc(lanternX, 0, 2.2, 0, TAU);
      ctx.fill();

      // Compass guide arc while locked by beam
      if (b.lit > 0.3) {
        ctx.strokeStyle = b.focusedLit
          ? `rgba(255, 240, 190, ${b.lit * 0.78})`
          : `rgba(242, 184, 75, ${b.lit * 0.56})`;
        ctx.lineWidth = b.focusedLit ? 1.8 : 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 7, -0.82, 0.82);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderBrumes(ctx: CanvasRenderingContext2D): void {
    for (const m of this.brumes) {
      ctx.save();
      ctx.translate(m.x, m.y);

      const scale = 1 - m.burn * 0.28 + Math.sin(m.phase) * 0.06;
      ctx.scale(scale, scale);

      ctx.fillStyle = m.burn > 0.15 ? 'rgba(65, 48, 36, 0.92)' : 'rgba(6, 12, 20, 0.92)';
      ctx.beginPath();
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        const r = m.radius * (0.85 + Math.sin(a * 4 + m.phase * 1.3) * 0.28);
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Subtle ghostly rim turns warm gold when slowed by the simple lighthouse beam
      ctx.strokeStyle =
        m.burn > 0.15
          ? `rgba(253, 224, 71, ${0.45 + m.burn * 0.45})`
          : m.lit > 0.15
            ? `rgba(242, 184, 75, ${0.38 + m.lit * 0.42})`
            : `rgba(110, 231, 183, ${0.28 + Math.sin(m.phase * 0.9) * 0.1 + m.lit * 0.25})`;
      ctx.lineWidth = m.lit > 0.15 && m.burn <= 0.15 ? 2.0 : 1.4;
      ctx.stroke();

      // Golden containment ring when brume is held/slowed by the simple beam
      if (m.lit > 0.22 && m.burn <= 0.04) {
        ctx.strokeStyle = `rgba(242, 184, 75, ${m.lit * 0.42})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, m.radius + 5, m.phase * 0.4, m.phase * 0.4 + TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (m.burn > 0.04) {
        ctx.strokeStyle = `rgba(242, 184, 75, ${0.42 + m.burn * 0.58})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, m.radius + 4, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * m.burn);
        ctx.stroke();
      }

      const eyeColor = m.burn > 0.2 ? '#FDE68A' : '#6EE7B7';
      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.ellipse(-5, -2, 3.0, m.burn > 0.25 ? 1.5 : 3.4, -0.2, 0, TAU);
      ctx.ellipse(5, -2, 3.0, m.burn > 0.25 ? 1.5 : 3.4, 0.2, 0, TAU);
      ctx.fill();

      ctx.restore();
    }
  }

  private renderMines(ctx: CanvasRenderingContext2D): void {
    for (const mine of this.mines) {
      ctx.save();
      ctx.translate(mine.x, mine.y);

      const pulse = 0.5 + 0.5 * Math.sin(mine.phase * 1.7);

      if (mine.heat > 0.03) {
        ctx.strokeStyle = `rgba(249, 115, 22, ${0.5 + mine.heat * 0.5})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, mine.radius + 7, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * mine.heat);
        ctx.stroke();
      } else {
        ctx.strokeStyle = `rgba(207, 61, 46, ${0.2 + pulse * 0.22})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, mine.radius + 4 + pulse * 4, 0, TAU);
        ctx.stroke();
      }

      ctx.rotate(mine.angle);

      ctx.strokeStyle = mine.heat > 0.3 ? '#FDBA74' : '#475569';
      ctx.lineWidth = 3;
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (mine.radius - 4), Math.sin(a) * (mine.radius - 4));
        ctx.lineTo(Math.cos(a) * (mine.radius + 5.5), Math.sin(a) * (mine.radius + 5.5));
        ctx.stroke();
      }

      ctx.fillStyle = mine.heat > 0.4 ? '#7C2D12' : '#1E293B';
      ctx.strokeStyle = mine.heat > 0.4 ? '#F59E0B' : '#64748B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, mine.radius - 2, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = mine.heat > 0.3 ? '#FEF08A' : `rgba(239, 68, 68, ${0.45 + pulse * 0.55})`;
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, TAU);
      ctx.fill();

      ctx.restore();
    }
  }

  private renderCrates(ctx: CanvasRenderingContext2D): void {
    for (const c of this.crates) {
      const bob = Math.sin(c.phase) * 2.5;
      const blink = c.life < 3.5 ? (Math.sin(c.phase * 5) > 0 ? 1 : 0.4) : 1;

      ctx.save();
      ctx.globalAlpha = blink;
      ctx.translate(c.x, c.y + bob);

      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
      halo.addColorStop(0, 'rgba(242, 184, 75, 0.55)');
      halo.addColorStop(1, 'rgba(242, 184, 75, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#B4761E';
      ctx.strokeStyle = '#FCE6A4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-9, -9, 18, 18, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFF3C4';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(4.5, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-4.5, 0);
      ctx.closePath();
      ctx.fill();

      if (c.charge > 0.02) {
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 18, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * c.charge);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shockwaves) {
      ctx.save();
      ctx.globalAlpha = s.alpha;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.lineWidth;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderMist(ctx: CanvasRenderingContext2D): void {
    const mult = this.state === 'PLAYING' ? clamp(1 + (this.night - 1) * 0.14, 1, 1.85) : 1;
    for (const m of this.mistBanks) {
      ctx.save();
      const grad = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.rx);
      grad.addColorStop(0, `rgba(180, 200, 214, ${Math.min(0.14, m.alpha * mult)})`);
      grad.addColorStop(1, 'rgba(180, 200, 214, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.rx, m.ry, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderBoss(ctx: CanvasRenderingContext2D): void {
    const boss = this.boss;
    if (!boss) return;
    const meta = BOSS_META[boss.kind];

    ctx.save();
    ctx.globalAlpha = boss.spawnAlpha;

    // Kraken drifting ink clouds rendered below mantle
    if (boss.kind === 'kraken') {
      for (const ink of boss.inkClouds) {
        const a = clamp(ink.life / 1.5, 0, 1) * 0.72;
        const g = ctx.createRadialGradient(ink.x, ink.y, 8, ink.x, ink.y, ink.r);
        g.addColorStop(0, `rgba(14, 10, 28, ${a})`);
        g.addColorStop(0.6, `rgba(38, 18, 56, ${a * 0.72})`);
        g.addColorStop(1, 'rgba(14, 10, 28, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ink.x, ink.y, ink.r, 0, TAU);
        ctx.fill();
      }
      // Undulating tentacles
      ctx.lineCap = 'round';
      for (const tent of boss.tentacles) {
        const tipX = boss.x + (tent.targetX - boss.x) * Math.max(0.45, tent.extend);
        const tipY = boss.y + (tent.targetY - boss.y) * Math.max(0.45, tent.extend);
        const midX = (boss.x + tipX) * 0.5 + Math.cos(tent.phase) * 18;
        const midY = (boss.y + tipY) * 0.5 + Math.sin(tent.phase) * 18;
        ctx.strokeStyle = boss.hitFlash > 0.2 ? '#F5D0FE' : '#581C87';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(boss.x, boss.y);
        ctx.quadraticCurveTo(midX, midY, tipX, tipY);
        ctx.stroke();

        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([2, 8]);
        ctx.beginPath();
        ctx.moveTo(boss.x, boss.y);
        ctx.quadraticCurveTo(midX, midY, tipX, tipY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Shark telegraph lock line
    if (boss.kind === 'requin' && boss.state === 'telegraph') {
      ctx.save();
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(boss.targetX, boss.targetY);
      ctx.stroke();
      ctx.restore();
    }

    // Aura glow
    const aura = ctx.createRadialGradient(boss.x, boss.y, 10, boss.x, boss.y, boss.radius * 2.1);
    aura.addColorStop(0, boss.hitFlash > 0.2 ? 'rgba(255,255,255,0.45)' : `${meta.color}44`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.radius * 2.1, 0, TAU);
    ctx.fill();

    ctx.translate(boss.x, boss.y);
    ctx.rotate(boss.angle);

    if (boss.kind === 'kraken') {
      ctx.fillStyle = boss.hitFlash > 0.2 ? '#FAE8FF' : '#4C1D95';
      ctx.strokeStyle = '#E879F9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-4, 0, 32, 24 + Math.sin(boss.phase) * 2.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Glowing eyes
      [-9, 9].forEach((ey) => {
        ctx.fillStyle = boss.stunTimer > 0 ? '#93C5FD' : '#FDE047';
        ctx.beginPath();
        ctx.arc(13, ey, 4.2, 0, TAU);
        ctx.fill();
      });
    } else if (boss.kind === 'requin') {
      const wag = Math.sin(boss.phase * 2.4) * 8;
      // Tail fin
      ctx.fillStyle = boss.hitFlash > 0.2 ? '#FFE4E6' : '#334155';
      ctx.beginPath();
      ctx.moveTo(-24, 0);
      ctx.lineTo(-48, -16 + wag);
      ctx.lineTo(-40, 0 + wag * 0.5);
      ctx.lineTo(-48, 16 + wag);
      ctx.closePath();
      ctx.fill();

      // Pectoral fins
      ctx.beginPath();
      ctx.moveTo(4, -10);
      ctx.lineTo(-10, -28);
      ctx.lineTo(-12, -10);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(4, 10);
      ctx.lineTo(-10, 28);
      ctx.lineTo(-12, 10);
      ctx.closePath();
      ctx.fill();

      // Torpedo body
      ctx.fillStyle = boss.hitFlash > 0.2 ? '#FFE4E6' : '#475569';
      ctx.strokeStyle = boss.state === 'lunge' ? '#FB7185' : '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(34, 0);
      ctx.quadraticCurveTo(10, -19, -28, 0);
      ctx.quadraticCurveTo(10, 19, 34, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing dorsal & eyes
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.arc(18, -6, 2.8, 0, TAU);
      ctx.arc(18, 6, 2.8, 0, TAU);
      ctx.fill();
    } else if (boss.kind === 'pirate') {
      // Ghost-pirate galleon viewed from above
      // Wake foam behind stern
      ctx.fillStyle = 'rgba(249, 115, 22, 0.16)';
      ctx.beginPath();
      ctx.ellipse(-34, 0, 14, 9 + Math.sin(boss.phase * 2) * 1.5, 0, 0, TAU);
      ctx.fill();

      // Bowsprit lance
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(44, 0);
      ctx.stroke();

      // Heavy timber hull
      ctx.fillStyle = boss.hitFlash > 0.2 ? '#FFEDD5' : '#451A03';
      ctx.strokeStyle = '#FB923C';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(31, 0);
      ctx.quadraticCurveTo(14, -19, -28, -14);
      ctx.lineTo(-32, 0);
      ctx.lineTo(-28, 14);
      ctx.quadraticCurveTo(14, 19, 31, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Side cannon ports
      ctx.fillStyle = '#F97316';
      [-10, 2, 14].forEach((cx) => {
        ctx.fillRect(cx - 2, -16, 4, 3);
        ctx.fillRect(cx - 2, 13, 4, 3);
      });

      // Twin tattered charcoal sails with warm orange rim
      ctx.fillStyle = boss.hitFlash > 0.2 ? '#FFF7ED' : '#1E293B';
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-14, -18, 7, 36, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(4, -16, 6.5, 32, 2);
      ctx.fill();
      ctx.stroke();

      // Glowing amber skull lantern at bow
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(21, 0, 3.6 + Math.sin(boss.phase * 2.6) * 0.6, 0, TAU);
      ctx.fill();
    } else {
      // Léviathan storm coils
      for (let seg = 3; seg >= 1; seg--) {
        const sx = -seg * 18;
        const sy = Math.sin(boss.phase * 1.4 - seg * 0.9) * 8;
        ctx.fillStyle = boss.hitFlash > 0.2 ? '#ECFEFF' : '#0E7490';
        ctx.beginPath();
        ctx.arc(sx, sy, 22 - seg * 4, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = boss.hitFlash > 0.2 ? '#ECFEFF' : '#155E75';
      ctx.strokeStyle = '#67E8F9';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(2, 0, 29, 21, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Luminous core
      ctx.fillStyle = '#A5F3FC';
      ctx.beginPath();
      ctx.arc(10, 0, 7 + Math.sin(boss.phase * 2) * 1.5, 0, TAU);
      ctx.fill();
    }

    // Mini stun stars ring or golden light-slow shimmer ring
    if (boss.stunTimer > 0) {
      ctx.rotate(-boss.angle);
      ctx.strokeStyle = '#F2B84B';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 10, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (this.bossSlowAlpha > 0.08) {
      ctx.rotate(-boss.angle);
      ctx.strokeStyle = `rgba(242, 184, 75, ${this.bossSlowAlpha * 0.58})`;
      ctx.lineWidth = 1.9;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 9 + Math.sin(boss.phase * 1.6) * 2, boss.phase * 0.25, boss.phase * 0.25 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  private renderLightingVeil(ctx: CanvasRenderingContext2D): void {
    const lctx = this.lightCtx;
    const lw = this.lightCanvas.width;
    const lh = this.lightCanvas.height;
    const sx = lw / this.width;
    const sy = lh / this.height;

    const cfg = DIFFICULTY_CFG[this.difficulty];
    const baseDark = this.state === 'PLAYING' ? clamp(0.45 + (this.night - 1) * 0.04 + cfg.darknessOffset, 0.36, 0.72) : 0.32;
    const dawnRelief = this.dawnTimer > 0 ? Math.sin((this.dawnTimer / 2.6) * Math.PI) * 0.3 : 0;

    // When Onde triggers seaClearTimer, hold clear normal blue sea then fade back to darkness
    let seaClearRelief = 0;
    if (this.seaClearTimer > 0) {
      const holdStart = this.seaClearDuration * 0.65; // First ~1.6s completely bright blue
      if (this.seaClearTimer >= holdStart) {
        seaClearRelief = 1;
      } else {
        const t = this.seaClearTimer / holdStart;
        seaClearRelief = t * t * (3 - 2 * t); // smoothstep fade back to black
      }
    }

    const alpha = clamp(
      (baseDark - this.globalFlash * 0.42 - this.lightningFlash * 0.56 - dawnRelief) * (1 - seaClearRelief),
      0,
      0.74,
    );

    if (alpha <= 0.005) {
      // Pure normal blue ocean — skip dark veil draw completely while fully clear
      if (dawnRelief > 0.01) {
        ctx.fillStyle = `rgba(242, 184, 75, ${dawnRelief * 0.28})`;
        ctx.fillRect(0, 0, this.width, this.height);
      }
      return;
    }

    lctx.save();
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = `rgba(4, 12, 22, ${alpha})`;
    lctx.fillRect(0, 0, lw, lh);

    lctx.globalCompositeOperation = 'destination-out';

    const cx = this.cx * sx;
    const cy = this.cy * sy;

    const islandPool = lctx.createRadialGradient(cx, cy, this.islandRadius * sx * 0.4, cx, cy, this.harborRadius * sx * 2.15);
    islandPool.addColorStop(0, 'rgba(0,0,0,1)');
    islandPool.addColorStop(0.55, 'rgba(0,0,0,0.68)');
    islandPool.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = islandPool;
    lctx.beginPath();
    lctx.arc(cx, cy, this.harborRadius * sx * 2.15, 0, TAU);
    lctx.fill();

    const reach = this.beamReach * Math.max(sx, sy);
    const beamCut = lctx.createRadialGradient(cx, cy, 4, cx, cy, reach);
    beamCut.addColorStop(0, 'rgba(0,0,0,1)');
    beamCut.addColorStop(0.76, 'rgba(0,0,0,0.84)');
    beamCut.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = beamCut;
    lctx.beginPath();
    lctx.moveTo(cx, cy);
    lctx.arc(cx, cy, reach, this.beamAngle - this.beamHalfAngle - 0.05, this.beamAngle + this.beamHalfAngle + 0.05);
    lctx.closePath();
    lctx.fill();

    for (const b of this.boats) {
      const bx = b.x * sx;
      const by = b.y * sy;
      const r = (b.lit > 0.2 ? 68 : 44) * sx;
      const bg = lctx.createRadialGradient(bx, by, 2, bx, by, r);
      bg.addColorStop(0, 'rgba(0,0,0,0.92)');
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = bg;
      lctx.beginPath();
      lctx.arc(bx, by, r, 0, TAU);
      lctx.fill();
    }

    for (const m of this.mines) {
      const mx = m.x * sx;
      const my = m.y * sy;
      const r = 36 * sx;
      const mg = lctx.createRadialGradient(mx, my, 2, mx, my, r);
      mg.addColorStop(0, 'rgba(0,0,0,0.72)');
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = mg;
      lctx.beginPath();
      lctx.arc(mx, my, r, 0, TAU);
      lctx.fill();
    }

    for (const br of this.brumes) {
      const bx = br.x * sx;
      const by = br.y * sy;
      const r = 40 * sx;
      const brg = lctx.createRadialGradient(bx, by, 2, bx, by, r);
      brg.addColorStop(0, 'rgba(0,0,0,0.82)');
      brg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = brg;
      lctx.beginPath();
      lctx.arc(bx, by, r, 0, TAU);
      lctx.fill();
    }

    for (const c of this.crates) {
      const rx = c.x * sx;
      const ry = c.y * sy;
      const r = 50 * sx;
      const cg = lctx.createRadialGradient(rx, ry, 2, rx, ry, r);
      cg.addColorStop(0, 'rgba(0,0,0,0.95)');
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = cg;
      lctx.beginPath();
      lctx.arc(rx, ry, r, 0, TAU);
      lctx.fill();
    }

    if (this.boss) {
      const bx = this.boss.x * sx;
      const by = this.boss.y * sy;
      const br = this.boss.radius * 2.5 * sx;
      const bg = lctx.createRadialGradient(bx, by, 4, bx, by, br);
      bg.addColorStop(0, 'rgba(0,0,0,0.88)');
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = bg;
      lctx.beginPath();
      lctx.arc(bx, by, br, 0, TAU);
      lctx.fill();
    }

    lctx.restore();
    ctx.drawImage(this.lightCanvas, 0, 0, this.width, this.height);

    if (dawnRelief > 0.01) {
      ctx.fillStyle = `rgba(242, 184, 75, ${dawnRelief * 0.28})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (this.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(226, 238, 248, ${this.lightningFlash * 0.1})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private renderIslandAndLighthouse(ctx: CanvasRenderingContext2D): void {
    // Chimney smoke drifting smoothly in world space
    for (const p of this.smokePuffs) {
      const alpha = (p.life / p.maxLife) * 0.28;
      ctx.fillStyle = `rgba(220, 230, 236, ${alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(this.cx, this.cy);

    // Pulsing organic foam ring hugging the rocky islet
    const foamScale = 1 + Math.sin(this.elapsed * 2.1) * 0.045;
    ctx.strokeStyle = 'rgba(217, 228, 234, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    this.islandPoints.forEach((p, idx) => {
      const px = Math.cos(p.a) * this.islandRadius * p.r * 1.17 * foamScale;
      const py = Math.sin(p.a) * this.islandRadius * p.r * 1.17 * foamScale;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    // Timber harbor jetty on east-southeast with warm string lights
    const harborAngle = Math.PI * 0.14;
    ctx.save();
    ctx.rotate(harborAngle);
    ctx.fillStyle = '#5B3E28';
    ctx.strokeStyle = '#A97F56';
    ctx.lineWidth = 1.2;
    ctx.fillRect(this.islandRadius * 0.62, -7.5, this.islandRadius * 0.72, 15);
    ctx.strokeRect(this.islandRadius * 0.62, -7.5, this.islandRadius * 0.72, 15);

    // Plank seams
    ctx.strokeStyle = 'rgba(30, 18, 10, 0.45)';
    ctx.lineWidth = 1;
    for (let p = 0; p < 5; p++) {
      const x = this.islandRadius * (0.72 + p * 0.13);
      ctx.beginPath();
      ctx.moveTo(x, -7.5);
      ctx.lineTo(x, 7.5);
      ctx.stroke();
    }

    // Twin harbor mooring bollards
    [-7, 7].forEach((by) => {
      const bx = this.islandRadius * 1.3;
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, 12);
      g.addColorStop(0, 'rgba(110, 231, 183, 0.9)');
      g.addColorStop(1, 'rgba(110, 231, 183, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, 12, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ECFDF5';
      ctx.beginPath();
      ctx.arc(bx, by, 2.4, 0, TAU);
      ctx.fill();
    });
    ctx.restore();

    // Rocky limestone islet base
    ctx.fillStyle = '#24313C';
    ctx.strokeStyle = '#4E6272';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    this.islandPoints.forEach((p, idx) => {
      const px = Math.cos(p.a) * this.islandRadius * p.r;
      const py = Math.sin(p.a) * this.islandRadius * p.r;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle grassy coastal moss cap
    ctx.fillStyle = 'rgba(92, 124, 110, 0.34)';
    ctx.beginPath();
    ctx.ellipse(-this.islandRadius * 0.18, -this.islandRadius * 0.18, this.islandRadius * 0.5, this.islandRadius * 0.38, -0.45, 0, TAU);
    ctx.fill();

    // Keeper's miniature slate-roofed cottage with warm glowing window
    ctx.save();
    ctx.translate(-this.islandRadius * 0.38, this.islandRadius * 0.24);
    ctx.rotate(-0.42);
    ctx.fillStyle = 'rgba(4, 10, 18, 0.42)';
    ctx.fillRect(-7, -4.5, 16, 11);
    ctx.fillStyle = '#3B4C5A';
    ctx.strokeStyle = '#8FA3B2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-8, -6, 16, 10, 1.5);
    ctx.fill();
    ctx.stroke();
    // Ridge line
    ctx.strokeStyle = '#E8E2D5';
    ctx.beginPath();
    ctx.moveTo(-7.5, -1);
    ctx.lineTo(7.5, -1);
    ctx.stroke();
    // Warm cottage window glow
    const wg = ctx.createRadialGradient(4, 4, 0, 4, 4, 7);
    wg.addColorStop(0, 'rgba(255, 224, 140, 0.95)');
    wg.addColorStop(1, 'rgba(242, 184, 75, 0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(4, 4, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(2.5, 2.5, 3, 2);
    ctx.restore();

    // Lighthouse tower shadow
    ctx.fillStyle = 'rgba(5, 12, 20, 0.52)';
    ctx.beginPath();
    ctx.arc(4, 6, this.islandRadius * 0.52, 0, TAU);
    ctx.fill();

    // Chalk stone base
    const towerR = this.islandRadius * 0.48;
    ctx.fillStyle = '#E8E2D5';
    ctx.beginPath();
    ctx.arc(0, 0, towerR, 0, TAU);
    ctx.fill();

    // Maritime red stripe ring
    ctx.fillStyle = CLASSIC_LIGHTHOUSE.stripeColor;
    ctx.beginPath();
    ctx.arc(0, 0, towerR * 0.78, 0, TAU);
    ctx.fill();

    // Upper chalk gallery deck
    ctx.fillStyle = '#E8E2D5';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, towerR * 0.62, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Fresnel lamp glow (turns vivid red when Laser is active)
    const glassGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, towerR * 0.96);
    if (this.focusing) {
      glassGlow.addColorStop(0, 'rgba(254, 226, 226, 1)');
      glassGlow.addColorStop(0.45, 'rgba(239, 68, 68, 0.88)');
      glassGlow.addColorStop(1, 'rgba(220, 38, 38, 0)');
    } else {
      glassGlow.addColorStop(0, `rgba(${CLASSIC_LIGHTHOUSE.beamCoreRgb}, 0.96)`);
      glassGlow.addColorStop(0.45, `rgba(${CLASSIC_LIGHTHOUSE.beamRgb}, 0.78)`);
      glassGlow.addColorStop(1, `rgba(${CLASSIC_LIGHTHOUSE.beamRgb}, 0)`);
    }
    ctx.fillStyle = glassGlow;
    ctx.beginPath();
    ctx.arc(0, 0, towerR * 0.96, 0, TAU);
    ctx.fill();

    // Revolving cap & dual lens flare
    ctx.save();
    ctx.rotate(this.beamAngle);
    ctx.fillStyle = this.focusing ? '#FEE2E2' : '#FFFBEB';
    ctx.beginPath();
    ctx.arc(towerR * 0.25, 0, this.focusing ? 5.2 : 4.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = CLASSIC_LIGHTHOUSE.stripeColor;
    ctx.strokeStyle = this.focusing ? '#FCA5A5' : CLASSIC_LIGHTHOUSE.shockwaveColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-1, 0, towerR * 0.34, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private renderSeagulls(ctx: CanvasRenderingContext2D): void {
    for (const g of this.seagulls) {
      const lit = this.isInBeam(g.x, g.y, 12).inBeam;
      const flap = Math.sin(g.wingPhase) * 4.2;

      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.scale(g.scale, g.scale);
      ctx.globalAlpha = lit ? Math.min(1, g.alpha + 0.38) : g.alpha;
      ctx.strokeStyle = lit ? '#FFF5D6' : '#CBD5E1';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, -8 + flap);
      ctx.quadraticCurveTo(0, -3, 2, 0);
      ctx.quadraticCurveTo(0, 3, -6, 8 - flap);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderRain(ctx: CanvasRenderingContext2D): void {
    const stormThreshold = this.difficulty === 'tempete' ? 2 : 3;
    if (this.night < stormThreshold || this.state !== 'PLAYING') return;
    const intensity = clamp(0.45 + (this.night - stormThreshold) * 0.16, 0.45, 0.95);
    const slant = Math.cos(this.windAngle) * 5 - 3.5;

    ctx.save();
    ctx.strokeStyle = `rgba(210, 228, 242, ${0.24 * intensity})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const r of this.rainDrops) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + slant, r.y + r.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderVignette(ctx: CanvasRenderingContext2D): void {
    const grad = ctx.createRadialGradient(
      this.cx,
      this.cy,
      Math.min(this.width, this.height) * 0.36,
      this.cx,
      this.cy,
      Math.hypot(this.width, this.height) * 0.56,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(3, 9, 16, 0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);
  }

  private renderFloatingTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of this.texts) {
      const alpha = clamp(t.life / (t.maxLife * 0.42), 0, 1);
      ctx.globalAlpha = alpha;
      const fontSize = Math.round((this.width < 640 ? 13 : 14) * t.scale);
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(5, 14, 24, 0.85)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  private getActiveHint(): string | null {
    if (this.state !== 'PLAYING') return null;
    if (this.boss) {
      return `${BOSS_META[this.boss.kind].name} actif : lancez le Laser rouge et l’Onde !`;
    }
    if (this.night > 2) return null;
    if (!this.hasLitBoat && this.boats.length > 0) {
      return 'Glissez sur la mer pour éclairer un navire';
    }
    if (!this.hasUsedFocus && this.oil >= 1 && (this.brumes.length > 0 || this.mines.length > 0)) {
      return 'Laser prêt : touchez Laser pour brûler brumes et mines';
    }
    if (!this.hasUsedHorn && this.hornCharge >= 1 && (this.brumes.length >= 2 || this.mines.length >= 1)) {
      return 'Onde prête : touchez Onde pour tout repousser';
    }
    return null;
  }

  private emitHud(force: boolean): void {
    if (!force && this.state === 'PAUSED') return;
    this.onHudUpdate({
      state: this.state,
      difficulty: this.difficulty,
      score: this.score,
      highScore: this.save.highScore,
      isNewRecord: this.isNewRecord,
      night: this.night,
      nightLabel: this.getNightLabel(this.night),
      nightProgress: this.nightProgress,
      nightTarget: this.nightTarget,
      lives: this.lives,
      maxLives: this.maxLives,
      combo: this.combo,
      maxCombo: this.maxCombo,
      comboTimer: this.combo > 0 ? clamp(this.comboTimer / COMBO_DURATION, 0, 1) : 0,
      oil: this.oil,
      oilLocked: this.oilLockTimer > 0,
      hornCharge: this.hornCharge,
      focusing: this.focusing,
      focusToggled: this.focusToggled,
      rescuedTotal: this.rescuedTotal,
      brumesCleared: this.brumesCleared,
      minesCleared: this.minesCleared,
      maelstromsCleared: this.maelstromsCleared,
      bossesDefeated: this.bossesDefeated,
      lostBoats: this.lostBoats,
      bestNight: this.save.bestNight,
      lifetimeRescued: this.save.totalRescued,
      leaderboard: this.save.leaderboard,
      playerName: this.save.playerName,
      boss: this.boss
        ? ({
            kind: this.boss.kind,
            name: BOSS_META[this.boss.kind].name,
            cycle: this.boss.cycle,
            hp: Math.ceil(this.boss.hp),
            maxHp: this.boss.maxHp,
            powerLabel: BOSS_META[this.boss.kind].powerLabel,
          } satisfies BossHud)
        : null,
      upgradeChoices: this.upgradeChoices,
      appliedUpgrades: { ...this.appliedUpgrades },
      dawnBanner: {
        active: this.dawnTimer > 0,
        night: this.night,
        bonus: this.dawnBonus,
      },
      muted: this.audio.isMuted(),
      touchDevice: this.touchDevice,
      windAngle: this.windAngle,
      activeHint: this.getActiveHint(),
      shards: this.save.shards,
      runShards: this.runShards,
      unlockedSkins: [...this.save.unlockedSkins],
      selectedSkin: this.save.selectedSkin,
      portBonuses: { ...this.save.portBonuses },
    });
  }
}
