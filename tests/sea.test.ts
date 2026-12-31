import { describe, expect, it } from 'vitest';
import { fit, NO_UPGRADES } from '../src/company/upgrades';
import { CARGO, type CargoKind } from '../src/config/cargo';
import { createTuning, STEP_HZ } from '../src/config/tuning';
import { vehicleTuning, type VehicleId } from '../src/config/vehicles';
import { Sea } from '../src/sim/Sea';
import { createDeliveryRoutes, createRoute, createSeaTrial, SEA_IDS, type SeaRouteId } from '../src/sim/routes';
import { Simulation } from '../src/sim/Simulation';
import { NO_INPUT } from '../src/sim/Truck';
import type { SeaEvent } from '../src/sim/Waters';
import { deliver } from './haul';

const RUN = { gas: 1, brake: 0, tilt: 0 };
const homeOf = { coaster: 'lagoon-run', barge: 'reef-road' } as const;

/** A boat with these things on deck, still tied up. */
function moored(v: 'coaster' | 'barge', load: readonly (readonly [CargoKind, number])[] = [], levels = NO_UPGRADES): Simulation {
  const s = new Simulation(createRoute(homeOf[v]), fit(vehicleTuning(v), levels, createTuning(), v), null, { yard: load.map(([kind], i) => ({ kind, x: 1 + i * 0.1 })), stars: [1, 2, 3], rate: 1, clause: null, reputation: 0 }, v);
  s.cargo.forEach((c, i) => {
    const at = s.truck.deck.body.getWorldPoint({ x: load[i]![1], y: c.def.size[1] / 2 + 0.02 });
    c.body.setTransform({ x: at.x, y: at.y }, s.truck.deck.body.getAngle());
    c.body.setLinearVelocity({ x: 0, y: 0 });
  });
  return s;
}
const settle = (s: Simulation, seconds: number, each: () => void = () => undefined): void => {
  for (let i = 0; i < seconds * STEP_HZ; i++) {
    s.step(NO_INPUT);
    each();
  }
};
const degrees = (s: Simulation): number => (s.truck.chassis.body.getAngle() * 180) / Math.PI;
/** Average lean over a few waves. */
const lean = (s: Simulation): number => {
  settle(s, 8);
  let sum = 0;
  let n = 0;
  settle(s, 6, () => {
    sum += degrees(s);
    n++;
  });
  return sum / n;
};
/** Out in open water at `x`, with nothing aboard. */
function adrift(id: SeaRouteId, x: number, v: VehicleId = createRoute(id).delivery!.vehicle): Simulation {
  const s = new Simulation(createRoute(id), vehicleTuning(v), null, null, v);
  s.boat!.moor(null);
  s.phase = 'driving';
  const { body } = s.truck.chassis;
  const p = body.getPosition();
  body.setPosition({ x, y: p.y + s.surfaceAt(x) - s.surfaceAt(p.x) });
  return s;
}

describe('the sea', () => {
  it('is the same wave at the same place and time, every time', () => {
    const info = createRoute('cape-calamity').sea!;
    const [a, b] = [new Sea(info), new Sea(info)];
    for (let i = 0; i < 900; i++) a.step();
    b.time = a.time;
    for (let x = 0; x < 500; x += 17) expect(a.heightAt(x)).toBe(b.heightAt(x));
  });

  it('rises and falls with the tide, and says which', () => {
    const sea = new Sea(createRoute('tidewater-flats').sea!);
    let [low, high] = [9, -9];
    for (let i = 0; i < 40 * STEP_HZ; i++) {
      const before = sea.level;
      const { rising } = sea;
      sea.step();
      if (Math.abs(sea.level - before) > 1e-5) expect(sea.level > before).toBe(rising);
      low = Math.min(low, sea.level);
      high = Math.max(high, sea.level);
    }
    expect(high - low).toBeGreaterThan(1.2);
  });

  it('pulls a boat towards a waking whirlpool from both sides', () => {
    const { whirls } = createRoute('the-corkscrews').sea!;
    const w = whirls.at(-1)!;
    for (const side of [-1, 1]) {
      const s = adrift('the-corkscrews', w.x + side * w.radius);
      while (s.sea!.awake(w) < 0.9) s.sea!.step();
      settle(s, 2.5);
      expect(s.truck.chassis.body.getLinearVelocity().x * -side).toBeGreaterThan(0.5);
    }
  });
});

