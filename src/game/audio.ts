type BossSoundKind = 'kraken' | 'requin' | 'leviathan' | 'pirate';

export class MaritimeAudio {
  private ctx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private seaGain: GainNode | null = null;
  private seaFoamGain: GainNode | null = null;
  private seaFilter: BiquadFilterNode | null = null;
  private seaFoamFilter: BiquadFilterNode | null = null;
  private seaSource: AudioBufferSourceNode | null = null;
  private seaLfo: OscillatorNode | null = null;
  private seaFoamLfo: OscillatorNode | null = null;
  private focusGain: GainNode | null = null;
  private focusOsc: OscillatorNode | null = null;

  private bossThemeKind: BossSoundKind | null = null;
  private bossLoopGain: GainNode | null = null;
  private bossDroneNodes: AudioScheduledSourceNode[] = [];
  private bossKickoffTimer: number | null = null;
  private bossStepTimer: number | null = null;
  private bossStep = 0;
  private bossThemePaused = false;

  private muted: boolean;
  private appSuspended = false;
  private unlocked = false;
  private seaStorminess = 0.14;

  private readonly targetMasterLevel = 0.72;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = muted || this.appSuspended ? 0 : this.targetMasterLevel;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    }
  }

  public setAppSuspended(suspended: boolean): void {
    this.appSuspended = suspended;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (suspended) {
      if (this.masterGain) {
        try {
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
          this.masterGain.gain.linearRampToValueAtTime(0, now + 0.03);
        } catch {
          // ignore
        }
      }
      if (this.bossLoopGain) {
        try {
          this.bossLoopGain.gain.setTargetAtTime(0, now, 0.03);
        } catch {
          // ignore
        }
      }
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {
          // ignore
        });
      }
    } else {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // ignore
        });
      }
      if (this.masterGain) {
        const target = this.muted ? 0 : this.targetMasterLevel;
        this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
      }
      this.setSeaIntensity(this.seaStorminess);
      if (this.bossLoopGain && !this.bossThemePaused) {
        this.bossLoopGain.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.08);
      }
    }
  }

  private ensureRunning(): void {
    if (this.appSuspended || this.muted) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // ignore restricted autoplay rejections
      });
    }
  }

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      this.appSuspended = false;
      this.ensureRunning();
      if (this.masterGain) {
        const target = this.muted ? 0 : this.targetMasterLevel;
        this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      // Clean mobile-speaker mastering chain (zero crackle, zero buzz, zero clipping):
      // mixBus -> highpass (85Hz cuts speaker-rattling sub-bass) -> lowpass (4.4kHz tames harsh fizz) -> gentle compressor -> masterGain -> destination
      const mixBus = this.ctx.createGain();
      mixBus.gain.value = 1.0;

      const highpass = this.ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 85;
      highpass.Q.value = 0.65;

      const lowpass = this.ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 4400;
      lowpass.Q.value = 0.65;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 24;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.012;
      compressor.release.value = 0.22;

      const masterGain = this.ctx.createGain();
      masterGain.gain.value = this.muted || this.appSuspended ? 0 : this.targetMasterLevel;

      mixBus.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(this.ctx.destination);

      this.mixBus = mixBus;
      this.highpass = highpass;
      this.lowpass = lowpass;
      this.compressor = compressor;
      this.masterGain = masterGain;

      this.setupOceanAmbient();
      this.setupFocusHum();
      this.unlocked = true;
      this.ensureRunning();
    } catch {
      // AudioContext unavailable in restricted environments
    }
  }

  private setupOceanAmbient(): void {
    if (!this.ctx || !this.mixBus) return;

    // Seamless crossfaded pink-surf noise loop: rich mid-low body + coastal foam hiss audible on phone speakers
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 6;
    const fadeLen = Math.floor(sampleRate * 0.4);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    const temp = new Float32Array(length + fadeLen);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < temp.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
      b6 = white * 0.115926;
      temp[i] = Math.max(-0.95, Math.min(0.95, pink));
    }

    for (let i = 0; i < length; i++) {
      data[i] = temp[i];
    }
    // Equal-power crossfade tail into head for a perfectly seamless loop
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      const wHead = Math.sin(t * Math.PI * 0.5);
      const wTail = Math.cos(t * Math.PI * 0.5);
      data[i] = temp[i] * wHead + temp[length + i] * wTail;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    // Layer 1: Deep rolling wave swell
    const swellFilter = this.ctx.createBiquadFilter();
    swellFilter.type = 'lowpass';
    swellFilter.frequency.value = 420;
    swellFilter.Q.value = 0.7;

    const swellGain = this.ctx.createGain();
    swellGain.gain.value = 0.24;

    const swellLfo = this.ctx.createOscillator();
    const swellLfoGain = this.ctx.createGain();
    swellLfo.frequency.value = 0.14;
    swellLfoGain.gain.value = 210;
    swellLfo.connect(swellLfoGain);
    swellLfoGain.connect(swellFilter.frequency);
    swellLfo.start();

    source.connect(swellFilter);
    swellFilter.connect(swellGain);
    swellGain.connect(this.mixBus);

    // Layer 2: Coastal surf & breaking foam crest (clearly audible on mobile speakers)
    const foamFilter = this.ctx.createBiquadFilter();
    foamFilter.type = 'bandpass';
    foamFilter.frequency.value = 920;
    foamFilter.Q.value = 0.72;

    const foamGain = this.ctx.createGain();
    foamGain.gain.value = 0.085;

    const foamLfo = this.ctx.createOscillator();
    const foamLfoGain = this.ctx.createGain();
    foamLfo.frequency.value = 0.14;
    foamLfoGain.gain.value = 0.048;
    foamLfo.connect(foamLfoGain);
    foamLfoGain.connect(foamGain.gain);
    foamLfo.start();

    source.connect(foamFilter);
    foamFilter.connect(foamGain);
    foamGain.connect(this.mixBus);

    source.start();

    this.seaSource = source;
    this.seaFilter = swellFilter;
    this.seaGain = swellGain;
    this.seaLfo = swellLfo;
    this.seaFoamFilter = foamFilter;
    this.seaFoamGain = foamGain;
    this.seaFoamLfo = foamLfo;
    this.setSeaIntensity(this.seaStorminess);
  }

  private setupFocusHum(): void {
    if (!this.ctx || !this.mixBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 250;
    gain.gain.value = 0;

    osc.connect(gain);
    gain.connect(this.mixBus);
    osc.start();

    this.focusOsc = osc;
    this.focusGain = gain;
  }

  public setFocusIntensity(active: boolean, burning: boolean): void {
    if (!this.ctx || !this.focusGain || !this.focusOsc) return;
    const now = this.ctx.currentTime;
    const targetGain = active ? (burning ? 0.055 : 0.028) : 0;
    const targetFreq = burning ? 349.23 : 246.94;
    this.focusGain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.focusOsc.frequency.setTargetAtTime(targetFreq, now, 0.09);
  }

  public setSeaIntensity(storminess: number): void {
    const clamped = Math.max(0, Math.min(1, storminess));
    this.seaStorminess = clamped;
    if (!this.ctx || !this.seaGain || !this.seaFilter) return;
    const now = this.ctx.currentTime;
    this.seaGain.gain.setTargetAtTime(0.22 + clamped * 0.16, now, 0.45);
    this.seaFilter.frequency.setTargetAtTime(360 + clamped * 290, now, 0.45);
    if (this.seaFoamGain && this.seaFoamFilter) {
      this.seaFoamGain.gain.setTargetAtTime(0.085 + clamped * 0.09, now, 0.45);
      this.seaFoamFilter.frequency.setTargetAtTime(860 + clamped * 320, now, 0.45);
    }
  }

  private createSoftNoiseBuffer(durationSec: number, attackMs = 6, decayFactor = 0.28): AudioBuffer | null {
    if (!this.ctx) return null;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.max(128, Math.floor(sampleRate * durationSec));
    const attackSamples = Math.max(8, Math.floor((sampleRate * attackMs) / 1000));
    const tailFade = Math.max(16, Math.floor(sampleRate * 0.015));
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);

    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.15 * white) / 1.15;
      const att = i < attackSamples ? i / attackSamples : 1;
      const rel = i > len - tailFade ? (len - i) / tailFade : 1;
      const env = Math.exp(-i / (len * decayFactor)) * att * rel;
      data[i] = last * env * 1.9;
    }
    return buf;
  }

  public playBoatRescue(combo: number, isGalleon = false): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    this.ensureRunning();
    const now = this.ctx.currentTime;
    const scale = [392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 783.99, 880.0];
    const baseFreq = scale[Math.min(Math.max(0, combo - 1), scale.length - 1)] * (isGalleon ? 0.85 : 1);

    const harmonics = isGalleon ? [1, 1.25, 1.5, 2] : [1, 1.5];
    harmonics.forEach((mult, idx) => {
      if (!this.ctx || !this.mixBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      const dur = isGalleon ? 0.82 : 0.58;
      osc.frequency.setValueAtTime(baseFreq * mult, t);

      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.08, t + 0.02);
      gain.gain.linearRampToValueAtTime(0, t + dur);

      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    });

    const knock = this.ctx.createOscillator();
    const kGain = this.ctx.createGain();
    knock.type = 'sine';
    knock.frequency.setValueAtTime(160, now);
    knock.frequency.exponentialRampToValueAtTime(92, now + 0.09);
    kGain.gain.setValueAtTime(0, now);
    kGain.gain.linearRampToValueAtTime(0.075, now + 0.015);
    kGain.gain.linearRampToValueAtTime(0, now + 0.11);
    knock.connect(kGain);
    kGain.connect(this.mixBus);
    knock.start(now);
    knock.stop(now + 0.14);
  }

  public playFoghorn(): void {
    // Pure, silky resonant maritime horn — zero crackle, zero buzz on phone speakers
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    this.ensureRunning();
    const now = this.ctx.currentTime;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.55;
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(640, now + 0.25);
    filter.frequency.linearRampToValueAtTime(340, now + 1.25);

    const hornGain = this.ctx.createGain();
    hornGain.gain.setValueAtTime(0, now);
    hornGain.gain.linearRampToValueAtTime(0.24, now + 0.11);
    hornGain.gain.setValueAtTime(0.2, now + 0.42);
    hornGain.gain.linearRampToValueAtTime(0, now + 1.28);

    filter.connect(hornGain);
    hornGain.connect(this.mixBus);

    const voices: Array<{ freq: number; type: OscillatorType; level: number }> = [
      { freq: 196.0, type: 'sine', level: 0.48 },
      { freq: 293.66, type: 'triangle', level: 0.28 },
      { freq: 392.0, type: 'sine', level: 0.2 },
    ];

    voices.forEach(({ freq, type, level }) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const vg = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 1.24);
      vg.gain.value = level;
      osc.connect(vg);
      vg.connect(filter);
      osc.start(now);
      osc.stop(now + 1.34);
    });
  }

  public playThunder(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    this.ensureRunning();
    const now = this.ctx.currentTime;
    const buf = this.createSoftNoiseBuffer(1.3, 90, 0.45);
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    const g = this.ctx.createGain();
    g.gain.value = 0.22;

    src.connect(filter);
    filter.connect(g);
    g.connect(this.mixBus);
    src.start(now + 0.08);
  }

  public playBrumeDissolve(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.22);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.025);
    gain.gain.linearRampToValueAtTime(0, now + 0.28);
    osc.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playMaelstromCalm(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    const now = this.ctx.currentTime;
    [329.63, 440, 587.33].forEach((f, idx) => {
      if (!this.ctx || !this.mixBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, t + 0.36);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.095, t + 0.04);
      gain.gain.linearRampToValueAtTime(0, t + 0.42);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t);
      osc.stop(t + 0.46);
    });
  }

  public playMineBoom(safe: boolean): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(safe ? 170 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.32);

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(safe ? 0.2 : 0.24, now + 0.02);
    gain.gain.linearRampToValueAtTime(0, now + 0.36);

    osc.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 0.4);

    const buf = this.createSoftNoiseBuffer(0.28, 12, 0.26);
    if (!buf) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = safe ? 520 : 380;
    filter.Q.value = 0.7;

    const ng = this.ctx.createGain();
    ng.gain.value = safe ? 0.14 : 0.18;

    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.mixBus);
    noise.start(now);
  }

  public playBoatLost(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(250, now);
    osc.frequency.exponentialRampToValueAtTime(118, now + 0.44);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.025);
    gain.gain.linearRampToValueAtTime(0, now + 0.48);
    osc.connect(gain);
    gain.connect(this.mixBus);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  public playCratePickup(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx || !this.mixBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.018);
      gain.gain.linearRampToValueAtTime(0, t + 0.4);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  public playDawnChord(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    const now = this.ctx.currentTime;
    [293.66, 369.99, 440.0, 587.33].forEach((freq, i) => {
      if (!this.ctx || !this.mixBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.14);
      gain.gain.linearRampToValueAtTime(0, t + 1.42);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t);
      osc.stop(t + 1.48);
    });
  }

  public playUpgradeSelect(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    this.ensureRunning();
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25].forEach((freq, i) => {
      if (!this.ctx || !this.mixBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.linearRampToValueAtTime(0, t + 0.45);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t);
      osc.stop(t + 0.49);
    });
  }

  public playComboMilestone(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    const now = this.ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      if (!this.ctx || !this.mixBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.018);
      gain.gain.linearRampToValueAtTime(0, t + 0.44);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playBossSpawn(kind: BossSoundKind = 'kraken'): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    this.ensureRunning();
    const now = this.ctx.currentTime;
    const out = this.mixBus;

    if (kind === 'requin') {
      const hits: Array<[number, number]> = [
        [0, 164.81],
        [0.29, 174.61],
        [0.68, 164.81],
        [0.97, 174.61],
      ];
      hits.forEach(([offset, freq]) => {
        if (!this.ctx) return;
        const t = now + offset;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.24, t + 0.025);
        g.gain.linearRampToValueAtTime(0, t + 0.25);
        g.connect(out);

        [1, 2].forEach((mult, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq * mult, t);
          osc.frequency.exponentialRampToValueAtTime(freq * mult * 0.96, t + 0.24);
          osc.connect(g);
          osc.start(t);
          osc.stop(t + 0.28);
        });
      });
      return;
    }

    if (kind === 'leviathan') {
      [329.63, 493.88, 659.25].forEach((f, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * 1.12, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.65, now + 1.25);
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.18 : 0.095, now + 0.18);
        g.gain.linearRampToValueAtTime(0, now + 1.32);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 1.36);
      });
      return;
    }

    if (kind === 'pirate') {
      const boom = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(190, now);
      boom.frequency.exponentialRampToValueAtTime(72, now + 0.34);
      bg.gain.setValueAtTime(0, now);
      bg.gain.linearRampToValueAtTime(0.28, now + 0.02);
      bg.gain.linearRampToValueAtTime(0, now + 0.38);
      boom.connect(bg);
      bg.connect(out);
      boom.start(now);
      boom.stop(now + 0.42);

      const buf = this.createSoftNoiseBuffer(0.28, 10, 0.24);
      if (buf) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = buf;
        const nf = this.ctx.createBiquadFilter();
        nf.type = 'bandpass';
        nf.frequency.value = 580;
        nf.Q.value = 0.7;
        const ng = this.ctx.createGain();
        ng.gain.value = 0.2;
        noise.connect(nf);
        nf.connect(ng);
        ng.connect(out);
        noise.start(now);
      }

      [0.34, 0.78].forEach((delay) => {
        if (!this.ctx) return;
        const bt = now + delay;
        [587.33, 880].forEach((freq, idx) => {
          if (!this.ctx) return;
          const bell = this.ctx.createOscillator();
          const bGain = this.ctx.createGain();
          bell.type = 'sine';
          bell.frequency.setValueAtTime(freq, bt);
          bGain.gain.setValueAtTime(0, bt);
          bGain.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.075, bt + 0.012);
          bGain.gain.linearRampToValueAtTime(0, bt + 0.6);
          bell.connect(bGain);
          bGain.connect(out);
          bell.start(bt);
          bell.stop(bt + 0.64);
        });
      });
      return;
    }

    // Default: Le Kraken — smooth warm abyssal chord blast (zero raw sawtooth buzz)
    const freqs = [146.83, 174.61, 207.65, 293.66];
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.6;
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.linearRampToValueAtTime(860, now + 0.25);
    filter.frequency.linearRampToValueAtTime(300, now + 1.2);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.14);
    g.gain.linearRampToValueAtTime(0, now + 1.26);
    filter.connect(g);
    g.connect(out);

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 1.03, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.9, now + 1.22);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 1.3);
    });
  }

  public startBossTheme(kind: BossSoundKind): void {
    this.stopBossTheme(true);
    if (!this.ctx || !this.mixBus) return;
    this.ensureRunning();

    this.bossThemeKind = kind;
    this.bossStep = 0;
    this.bossThemePaused = false;

    const now = this.ctx.currentTime;
    const loopGain = this.ctx.createGain();
    loopGain.gain.setValueAtTime(0, now);
    loopGain.gain.linearRampToValueAtTime(1.0, now + 0.3);
    loopGain.connect(this.mixBus);
    this.bossLoopGain = loopGain;

    // Gentle pure sine/triangle drone beds (no buzzing sawtooth/square waves)
    if (kind === 'kraken') {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 460;
      filter.Q.value = 0.7;
      const bedGain = this.ctx.createGain();
      bedGain.gain.value = 0.075;
      filter.connect(bedGain);
      bedGain.connect(loopGain);

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.4;
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start(now);
      this.bossDroneNodes.push(lfo);

      [146.83, 174.61, 207.65].forEach((freq) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(filter);
        osc.start(now);
        this.bossDroneNodes.push(osc);
      });
    } else if (kind === 'leviathan') {
      const bedGain = this.ctx.createGain();
      bedGain.gain.value = 0.065;
      bedGain.connect(loopGain);

      [246.94, 369.99].forEach((freq) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(bedGain);
        osc.start(now);
        this.bossDroneNodes.push(osc);
      });
    } else if (kind === 'pirate') {
      const bedGain = this.ctx.createGain();
      bedGain.gain.value = 0.05;
      bedGain.connect(loopGain);

      [146.83, 220.0].forEach((freq) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(bedGain);
        osc.start(now);
        this.bossDroneNodes.push(osc);
      });
    }

    this.playBossSpawn(kind);

    const stepMs =
      kind === 'requin' ? 320 : kind === 'pirate' ? 360 : kind === 'kraken' ? 680 : 1050;
    const startDelayMs =
      kind === 'requin' ? 1150 : kind === 'pirate' ? 1050 : kind === 'kraken' ? 1150 : 1200;

    const triggerTick = () => {
      if (!this.ctx || !this.bossLoopGain || this.bossThemeKind !== kind) return;
      if (this.muted || this.bossThemePaused || this.appSuspended) return;
      this.ensureRunning();
      this.playBossLoopStep(kind, this.bossStep++);
    };

    this.bossKickoffTimer = window.setTimeout(() => {
      if (this.bossThemeKind !== kind) return;
      triggerTick();
      this.bossStepTimer = window.setInterval(triggerTick, stepMs);
    }, startDelayMs);
  }

  private playBossLoopStep(kind: BossSoundKind, step: number): void {
    if (!this.ctx || !this.bossLoopGain) return;
    const now = this.ctx.currentTime;
    const out = this.bossLoopGain;

    if (kind === 'requin') {
      const pattern = [164.81, 174.61, 0, 164.81, 174.61, 0, 196.0, 207.65, 0, 164.81, 174.61, 0];
      const freq = pattern[step % pattern.length];
      if (!freq) return;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.022);
      g.gain.linearRampToValueAtTime(0, now + 0.25);
      g.connect(out);

      [1, 2].forEach((mult, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq * mult, now);
        osc.frequency.exponentialRampToValueAtTime(freq * mult * 0.96, now + 0.24);
        osc.connect(g);
        osc.start(now);
        osc.stop(now + 0.28);
      });
      return;
    }

    if (kind === 'kraken') {
      const phase = step % 4;
      const thump = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(phase === 0 ? 155 : 128, now);
      thump.frequency.exponentialRampToValueAtTime(72, now + 0.32);
      tg.gain.setValueAtTime(0, now);
      tg.gain.linearRampToValueAtTime(phase === 0 ? 0.24 : 0.17, now + 0.025);
      tg.gain.linearRampToValueAtTime(0, now + 0.36);
      thump.connect(tg);
      tg.connect(out);
      thump.start(now);
      thump.stop(now + 0.4);

      const tolls = [293.66, 207.65, 261.63, 174.61];
      const tollFreq = tolls[phase];
      const organ = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      organ.type = 'triangle';
      organ.frequency.setValueAtTime(tollFreq, now);
      organ.frequency.exponentialRampToValueAtTime(tollFreq * 0.94, now + 0.5);
      og.gain.setValueAtTime(0, now);
      og.gain.linearRampToValueAtTime(0.13, now + 0.05);
      og.gain.linearRampToValueAtTime(0, now + 0.54);
      organ.connect(og);
      og.connect(out);
      organ.start(now);
      organ.stop(now + 0.58);

      if (phase === 2) {
        const bubble = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bubble.type = 'sine';
        bubble.frequency.setValueAtTime(340, now + 0.18);
        bubble.frequency.exponentialRampToValueAtTime(620, now + 0.3);
        bubble.frequency.exponentialRampToValueAtTime(300, now + 0.44);
        bg.gain.setValueAtTime(0, now + 0.18);
        bg.gain.linearRampToValueAtTime(0.1, now + 0.23);
        bg.gain.linearRampToValueAtTime(0, now + 0.46);
        bubble.connect(bg);
        bg.connect(out);
        bubble.start(now + 0.18);
        bubble.stop(now + 0.5);
      }
      return;
    }

    if (kind === 'leviathan') {
      const calls: Array<[number, number]> = [
        [392.0, 0.68],
        [493.88, 0.64],
        [329.63, 0.72],
        [587.33, 0.58],
      ];
      const [freq, ratio] = calls[step % calls.length];
      [1, 1.5].forEach((mult, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * mult, now);
        osc.frequency.exponentialRampToValueAtTime(freq * ratio * mult, now + 0.88);
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.17 : 0.08, now + 0.16);
        g.gain.linearRampToValueAtTime(0, now + 0.92);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.96);
      });
      return;
    }

    // Pirate: warm marching tom + smooth triangle sea-shanty melody (zero harsh square buzz!) + brass bell
    const drumStep = step % 4;
    if (drumStep === 0 || drumStep === 2) {
      const tom = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      tom.type = 'sine';
      tom.frequency.setValueAtTime(drumStep === 0 ? 185 : 155, now);
      tom.frequency.exponentialRampToValueAtTime(84, now + 0.15);
      tg.gain.setValueAtTime(0, now);
      tg.gain.linearRampToValueAtTime(drumStep === 0 ? 0.22 : 0.16, now + 0.015);
      tg.gain.linearRampToValueAtTime(0, now + 0.19);
      tom.connect(tg);
      tg.connect(out);
      tom.start(now);
      tom.stop(now + 0.22);
    } else {
      const buf = this.createSoftNoiseBuffer(0.08, 6, 0.3);
      if (buf) {
        const snare = this.ctx.createBufferSource();
        snare.buffer = buf;
        const sf = this.ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.value = 1100;
        sf.Q.value = 0.8;
        const sg = this.ctx.createGain();
        sg.gain.value = 0.1;
        snare.connect(sf);
        sf.connect(sg);
        sg.connect(out);
        snare.start(now);
      }
    }

    const shanty = [
      293.66, 293.66, 349.23, 392.0,
      440.0, 440.0, 392.0, 349.23,
      329.63, 261.63, 293.66, 220.0,
    ];
    const note = shanty[step % shanty.length];
    const mel = this.ctx.createOscillator();
    const mg = this.ctx.createGain();
    mel.type = 'triangle';
    mel.frequency.setValueAtTime(note, now);
    mg.gain.setValueAtTime(0, now);
    mg.gain.linearRampToValueAtTime(0.15, now + 0.022);
    mg.gain.linearRampToValueAtTime(0, now + 0.3);
    mel.connect(mg);
    mg.connect(out);
    mel.start(now);
    mel.stop(now + 0.34);

    if (step % 8 === 0) {
      [587.33, 880].forEach((freq, idx) => {
        if (!this.ctx) return;
        const bell = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bell.type = 'sine';
        bell.frequency.setValueAtTime(freq, now);
        bg.gain.setValueAtTime(0, now);
        bg.gain.linearRampToValueAtTime(idx === 0 ? 0.12 : 0.055, now + 0.012);
        bg.gain.linearRampToValueAtTime(0, now + 0.52);
        bell.connect(bg);
        bg.connect(out);
        bell.start(now);
        bell.stop(now + 0.56);
      });
    }
  }

  public setBossThemePaused(paused: boolean): void {
    this.bossThemePaused = paused;
    if (this.ctx && this.bossLoopGain) {
      const target = paused || this.appSuspended ? 0 : 1.0;
      this.bossLoopGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    }
  }

  public stopBossTheme(immediate = false): void {
    if (this.bossKickoffTimer !== null) {
      window.clearTimeout(this.bossKickoffTimer);
      this.bossKickoffTimer = null;
    }
    if (this.bossStepTimer !== null) {
      window.clearInterval(this.bossStepTimer);
      this.bossStepTimer = null;
    }
    const oldGain = this.bossLoopGain;
    const oldNodes = this.bossDroneNodes;
    this.bossLoopGain = null;
    this.bossDroneNodes = [];
    this.bossThemeKind = null;
    this.bossThemePaused = false;

    if (!oldGain && oldNodes.length === 0) return;

    const fadeSec = immediate ? 0.03 : 0.42;
    if (this.ctx && oldGain) {
      try {
        const now = this.ctx.currentTime;
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(Math.max(0, oldGain.gain.value), now);
        oldGain.gain.linearRampToValueAtTime(0, now + fadeSec);
      } catch {
        // ignore
      }
    }

    const stopAt = this.ctx ? this.ctx.currentTime + fadeSec + 0.05 : 0;
    oldNodes.forEach((node) => {
      try {
        if (this.ctx) {
          node.stop(stopAt);
        } else {
          node.stop();
        }
      } catch {
        // already stopped
      }
    });
    if (oldGain) {
      window.setTimeout(() => {
        try {
          oldGain.disconnect();
        } catch {
          // ignore
        }
      }, Math.round((fadeSec + 0.15) * 1000));
    }
  }

  public playBossDefeat(): void {
    if (!this.ctx || !this.mixBus || this.muted || this.appSuspended) return;
    this.ensureRunning();
    const now = this.ctx.currentTime;
    [293.66, 369.99, 440, 587.33, 739.99].forEach((freq, i) => {
      if (!this.ctx || !this.mixBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.03);
      gain.gain.linearRampToValueAtTime(0, t + 1.25);
      osc.connect(gain);
      gain.connect(this.mixBus);
      osc.start(t);
      osc.stop(t + 1.3);
    });
  }

  public dispose(): void {
    this.stopBossTheme(true);
    try {
      this.seaSource?.stop();
      this.seaLfo?.stop();
      this.seaFoamLfo?.stop();
      this.focusOsc?.stop();
      this.highpass?.disconnect();
      this.lowpass?.disconnect();
      this.compressor?.disconnect();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.mixBus = null;
    this.highpass = null;
    this.lowpass = null;
    this.compressor = null;
    this.masterGain = null;
    this.seaGain = null;
    this.seaFoamGain = null;
    this.seaFilter = null;
    this.seaFoamFilter = null;
    this.seaSource = null;
    this.seaLfo = null;
    this.seaFoamLfo = null;
    this.unlocked = false;
  }
}
