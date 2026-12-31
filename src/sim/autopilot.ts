import { CROSSING_TIME } from './Hazards';
import type { Boat } from './Boat';
import type { Simulation } from './Simulation';
import type { DriveInput } from './Truck';

/** A sensible driver, used by the soak tests and by `?autopilot`. */
export function autopilot(sim: Simulation, cruise = 17): DriveInput {
  const { truck, route } = sim;
  if (sim.boat) return helm(sim, sim.boat, cruise);
  const body = truck.chassis.body;
  const p = body.getPosition();
  const v = body.getLinearVelocity();
  const angle = body.getAngle();
  if (truck.groundedCount === 0) {
    // Match the ground where we expect to come down.
    const drop = Math.max(p.y - route.heightAt(p.x) - 0.9, 0);
    const eta = Math.min((v.y + Math.sqrt(Math.max(v.y * v.y + 22 * drop, 0))) / 11, 2);
    const target = route.angleAt(p.x + v.x * eta, 3);
    const error = target - angle - body.getAngularVelocity() * 0.45;
    return { gas: 0, brake: 0, tilt: Math.min(Math.max(error * 4, -1), 1) };
  }
  // Never argue with a train.
  const nose = p.x + truck.spec.nose;
  for (const c of sim.hazards.crossings) {
    const gap = c.x - 6 - nose;
    const tail = p.x + Math.min(truck.spec.rear, truck.spec.bed.from);
    if (gap < -3 || gap > 60 || tail > c.x) continue;
    const near = truck.forwardSpeed ** 2 / 3.2 + 5;
    const time = Number.isNaN(c.clock) ? 9 : c.state === 'open' ? CROSSING_TIME.open - c.clock + 1.5 : 0;
    const need = (gap + 12 - truck.spec.rear + (truck.trailer ? 10 : 0)) / Math.max(truck.forwardSpeed, 4);
    if (gap < near && time < need) return { gas: 0, brake: truck.forwardSpeed > 0.15 ? (gap < near * 0.75 ? 0.9 : 0.5) : 0, tilt: 0 };
  }
  // Ease off when the nose is rising faster than the road.
  const wheelie = angle - route.angleAt(p.x, 3);
  const error = cruise - truck.forwardSpeed;
  const gas = wheelie > 0.35 ? 0 : Math.min(Math.max(error * 0.5, 0), 1);
  return { gas, brake: error < -4 ? 0.4 : 0, tilt: truck.axles.length === 2 && truck.groundedCount === 1 ? -Math.sign(wheelie) * 0.5 : 0 };
}

/** A sensible skipper: waits for water, waits for whirlpools, and eases off before a crest. */
function helm(sim: Simulation, boat: Boat, cruise: number): DriveInput {
  const { waters, route } = sim;
  if (!waters) return { gas: 0, brake: 0, tilt: 0 };
  const { sea } = waters;
  const { body } = boat.chassis;
  const x = body.getPosition().x;
  const nose = x + boat.spec.nose;
  const speed = boat.forwardSpeed;
  const angle = body.getAngle();
  const slope = Math.atan(sea.slopeAt(x + 2, boat.spec.nose));
  const tilt = Math.min(Math.max((slope * 0.8 - angle - body.getAngularVelocity() * 0.4) * 3, -1), 1);
  if (boat.groundedCount === 0) return { gas: 0, brake: 0, tilt };
  const stopFor = (gap: number): DriveInput => {
    const near = (speed * speed) / 3 + 3;
    return { gas: gap > near + 6 && speed < 2.5 ? 0.4 : 0, brake: gap < near && speed > 0.1 ? 0.8 : 0, tilt };
  };
  let want = cruise;
  // Deepest part of the hull, below still water.
  const draught = sea.level - body.getPosition().y - boat.spec.droopY;
  if (sea.info.tide) {
    for (let g = 2; g < 34; g += 1) {
      const top = route.heightAt(nose + g);
      if (sea.info.level - top > 2.6) continue;
      const depth = sea.level - top;
      if (depth < draught + (sea.rising ? 0.3 : 0.75) && route.heightAt(x) < top - 0.3) return stopFor(g - 2);
      break;
    }
  }
  for (const w of sea.info.whirls) {
    const gap = w.x - w.radius * 1.5 - nose;
    if (gap < -2 || gap > 40) continue;
    const eta = Math.max(gap, 0) / Math.max(speed, 3);
    if (sea.awake(w, sea.time + eta + 0.4) > 0.3 || sea.awake(w, sea.time + eta + 2.6) > 0.5) return stopFor(gap);
  }
  for (const d of waters.drifters) {
    const gap = d.tracked.body.getPosition().x - nose;
    if (!d.aside && gap > -1 && gap < 9) want = Math.min(want, 3.2);
  }
  // Over a big crest slowly, so the bow doesn't leave the water.
  const ahead = sea.slopeAt(nose + 4, 5);
  if (ahead > 0.24) want = Math.min(want, cruise * 0.7);
  const error = want - speed;
  return { gas: Math.min(Math.max(error * 0.6, 0), 1), brake: error < -1.5 ? Math.min(-error * 0.3, 0.8) : 0, tilt };
}
