export type Bus = 'effects' | 'engine' | 'music';
const BUSES: readonly Bus[] = ['effects', 'engine', 'music'];

/** One sound desk: three channels, a limiter at the end, and noise for everyone. */
export class Mixer {
  readonly noise: AudioBuffer;
  private readonly channels: Record<Bus, GainNode>;
  private readonly master: GainNode;
  private readonly cover: BiquadFilterNode;
  private readonly levels: Record<Bus, number> = { effects: 1, engine: 1, music: 1 };

  constructor(readonly ctx: BaseAudioContext) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.2;
    this.cover = ctx.createBiquadFilter();
    this.cover.type = 'lowpass';
    this.cover.frequency.value = 18000;
    this.master = ctx.createGain();
    this.master.connect(this.cover).connect(limiter).connect(ctx.destination);
    this.channels = Object.fromEntries(BUSES.map((b) => {
      const g = ctx.createGain();
      g.connect(this.master);
      return [b, g];
    })) as Record<Bus, GainNode>;
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  out(bus: Bus): GainNode {
    return this.channels[bus];
  }

  /** 0 to 10. Loudness follows the square, which is how it sounds even. */
  level(bus: Bus, volume: number): void {
    const v = (volume / 10) ** 2 * 1.3;
    if (this.levels[bus] === v) return;
    this.levels[bus] = v;
    this.channels[bus].gain.setTargetAtTime(v, this.now, 0.03);
  }

  mute(on: boolean): void {
    this.master.gain.setTargetAtTime(on ? 0 : 1, this.now, 0.02);
  }

  /** Behind a door: paused, or in slow motion. 0 is clear. */
  muffle(amount: number): void {
    this.cover.frequency.setTargetAtTime(18000 * (1 - amount) ** 3 + 420, this.now, 0.06);
  }

  loop(): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    return s;
  }
}