describe('boats', () => {
  it.each(['coaster', 'barge'] as const)('an empty %s floats steadily where it was tied up', (v) => {
    const s = moored(v);
    settle(s, 6);
    const ys: number[] = [];
    const angles: number[] = [];
    settle(s, 10, () => {
      ys.push(s.truck.chassis.body.getPosition().y);
      angles.push(degrees(s));
    });
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.2);
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(3);
    expect(Math.abs(angles[0]!)).toBeLessThan(4);
    expect(Math.abs(s.truck.chassis.body.getPosition().x)).toBeLessThan(0.3);
    expect(s.boat!.bilge).toBe(0);
  });

  it('sits deeper with cargo, and leans towards the heavy end', () => {
    const empty = moored('coaster');
    settle(empty, 10);
    const level = moored('coaster', [['piano', -3.4], ['piano', -1.6], ['piano', 0.2]]);
    const stern = moored('coaster', [['container', -3.2]]);
    const flat = lean(level);
    expect(level.truck.chassis.body.getPosition().y).toBeLessThan(empty.truck.chassis.body.getPosition().y - 0.1);
    expect(Math.abs(flat)).toBeLessThan(4);
    expect(lean(stern)).toBeGreaterThan(flat + 3);
    // The panel in the yard says so too.
    expect(stern.frontShare).toBeLessThan(level.frontShare - 0.1);
  });

  it('goes down by the stern with too much on it, and not with the same weight spread out', () => {
    const bad = moored('coaster', [['drum', -4], ['drum', -2.6]]);
    settle(bad, 25);
    expect(bad.boat!.swamped).toBeGreaterThan(0.5);
    const good = moored('barge', [['drum', -7], ['drum', -1]]);
    settle(good, 25);
    expect(good.boat!.swamped).toBe(0);
  });

  it('floats higher with more buoyancy', () => {
    const load = [['container', -2]] as const;
    const stock = moored('coaster', load);
    const better = moored('coaster', load, { ...NO_UPGRADES, capacity: 5 });
    settle(stock, 10);
    settle(better, 10);
    expect(better.truck.chassis.body.getPosition().y).toBeGreaterThan(stock.truck.chassis.body.getPosition().y + 0.05);
  });

  it('pushes off, coasts, and backs up to a stop', () => {
    const s = adrift('lagoon-run', 40);
    for (let i = 0; i < 8 * STEP_HZ; i++) s.step(RUN);
    const { forwardSpeed } = s.truck;
    expect(forwardSpeed).toBeGreaterThan(5);
    settle(s, 2);
    expect(s.truck.forwardSpeed).toBeGreaterThan(1);
    for (let i = 0; i < 6 * STEP_HZ; i++) s.step({ gas: 0, brake: 1, tilt: 0 });
    expect(s.truck.forwardSpeed).toBeLessThan(0);
  });

  it('is holed by a hard knock, and not by a gentle one', () => {
    const log = createRoute('driftwood-strait').sea!.drift[0]!;
    // The same log met at five different moments of the swell.
    const holed = (speed: number): number => [0, 1.3, 2.6, 3.9, 5.2].filter((clock) => {
      const s = adrift('driftwood-strait', log.x - 11);
      s.sea!.time = clock;
      s.truck.chassis.body.setLinearVelocity({ x: speed, y: 0 });
      const said: SeaEvent[] = [];
      s.waters!.onEvent = (e) => said.push(e);
      for (let i = 0; i < 2 * STEP_HZ; i++) s.step({ gas: s.truck.forwardSpeed < speed ? 1 : 0, brake: 0, tilt: 0 });
      return said.includes('holed');
    }).length;
    expect(holed(3.5)).toBe(0);
    expect(holed(10)).toBeGreaterThanOrEqual(3);
  });

  it('runs aground at low tide, and floats off again', () => {
    const route = createRoute('tidewater-flats');
    const bar = route.features[1]!.x + 18;
    const s = adrift('tidewater-flats', bar);
    let stuck = false;
    for (let i = 0; i < 45 * STEP_HZ; i++) {
      s.step(RUN);
      stuck ||= s.waters!.stranded;
    }
    expect(stuck).toBe(true);
    expect(s.truck.chassis.body.getPosition().x).toBeGreaterThan(bar + 40);
  });
});

describe('cargo in the water', () => {
  it('floats or sinks by weight and size', () => {
    const sunk: CargoKind[] = [];
    const afloat: CargoKind[] = [];
    for (const kind of Object.keys(CARGO) as CargoKind[]) {
      const s = moored('coaster', [[kind, 0]]);
      const item = s.cargo[0]!;
      item.body.setTransform({ x: 32, y: 0 }, 0);
      item.spill();
      settle(s, 14);
      const top = item.body.getPosition().y + item.def.size[1] / 2;
      (top < s.surfaceAt(32) - 0.4 ? sunk : afloat).push(kind);
      expect(item.floats).toBe(afloat.includes(kind));
    }
    expect(afloat).toEqual(expect.arrayContaining(['crate', 'barrel', 'boat', 'log', 'watermelon']));
    expect(sunk).toEqual(expect.arrayContaining(['piano', 'statue', 'girder', 'drum']));
  });
});

describe('the six crossings', () => {
  it.each(SEA_IDS)('%s can be delivered by a stock boat', (id) => {
    const { s } = deliver(id);
    expect(s.finished, `stopped at ${s.truck.chassis.body.getPosition().x.toFixed(0)}`).toBe(true);
    expect(s.result!.stars).toBeGreaterThan(0);
    expect(s.boat!.sunk).toBe(false);
  }, 60000);

  it('three to a region, each with its own lesson', () => {
    const seas = createDeliveryRoutes().filter((r) => r.sea);
    expect(seas).toHaveLength(6);
    expect(new Set(seas.map((r) => r.delivery!.idea)).size).toBe(6);
    for (const biome of ['coral', 'storm']) expect(seas.filter((r) => r.delivery!.biome === biome)).toHaveLength(3);
  });

  it('full speed through the storm ends badly', () => {
    const { s } = deliver('cape-calamity');
    const reckless = adrift('cape-calamity', 120);
    for (let i = 0; i < 60 * STEP_HZ && !reckless.boat!.sunk; i++) reckless.step(RUN);
    expect(s.finished).toBe(true);
    expect(reckless.boat!.bilge).toBeGreaterThan(4000);
  }, 60000);

  it('has a trial bay both boats can cross', () => {
    for (const v of ['coaster', 'barge'] as const) {
      const s = new Simulation(createSeaTrial(), vehicleTuning(v), null, null, v);
      for (let i = 0; i < 120 * STEP_HZ && !s.finished; i++) s.step({ gas: s.truck.forwardSpeed < 7 ? 1 : 0, brake: 0, tilt: 0 });
      expect(s.finished, v).toBe(true);
    }
  }, 30000);
});
