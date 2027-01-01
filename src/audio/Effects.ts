import type { CargoKind } from '../config/cargo';
import type { VehicleId } from '../config/vehicles';
import type { Mixer } from './Mixer';

export type Material = 'wood' | 'metal' | 'glass' | 'soft' | 'rubber' | 'stone' | 'fruit' | 'piano';
export const MATERIAL: Record<CargoKind, Material> = {
  crate: 'wood', barrel: 'metal', sofa: 'soft', watermelon: 'fruit', tyres: 'rubber', fridge: 'metal', vase: 'glass', piano: 'piano',
  log: 'wood', pipe: 'metal', car: 'metal', statue: 'stone', drum: 'wood', container: 'metal', girder: 'metal', boat: 'wood',
  bear: 'soft', popcorn: 'soft', balloons: 'rubber', cat: 'soft', fishbowl: 'glass', magnet: 'metal', cake: 'soft', scrap: 'metal', mystery: 'wood',
};

interface Ring {
  /** Hz, loudest first. */
  readonly tones: readonly number[];
  readonly ring: number;
  readonly level: number;
  /** The scuff that goes with it: how bright, and how loud. */
  readonly scuff: readonly [number, number];
}
const RINGS: Record<Material, Ring> = {
  wood: { tones: [196, 425, 790], ring: 0.11, level: 0.3, scuff: [900, 0.3] },
  metal: { tones: [388, 1071, 1790, 2710], ring: 0.5, level: 0.13, scuff: [2600, 0.12] },
  glass: { tones: [2080, 3340, 4710], ring: 0.34, level: 0.1, scuff: [5200, 0.05] },
  soft: { tones: [92], ring: 0.12, level: 0.22, scuff: [320, 0.42] },
  rubber: { tones: [118, 176], ring: 0.16, level: 0.32, scuff: [420, 0.18] },
  stone: { tones: [104, 262], ring: 0.16, level: 0.36, scuff: [700, 0.42] },
  fruit: { tones: [148, 221], ring: 0.09, level: 0.36, scuff: [560, 0.2] },
  piano: { tones: [131, 156, 185, 233, 311], ring: 1.3, level: 0.1, scuff: [600, 0.3] },
};

/** Every sound that happens once. All of it is made on the spot. */
export class Effects {
  private lastKnock = -1;
  private lastCreak = -1;

  constructor(private readonly desk: () => Mixer | null) {}

  /** The landing thud: a falling sine for weight, plus filtered noise for the scuff. */
  play(power: number): void {
    const loud = 0.15 + power * 0.55;
    this.drop(95 - power * 20, 34, loud, 0.24 + power * 0.18);
    this.rush('lowpass', 320 + power * 500, 200, loud * 0.5, 0.2, 0.003);
  }

