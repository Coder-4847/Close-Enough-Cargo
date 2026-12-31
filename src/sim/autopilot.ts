import { CROSSING_TIME } from './Hazards';
import type { Boat } from './Boat';
import type { Plane } from './Plane';
import { BULK } from './Skies';
import type { Simulation } from './Simulation';
import type { DriveInput } from './Truck';

/** A sensible driver, used by the soak tests and by `?autopilot`. */
export function autopilot(sim: Simulation, cruise = 17): DriveInput {
  const { truck, route } = sim;
  if (sim.plane) return pilot(sim, sim.plane);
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

/** A sensible pilot: clears the hills, picks a side when something's coming, and flares. */
export function pilot(sim: Simulation, plane: Plane): DriveInput {
  const { route, skies } = sim;
  const { air } = route;
  const { body } = plane.chassis;
  const p = body.getPosition();
  const v = body.getLinearVelocity();
  const angle = body.getAngle();
  if (!air) return { gas: 0, brake: 0, tilt: 0 };
  const slowest = plane.stallSpeed;
  const height = plane.altitude;
  const { strip } = air;
  // Lean on the stick as hard as the load needs.
  const { balance, lopsided, climb: up, dive, tailSpeed } = sim.tuning.plane;
  const say = Math.min((plane.airspeed / tailSpeed) ** 2, 1);
  const lean = (-clamp(plane.tailHeavy / balance, -1.4, 1.4) * lopsided * (0.35 + 0.65 * say)) / Math.max(say, 0.3);
  const trim = plane.groundedCount > 0 ? 0 : lean / (lean > 0 ? up : dive);
  const down = plane.groundedCount > 0;
  const lift = p.y - route.heightAt(p.x) - height;
  if (down && p.x > strip.from - 30) {
    // Rolling out: brake for the bay, or taxi up to it.
    const bay = route.delivery?.bay;
    const left = bay ? (bay.from + bay.to) / 2 - (plane.spec.rear + plane.spec.nose) / 2 - p.x : 0;
    if (sim.inBay || !bay || left < 0) return { gas: 0, brake: 1, tilt: 0, lever: -1 };
    const safe = Math.sqrt(2 * 2.2 * left);
    return { gas: 0, brake: 0, tilt: 0, lever: v.x > safe ? -1 : v.x < Math.min(safe - 2, 9) ? 0.45 : 0 };
  }
  if (down && !sim.flown) return { gas: 1, brake: 0, tilt: v.x > slowest * 1.12 ? 0.75 : 0 };
  if (plane.engineOut) return { gas: 0, brake: plane.groundedCount > 1 ? 1 : 0, tilt: clamp((height < 4 ? 0.12 : -0.06) - angle, -0.3, 0.3) * 3 };

  // The approach: a line down to just past the edge of the strip.
  const touch = strip.from + 18;
  const floor = route.heightAt(touch) + lift;
  const slope = plane.spec.id === 'heavy' ? 0.085 : 0.1;
  const line = floor + (touch - p.x) * slope;
  let want = -Infinity;
  for (let x = p.x - 5; x < p.x + 150; x += 5) want = Math.max(want, route.heightAt(x) + lift + (x > strip.from ? 0 : route.delivery?.biome === 'peaks' ? 23 : 17));
  // Stay under a headwind, get up into a tailwind, and out of anything freezing.
  for (const j of air.jets) if (p.x > j.from - 60 && p.x < j.to - 30) want = j.speed > 0 ? Math.max(want, j.above + 7) : Math.min(want, Math.max(j.above - 7, want - 6));
  if (plane.ice > 0.45) want = Math.min(want, Math.max(want - 8, route.heightAt(p.x) + lift + 9));
  const landing = p.x > strip.from - 420 && line < Math.max(want, p.y + 2);
  if (landing) want = Math.max(line, p.x > strip.from - 60 ? floor : route.heightAt(p.x + 30) + lift + 7);
  for (const t of skies?.traffic ?? []) {
    if (t.state !== 'coming' || t.x < p.x + plane.spec.rear - 4) continue;
    const tall = (plane.wing.roof + 1.4) + BULK[t.kind];
    const over = t.y + tall + 1.5;
    const under = t.y - tall - 2.5;
    // Whichever way is shorter, if there's room for it.
    let ground = -Infinity;
    for (let x = p.x; x < t.x + 20; x += 5) ground = Math.max(ground, route.heightAt(x) + lift);
    want = under > ground + 4 && p.y < t.y + 1 ? Math.min(want, under) : Math.max(want, over);
  }
  const speed = landing ? slowest * 1.42 : Math.max(slowest * 1.75, 27);
  if (landing && height < 7 && p.x > strip.from - 40) {
    // Flare: trade the last of the speed for a soft arrival.
    const sink = -0.7 - height * 0.32;
    return { gas: 0, brake: 0, lever: p.y > line + 2.5 && plane.airspeed > slowest * 1.25 ? -1 : height < 3.5 ? 0 : 0.18, tilt: clamp(trim + (sink - v.y) * 0.4 + (0.06 - angle) * 0.6, -0.8, 1) };
  }
  const climb = clamp((want - p.y) * 0.55 + (landing ? -slope * v.x : 0), landing ? -5.5 : -7, 7.5);
  const tilt = clamp(trim + (climb - v.y) * 0.16 - body.getAngularVelocity() * 0.3, plane.attack > plane.stallAngle * 0.8 ? -0.6 : -1, plane.airspeed < slowest * 1.15 ? -0.1 : 1);
  if (landing && p.y > line + 5 && plane.airspeed > slowest * 1.3) return { gas: 0, brake: 0, tilt, lever: -1 };
  return { gas: 0, brake: 0, tilt, lever: clamp(0.55 + (speed - plane.airspeed) * 0.13 + climb * 0.05, 0, 1) };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
