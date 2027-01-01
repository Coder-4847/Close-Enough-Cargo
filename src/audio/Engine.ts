import type { VehicleId } from '../config/vehicles';
import type { Mixer } from './Mixer';

interface Motor {
  /** Firing strokes a second, ticking over and flat out. */
  readonly idle: number;
  readonly max: number;
  /** Speeds in m/s at which it changes up. One entry means no gearbox. */
  readonly gears: readonly number[];
  readonly level: number;
  /** How much of the sound is the rough half-speed note. */
  readonly rough: number;
  /** Where the exhaust stops the treble, closed and open. */
  readonly tone: readonly [number, number];
}

const MOTORS: Record<VehicleId, Motor> = {
  pickup: { idle: 34, max: 138, gears: [6, 11, 17, 28], level: 0.136, rough: 0.5, tone: [260, 1500] },
  offroad: { idle: 30, max: 120, gears: [5, 10, 16, 26], level: 0.15, rough: 0.6, tone: [230, 1300] },
  flatbed: { idle: 27, max: 92, gears: [4, 7, 11, 16, 25], level: 0.163, rough: 0.7, tone: [200, 1050] },
  artic: { idle: 23, max: 78, gears: [3, 5, 8, 12, 17, 25], level: 0.184, rough: 0.8, tone: [170, 900] },
  coaster: { idle: 13, max: 34, gears: [99], level: 0.177, rough: 0.35, tone: [240, 900] },
  barge: { idle: 9, max: 23, gears: [99], level: 0.204, rough: 0.5, tone: [190, 700] },
  prop: { idle: 26, max: 86, gears: [99], level: 0.163, rough: 0.6, tone: [300, 1700] },
  heavy: { idle: 21, max: 70, gears: [99], level: 0.19, rough: 0.8, tone: [240, 1400] },
};

export type Ground = 'tarmac' | 'gravel' | 'snow' | 'mud' | 'none';
const TYRES: Record<Ground, readonly [pitch: number, q: number, level: number]> = {
  tarmac: [620, 0.5, 0.12], gravel: [1500, 0.7, 0.3], snow: [420, 0.8, 0.24], mud: [240, 1.1, 0.4], none: [500, 0.5, 0],
};

/** What the loops need to know about this moment. */
export interface Running {
  readonly vehicle: VehicleId;
  readonly on: boolean;
  /** 0 to 1. */
  readonly throttle: number;
  /** Share of a full load, 0 to 1 and a bit. */
  readonly load: number;
  readonly speed: number;
  /** How fast the driven wheels spin, as road speed. */
  readonly wheels: number;
  readonly ground: Ground;
  /** Wheels sliding, m/s. */
  readonly skid: number;
  /** 0 is a still day at road level, 1 a gale. */
  readonly wind: number;
  /** 0 is dry land, 1 is a big sea. */
  readonly water: number;
  /** Crane movement, m/s. */
  readonly crane: number;
  /** Below 1 in slow motion. */
  readonly pace: number;
}

/** Revs from 0 to 1 and the gear in use. Exported so the gearbox can be tested. */
export function revs(motor: readonly number[], speed: number, throttle: number, gear: number): { revs: number; gear: number } {
  const v = Math.abs(speed);
  if (motor.length === 1) return { revs: 0.12 + throttle * 0.88, gear: 0 };
  let g = Math.min(gear, motor.length - 1);
  while (g < motor.length - 1 && v > (motor[g] as number)) g++;
  // Changing down waits a little, or it would hunt between two gears.
  while (g > 0 && v < (motor[g - 1] as number) * 0.72) g--;
  const turning = v / (motor[g] as number);
  return { revs: Math.min(Math.max(turning * 0.92, throttle * 0.28), 1), gear: g };
}

/** Everything that hums, hisses or rumbles for as long as it lasts. */
export class Engine {
  private readonly oscs: readonly OscillatorNode[];
  private readonly mix: readonly GainNode[];
  private readonly motor: GainNode;
  private readonly exhaust: BiquadFilterNode;
  private readonly intake: GainNode;
  private readonly tyre: GainNode;
  private readonly tread: BiquadFilterNode;
  private readonly squeal: GainNode;
  private readonly cry: BiquadFilterNode;
  private readonly wind: GainNode;
  private readonly howl: BiquadFilterNode;
  private readonly sea: GainNode;
  private readonly hoist: GainNode;
  private readonly winch: OscillatorNode;
  private gear = 0;
  private turning = 0;

