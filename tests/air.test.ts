import { describe, expect, it } from 'vitest';
import { CONTRACTS, vehicleFor } from '../src/company/contracts';
import { fit, NO_UPGRADES } from '../src/company/upgrades';
import { CARGO, type CargoKind } from '../src/config/cargo';
import { createTuning, STEP_HZ } from '../src/config/tuning';
import { isPlane, vehicleTuning, VEHICLES } from '../src/config/vehicles';
import { autopilot } from '../src/sim/autopilot';
import { AIR_IDS, createRoute, createTestFlight, type AirRouteId } from '../src/sim/routes';
import { EMERGENCY_HOLD, Simulation } from '../src/sim/Simulation';
import { BULK, FLOCK, WARNING, type AirEvent } from '../src/sim/Skies';
import { NO_INPUT, type DriveInput } from '../src/sim/Truck';

type Load = readonly (readonly [CargoKind, number])[];
const homeOf = { prop: 'cumulus-hop', heavy: 'jetstream' } as const;
const LEVEL: Record<'prop' | 'heavy', Load> = { prop: [['piano', -2.6], ['drum', -0.9], ['piano', 0.8]], heavy: [['container', -6], ['container', -2.6], ['container', 0.8]] };
const REAR: Record<'prop' | 'heavy', Load> = { prop: [['drum', -3.5], ['piano', -1.9]], heavy: [['container', -7.8], ['container', -4.4]] };
const FRONT: Record<'prop' | 'heavy', Load> = { prop: [['drum', 1.4], ['piano', -0.1]], heavy: [['container', 2.8], ['container', -0.5]] };

/** On the ground with these things in the hold. */
function hangar(id: AirRouteId, load: Load): Simulation {
  const route = createRoute(id);
  const v = route.delivery!.vehicle;
  const s = new Simulation(route, fit(vehicleTuning(v), NO_UPGRADES, createTuning(), v), null, { yard: load.map(([kind], i) => ({ kind, x: 1 + i * 0.1 })), stars: [1, 2, 3], rate: 1, clause: null, reputation: 0 }, v);
  s.cargo.forEach((c, i) => {
    const at = s.truck.deck.body.getWorldPoint({ x: load[i]![1], y: c.def.size[1] / 2 + 0.02 });
    c.body.setTransform({ x: at.x, y: at.y }, s.truck.deck.body.getAngle());
    c.body.setLinearVelocity({ x: 0, y: 0 });
  });
  for (let i = 0; i < 1.5 * STEP_HZ; i++) s.step(NO_INPUT);
  return s;
}
function off(id: AirRouteId, load: Load): Simulation {
  const s = hangar(id, load);
  expect(s.depart(), `blocked: ${s.blocked}`).not.toBeNull();
  return s;
}
const run = (s: Simulation, seconds: number, how: (s: Simulation) => DriveInput, until: (s: Simulation) => boolean = () => false): number => {
  let n = 0;
  for (; n < seconds * STEP_HZ && !s.finished && !until(s); n++) s.step(how(s));
  return n / STEP_HZ;
};
/** Up to a good height, then hands off for a while. */
const handsOff = (id: AirRouteId, load: Load, seconds = 9): { climbed: number; stalled: number; s: Simulation } => {
  const s = off(id, load);
  const plane = s.plane!;
  run(s, 40, autopilot, () => plane.altitude > 24 || plane.wrecked);
  const y = plane.chassis.body.getPosition().y;
  let stalled = 0;
  let last = y;
  run(s, seconds, () => {
    stalled = Math.max(stalled, plane.stall);
    last = plane.chassis.body.getPosition().y;
    return { ...NO_INPUT, lever: 0.62 };
  });
  return { climbed: last - y, stalled, s };
};

describe('taking off', () => {
  const styles: Record<string, (s: Simulation) => DriveInput> = {
    'only the throttle': () => ({ gas: 1, brake: 0, tilt: 0 }),
    'throttle and nose up from the start': () => ({ gas: 1, brake: 0, tilt: 1 }),
    'pulling up when told to': (s) => ({ gas: 1, brake: 0, tilt: s.plane!.airspeed > s.plane!.stallSpeed * 1.08 && s.plane!.altitude < 12 ? 0.7 : 0 }),
  };
  for (const v of ['prop', 'heavy'] as const) {
    it.each(Object.entries(styles))(`the ${v} gets up first time with %s`, (_, how) => {
      const s = off(homeOf[v], LEVEL[v]);
      run(s, 20, how, () => s.plane!.altitude > 5);
      expect(s.plane!.altitude).toBeGreaterThan(5);
      expect(s.plane!.hull).toBe(100);
    });
  }
});

