import { STEP_DT } from '../config/tuning';

/** A stretch of the route where the air does something. */
export interface Stretch {
  readonly from: number;
  readonly to: number;
}
export interface Gusts extends Stretch {
  /** Metres per second at the worst of it. */
  readonly strength: number;
  /** Rain, dark cloud and lightning. */
  readonly storm: boolean;
}
/** A column of rising (or sinking) air. */
export interface Draft {
  readonly x: number;
  readonly half: number;
  readonly speed: number;
}
/** Wind that only blows above a height. Positive helps, negative hinders. */
export interface Jet extends Stretch {
  readonly above: number;
  readonly speed: number;
}
/** Cloud cold enough to freeze onto the wings. */
export interface ColdCloud extends Stretch {
  readonly bottom: number;
  readonly top: number;
}
export type TrafficKind = 'birds' | 'plane';
export interface TrafficSpec {
  readonly kind: TrafficKind;
  /** Where they would meet you. */
  readonly x: number;
  /** Metres above or below you that they aim for. */
  readonly offset: number;
}

export interface AirInfo {
  /** Both runways, end to end. */
  readonly runway: Stretch;
  readonly strip: Stretch;
  /** Flat enough to put it down in a hurry. */
  readonly fields: readonly Stretch[];
  readonly gusts: readonly Gusts[];
  readonly drafts: readonly Draft[];
  readonly jets: readonly Jet[];
  readonly cold: readonly ColdCloud[];
  readonly traffic: readonly TrafficSpec[];
  /** The air gets too thin above this. */
  readonly ceiling: number;
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** 0 outside a stretch, easing to 1 inside it. */
export const inside = (s: Stretch, x: number, edge = 18): number => smooth(s.from, s.from + edge, x) * (1 - smooth(s.to - edge, s.to, x));

export const BOLT_EVERY = 6.1;

/** The sky's weather. The same place and moment always give the same wind. */
export class Air {
  time = 0;

  constructor(readonly info: AirInfo, private readonly groundAt: (x: number) => number) {}

  step(): void {
    this.time += STEP_DT;
  }

  /** How rough it is, in m/s. */
  roughAt(x: number): number {
    return this.info.gusts.reduce((s, g) => s + g.strength * inside(g, x), 0);
  }

  stormAt(x: number): number {
    return this.info.gusts.reduce((s, g) => Math.max(s, g.storm ? inside(g, x, 40) : 0), 0);
  }

  /** Seconds since the last bolt. */
  get sinceBolt(): number {
    return this.time % BOLT_EVERY;
  }

  /** 0 to 1: how quickly ice would grow here. */
  frostAt(x: number, y: number): number {
    return this.info.cold.reduce((s, c) => Math.max(s, inside(c, x, 14) * smooth(c.bottom - 1, c.bottom + 1.5, y) * (1 - smooth(c.top - 1.5, c.top + 1, y))), 0);
  }

  /** The wind, m/s. Close to the ground it dies down, so the last few metres are always fair. */
  windAt(x: number, y: number): { x: number; y: number } {
    const { info, time: t } = this;
    const near = smooth(0.5, 9, y - this.groundAt(x));
    let vx = 0;
    let vy = 0;
    for (const g of info.gusts) {
      const k = g.strength * inside(g, x);
      if (k === 0) continue;
      vy += k * (0.62 * Math.sin(x * 0.105 + t * 1.25) + 0.38 * Math.sin(x * 0.29 - t * 2.3 + 1));
      vx += k * 0.55 * Math.sin(x * 0.07 - t * 0.9 + 2);
    }
    for (const d of info.drafts) {
      const u = Math.abs(x - d.x) / d.half;
      if (u < 1) vy += d.speed * (1 - u * u) ** 2;
    }
    for (const j of info.jets) vx += j.speed * inside(j, x, 45) * smooth(j.above - 3, j.above + 3, y);
    return { x: vx * near, y: vy * near };
  }
}
