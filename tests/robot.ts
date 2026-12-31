import { STEP_HZ } from '../src/config/tuning';
import { autopilot } from '../src/sim/autopilot';
import { NO_CRANE, type CraneInput } from '../src/sim/Crane';
import type { Simulation } from '../src/sim/Simulation';
import { NO_INPUT } from '../src/sim/Truck';

/** [yard index, x to drop at, eighth-turns] */
export type Plan = readonly (readonly [number, number, number?])[];

/** Works the crane through its real inputs, the way a player with a mouse would. */
export function loadWithCrane(sim: Simulation, plan: Plan): void {
  const crane = sim.crane!;
  const high = crane.rail.y - 1;
  const { deck } = sim.truck;
  let target = { x: 0, y: 4 };
  const run = (seconds: number, extra: Partial<CraneInput> = {}): void => {
    for (let i = 0; i < seconds * STEP_HZ; i++) {
      const input = { ...NO_CRANE, nudgeX: target.x - crane.target.x, nudgeY: target.y - crane.target.y };
      sim.step(NO_INPUT, i === 0 ? { ...input, ...extra } : input);
    }
  };
  for (const [index, x, turns = 0] of plan) {
    const item = sim.cargo[index]!;
    const p = item.body.getPosition();
    target = { x: p.x, y: high - 1.2 };
    run(Math.max(2.5, Math.abs(crane.hookPose(1).x - p.x) / 5));
    target = { x: p.x, y: p.y + item.def.size[1] / 2 + 0.1 };
    run(2);
    run(0.05, { grab: true });
    if (crane.held !== item) throw new Error(`Grabbed ${crane.held?.kind ?? 'nothing'}, wanted ${item.kind}`);
    target = { x: p.x, y: high };
    run(2, { rotate: turns });
    target = { x, y: high };
    run(Math.max(4, Math.abs(x - p.x) / 4));
    const landing = crane.landing;
    if (!landing) throw new Error('No landing guide');
    target = { x, y: landing.y + item.reach + 0.28 + 0.06 };
    run(3);
    run(0.6, { grab: true });
  }
  target = { x: deck.body.getPosition().x - 8, y: high };
  run(1.5);
}

export function driveTrip(sim: Simulation, cruise: number, foot = 1, limit = 150): { maxPitch: number; seconds: number } {
  let maxPitch = 0;
  const bay = sim.route.delivery!.bay;
  let n = 0;
  if (sim.plane) {
    for (; n < limit * STEP_HZ && !sim.finished && !sim.plane.wrecked; n++) sim.step(autopilot(sim));
    return { maxPitch: 0, seconds: n / STEP_HZ };
  }
  for (; n < limit * STEP_HZ && !sim.finished && sim.flippedFor < 1.5; n++) {
    const x = sim.truck.chassis.body.getPosition().x;
    const left = (bay.from + bay.to) / 2 - (sim.truck.reach.back + sim.truck.reach.front) / 2 - x;
    // Slow down in time to stop in the bay, whatever the weight.
    const safe = left < 0 ? 0 : Math.sqrt(2 * (sim.truck.axles.length > 2 ? 1.5 : 2.2) * left);
    const v = sim.truck.forwardSpeed;
    // Overshot: stop, then hold the brake to back up into the bay.
    const back = left < -1 && Math.abs(v) < 3 ? { gas: v < -1.2 ? 0.3 : 0, brake: v < -1.2 ? 0 : 0.6, tilt: 0 } : null;
    const input = back ?? (safe < cruise ? { gas: v < safe - 1 ? 0.5 : 0, brake: v > safe && v > 0.05 ? 0.5 : 0, tilt: 0 } : autopilot(sim, cruise));
    sim.step({ ...input, gas: Math.min(input.gas, foot) });
    const slope = sim.route.angleAt(x, 4);
    if (sim.truck.groundedCount > 0) maxPitch = Math.max(maxPitch, sim.truck.chassis.body.getAngle() - slope);
  }
  return { maxPitch: (maxPitch * 180) / Math.PI, seconds: n / STEP_HZ };
}
