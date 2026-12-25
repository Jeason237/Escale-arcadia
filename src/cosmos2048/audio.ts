/**
 * Procedural Web Audio synthesizer for 2048 Cosmos.
 * Soft orbital slide, tier-scaled harmonic merge chimes, 2048 fanfare, and gentle fade.
 */

class Cosmos2048Audio {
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

  public playSlide(): void {
    this.playTone(190, 270, 0.06, 'sine', 0.032);
  }

  public playMerge(highestMergedValue: number, mergeCount: number): void {
    const tier = Math.max(1, Math.min(12, Math.log2(Math.max(2, highestMergedValue))));
    const base = 261.63 * Math.pow(1.075, tier);
    this.playTone(base, base * 1.03, 0.16, 'triangle', 0.075);
    if (mergeCount >= 2) {
      this.playTone(base * 1.25, base * 1.3, 0.18, 'sine', 0.055, 0.045);
    }
    if (highestMergedValue >= 256) {
      this.playTone(base * 1.5, base * 1.52, 0.24, 'sine', 0.05, 0.08);
    }
  }

  public playUndo(): void {
    this.playTone(420, 280, 0.09, 'sine', 0.045);
  }

  public playWin2048(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((freq, idx) => {
      this.playTone(freq, freq, 0.45, 'triangle', 0.085, idx * 0.07);
    });
  }

  public playGameOver(): void {
    const notes = [330, 277.18, 220, 174.61];
    notes.forEach((freq, idx) => {
      this.playTone(freq, freq * 0.94, 0.26, 'triangle', 0.07, idx * 0.1);
    });
  }
}

export const cosmos2048Audio = new Cosmos2048Audio();