describe('balance', () => {
  it.each(['prop', 'heavy'] as const)('decides how the %s flies', (v) => {
    const level = handsOff(homeOf[v], LEVEL[v]);
    expect(Math.abs(level.climbed)).toBeLessThan(9);
    expect(level.stalled).toBeLessThan(0.2);
    // Left alone, weight at the back climbs away and weight at the front heads for the ground.
    const rear = handsOff(homeOf[v], REAR[v], 5);
    const front = handsOff(homeOf[v], FRONT[v], 5);
    expect(rear.s.tailHeavy).toBeGreaterThan(0.2);
    expect(rear.climbed).toBeGreaterThan(12);
    expect(front.climbed).toBeLessThan(-12);
  }, 30000);

  it('reads the same on the gauge as in the maths', () => {
    expect(hangar('cumulus-hop', REAR.prop).frontShare).toBeLessThan(0.4);
    expect(hangar('cumulus-hop', FRONT.prop).frontShare).toBeGreaterThan(0.6);
    expect(Math.abs(hangar('cumulus-hop', LEVEL.prop).frontShare - 0.5)).toBeLessThan(0.1);
  });
});

describe('the hold', () => {
  it('will not shut on something too tall', () => {
    const s = hangar('cumulus-hop', [['piano', -0.8]]);
    expect(s.blocked).toBeNull();
    const tall = hangar('cumulus-hop', [['fridge', -1.2]]);
    const f = tall.cargo[0]!;
    const on = tall.truck.deck.body.getWorldPoint({ x: -1.2, y: 1.7 });
    f.body.setTransform({ x: on.x, y: on.y }, 0);
    expect(tall.blocked).toBe('tall');
  });

  it('lets a load slide when the nose goes down, and keeps it still when flown gently', () => {
    const slid = (how: (s: Simulation) => DriveInput): number => {
      const s = off('cumulus-hop', [['crate', -2.5], ['crate', -1], ['crate', 0.5]]);
      run(s, 40, autopilot, () => s.plane!.altitude > 24);
      const from = s.cargo.map((c) => c.localTo(s.truck).x);
      let most = 0;
      run(s, 7, (now) => {
        most = Math.max(most, ...s.cargo.map((c, i) => Math.abs(c.localTo(s.truck).x - from[i]!)));
        return how(now);
      }, () => s.plane!.wrecked);
      return most;
    };
    const still = slid(() => ({ ...NO_INPUT, lever: 0.62 }));
    expect(still).toBeLessThan(0.12);
    expect(slid(() => ({ ...NO_INPUT, lever: 0.62, tilt: -0.8 }))).toBeGreaterThan(0.3);
  }, 20000);
});

describe('traffic', () => {
  it('has three routes in each region, with birds and planes among them', () => {
    const routes = AIR_IDS.map(createRoute);
    for (const biome of ['cloud', 'peaks']) expect(routes.filter((r) => r.delivery!.biome === biome)).toHaveLength(3);
    const kinds = routes.flatMap((r) => r.air!.traffic.map((t) => t.kind));
    expect(kinds).toContain('birds');
    expect(kinds).toContain('plane');
  });

  it.each(AIR_IDS.filter((id) => createRoute(id).air!.traffic.length))('on %s always gives at least 1.5 seconds of warning and room to dodge', (id) => {
    const v = createRoute(id).delivery!.vehicle as 'prop' | 'heavy';
    const s = off(id, LEVEL[v]);
    const plane = s.plane!;
    const events: AirEvent[] = [];
    const warned: number[] = [];
    s.skies!.onEvent = (e) => {
      events.push(e);
      if (e !== 'birds' && e !== 'plane') return;
      const t = s.skies!.traffic.filter((c) => c.state === 'coming').at(-1)!;
      // Flat out from the moment it is seen: still the full warning.
      const closing = Math.max(plane.chassis.body.getLinearVelocity().x, 30) + (e === 'birds' ? 7 : 24);
      warned.push((t.x - plane.chassis.body.getPosition().x - plane.spec.nose) / closing);
      let ground = -Infinity;
      const p = plane.chassis.body.getPosition().x;
      for (let x = p; x < t.x; x += 6) ground = Math.max(ground, s.route.heightAt(x));
      const over = s.route.air!.ceiling - (t.y + BULK[t.kind]);
      expect(Math.max(over, t.y - BULK[t.kind] - ground)).toBeGreaterThan(8);
    };
    run(s, 170, autopilot, () => plane.wrecked);
    expect(s.finished).toBe(true);
    expect(warned.length).toBeGreaterThan(0);
    for (const w of warned) expect(w).toBeGreaterThan(1.5);
    // Someone who heeds the warning is never touched.
    expect(events).not.toContain('birdHit');
    expect(events).not.toContain('planeHit');
    expect(plane.hull).toBeGreaterThan(80);
  }, 40000);

  it('does harm if you ignore it', () => {
    const s = off('goose-alley', LEVEL.prop);
    run(s, 40, autopilot, () => s.skies!.traffic.some((t) => t.state === 'coming'));
    const t = s.skies!.traffic.find((c) => c.state === 'coming')!;
    let hits = 0;
    s.skies!.onEvent = (e) => (hits += e === 'birdHit' ? 1 : 0);
    run(s, WARNING.birds + 2, () => {
      t.y = s.truck.chassis.body.getPosition().y + 0.8;
      return { ...NO_INPUT, lever: 0.6 };
    });
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThanOrEqual(FLOCK.length);
    expect(s.plane!.hull).toBeLessThan(95);
  });
});

