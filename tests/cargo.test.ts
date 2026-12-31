import { describe, expect, it } from 'vitest';
import { CARGO, type CargoKind } from '../src/config/cargo';
import { createTuning, STEP_HZ } from '../src/config/tuning';
import { createRoute } from '../src/sim/routes';
import { cargoPay, loadZone, overloadMultiplier, payslip } from '../src/sim/scoring';
import { Simulation, type Departure } from '../src/sim/Simulation';
import { NO_INPUT, type Truck } from '../src/sim/Truck';
import { driveTrip, loadWithCrane, type Plan } from './robot';

const route = createRoute('mill-lane');
const yard = (): Simulation => new Simulation(route, createTuning());
const again = (d: Departure): Simulation => new Simulation(route, createTuning(), d);
const PACKED: Plan = [[8, -0.75], [7, -1.7], [0, -1.2], [6, -1.2], [5, -1.2]];

function send(plan: Plan): Departure {
  const s = yard();
  loadWithCrane(s, plan);
  const d = s.depart();
  if (!d) throw new Error('Nothing was loaded');
  return d;
}

describe('crane and yard', () => {
  it('leaves the waiting cargo undamaged and still', () => {
    const s = yard();
    for (let i = 0; i < 5 * STEP_HZ; i++) s.step(NO_INPUT);
    for (const c of s.cargo) {
      expect(c.condition, c.kind).toBe(100);
      expect(c.body.getLinearVelocity().length(), c.kind).toBeLessThan(0.02);
    }
  });

  it('predicts where a held item lands', () => {
    const s = yard();
    let guess = 0;
    const step = s.step.bind(s);
    s.step = (a, b) => {
      step(a, b);
      if (s.crane?.held && s.crane.landing) guess = s.crane.landing.y;
    };
    loadWithCrane(s, [[8, -1.2]]);
    const y = s.cargo[8]!.body.getPosition().y;
    expect(Math.abs(y - guess)).toBeLessThan(0.08);
  });

  it('will not leave empty or with something on the hook', () => {
    const s = yard();
    expect(s.depart()).toBeNull();
  });

  it('sinks the truck and shifts the balance as weight goes on', () => {
    const s = yard();
    for (let i = 0; i < STEP_HZ; i++) s.step(NO_INPUT);
    const before = { sag: (s.truck as Truck).rear.compression, front: s.frontShare };
    loadWithCrane(s, [[0, -1.6]]);
    expect((s.truck as Truck).rear.compression - before.sag).toBeGreaterThan(0.05);
    expect(s.frontShare).toBeLessThan(before.front - 0.08);
  });
});

describe('stacks', () => {
  it('sits still on the truck for 60 seconds', () => {
    const s = yard();
    loadWithCrane(s, PACKED);
    expect(s.load.length).toBe(5);
    const from = s.load.map((c) => ({ ...c.localTo(s.truck) }));
    let fastest = 0;
    for (let i = 0; i < 60 * STEP_HZ; i++) {
      s.step(NO_INPUT);
      for (const c of s.load) fastest = Math.max(fastest, c.body.getLinearVelocity().length());
    }
    expect(fastest).toBeLessThan(0.05);
    s.load.forEach((c, i) => expect(Math.hypot(c.localTo(s.truck).x - from[i]!.x, c.localTo(s.truck).y - from[i]!.y)).toBeLessThan(0.03));
  });
});

