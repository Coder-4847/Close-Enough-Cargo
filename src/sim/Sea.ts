import { STEP_DT } from '../config/tuning';

/** One endless line of waves. Real swell keeps its rhythm, which is what makes it possible to read. */
export interface WaveTrain {
  /** Metres from the middle to the crest, where the sea is at full strength. */
  readonly height: number;
  /** Metres from crest to crest. */
  readonly length: number;
  /** -1 rolls towards the boat, 1 comes from behind. */
  readonly way: -1 | 1;
  readonly phase: number;
}

export interface Whirl {
  readonly x: number;
  readonly radius: number;
  readonly depth: number;
  /** Speed of the water towards the middle, m/s, when it's wide awake. */
  readonly pull: number;
  /** Seconds from one yawn to the next. */
  readonly period: number;
  readonly phase: number;
}

export type DriftKind = 'timber' | 'keg' | 'box';
export interface DriftSpec {
  readonly x: number;
  readonly kind: DriftKind;
}

export interface Squall {
  readonly from: number;
  readonly to: number;
}

export interface Tide {
  /** Metres above and below the middle level. */
  readonly range: number;
  readonly period: number;
  readonly phase: number;
}

/** Everything a route says about its water. */
export interface SeaInfo {
  /** Middle level of the water, with the quay at 0. */
  readonly level: number;
  readonly trains: readonly WaveTrain[];
  /** Strength of the waves along the route, sampled like the ground. */
  readonly rough: readonly number[];
  readonly startX: number;
  readonly spacing: number;
  readonly tide: Tide | null;
  readonly whirls: readonly Whirl[];
  readonly drift: readonly DriftSpec[];
  readonly squalls: readonly Squall[];
  /** Headwind inside squalls, in m/s² on an empty boat. */
  readonly wind: number;
  /** Where the quay the boat loads from ends, and where the far one begins. */
  readonly quay: readonly [number, number];
}

const TAU = Math.PI * 2;
/** Deep water, with the game's own gravity. */
const GRAVITY = 11;

/**
 * The one and only sea. Physics floats things on it, the renderer draws it, the autopilot reads it.
 * It depends on nothing but place and time, so the same moment is always the same wave.
 */
export class Sea {
  time = 0;
  private readonly waves: readonly { a: number; k: number; w: number; phase: number }[];

  constructor(readonly info: SeaInfo) {
    this.waves = info.trains.map((t) => {
      const k = TAU / t.length;
      // Long waves travel faster than short ones.
      return { a: t.height, k, w: -t.way * Math.sqrt(GRAVITY * k), phase: t.phase };
    });
  }

  step(): void {
    this.time += STEP_DT;
  }

  /** 0 is a mill pond, 1 is this route's worst. */
  roughAt(x: number): number {
    const { rough, startX, spacing } = this.info;
    const f = Math.min(Math.max((x - startX) / spacing, 0), rough.length - 1.001);
    const i = Math.floor(f);
    const a = rough[i] ?? 0;
    return a + ((rough[i + 1] ?? a) - a) * (f - i);
  }

  /** Level without waves. */
  get level(): number {
    const { level, tide } = this.info;
    return level + (tide ? tide.range * Math.sin((this.time / tide.period) * TAU + tide.phase) : 0);
  }

  /** True while the water is coming up. */
  get rising(): boolean {
    const { tide } = this.info;
    return tide !== null && Math.cos((this.time / tide.period) * TAU + tide.phase) > 0;
  }

  /** How awake a whirlpool is: a long pull, then a rest. */
  awake(w: Whirl, at = this.time): number {
    const t = (((at / w.period + w.phase) % 1) + 1) % 1;
    const ease = (v: number): number => v * v * (3 - 2 * v);
    return t < 0.12 ? ease(t / 0.12) : t < 0.55 ? 1 : t < 0.67 ? 1 - ease((t - 0.55) / 0.12) : 0;
  }

  /** The surface as waves alone, without the holes whirlpools make in it. */
  waveAt(x: number): number {
    const r = this.roughAt(x);
    let y = this.level;
    for (const { a, k, w, phase } of this.waves) {
      const p = k * x + w * this.time + phase;
      const steep = a * r * k * 0.5;
      // Crests are sharper than troughs are deep.
      y += a * r * (Math.cos(p) + steep * Math.cos(2 * p));
    }
    return y;
  }

  dipAt(x: number): number {
    let d = 0;
    for (const w of this.info.whirls) {
      const u = (x - w.x) / w.radius;
      if (Math.abs(u) < 3) d += w.depth * (0.25 + 0.75 * this.awake(w)) * Math.exp(-u * u * 2.2);
    }
    return d;
  }

  heightAt(x: number): number {
    return this.waveAt(x) - this.dipAt(x);
  }

  slopeAt(x: number, span = 0.8): number {
    return (this.heightAt(x + span / 2) - this.heightAt(x - span / 2)) / span;
  }

  /** How the water itself moves: round and round under waves, inwards around a whirlpool. */
  flowAt(x: number, y: number): { x: number; y: number } {
    const r = this.roughAt(x);
    const down = Math.min(y - this.level, 0);
    let u = 0;
    let v = 0;
    for (const { a, k, w, phase } of this.waves) {
      const p = k * x + w * this.time + phase;
      const s = a * r * w * Math.exp(k * down);
      u -= s * Math.cos(p);
      v -= s * Math.sin(p);
    }
    for (const h of this.info.whirls) {
      const d = (x - h.x) / h.radius;
      if (Math.abs(d) < 3) u -= h.pull * this.awake(h) * d * 1.65 * Math.exp(-d * d * 1.1);
    }
    return { x: u, y: v };
  }

  squallAt(x: number): number {
    let s = 0;
    for (const q of this.info.squalls) {
      const edge = Math.min(x - q.from, q.to - x) / 18;
      s = Math.max(s, Math.min(Math.max(edge, 0), 1));
    }
    return s;
  }

  /** Headwind in m/s², swelling and dying on a steady beat. */
  windAt(x: number): number {
    return this.info.wind * this.squallAt(x) * (0.55 + 0.45 * Math.sin(this.time * 0.9));
  }

  /** Seconds since the last lightning, for the flash and the rumble. */
  get sinceBolt(): number {
    const beat = 7.3;
    const n = Math.floor(this.time / beat);
    const offset = Math.abs(Math.sin(n * 91.7)) * 3.5;
    return this.time - n * beat - offset;
  }
}

type Point = readonly [number, number];
export interface Wet {
  area: number;
  x: number;
  y: number;
}

/** The part of an outline below a sloping waterline: its area and its middle. */
export function submerged(outline: readonly Point[], x0: number, y0: number, slope: number): Wet {
  const depth = (p: Point): number => y0 + (p[0] - x0) * slope - p[1];
  const under: Point[] = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i] as Point;
    const b = outline[(i + 1) % outline.length] as Point;
    const da = depth(a);
    const db = depth(b);
    if (da >= 0) under.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      under.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  let area = 0;
  let x = 0;
  let y = 0;
  const o = under[0];
  if (!o) return { area: 0, x: 0, y: 0 };
  for (let i = 1; i + 1 < under.length; i++) {
    const p = under[i] as Point;
    const q = under[i + 1] as Point;
    const t = ((p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])) / 2;
    area += t;
    x += (t * (o[0] + p[0] + q[0])) / 3;
    y += (t * (o[1] + p[1] + q[1])) / 3;
  }
  if (Math.abs(area) < 1e-6) return { area: 0, x: 0, y: 0 };
  return { area: Math.abs(area), x: x / area, y: y / area };
}
