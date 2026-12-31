import { describe, expect, it } from 'vitest';
import { CONTRACTS, toJob, vehicleFor, type Contract } from '../src/company/contracts';
import { fit, UPGRADE_IDS, type Upgrades } from '../src/company/upgrades';
import { createTuning, STEP_HZ, type Tuning } from '../src/config/tuning';
import { VEHICLE_IDS, VEHICLES, vehicleTuning, type VehicleId } from '../src/config/vehicles';
import { createDeliveryRoutes, createHaulLoop, createRoute, ROUTE_IDS, type RouteId } from '../src/sim/routes';
import type { HazardEvent } from '../src/sim/Hazards';
import { NO_CRANE } from '../src/sim/Crane';
import { NO_INPUT } from '../src/sim/Truck';
import { Simulation, type Departure } from '../src/sim/Simulation';
import { driveTrip, loadWithCrane, type Plan } from './robot';

const first = (id: RouteId): Contract => CONTRACTS.find((c) => c.route === id)!;
const all = (n: number): Upgrades => Object.fromEntries(UPGRADE_IDS.map((id) => [id, n])) as Upgrades;

/** Heaviest first, from the headboard back, in one layer. */
function pack(c: Contract, t: Tuning, share = 1.1): Departure {
  const { bed } = VEHICLES[vehicleFor(c)];
  const s = new Simulation(createRoute(c.route), t, null, toJob(c, 40));
  const plan: [number, number, number][] = [];
  // On the steep one the weight belongs over the driven wheels.
  let x = bed.to - (c.route === 'big-grade' ? 1.9 : 0.1);
  let kg = 0;
  let layers = 0;
  let under = 0;
  // Later items in the list are on top of the pile, so they come off first.
  for (const [n, item] of [...s.cargo.entries()].sort((a, b) => b[1].def.mass - a[1].def.mass || b[0] - a[0])) {
    // Under low bridges the tall things travel lying down.
    const lay = c.route === 'lowbridge-canyon' && item.def.size[1] > 1.2;
    const w = item.def.size[lay ? 1 : 0];
    // Long flat things go three deep.
    if ((item.kind === 'log' || item.kind === 'girder') && layers > 0 && layers < 3 && kg + item.def.mass <= t.cargo.rated * share) {
      plan.push([n, under, 0]);
      layers++;
      kg += item.def.mass;
      continue;
    }
    if (x - w < bed.from + 0.15 || kg + item.def.mass > t.cargo.rated * share) continue;
    plan.push([n, x - w / 2, lay ? 2 : 0]);
    if (item.kind === 'log' || item.kind === 'girder') [layers, under] = [1, x - w / 2];
    x -= w + 0.08;
    kg += item.def.mass;
  }
  loadWithCrane(s, plan as Plan);
  const d = s.depart();
  if (!d) throw new Error('Nothing was loaded');
  return d;
}

function deliver(id: RouteId, t: Tuning = vehicleTuning(createRoute(id).delivery!.vehicle), cruise?: number): { s: Simulation; events: HazardEvent[]; seconds: number } {
  const c = first(id);
  const route = createRoute(id);
  const s = new Simulation(route, t, pack(c, t), toJob(c, 40));
  const events: HazardEvent[] = [];
  s.hazards.onEvent = (e) => events.push(e);
  const { seconds } = driveTrip(s, cruise ?? route.delivery!.cruise, 1, 220);
  return { s, events, seconds };
}

/** Nothing on board, already rolling out of the yard. */
function empty(v: VehicleId, id: RouteId | 'loop' = 'loop'): Simulation {
  const s = new Simulation(id === 'loop' ? createHaulLoop() : createRoute(id), vehicleTuning(v), null, null, v);
  s.phase = 'driving';
  return s;
}

describe('the twelve roads', () => {
  it.each(ROUTE_IDS)('%s can be delivered by a stock vehicle', (id) => {
    const { s } = deliver(id);
    expect(s.finished, `stopped at ${s.truck.chassis.body.getPosition().x.toFixed(0)}`).toBe(true);
    expect(s.result!.total).toBeGreaterThan(0);
    expect(s.result!.stars).toBeGreaterThan(0);
  }, 60000);

  it('splits evenly between pickup and trucks, and each has its own lesson and shape', () => {
    const roads = createDeliveryRoutes();
    expect(roads.filter((r) => r.delivery!.vehicle === 'pickup')).toHaveLength(6);
    expect(new Set(roads.map((r) => r.delivery!.idea)).size).toBe(12);
    expect(new Set(roads.flatMap((r) => r.features.map((f) => f.name))).size).toBe(roads.flatMap((r) => r.features).length);
    for (const biome of ['valley', 'desert', 'frost']) expect(roads.filter((r) => r.delivery!.biome === biome)).toHaveLength(4);
  });
});

