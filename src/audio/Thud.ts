/** The landing thud: a falling sine for weight, plus filtered noise for the scuff. */
export class Thud {
  enabled = true;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Browsers only allow audio after a user gesture. */
  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      if (!this.noise) {
        this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate / 3, this.ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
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

  /** Filtered noise: a slap of water, or thunder a long way off. */
  private rush(type: BiquadFilterType, from: number, to: number, level: number, seconds: number, attack: number): void {
    const { ctx, noise } = this;
    if (!ctx || !noise || !this.enabled || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = type;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(t);
    source.stop(t + seconds + 0.05);
    source.onended = () => gain.disconnect();
  }

  splash(power: number): void {
    this.rush('bandpass', 1500 + power * 500, 420, 0.1 + power * 0.32, 0.35 + power * 0.55, 0.02);
  }

  thunder(): void {
    this.rush('lowpass', 210, 48, 0.75, 3.2, 0.09);
  }

  private tone(freqs: readonly number[], type: OscillatorType, level: number, seconds: number, attack = 0.005): void {
    const { ctx } = this;
    if (!ctx || !this.enabled || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(level, t + attack);
    out.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    out.connect(ctx.destination);
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(out);
      o.start(t);
      o.stop(t + seconds + 0.05);
      if (i === 0) o.onended = () => out.disconnect();
    });
  }

  /** One stroke of the crossing bell. */
  bell(high: boolean): void {
    this.tone(high ? [880, 2210] : [740, 1860], 'sine', 0.09, 0.4);
  }

  /** Geese, ahead, with opinions. */
  honk(): void {
    this.rush('bandpass', 720, 420, 0.16, 0.2, 0.02);
    this.tone([392, 415, 588], 'sawtooth', 0.075, 0.2, 0.02);
  }

  /** Something with an engine, on your heading. `near` is 0 to 1. */
  alarm(near: number): void {
    this.tone([1180 + near * 260, 1770 + near * 390], 'square', 0.045 + near * 0.03, 0.12);
  }

  /** The stall warner: a reed on the wing. */
  reed(): void {
    this.tone([523, 554], 'square', 0.04, 0.16, 0.01);
  }

  growl(): void {
    this.tone([62, 66, 93], 'sawtooth', 0.12, 1.1, 0.18);
    this.rush('lowpass', 320, 110, 0.22, 1, 0.15);
  }

  mew(): void {
    this.tone([690, 1040], 'triangle', 0.07, 0.32, 0.06);
  }

  /** A pan of it going off. */
  pops(): void {
    for (let i = 0; i < 16; i++) window.setTimeout(() => this.rush('bandpass', 900 + (i % 5) * 260, 400, 0.22, 0.07, 0.004), i * 62 + (i % 3) * 17);
  }

  bang(): void {
    this.rush('highpass', 1400, 500, 0.5, 0.14, 0.003);
  }

  clink(): void {
    this.tone([1480, 2230, 3010], 'sine', 0.07, 0.25);
  }

  /** The train would like a word. */
  horn(): void {
    this.tone([311, 370, 466], 'sawtooth', 0.07, 1.3, 0.06);
  }
}
