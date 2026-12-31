import { describe, expect, it } from 'vitest';
import { BOX_IDS, BOXES, CARGO, layOut, POPPED, type CargoKind } from '../src/config/cargo';
import { STEP_HZ } from '../src/config/tuning';
import { vehicleTuning } from '../src/config/vehicles';
import { ODD, type OddEvent } from '../src/sim/Oddities';
import { createRoute, type RouteId } from '../src/sim/routes';
import { Simulation, type Job } from '../src/sim/Simulation';
import { driveTrip, loadWithCrane, type Plan } from './robot';

interface Log { readonly at: number; readonly e: OddEvent; readonly by: CargoKind }

/** Loads for real, then drives, keeping note of every warning and every event. */
function trip(route: RouteId, kinds: readonly CargoKind[], plan: Plan, cruise: number, extra: Partial<Job> = {}) {
  const r = createRoute(route);
  const t = vehicleTuning(r.delivery!.vehicle);
  const job: Job = { yard: layOut(kinds), rate: 1, clause: null, reputation: 0, stars: [1, 2, 3], ...extra };
  const yard = new Simulation(r, t, null, job);
  loadWithCrane(yard, plan);
  const s = new Simulation(r, t, yard.depart(), job);
  const log: Log[] = [];
  /** Seconds a warning about each kind had been showing when something happened. */
  const warned = new Map<CargoKind, number>();
  const notice: number[] = [];
  s.odd!.onEvent = (e, item) => {
    log.push({ at: s.stats.time, e, by: item.kind });
    if (['wake', 'popped', 'burst', 'slide', 'cat', 'grab'].includes(e)) notice.push(warned.get(item.kind) ?? 0);
  };
  const step = s.step.bind(s);
  s.step = (...a) => {
    for (const c of s.cargo.concat(s.odd!.scrap)) if (c.mood) warned.set(c.kind, (warned.get(c.kind) ?? 0) + 1 / STEP_HZ);
    step(...a);
    for (const k of warned.keys()) if (!s.cargo.concat(s.odd!.scrap).some((c) => c.kind === k && c.mood)) warned.set(k, 0);
  };
  driveTrip(s, cruise);
  const did = (e: OddEvent): Log | undefined => log.find((l) => l.e === e);
  return { s, log, did, notice, of: (k: CargoKind) => s.cargo.find((c) => c.kind === k)! };
}

describe('cargo with ideas', () => {
  it('lets a bear sleep through a careful trip, and wakes it on a rough one', () => {
    const calm = trip('mill-lane', ['bear', 'crate'], [[0, -1.6], [1, -0.7]], 12);
    expect(calm.did('wake')).toBeUndefined();
    const rough = trip('quarry-road', ['bear', 'crate'], [[0, -1.6], [1, -0.7]], 17);
    expect(rough.did('wake')).toBeDefined();
    expect(Math.min(...rough.notice)).toBeGreaterThan(1);
  }, 30000);

  it('has an awake bear hold on to its neighbour, for a price', () => {
    const { s, of, did } = trip('quarry-road', ['bear', 'crate'], [[0, -1.6], [1, -0.7]], 17);
    expect(did('wake')).toBeDefined();
    expect(s.odd!.story.join()).toContain('hugged the crate');
    expect(of('bear').lost).toBe(false);
    expect(of('crate').lost).toBe(false);
  }, 30000);

  it('pops popcorn by the engine but not by the tailgate', () => {
    const cold = trip('lowbridge-canyon', ['popcorn', 'crate'], [[0, -2.1], [1, -0.8]], 14);
    expect(cold.did('popped')).toBeUndefined();
    const hot = trip('lowbridge-canyon', ['popcorn', 'crate'], [[0, -0.75], [1, -1.9]], 14);
    expect(hot.did('popped')).toBeDefined();
    expect(Math.min(...hot.notice)).toBeGreaterThan(3);
    expect(hot.of('popcorn').def).toMatchObject({ pay: POPPED.pay, size: POPPED.size });
    expect(hot.s.result!.cargo).toBeGreaterThan(cold.s.result!.cargo + 100);
  }, 30000);

  it('takes weight off with balloons, and puts the truck down again when there are too many', () => {
    const b = (n: number): CargoKind[] => Array.from({ length: n }, () => 'balloons');
    const spots = (n: number): Plan => b(n).map((_, i) => [i, -2.25 + (i % 4) * 0.57] as const);
    const some = trip('mill-lane', b(3), spots(3), 13);
    expect(some.did('burst')).toBeUndefined();
    expect(some.s.result).not.toBeNull();
    const many = trip('mill-lane', b(6), spots(6), 13);
    expect(many.s.stats.longestAir).toBeGreaterThan(2);
    expect(many.did('burst')).toBeDefined();
    expect(Math.min(...many.notice)).toBeGreaterThan(1.5);
    expect(many.s.result).not.toBeNull();
  }, 30000);

  it('sends the cat after the fish, unless something tall or soft is in the way', () => {
    const open = trip('mill-lane', ['cat', 'fishbowl'], [[0, -2.1], [1, -0.7]], 12);
    expect(open.did('paw')).toBeDefined();
    expect(open.of('fishbowl').condition).toBeLessThan(80);
    expect(open.of('fishbowl').condition).toBeGreaterThanOrEqual(ODD.cat.spare - 1);
    const wall = trip('mill-lane', ['cat', 'fridge', 'fishbowl'], [[0, -2.2], [1, -1.4], [2, -0.65]], 12);
    expect(wall.did('paw')).toBeUndefined();
  }, 30000);

  it('has the cat think about it before every hop', () => {
    const { did } = trip('lagoon-run', ['cat', 'crate', 'fishbowl'], [[0, -3.8], [1, -1.8], [2, 0.4]], 8.5);
    expect(did('cat')!.at).toBeGreaterThan(2);
  }, 30000);

  it('puts the cat to sleep on a sofa', () => {
    const { did, of } = trip('lagoon-run', ['cat', 'sofa', 'fishbowl'], [[0, -3.8], [1, -1.8], [2, 0.4]], 8.5);
    expect(did('nap')).toBeDefined();
    expect(did('paw')).toBeUndefined();
    expect(of('fishbowl').condition).toBeGreaterThan(90);
  }, 30000);

  it('grabs scrap when passing slowly, and not when passing fast', () => {
    const slow = trip('mill-lane', ['magnet', 'barrel'], [[0, -1.5], [1, -0.5]], 9);
    expect(slow.s.cargo.filter((c) => c.bonus).length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...slow.notice)).toBeGreaterThan(1);
    // Extra scrap never counts against you.
    expect(slow.s.sent).toBe(2);
    const fast = trip('mill-lane', ['magnet', 'barrel'], [[0, -1.5], [1, -0.5]], 14);
    expect(fast.s.cargo.some((c) => c.bonus)).toBe(false);
    expect(fast.did('missed')).toBeDefined();
  }, 30000);

  it('keeps a barrel against a magnet', () => {
    const { of } = trip('quarry-road', ['magnet', 'barrel'], [[0, -1.5], [1, -0.5]], 15);
    expect(of('barrel').lost).toBe(false);
  }, 30000);

  it('forgives careful drivers with cake, and nobody else', () => {
    expect(trip('mill-lane', ['cake'], [[0, -1.3]], 12).of('cake').condition).toBeGreaterThan(97);
    const rough = trip('mill-lane', ['cake'], [[0, -1.3]], 17);
    expect(rough.did('slide')).toBeDefined();
    expect(Math.min(...rough.notice)).toBeGreaterThan(1);
    expect(rough.of('cake').condition).toBeLessThan(90);
  }, 30000);

  it('does the same thing every time', () => {
    const run = (): unknown => trip('quarry-road', ['bear', 'crate'], [[0, -1.6], [1, -0.7]], 17).log;
    expect(run()).toEqual(run());
  }, 30000);
});