describe('trucks', () => {
  const sprint = (v: VehicleId): number => {
    const s = empty(v);
    let n = 0;
    while (s.truck.forwardSpeed < 50 / 3.6 && n < 60 * STEP_HZ) {
      s.step({ gas: 1, brake: 0, tilt: 0 });
      n++;
    }
    return n / STEP_HZ;
  };
  const stopping = (v: VehicleId): number => {
    const s = empty(v);
    while (s.truck.forwardSpeed < 50 / 3.6) s.step({ gas: 1, brake: 0, tilt: 0 });
    const x = s.truck.chassis.body.getPosition().x;
    while (s.truck.forwardSpeed > 0.3) s.step({ gas: 0, brake: 1, tilt: 0 });
    return s.truck.chassis.body.getPosition().x - x;
  };

  it('take far longer than a pickup to get going and to stop', () => {
    expect(sprint('flatbed')).toBeGreaterThan(sprint('pickup') * 1.9);
    expect(sprint('artic')).toBeGreaterThan(sprint('flatbed'));
    for (const v of ['flatbed', 'artic'] as const) expect(stopping(v)).toBeGreaterThan(stopping('pickup') * 1.2);
  });

  it.each(VEHICLE_IDS)('the %s stands still and level when parked', (v) => {
    const s = empty(v);
    for (let i = 0; i < 4 * STEP_HZ; i++) s.step({ gas: 0, brake: 0, tilt: 0 });
    expect(Math.abs(s.truck.forwardSpeed)).toBeLessThan(0.02);
    expect(Math.abs(s.truck.chassis.body.getAngle())).toBeLessThan(0.03);
    expect(Math.abs(s.truck.fold)).toBeLessThan(0.05);
  });

  it('a trailer bends at the coupling over every bump, and stays attached', () => {
    const s = empty('artic');
    let most = 0;
    for (let i = 0; i < 40 * STEP_HZ; i++) {
      s.step({ gas: s.truck.forwardSpeed < 14 ? 1 : 0, brake: 0, tilt: 0 });
      most = Math.max(most, Math.abs(s.truck.fold));
      const { hitch, kingpin } = s.truck.spec.trailer!;
      const a = s.truck.chassis.body.getWorldPoint({ x: hitch[0], y: hitch[1] });
      const b = s.truck.trailer!.body.getWorldPoint({ x: kingpin[0], y: kingpin[1] });
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.12);
    }
    expect(most).toBeGreaterThan(0.05);
  });
});