  constructor(private readonly desk: Mixer) {
    const { ctx } = desk;
    const engine = desk.out('engine');
    const effects = desk.out('effects');
    this.exhaust = ctx.createBiquadFilter();
    this.exhaust.type = 'lowpass';
    this.exhaust.Q.value = 0.9;
    this.motor = ctx.createGain();
    this.motor.gain.value = 0;
    this.exhaust.connect(this.motor).connect(engine);
    const voices: [OscillatorType, number, number][] = [['sawtooth', 1, 0.6], ['square', 0.5, 0.3], ['triangle', 2.01, 0.35]];
    this.mix = voices.map(([, , g]) => {
      const gain = ctx.createGain();
      gain.gain.value = g;
      gain.connect(this.exhaust);
      return gain;
    });
    this.oscs = voices.map(([type], i) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 30;
      o.connect(this.mix[i] as GainNode);
      o.start();
      return o;
    });
    // Breath through the carburettor, heard under load.
    const air = ctx.createBiquadFilter();
    air.type = 'bandpass';
    air.frequency.value = 480;
    air.Q.value = 0.8;
    this.intake = this.hiss(air, this.exhaust);
    this.tread = ctx.createBiquadFilter();
    this.tread.type = 'bandpass';
    this.tyre = this.hiss(this.tread, engine);
    this.cry = ctx.createBiquadFilter();
    this.cry.type = 'bandpass';
    this.cry.Q.value = 9;
    this.cry.frequency.value = 900;
    this.squeal = this.hiss(this.cry, effects);
    this.howl = ctx.createBiquadFilter();
    this.howl.type = 'bandpass';
    this.howl.Q.value = 0.9;
    this.wind = this.hiss(this.howl, effects);
    const swell = ctx.createBiquadFilter();
    swell.type = 'lowpass';
    swell.frequency.value = 620;
    this.sea = this.hiss(swell, effects);
    this.winch = ctx.createOscillator();
    this.winch.type = 'sawtooth';
    this.winch.frequency.value = 90;
    const box = ctx.createBiquadFilter();
    box.type = 'bandpass';
    box.frequency.value = 520;
    box.Q.value = 1.4;
    this.hoist = ctx.createGain();
    this.hoist.gain.value = 0;
    this.winch.connect(box).connect(this.hoist).connect(effects);
    this.winch.start();
  }

  private hiss(filter: BiquadFilterNode, to: AudioNode): GainNode {
    const gain = this.desk.ctx.createGain();
    gain.gain.value = 0;
    const source = this.desk.loop();
    source.connect(filter).connect(gain).connect(to);
    // Different places in the same noise, so the layers don't beat together.
    source.start(0, Math.random() * 1.5);
    return gain;
  }

  private glide(p: AudioParam, to: number, seconds = 0.06): void {
    p.setTargetAtTime(to, this.desk.now, seconds);
  }

  update(r: Running, time: number): void {
    const m = MOTORS[r.vehicle];
    const g = revs(m.gears, r.wheels, r.throttle, this.gear);
    this.gear = g.gear;
    this.turning = g.revs;
    const beat = (m.idle + (m.max - m.idle) * g.revs) * r.pace * (1 - Math.min(r.load, 1.4) * 0.05);
    const ratios = [1, 0.5, 2.01];
    this.oscs.forEach((o, i) => this.glide(o.frequency, beat * (ratios[i] as number), 0.07));
    // A heavy load at low revs makes it dig in.
    const work = Math.min(r.throttle * (0.55 + 0.45 * Math.min(r.load, 1.2)), 1);
    this.glide((this.mix[1] as GainNode).gain, 0.2 + m.rough * 0.35 * (0.5 + work));
    this.glide(this.exhaust.frequency, m.tone[0] + (m.tone[1] - m.tone[0]) * (0.25 * g.revs + 0.75 * work));
    this.glide(this.motor.gain, r.on ? m.level * (0.45 + 0.3 * g.revs + 0.55 * work) : 0, r.on ? 0.06 : 0.25);
    this.glide(this.intake.gain, work * 0.5);

    const [pitch, q, loud] = TYRES[r.ground];
    const v = Math.min(Math.abs(r.speed) / 22, 1.3);
    this.glide(this.tread.frequency, pitch * (0.7 + v * 0.6));
    this.tread.Q.value = q;
    this.glide(this.tyre.gain, loud * v);
    const slide = r.ground === 'tarmac' ? Math.min(Math.max(r.skid - 1.6, 0) / 7, 1) : 0;
    this.glide(this.squeal.gain, slide * 0.9, 0.04);
    this.glide(this.cry.frequency, 760 + slide * 320 + Math.sin(time * 23) * 30, 0.03);
    this.glide(this.wind.gain, Math.min(r.wind, 1) ** 1.6 * 0.4 * (0.8 + 0.2 * Math.sin(time * 0.9)), 0.2);
    this.glide(this.howl.frequency, 280 + r.wind * 520 + Math.sin(time * 0.63) * 60, 0.2);
    this.glide(this.sea.gain, r.water * 0.28 * (0.65 + 0.35 * Math.sin(time * 1.1)), 0.25);
    const hoist = Math.min(r.crane / 5, 1);
    this.glide(this.hoist.gain, hoist > 0.04 ? 0.03 + hoist * 0.05 : 0, 0.05);
    this.glide(this.winch.frequency, 84 + hoist * 90, 0.05);
  }

  get rpm(): number {
    return this.turning;
  }
}