describe('damage', () => {
  it('weakens the plane, takes the door, then the engine', () => {
    const s = off('cumulus-hop', LEVEL.prop);
    run(s, 40, autopilot, () => s.plane!.altitude > 20);
    s.plane!.harm(60);
    s.step(NO_INPUT);
    expect(s.plane!.doorOpen).toBe(true);
    expect(s.plane!.engineOut).toBe(false);
    s.plane!.harm(20);
    s.step(NO_INPUT);
    expect(s.plane!.engineOut).toBe(true);
    run(s, 2, () => ({ gas: 1, brake: 0, tilt: 0 }));
    expect(s.plane!.throttle).toBeLessThan(0.1);
  });

  it('an emergency landing on a spare runway still pays part of the fee', () => {
    const s = off('cumulus-hop', LEVEL.prop);
    const field = s.route.air!.fields[0]!;
    const plane = s.plane!;
    const full = s.payNow();
    run(s, 60, autopilot, () => plane.chassis.body.getPosition().x > field.from - 250);
    plane.harm(80);
    run(s, 40, () => autopilot(s), () => plane.wrecked);
    expect(plane.wrecked).toBe(false);
    expect(s.finished).toBe(true);
    expect(s.result!.emergency).toBe(true);
    expect(s.result!.total).toBeGreaterThan(0);
    expect(s.result!.total).toBeLessThan(full * 0.7);
  });

  it('gives up only when the brake is held, not when the plane happens to stop', () => {
    const s = off('cumulus-hop', LEVEL.prop);
    s.flown = true;
    run(s, 4, () => NO_INPUT);
    expect(s.finished).toBe(false);
    run(s, EMERGENCY_HOLD + 0.5, () => ({ gas: 0, brake: 1, tilt: 0 }));
  });
});

describe('the end of a flight', () => {
  it('sends an overshoot round again instead of ending the trip', () => {
    const s = off('cumulus-hop', LEVEL.prop);
    const plane = s.plane!;
    let around = 0;
    s.skies!.onEvent = (e) => (around += e === 'around' ? 1 : 0);
    const { strip } = s.route.air!;
    run(s, 90, () => (plane.chassis.body.getPosition().x < strip.from - 60 ? autopilot(s) : { ...NO_INPUT, lever: 0.7, tilt: plane.altitude < 14 ? 0.5 : 0 }), () => around > 0 || plane.wrecked);
    expect(around).toBe(1);
    expect(plane.chassis.body.getPosition().x).toBeLessThan(strip.from);
    run(s, 80, autopilot, () => plane.wrecked);
    expect(s.finished).toBe(true);
    expect(s.result!.emergency ?? false).toBe(false);
  }, 20000);

  it.each(['prop', 'heavy'] as const)('the %s can prove itself on the test flight', (v) => {
    const s = new Simulation(createTestFlight(), vehicleTuning(v), null, null, v);
    run(s, 150, autopilot, () => s.plane!.wrecked);
    expect(s.finished).toBe(true);
  }, 20000);
});

it('planes only get jobs that need a plane, and those jobs fit through the hatch', () => {
  for (const c of CONTRACTS.filter((j) => isPlane(vehicleFor(j)))) {
    const { wing } = VEHICLES[vehicleFor(c)];
    for (const kind of c.cargo) expect(Math.min(...CARGO[kind].size), `${kind} for ${c.id}`).toBeLessThan(wing!.roof);
  }
});