describe('hazards', () => {
  it('jackknifes a loaded lorry that brakes hard on the ice, and not one that slowed down first', () => {
    const t = vehicleTuning('artic');
    const c = first('long-white');
    const load = pack(c, t);
    const fold = (cruise: number): number => {
      const s = new Simulation(createRoute('long-white'), t, load, toJob(c, 40));
      const ice = s.route.zones.find((z) => z.kind === 'ice')!;
      let most = 0;
      for (let i = 0; i < 120 * STEP_HZ && s.truck.chassis.body.getPosition().x < ice.to + 20; i++) {
        const x = s.truck.chassis.body.getPosition().x;
        const v = s.truck.forwardSpeed;
        const panic = cruise > 12 && x > ice.from + 12;
        s.step({ gas: v < cruise && x < ice.from - 25 ? 0.8 : v < 2 ? 0.5 : 0, brake: panic ? 1 : v > cruise ? 0.25 : 0, tilt: 0 });
        most = Math.max(most, Math.abs(s.truck.fold));
        if (panic && v < 0.3) break;
      }
      return most;
    };
    const calm = fold(7);
    const wild = fold(17);
    expect(calm).toBeLessThan(0.15);
    expect(wild).toBeGreaterThan(calm * 1.6);
    expect(wild).toBeGreaterThan(0.24);
  }, 60000);

  it('drops a pickup that dawdles at the broken bridge', () => {
    const { s, events } = deliver('gulch-jump', undefined, 8);
    expect(events).toContain('fallen');
    expect(s.finished).toBe(false);
  });

  it('drops a lorry that stops on the causeway', () => {
    const s = empty('artic', 'crumble-causeway');
    const events: HazardEvent[] = [];
    s.hazards.onEvent = (e) => events.push(e);
    const span = s.route.spans[1]!;
    for (let i = 0; i < 90 * STEP_HZ && !events.includes('fallen'); i++) {
      const x = s.truck.chassis.body.getPosition().x;
      s.step({ gas: x < span.from + 12 && s.truck.forwardSpeed < 12 ? 1 : 0, brake: x > span.from + 12 ? 1 : 0, tilt: 0 });
    }
    expect(events).toContain('collapse');
    expect(events).toContain('fallen');
  });

  it('sends a train through anyone parked on the crossing, and leaves the patient alone', () => {
    const s = empty('flatbed', 'cactus-crossing');
    const events: HazardEvent[] = [];
    s.hazards.onEvent = (e) => events.push(e);
    const at = s.route.crossings[0]!;
    for (let i = 0; i < 60 * STEP_HZ && !events.includes('trainHit'); i++) {
      const x = s.truck.chassis.body.getPosition().x;
      s.step({ gas: x < at - 1 && s.truck.forwardSpeed < 9 ? 1 : 0, brake: x > at - 1 && s.truck.forwardSpeed > 0.4 ? 1 : 0, tilt: 0 });
    }
    expect(events).toContain('trainHit');
    expect(deliver('cactus-crossing').events).not.toContain('trainHit');
  }, 60000);

  it('knocks a tall load off in the low tunnels, and lets a low one through', () => {
    const t = vehicleTuning('pickup');
    const c = CONTRACTS.find((k) => k.id === 'cold-drinks')!;
    const run = (plan: Plan): number => {
      const y = new Simulation(createRoute(c.route), t, null, toJob(c, 40));
      loadWithCrane(y, plan);
      const d = y.depart()!;
      const s = new Simulation(createRoute(c.route), t, d, toJob(c, 40));
      let hurt = 0;
      const tunnel = s.route.zones.find((z) => z.kind === 'tunnel')!;
      s.onDamage = (_, percent) => {
        const { x } = s.truck.chassis.body.getPosition();
        if (x > tunnel.from - 3 && x < tunnel.to + 5) hurt += percent;
      };
      driveTrip(s, 10);
      return hurt + s.cargo.filter((i) => i.lost).length * 100;
    };
    expect(run([[3, -1.9], [4, -1.0]])).toBeLessThan(25);
    // A crate, then a fridge stood on top of it.
    expect(run([[3, -1.2], [0, -1.2]])).toBeGreaterThan(60);
  }, 60000);

  it('slows a truck in the mud, more than plain drag would', () => {
    const s = empty('flatbed', 'timber-line');
    const mud = s.route.zones.find((z) => z.kind === 'mud')!;
    let fastest = 0;
    let slowest = 99;
    for (let i = 0; i < 90 * STEP_HZ && s.truck.chassis.body.getPosition().x < mud.to; i++) {
      s.step({ gas: s.truck.forwardSpeed < 12 ? 1 : 0, brake: 0, tilt: 0 });
      const { x } = s.truck.chassis.body.getPosition();
      if (x > mud.from - 6 && x < mud.from) fastest = s.truck.forwardSpeed;
      if (x > mud.from + 4) slowest = Math.min(slowest, s.truck.forwardSpeed);
    }
    expect(slowest).toBeLessThan(fastest * 0.8);
    expect(s.truck.chassis.body.getPosition().x).toBeGreaterThan(mud.to - 1);
  });
});

describe('every contract', () => {
  it.each(CONTRACTS.filter((c) => vehicleFor(c) !== 'pickup' || c.level >= 4).map((c) => [c.id, c] as const))('%s can be packed and delivered with some parts fitted', (_, c) => {
    const v = vehicleFor(c);
    const t = fit(vehicleTuning(v), all(2), createTuning(), v);
    const route = createRoute(c.route);
    const s = new Simulation(route, t, pack(c, t), toJob(c, 40));
    driveTrip(s, route.delivery!.cruise, 1, 220);
    expect(s.finished, `stopped at ${s.truck.chassis.body.getPosition().x.toFixed(0)}`).toBe(true);
    expect(s.result!.stars).toBeGreaterThan(0);
  }, 60000);
});

describe('the landing guide', () => {
  it('does not promise a log a gap it would snag in', () => {
    const s = new Simulation(createRoute('timber-line'), vehicleTuning('flatbed'), null, toJob(first('timber-line'), 40));
    const crane = s.crane!;
    const { bed } = VEHICLES.flatbed;
    const index = s.cargo.findIndex((i) => i.kind === 'log' && !s.cargo.some((o) => o !== i && Math.abs(o.body.getPosition().x - i.body.getPosition().x) < 1 && o.body.getPosition().y > i.body.getPosition().y));
    const log = s.cargo[index]!;
    const go = (x: number, y: number, seconds: number, grab = false): void => {
      for (let n = 0; n < seconds * STEP_HZ; n++) s.step(NO_INPUT, { ...NO_CRANE, nudgeX: x - crane.target.x, nudgeY: y - crane.target.y, grab: grab && n === 0 });
    };
    const p = log.body.getPosition();
    const at = { x: p.x, y: p.y };
    go(at.x, 4, 6);
    go(at.x, at.y + 0.4, 2);
    go(at.x, at.y + 0.4, 0.1, true);
    expect(crane.held).toBe(log);
    const high = crane.rail.y - 1;
    const deck = (gap: number): number => {
      go(at.x, high, 2);
      go(bed.to - log.def.size[0] / 2 - gap, high, 8);
      return crane.landing!.y;
    };
    const clear = deck(0.2);
    expect(deck(0)).toBeGreaterThan(clear + 0.8);
  });
});
