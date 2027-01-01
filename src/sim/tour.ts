import { NO_INPUT } from './Truck';
import type { Route } from './Route';
import { Simulation, type Departure, type Job } from './Simulation';
import type { Tuning } from '../config/tuning';
import type { VehicleId } from '../config/vehicles';

/** An optimistic load for the title screen: a row along the deck, and whatever is left on top of it. */
export function tourLoad(route: Route, tuning: Tuning, job: Job | null, vehicle: VehicleId): Departure | null {
  const sim = new Simulation(route, tuning, null, job, vehicle);
  // A hold is shut, so there is nothing to see in it.
  if (sim.plane) return { truck: sim.truck.savePose(), cargo: [] };
  const { bed } = sim.truck.spec;
  const { body } = sim.truck.deck;
  let x = bed.to - 0.15;
  let floor = 0;
  let tallest = 0;
  let rows = 0;
  let kg = 0;
  const order = [...sim.cargo].sort((a, b) => b.def.mass - a.def.mass);
  for (const item of order) {
    const [w, h] = item.def.size;
    if (kg + item.def.mass > tuning.cargo.rated * 1.6) continue;
    if (x - w < bed.from + 0.1) {
      if (++rows > 1) break;
      floor += tallest + 0.05;
      tallest = 0;
      x = bed.to - 0.3;
      if (x - w < bed.from + 0.1) break;
    }
    item.body.setTransform(body.getWorldPoint({ x: x - w / 2, y: floor + h / 2 + 0.06 }), body.getAngle());
    x -= w + 0.05;
    tallest = Math.max(tallest, h);
    kg += item.def.mass;
  }
  for (let i = 0; i < 150; i++) sim.step(NO_INPUT);
  return sim.depart();
}

/** When the title screen should start its trip again. */
export function tourOver(sim: Simulation): boolean {
  const { delivery } = sim.route;
  const { x } = sim.truck.chassis.body.getPosition();
  const stuck = sim.stats.time > 9 && Math.abs(sim.truck.forwardSpeed) < 0.15 && !sim.hazards.crossings.some((c) => Math.abs(c.x - x) < 60);
  return sim.finished || sim.flippedFor > 1.2 || sim.stats.time > 90 || stuck || sim.plane?.wrecked === true || sim.boat?.sunk === true || (delivery !== null && x > delivery.bay.from - 25);
}