  private drop(from: number, to: number, level: number, seconds: number): void {
    const desk = this.desk();
    if (!desk) return;
    const { ctx, now: t } = desk;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + 0.16);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + seconds);
    osc.connect(gain).connect(desk.out('effects'));
    osc.start(t);
    osc.stop(t + seconds + 0.05);
    osc.onended = () => gain.disconnect();
  }

  /** Filtered noise: a slap of water, or thunder a long way off. */
  private rush(type: BiquadFilterType, from: number, to: number, level: number, seconds: number, attack: number, delay = 0): void {
    const desk = this.desk();
    if (!desk) return;
    const { ctx } = desk;
    const t = desk.now + delay;
    const source = desk.loop();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = type;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter).connect(gain).connect(desk.out('effects'));
    source.start(t, Math.random() * 1.5);
    source.stop(t + seconds + 0.05);
    source.onended = () => gain.disconnect();
  }

  private tone(freqs: readonly number[], type: OscillatorType, level: number, seconds: number, attack = 0.005, delay = 0, bend = 1): void {
    const desk = this.desk();
    if (!desk) return;
    const { ctx } = desk;
    const t = desk.now + delay;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(level, t + attack);
    out.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    out.connect(desk.out('effects'));
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f * bend, t + seconds);
      o.connect(out);
      o.start(t);
      o.stop(t + seconds + 0.05);
      if (i === 0) o.onended = () => out.disconnect();
    });
  }

  /** One thing bumping into another. `power` is 0 to 1. Heavy things sound lower. */
  knock(kind: CargoKind, mass: number, power: number): void {
    const now = this.desk()?.now ?? 0;
    if (now - this.lastKnock < 0.045) return;
    this.lastKnock = now;
    const r = RINGS[MATERIAL[kind]];
    const pitch = Math.min(Math.max((90 / mass) ** 0.18, 0.55), 1.3) * (0.96 + Math.random() * 0.08);
    const loud = 0.15 + power * 0.85;
    this.tone(r.tones.map((f) => f * pitch), 'sine', r.level * loud, r.ring * (0.6 + power * 0.6), 0.002);
    this.rush('lowpass', r.scuff[0] * (0.6 + power * 0.6), r.scuff[0] * 0.4, r.scuff[1] * loud, 0.09 + power * 0.06, 0.002);
  }

  /** Something gave way. */
  crack(kind: CargoKind, power: number): void {
    const m = MATERIAL[kind];
    if (m === 'glass') for (let i = 0; i < 4 + power * 5; i++) this.tone([1900 + Math.random() * 3600], 'sine', 0.05 + power * 0.04, 0.16, 0.002, i * 0.028);
    else if (m === 'wood' || m === 'piano') this.rush('bandpass', 1500, 500, 0.3 + power * 0.3, 0.08, 0.002);
    else if (m === 'fruit') this.rush('lowpass', 900, 200, 0.4, 0.16, 0.006);
    else if (m === 'metal') this.tone([233, 349, 617], 'square', 0.035 + power * 0.04, 0.22, 0.003, 0, 0.94);
  }

  /** Springs and rubber taking a load. `power` is 0 to 1. */
  creak(power: number): void {
    const now = this.desk()?.now ?? 0;
    if (now - this.lastCreak < 0.16) return;
    this.lastCreak = now;
    this.tone([148 + Math.random() * 30, 231], 'sawtooth', 0.018 + power * 0.035, 0.09 + power * 0.1, 0.02, 0, 1.35);
    this.rush('bandpass', 420, 190, 0.08 + power * 0.16, 0.12, 0.006);
  }

  /** The hook taking hold, and letting go. */
  latch(shut: boolean): void {
    this.tone(shut ? [940, 1480] : [720, 1090], 'triangle', 0.1, 0.07, 0.002);
    this.rush('highpass', 2200, 1600, 0.12, 0.05, 0.002, shut ? 0.05 : 0);
  }

  snap(): void {
    this.rush('highpass', 1800, 900, 0.5, 0.09, 0.002);
    this.tone([610, 905], 'sawtooth', 0.05, 0.2, 0.002, 0.01, 0.4);
  }

  /** Paper and rubber stamps. */
  tick(): void {
    this.rush('bandpass', 2400, 1900, 0.14, 0.03, 0.002);
  }

  press(): void {
    this.rush('lowpass', 1300, 300, 0.2, 0.06, 0.002);
    this.tone([210], 'sine', 0.1, 0.06, 0.002);
  }

  coin(): void {
    this.tone([1320, 1980], 'sine', 0.06, 0.16, 0.002);
    this.tone([1760, 2640], 'sine', 0.06, 0.32, 0.002, 0.08);
  }

  splash(power: number): void {
    this.rush('bandpass', 1500 + power * 500, 420, 0.1 + power * 0.32, 0.35 + power * 0.55, 0.02);
  }

  thunder(): void {
    this.rush('lowpass', 210, 48, 0.75, 3.2, 0.09);
  }

  /** One stroke of the crossing bell. */
  bell(high: boolean): void {
    this.tone(high ? [880, 2210] : [740, 1860], 'sine', 0.16, 0.4);
  }

  /** Geese, ahead, with opinions. */
  honk(): void {
    this.rush('bandpass', 720, 420, 0.16, 0.2, 0.02);
    this.tone([392, 415, 588], 'sawtooth', 0.16, 0.2, 0.02);
  }

  /** Something with an engine, on your heading. `near` is 0 to 1. */
  alarm(near: number): void {
    this.tone([1180 + near * 260, 1770 + near * 390], 'square', 0.09 + near * 0.05, 0.12);
  }

  /** The stall warner: a reed on the wing. */
  reed(): void {
    this.tone([523, 554], 'square', 0.13, 0.16, 0.01);
  }

  /** Time nearly up, or water coming in. */
  pip(): void {
    this.tone([988], 'triangle', 0.24, 0.12);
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
    for (let i = 0; i < 16; i++) this.rush('bandpass', 900 + (i % 5) * 260, 400, 0.22, 0.07, 0.004, i * 0.062 + (i % 3) * 0.017);
  }

  bang(): void {
    this.rush('highpass', 1400, 500, 0.5, 0.14, 0.003);
  }

  clink(): void {
    this.tone([1480, 2230, 3010], 'sine', 0.07, 0.25);
  }

  /** The train would like a word. */
  train(): void {
    this.tone([311, 370, 466], 'sawtooth', 0.12, 1.3, 0.06);
  }

  /** Yours. Every vehicle has its own opinion of itself. */
  horn(vehicle: VehicleId): void {
    if (vehicle === 'pickup') for (const delay of [0, 0.19]) this.tone([415, 523], 'square', 0.13, 0.15, 0.012, delay);
    else if (vehicle === 'offroad') this.tone([311, 392], 'square', 0.13, 0.4, 0.02);
    else if (vehicle === 'flatbed') this.tone([277, 349], 'sawtooth', 0.17, 0.5, 0.03);
    else if (vehicle === 'artic') this.tone([185, 233, 277, 370], 'sawtooth', 0.13, 0.9, 0.05);
    else if (vehicle === 'coaster') this.tone([116, 174, 233], 'sawtooth', 0.14, 1, 0.1);
    else if (vehicle === 'barge') this.tone([73, 110, 147], 'sawtooth', 0.11, 1.6, 0.14);
    // Planes don't have horns. Somebody has fitted one from a bicycle.
    else for (const delay of [0, 0.24]) this.tone([330, 497], 'square', 0.13, 0.17, 0.02, delay, 0.84);
  }
}
