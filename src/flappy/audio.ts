class FlappyAudio {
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
      // ignore
    }
  }

  private tone(freq: number, endFreq: number, dur: number, vol = 0.08, type: OscillatorType = 'sine'): void {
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

  public playFlap(): void {
    this.tone(320, 520, 0.08, 0.055, 'sine');
  }

  public playGate(): void {
    this.tone(540, 760, 0.1, 0.065, 'triangle');
  }

  public playStar(): void {
    this.tone(720, 1180, 0.14, 0.08, 'sine');
  }

  public playCrash(): void {
    this.tone(220, 75, 0.28, 0.1, 'sawtooth');
  }
}

export const flappyAudio = new FlappyAudio();
