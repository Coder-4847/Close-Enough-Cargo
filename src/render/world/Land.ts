import type { LandBiome, Route } from '../../sim/Route';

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
  private readonly mounds: readonly { readonly from: number; readonly to: number; readonly height: number }[];

  constructor(readonly route: Route) {
    const h = route.heights;
    const n = Math.round(60 / route.spacing);
    this.mounds = [...route.cliffs, ...route.zones.filter((z) => z.kind === 'tunnel').map((z) => ({ ...z, height: z.clearance + 4.6 }))];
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
    const deep = this.route.air ? 16 : 0;
    if (!d || z < -24 - deep) return 0;
    const near = (a: number, b: number): number => ease(a - 16, a - 5, x) * (1 - ease(b + 5, b + 16, x));
    const { air } = this.route;
    const strips = air ? [air.runway, air.strip, ...air.fields].map((s) => near(s.from + 5, s.to - 5)) : [];
    return Math.max(near(d.yard.from, d.pad + 8.8), near(d.bay.from, d.bay.to), ...strips) * (1 - ease(-12 - deep, -24 - deep, z));
  }

  /** Rock beside tunnels and under loose stones: a wall right behind the road, running back into a hill. */
  private mound(x: number, z: number): number {
    let h = 0;
    for (const m of this.mounds) {
      if (x < m.from - 9 || x > m.to + 9) continue;
      const across = ease(m.from - 9, m.from + 1.5, x) * (1 - ease(m.to - 1.5, m.to + 9, x));
      const rough = 0.86 + 0.14 * Math.sin(x * 0.9) * Math.sin(x * 0.37 + z * 0.5);
      h = Math.max(h, m.height * across * rough);
    }
    return h * ease(-3.75, -5, z) * (1 - ease(-15, -40, z));
  }

  at(x: number, z: number): number {
    // Gaps are cut right through the near ground and close up further back.
    const solid = this.route.heightAt(x);
    const near = solid + (z > -44 ? (this.route.groundAt(x) - solid) * (1 - ease(-14, -44, z)) : 0);
    if (z > -3.75) return near;
    // Railways want level ground.
    for (const c of this.route.crossings) {
      const d = Math.abs(x - c);
      if (d < 9) {
        const level = this.route.heightAt(c);
        const k = ease(9, 3.4, d);
        return level * k + this.open(x, z, near) * (1 - k);
      }
    }
    return this.open(x, z, near);
  }

  private open(x: number, z: number, near: number): number {
    const blend = ease(-4, -36, z);
    const base = near + (this.farAt(x) - near) * blend;
    const roll = (Math.sin(x * 0.07 + z * 0.06) + Math.sin(x * 0.031 - z * 0.04) + 0.5) * 1.25 * ease(-5, -30, z);
    const hills =
      // The valley falls away, then rolls up again, leaving the top of the frame for sky.
      -5.5 * ease(-24, -80, z) +
      // Up here it simply stops, and the clouds begin.
      (this.route.air ? -42 * ease(-46, -90, z) : 0) +
      ease(-62, -165, z) *
      (0.5 + 4.6 * Math.sin(x * 0.017 + z * 0.011 + 1) + 2.8 * Math.sin(x * 0.041 - z * 0.03) + 1.2 * Math.sin(x * 0.09 + z * 0.05));
    return base + (roll + hills) * (1 - this.flat(x, z)) + this.mound(x, z);
  }

  get biome(): LandBiome {
    const biome = this.route.delivery?.biome ?? 'valley';
    return biome === 'desert' ? 'desert' : biome === 'frost' || biome === 'peaks' ? 'frost' : 'valley';
  }

  /** On or beside a runway, or a field kept clear for emergencies. */
  airfield(x: number, margin = 0): boolean {
    const { air } = this.route;
    return !!air && [air.runway, air.strip, ...air.fields].some((s) => x > s.from - margin && x < s.to + margin);
  }

  /** Tarmac here: everywhere on a road, only at the ends of a flight. */
  paved(x: number): boolean {
    const { air } = this.route;
    return !air || (x >= air.runway.from && x <= air.runway.to) || (x >= air.strip.from && x <= air.strip.to);
  }

  /** Room to put scenery here without hitting a building. */
  clear(x: number, z: number, margin = 3): boolean {
    const d = this.route.delivery;
    if (this.route.crossings.some((c) => Math.abs(x - c) < 4 + margin)) return false;
    if (z > -15 && this.route.spans.some((s) => x > s.from - margin && x < s.to + margin)) return false;
    if (z > -7 && this.mounds.some((m) => x > m.from - margin && x < m.to + margin)) return false;
    // Room for a wing to pass.
    if (z > -24 && this.airfield(x, margin + 4)) return false;
    if (!d || z < (this.route.air ? -24 : -15)) return true;
    const inside = (a: number, b: number): boolean => x > a - margin && x < b + margin;
    return !inside(d.yard.from - 2, d.pad + (z > -4 ? -0.2 : 7.8)) && !inside(d.bay.from, d.bay.to);
  }
}
