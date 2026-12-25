/**
 * Procedural Web Audio synthesizer for Snake Nebula.
 * Luminous star pickup chime, comet arpeggio, level-up chord, and crisp crash sound.
 */

class SnakeAudio {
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
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playEat(combo: number): void {
    const base = 440 * Math.pow(1.06, Math.min(8, combo));
    this.playTone(base, base * 1.32, 0.11, 'sine', 0.075);
    this.playTone(base * 1.5, base * 1.85, 0.1, 'triangle', 0.038, 0.03);
  }

  public playComet(): void {
    const notes = [587.33, 783.99, 987.77, 1318.5];
    notes.forEach((f, idx) => {
      this.playTone(f, f * 1.04, 0.18, 'triangle', 0.068, idx * 0.04);
    });
  }

  public playLevelUp(): void {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      this.playTone(f, f, 0.22, 'sine', 0.065, idx * 0.055);
    });
  }

  public playCrash(): void {
    this.playTone(180, 62, 0.28, 'sawtooth', 0.065);
    this.playTone(130, 50, 0.34, 'triangle', 0.08, 0.03);
  }
}

export const snakeAudio = new SnakeAudio();