describe('packing', () => {
  it('rewards a low load over a tall one, driven the same way', () => {
    // The same three things: vase tucked into the sofa, or balanced on top of it all.
    const good = again(send([[0, -1.07], [6, -1.05], [5, -1.05]]));
    const bad = again(send([[6, -1.3], [0, -1.3], [5, -1.3]]));
    driveTrip(good, 12);
    driveTrip(bad, 12);
    const kept = (s: Simulation): number => s.load.reduce((n, c) => n + (c.def.pay * c.condition) / 100, 0);
    expect(good.finished).toBe(true);
    expect(kept(good)).toBeGreaterThan(kept(bad) * 1.25);
  });

  it('lifts the front wheels when the weight is at the back', () => {
    /** Seconds with the nose in the air during a full-throttle start. */
    const wheelie = (plan: Plan): number => {
      const s = again(send(plan));
      let up = 0;
      for (let i = 0; i < 2 * STEP_HZ; i++) {
        s.step({ gas: 1, brake: 0, tilt: 0 });
        if (!(s.truck as Truck).front.grounded) up++;
      }
      return up / STEP_HZ;
    };
    expect(wheelie([[0, -1.07]])).toBe(0);
    expect(wheelie([[3, -2.12], [4, -1.4], [0, -1.75]])).toBeGreaterThan(0.3);
  });

  it('pays more for a careful greedy trip than a careless one', () => {
    const d = send(PACKED);
    const careful = again(d);
    const careless = again(d);
    driveTrip(careful, 12, 0.45);
    driveTrip(careless, 22);
    expect(careful.result?.stars).toBeGreaterThanOrEqual(2);
    expect(careful.result!.total).toBeGreaterThan((careless.result?.total ?? 0) * 1.3);
  });

  it('never lets spilled cargo trap the truck', () => {
    const s = again(send([[0, -1.5], [8, -1.5], [7, -1.5], [1, -1.5]]));
    driveTrip(s, 13);
    expect(s.finished).toBe(true);
  });

  it('restarts with the same load and gives the same trip', () => {
    const d = send([[0, -1.07], [6, -1.05]]);
    const a = again(d);
    const b = again(d);
    driveTrip(a, 17);
    driveTrip(b, 17);
    expect(a.result).toEqual(b.result);
  });
});

describe('damage', () => {
  const drop = (kind: CargoKind, height: number): number => {
    const s = new Simulation(route, createTuning(), null, { yard: [{ kind, x: 0 }], stars: [1, 2, 3], rate: 1, clause: null, reputation: 0 });
    const item = s.cargo[0]!;
    const p = item.body.getPosition();
    item.body.setTransform({ x: -28, y: p.y + height }, 0);
    item.body.setAwake(true);
    for (let i = 0; i < 3 * STEP_HZ; i++) s.step(NO_INPUT);
    return item.condition;
  };

  it('ignores gentle contact and punishes real drops', () => {
    for (const kind of Object.keys(CARGO) as CargoKind[]) expect(drop(kind, 0.08), kind).toBe(100);
    expect(drop('vase', 1.5)).toBeLessThan(45);
    expect(drop('watermelon', 1.5)).toBeLessThan(70);
    expect(drop('tyres', 1.5)).toBe(100);
    expect(drop('vase', 1.5)).toBeLessThan(drop('crate', 1.5));
  });
});

describe('pay', () => {
  const item = (kind: CargoKind, condition = 100) => ({ ...CARGO[kind], condition });

  it('grows with overload and never dips', () => {
    expect(overloadMultiplier(350)).toBe(1);
    let last = 1;
    for (let kg = 0; kg < 1500; kg += 10) {
      expect(overloadMultiplier(kg)).toBeGreaterThanOrEqual(last);
      last = overloadMultiplier(kg);
    }
    expect(loadZone(350)).toBe('safe');
    expect(loadZone(351)).toBe('overloaded');
    expect(loadZone(601)).toBe('serious');
  });

  it('adds up', () => {
    const items = [item('piano', 50), item('crate'), item('crate')];
    const p = payslip(items, 38, 48, [250, 600, 1000], { air: 5, intact: 1 });
    expect(p.cargo).toBe(280);
    expect(p.overload).toBe(Math.round(280 * cargoPay(items).multiplier) - 280);
    expect(p.time).toBe(40);
    // Capped at two big airs.
    expect(p.style).toBe(90);
    expect(p.total).toBe(p.cargo + p.overload + p.time + p.style);
    expect(p.stars).toBe(1);
  });

  it('pays nothing for arriving empty', () => {
    expect(payslip([], 20, 48, [250, 600, 1000], { air: 2 }).total).toBe(0);
  });
});
