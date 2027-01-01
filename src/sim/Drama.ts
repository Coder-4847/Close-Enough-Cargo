import type { CargoItem } from './Cargo';
import type { Simulation } from './Simulation';

export type Suspense = 'teeter' | 'tip' | 'hop';

/** Seconds between two slow moments, and how many one trip may have. Any more and nobody cares. */
const REST = 12;
const MOST = 3;

const lean = (sim: Simulation): number => {
  const x = sim.truck.chassis.body.getPosition().x;
  return Math.abs(Math.atan2(Math.sin(sim.truck.chassis.body.getAngle() - sim.slopeAt(x, 2)), Math.cos(sim.truck.chassis.body.getAngle() - sim.slopeAt(x, 2))));
};

/** Notices when it could go either way. */
export class Drama {
  private last = -REST;
  private count = 0;
  private readonly seen = new Set<CargoItem>();

  /** Whether this is a good moment to slow down. Call for near misses spotted elsewhere. */
  allow(time: number): boolean {
    if (this.count >= MOST || time - this.last < REST) return false;
    this.last = time;
    this.count++;
    return true;
  }

  watch(sim: Simulation): Suspense | null {
    const found = this.look(sim);
    return found && this.allow(sim.stats.time) ? found : null;
  }

  private look(sim: Simulation): Suspense | null {
    const { truck } = sim;
    if (sim.phase !== 'driving' || sim.finished || sim.plane || sim.stats.time < 1.5) return null;
    const over = lean(sim);
    const spin = Math.abs(truck.chassis.body.getAngularVelocity());
    // Standing on its tail with the decision still open.
    if (over > (sim.boat ? 0.75 : 0.95) && over < 1.45 && spin < 1.7 && sim.airTime < 0.3) return 'tip';
    const { bed } = truck.spec;
    for (const item of sim.cargo) {
      if (!item.aboard || item.lost || this.seen.has(item)) continue;
      const at = item.localTo(truck);
      const out = Math.max(bed.from - at.x, at.x - bed.to);
      const hop = at.y - item.restY;
      const edge = out > 0.02 && out < 0.5 && hop > -0.15;
      if (!edge && hop < 0.95) continue;
      this.seen.add(item);
      return edge ? 'teeter' : 'hop';
    }
    return null;
  }
}

const clamp = (v: number): number => Math.min(Math.max(v, 0), 1);

/** How badly it's going right now, 0 to 1. The music listens to this. */
export function dangerOf(sim: Simulation): number {
  if (sim.phase !== 'driving' || sim.finished) return 0;
  const { truck, plane, boat, skies } = sim;
  const x = truck.chassis.body.getPosition().x;
  let d = plane ? 0 : clamp((lean(sim) - 0.35) / 0.7);
  const aboard = sim.cargo.filter((c) => c.aboard && !c.bonus);
  for (const c of aboard) {
    if (c.lost) continue;
    const at = c.localTo(truck);
    d = Math.max(d, clamp((at.y - c.restY - 0.15) / 0.7), clamp((Math.max(truck.spec.bed.from - at.x, at.x - truck.spec.bed.to) + 0.15) / 0.4));
  }
  // What's gone is gone, but it leaves a mood.
  if (aboard.length) d = Math.max(d, (0.45 * aboard.filter((c) => c.lost).length) / aboard.length);
  if (sim.hazards.crossings.some((c) => c.state !== 'open' && Math.abs(c.x - x) < 45)) d = Math.max(d, 0.65);
  if (sim.hazards.fallen || sim.hazards.stuck) d = Math.max(d, 0.6);
  if (sim.hazards.rocks.some((r) => r.loose && !r.gone && Math.abs(r.tracked.body.getPosition().x - x) < 14)) d = Math.max(d, 0.7);
  if (boat) d = Math.max(d, clamp(boat.swamped * 1.5));
  if (plane) {
    const up = plane.groundedCount === 0;
    d = Math.max(d, up ? clamp(plane.stall * 1.5) : 0, plane.engineOut && sim.flown ? 0.85 : 0, clamp((70 - plane.hull) / 70), clamp(plane.ice));
    if (skies?.traffic.some((t) => t.state === 'coming' && t.hit < 0 && skies.eta(t, plane) > 0)) d = Math.max(d, 0.7);
  }
  if (sim.job?.modifier === 'rush' && sim.job.limit !== undefined) d = Math.max(d, 0.8 * clamp((12 - (sim.job.limit - sim.stats.time)) / 10));
  return clamp(d);
}
