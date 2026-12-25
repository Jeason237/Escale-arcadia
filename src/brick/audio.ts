class BrickAudio {
  public muted = false;
  private ctx: AudioContext | null = null;

  public unlock(): void {
    if (this.muted) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      // ignore audio errors
    }
  }

  private tone(freq: number, endFreq: number, dur: number, vol = 0.08, type: OscillatorType = 'triangle'): void {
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
    } catch {
      // ignore
    }
  }

  public playPaddle(): void {
    this.tone(240, 320, 0.06, 0.06, 'sine');
  }

  public playBrick(combo = 1): void {
    const base = 360 + Math.min(10, combo) * 35;
    this.tone(base, base * 1.32, 0.075, 0.07, 'triangle');
  }

  public playPowerup(): void {
    this.tone(520, 980, 0.16, 0.08, 'sine');
  }

  public playLaser(): void {
    this.tone(880, 260, 0.07, 0.04, 'sawtooth');
  }

  public playLoseLife(): void {
    this.tone(240, 90, 0.24, 0.09, 'sawtooth');
  }

  public playWaveClear(): void {
    this.tone(440, 660, 0.12, 0.08, 'triangle');
    window.setTimeout(() => this.tone(660, 990, 0.18, 0.08, 'triangle'), 90);
  }

  public playGameOver(): void {
    this.tone(280, 120, 0.3, 0.09, 'sawtooth');
  }
}

export const brickAudio = new BrickAudio();
