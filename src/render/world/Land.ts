import type { Route } from '../../sim/Route';

export const ROAD_NEAR = 1.9;
export const ROAD_FAR = -2.3;
/** Where the diorama is cut open. */
export const EDGE = 3.6;
/** Distance of the little lane with traffic. */
export const LANE_Z = -66;

const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Ground height anywhere in the scenery, agreeing exactly with the road at the front. */
export class Land {
  private readonly far: number[];

  constructor(readonly route: Route) {
    const h = route.heights;
    const n = Math.round(60 / route.spacing);
    const sums = [0];
    for (const v of h) sums.push((sums[sums.length - 1] ?? 0) + v);
    this.far = h.map((_, i) => {
      const a = Math.max(0, i - n);
      const b = Math.min(h.length, i + n + 1);
      return ((sums[b] ?? 0) - (sums[a] ?? 0)) / (b - a);
    });
  }

  private farAt(x: number): number {
    const f = Math.min(Math.max((x - this.route.startX) / this.route.spacing, 0), this.far.length - 1);
    const i = Math.floor(f);
    const a = this.far[i] ?? 0;
    return a + ((this.far[i + 1] ?? a) - a) * (f - i);
  }

  /** Flat ground wanted for buildings: 1 inside the yard and bay, fading to 0. */
  private flat(x: number, z: number): number {
    const d = this.route.delivery;
    if (!d || z < -24) return 0;
    const near = (a: number, b: number): number => ease(a - 16, a - 5, x) * (1 - ease(b + 5, b + 16, x));
    return Math.max(near(d.yard.from, d.yard.to + 17), near(d.bay.from, d.bay.to)) * (1 - ease(-12, -24, z));
  }

  at(x: number, z: number): number {
    const near = this.route.heightAt(x);
    if (z > -3.8) return near;
    const blend = ease(-4, -36, z);
    const base = near + (this.farAt(x) - near) * blend;
    const roll = (Math.sin(x * 0.07 + z * 0.06) + Math.sin(x * 0.031 - z * 0.04) + 0.5) * 1.25 * ease(-5, -30, z);
    const hills =
      // The valley falls away, then rolls up again, leaving the top of the frame for sky.
      -5.5 * ease(-24, -80, z) +
      ease(-62, -165, z) *
      (0.5 + 4.6 * Math.sin(x * 0.017 + z * 0.011 + 1) + 2.8 * Math.sin(x * 0.041 - z * 0.03) + 1.2 * Math.sin(x * 0.09 + z * 0.05));
    return base + (roll + hills) * (1 - this.flat(x, z));
  }

  /** Room to put scenery here without hitting a building. */
  clear(x: number, z: number, margin = 3): boolean {
    const d = this.route.delivery;
    if (!d || z < -15) return true;
    const inside = (a: number, b: number): boolean => x > a - margin && x < b + margin;
    return !inside(d.yard.from - 2, d.yard.to + (z > -4 ? 8 : 16)) && !inside(d.bay.from, d.bay.to);
  }
}
