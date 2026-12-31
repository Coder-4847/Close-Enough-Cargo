/** The landing thud: a falling sine for weight, plus filtered noise for the scuff. */
export class Thud {
  enabled = true;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Browsers only allow audio after a user gesture. */
  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } catch {
      this.ctx = null;
    }
  }

  play(power: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.15 + power * 0.55;
    out.connect(ctx.destination);

    const osc = ctx.createOscillator();
    const body = ctx.createGain();
    osc.frequency.setValueAtTime(95 - power * 20, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.16);
    body.gain.setValueAtTime(0.0001, t);
    body.gain.exponentialRampToValueAtTime(1, t + 0.006);
    body.gain.exponentialRampToValueAtTime(0.001, t + 0.24 + power * 0.18);
    osc.connect(body).connect(out);
    osc.start(t);
    osc.stop(t + 0.5);

    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate / 3, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const scuff = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const level = ctx.createGain();
    scuff.buffer = this.noise;
    filter.type = 'lowpass';
    filter.frequency.value = 320 + power * 500;
    level.gain.setValueAtTime(0.5, t);
    level.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    scuff.connect(filter).connect(level).connect(out);
    scuff.start(t);
    scuff.onended = () => out.disconnect();
  }
}
