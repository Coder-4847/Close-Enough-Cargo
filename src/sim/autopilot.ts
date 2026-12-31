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
  // Ease off when the nose is rising faster than the road.
  const wheelie = angle - route.angleAt(p.x, 3);
  const error = cruise - truck.forwardSpeed;
  const gas = wheelie > 0.35 ? 0 : Math.min(Math.max(error * 0.5, 0), 1);
  return { gas, brake: error < -4 ? 0.4 : 0, tilt: truck.groundedCount === 1 ? -Math.sign(wheelie) * 0.5 : 0 };
}
