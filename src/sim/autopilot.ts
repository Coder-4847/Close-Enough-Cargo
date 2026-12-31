import { CROSSING_TIME } from './Hazards';
import type { Simulation } from './Simulation';
import type { DriveInput } from './Truck';

/** A sensible driver, used by the soak tests and by `?autopilot`. */
export function autopilot(sim: Simulation, cruise = 17): DriveInput {
  const { truck, route } = sim;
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