describe('twists', () => {
  it('stops without brakes, but takes far longer about it', () => {
    const rolling = (extra: Partial<Job>): number => {
      const r = createRoute('mill-lane');
      const job: Job = { yard: layOut(['crate']), rate: 1, clause: null, reputation: 0, stars: [1, 2, 3], ...extra };
      const a = new Simulation(r, vehicleTuning('pickup'), null, job);
      loadWithCrane(a, [[0, -1.2]]);
      const s = new Simulation(r, vehicleTuning('pickup'), a.depart(), job);
      while (s.truck.forwardSpeed < 8) s.step({ gas: 1, brake: 0, tilt: 0 });
      const from = s.truck.chassis.body.getPosition().x;
      for (let i = 0; i < 20 * STEP_HZ && s.truck.forwardSpeed > 0.7; i++) s.step({ gas: 0, brake: 1, tilt: 0 });
      expect(s.truck.forwardSpeed).toBeLessThan(0.75);
      return s.truck.chassis.body.getPosition().x - from;
    };
    expect(rolling({ modifier: 'nobrakes' })).toBeGreaterThan(rolling({}) * 2.5);
  }, 30000);

  it('doubles the weight of everything', () => {
    const r = createRoute('mill-lane');
    const s = new Simulation(r, vehicleTuning('pickup'), null, { yard: layOut(['crate', 'bear']), rate: 1, clause: null, reputation: 0, stars: [1, 2, 3], modifier: 'double' });
    expect(s.cargo.map((c) => c.def.mass)).toEqual([CARGO.crate.mass * 2, CARGO.bear.mass * 2]);
    expect(s.cargo[0]!.body.getMass()).toBeCloseTo(CARGO.crate.mass * 2);
  });

  it('gives every mystery box its own weight, so it can be told apart on the hook', () => {
    const kg = BOX_IDS.map((b) => BOXES[b].def.mass);
    expect(new Set(kg).size).toBe(BOX_IDS.length);
    const r = createRoute('mill-lane');
    const s = new Simulation(r, vehicleTuning('pickup'), null, { yard: [{ kind: 'mystery', x: 1, box: 'anvil' }], rate: 1, clause: null, reputation: 0, stars: [1, 2, 3] });
    loadWithCrane(s, [[0, -1.2]]);
    const d = s.depart()!;
    expect(d.cargo[0]!.box).toBe('anvil');
    expect(new Simulation(r, vehicleTuning('pickup'), d).cargo[0]!.def.mass).toBe(330);
  });
});
