/**
 * Procedural Web Audio synthesizer for Blocs Cosmos.
 * Crisp crystalline snaps, rising combo chimes, and subtle game-over fade.
 */

class BlocksAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playPickup(): void {
    this.playTone(320, 460, 0.07, 'sine', 0.055);
  }

  public playPlace(): void {
    this.playTone(220, 140, 0.09, 'triangle', 0.09);
    this.playTone(540, 620, 0.06, 'sine', 0.04, 0.01);
  }

  public playInvalid(): void {
    this.playTone(170, 115, 0.1, 'sawtooth', 0.04);
  }

  public playClear(linesCount: number, combo: number): void {
    const base = 392 * Math.pow(1.06, Math.min(8, combo - 1));
    const notes = linesCount >= 3 ? [1, 1.25, 1.5, 2] : linesCount === 2 ? [1, 1.25, 1.5] : [1, 1.25];
    notes.forEach((mult, idx) => {
      this.playTone(base * mult, base * mult * 1.03, 0.24, 'triangle', 0.085, idx * 0.045);
    });
    if (linesCount >= 2) {
      this.playTone(base * 2, base * 2.5, 0.3, 'sine', 0.055, 0.14);
    }
  }

  public playPerfectClear(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((freq, idx) => {
      this.playTone(freq, freq, 0.4, 'sine', 0.08, idx * 0.065);
    });
  }

  public playRefill(): void {
    this.playTone(440, 587, 0.08, 'sine', 0.045);
    this.playTone(587, 740, 0.1, 'sine', 0.04, 0.055);
  }

  public playGameOver(): void {
    const notes = [330, 293.66, 246.94, 196];
    notes.forEach((freq, idx) => {
      this.playTone(freq, freq * 0.94, 0.26, 'triangle', 0.07, idx * 0.1);
    });
  }
}

export const blocksAudio = new BlocksAudio();
