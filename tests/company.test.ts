import { describe, expect, it } from 'vitest';
import { buy, buyVehicle, cleanName, DEFAULT_NAME, LEVELS, levelOf, newCompany, nextLevel, reputationBonus, saleState, settle, upgradeCost } from '../src/company/company';
import { CONTRACTS, offers, ROUTE_LEVEL, starTargets, toJob, vehicleFor } from '../src/company/contracts';
import { fit, NO_UPGRADES, stats, UPGRADE_COST, UPGRADE_IDS, type UpgradeId, type Upgrades } from '../src/company/upgrades';
import { VEHICLES, vehicleTuning, type VehicleId } from '../src/config/vehicles';
import { CARGO } from '../src/config/cargo';
import { createTuning, STEP_HZ, type Tuning } from '../src/config/tuning';
import { createDeliveryRoutes, createRoute } from '../src/sim/routes';
import { Simulation, type Departure } from '../src/sim/Simulation';
import { NO_INPUT, type Truck } from '../src/sim/Truck';
import { driveTrip, loadWithCrane, type Plan } from './robot';

const routes = createDeliveryRoutes();
const CREW = [['pickup'], ['pickup', 'flatbed'], ['pickup', 'flatbed', 'artic']] as const;
const mill = createRoute('mill-lane');
const quarry = createRoute('quarry-road');
const tuned = (u: Partial<Upgrades> = {}): Tuning => fit(createTuning(), { ...NO_UPGRADES, ...u }, createTuning());
const all = (n: number): Upgrades => Object.fromEntries(UPGRADE_IDS.map((id) => [id, n])) as Upgrades;
const trio: Plan = [[0, -1.07], [6, -1.05], [5, -1.05]];
function send(route: typeof mill, t: Tuning, plan: Plan): Departure {
  const s = new Simulation(route, t);
  loadWithCrane(s, plan);
  const d = s.depart();
  if (!d) throw new Error('Nothing was loaded');
  return d;
}

describe('company', () => {
  it('books pay, stars and reputation, and levels up', () => {
    const c = newCompany();
    expect(settle(c, 500, 2)).toEqual({ reputation: 4, levelBefore: 1, levelAfter: 1 });
    expect(settle(c, 300, 1)).toEqual({ reputation: 1, levelBefore: 1, levelAfter: 2 });
    expect(c).toMatchObject({ money: 800, stars: 3, trips: 2, reputation: 45 });
    settle(c, 0, 0);
    expect(c.reputation).toBe(41);
    expect(reputationBonus(40)).toBe(0);
    expect(reputationBonus(100)).toBe(0.2);
    expect(levelOf(1e6)).toBe(LEVELS.length);
    expect(nextLevel(3)).toMatchObject({ have: 0, need: 13 });
    expect(nextLevel(1e6).need).toBeNull();
  });

  it('only sells what you can afford, up to level five', () => {
    const c = newCompany();
    c.money = UPGRADE_COST[0] - 1;
    expect(buy(c, 'engine')).toBe(false);
    c.money = UPGRADE_COST.reduce((a, b) => a + b, 0);
    for (let i = 0; i < 5; i++) expect(buy(c, 'engine')).toBe(true);
    expect(c.money).toBe(0);
    c.money = 1e6;
    expect(buy(c, 'engine')).toBe(false);
    expect(c.money).toBe(1e6);
  });

  it('sells vehicles by level and price, with their own parts at their own prices', () => {
    const c = newCompany();
    c.money = 1e5;
    expect(saleState(c, 'flatbed')).toBe('locked');
    expect(buyVehicle(c, 'flatbed')).toBe(false);
    c.stars = 16;
    expect(buyVehicle(c, 'flatbed')).toBe(true);
    expect(buyVehicle(c, 'flatbed')).toBe(false);
    expect(c).toMatchObject({ money: 1e5 - VEHICLES.flatbed.price, vehicle: 'flatbed' });
    expect(buy(c, 'engine', 'artic')).toBe(false);
    expect(upgradeCost(c, 'engine', 'flatbed')).toBe(UPGRADE_COST[0] * VEHICLES.flatbed.partsCost);
    expect(buy(c, 'engine', 'flatbed')).toBe(true);
    expect(c.fleet.flatbed?.engine).toBe(1);
    expect(c.fleet.pickup.engine).toBe(0);
    c.stars = 62;
    c.money = VEHICLES.artic.price - 1;
    expect(saleState(c, 'artic')).toBe('short');
  });

  it('tidies names', () => {
    expect(cleanName('   ')).toBe(DEFAULT_NAME);
    expect(cleanName('  Bump   &  Sons ')).toBe('Bump & Sons');
    expect(cleanName('x'.repeat(99)).length).toBeLessThanOrEqual(20);
  });
});

describe('contracts', () => {
  it('always offers three different jobs on open roads', () => {
    for (let level = 1; level <= LEVELS.length; level++) {
      const seen = new Set<string>();
      for (let trips = 0; trips < 40; trips++) {
        const owned = CREW[trips % 3]!;
        const board = offers(level, trips, owned);
        expect(new Set(board.map((c) => c.id)).size, `level ${level}, trip ${trips}`).toBe(3);
        // Nobody is offered a job they have no truck for, and no truck sits idle once its roads are open.
        for (const c of board) expect(owned).toContain(vehicleFor(c));
        for (const v of owned) if (level >= VEHICLES[v].level) expect(board.some((c) => vehicleFor(c) === v), `${v} at ${level}`).toBe(true);
        for (const c of board) {
          expect(c.level).toBeLessThanOrEqual(level);
          expect(ROUTE_LEVEL[c.route]).toBeLessThanOrEqual(level);
          seen.add(c.id);
        }
      }
      expect(seen.size).toBeGreaterThanOrEqual(Math.min(CONTRACTS.filter((c) => c.level <= level).length, 5) - (level === 1 ? 2 : 0));
    }
  });

  it('fits every load in the yard, at rest and unharmed', () => {
    for (const c of CONTRACTS) {
      const route = routes.find((r) => r.id === c.route)!;
      const s = new Simulation(route, vehicleTuning(vehicleFor(c)), null, toJob(c, 40));
      for (let i = 0; i < 3 * STEP_HZ; i++) s.step(NO_INPUT);
      expect(s.cargo.length, c.id).toBe(c.cargo.length);
      for (const item of s.cargo) {
        expect(item.condition, c.id).toBe(100);
        expect(item.isOn(s.truck), c.id).toBe(false);
        expect(item.body.getLinearVelocity().length(), `${c.id} ${item.kind}`).toBeLessThan(0.02);
      }
    }
  });

  it('asks for more with every star, and never more than the goods are worth', () => {
    for (const c of CONTRACTS) {
      const [a, b, d] = starTargets(c);
      expect(a, c.id).toBeGreaterThan(0);
      expect(b).toBeGreaterThan(a);
      expect(d).toBeGreaterThan(b);
      expect(d, c.id).toBeLessThan(c.cargo.reduce((s, k) => s + CARGO[k].pay, 0) * c.rate);
    }
  });
});

describe('upgrades', () => {
  it.each(['pickup', 'flatbed', 'artic'] as const)('improve every number on show, at every level, on the %s', (v) => {
    const tuned = (u: Partial<Upgrades>): Tuning => fit(vehicleTuning(v), { ...NO_UPGRADES, ...u }, createTuning(), v);
    for (const id of UPGRADE_IDS) {
      for (let n = 1; n <= 5; n++) {
        const before = stats(id, tuned({ [id]: n - 1 }), v);
        stats(id, tuned({ [id]: n }), v).forEach((s, i) => {
          const change = (s.value - before[i]!.value) * (s.less ? -1 : 1);
          expect(change, `${s.name} at ${n}`).toBeGreaterThan(0);
        });
      }
    }
  });

  it('leave the base tuning alone', () => {
    const base = createTuning();
    fit(base, all(5), createTuning());
    expect(base).toEqual(createTuning());
  });

  /** An empty truck, ready to go, on a road with this much friction. */
  const ready = (u: Partial<Upgrades>, friction: number): Simulation => {
    const t = tuned(u);
    t.world.groundFriction = friction;
    const s = new Simulation(mill, t);
    s.phase = 'driving';
    return s;
  };
  const speedAfter = (u: Partial<Upgrades>, seconds: number, friction = 1): number => {
    const s = ready(u, friction);
    for (let i = 0; i < seconds * STEP_HZ; i++) s.step({ gas: 1, brake: 0, tilt: 0 });
    return s.truck.forwardSpeed;
  };
  const brakingDistance = (u: Partial<Upgrades>, friction = 1): number => {
    const s = ready(u, friction);
    while (s.truck.forwardSpeed < 12) s.step({ gas: 1, brake: 0, tilt: 0 });
    const x = s.truck.chassis.body.getPosition().x;
    while (s.truck.forwardSpeed > 0.5) s.step({ gas: 0, brake: 1, tilt: 0 });
    return s.truck.chassis.body.getPosition().x - x;
  };

  it('can be felt from the first level', () => {
    expect(speedAfter({ engine: 1 }, 2)).toBeGreaterThan(speedAfter({}, 2) * 1.1);
    expect(brakingDistance({ brakes: 1 })).toBeLessThan(brakingDistance({}) * 0.9);
    // Tyres earn their money on loose ground.
    expect(brakingDistance({ grip: 1 }, 0.32)).toBeLessThan(brakingDistance({}, 0.32) * 0.93);
    expect(speedAfter({ engine: 2, grip: 1 }, 2, 0.32)).toBeGreaterThan(speedAfter({ engine: 2 }, 2, 0.32) * 1.05);
    const sag = (u: Partial<Upgrades>): number => {
      const s = new Simulation(mill, tuned(u));
      const empty = (s.truck as Truck).rear.compression;
      loadWithCrane(s, [[0, -1.4]]);
      expect(s.load[0]?.condition).toBe(100);
      return (s.truck as Truck).rear.compression - empty;
    };
    expect(sag({ capacity: 1 })).toBeLessThan(sag({}) * 0.92);
  });

  it('get a load over rough ground that the stock truck shakes off', () => {
    const kept = (u: Partial<Upgrades>): number => {
      const t = tuned(u);
      const s = new Simulation(quarry, t, send(quarry, t, trio));
      driveTrip(s, 16);
      expect(s.finished).toBe(true);
      return s.load.reduce((n, c) => n + (c.def.pay * c.condition) / 100, 0);
    };
    const stock = kept({});
    expect(kept({ straps: 1 })).toBeGreaterThan(stock);
    expect(kept(all(3))).toBeGreaterThan(stock * 1.3);
  });

  it('snap straps when the pull is too much', () => {
    const t = tuned({ straps: 1 });
    const s = new Simulation(mill, t, send(mill, t, trio));
    let snapped = 0;
    s.onSnap = () => snapped++;
    const item = s.load[0]!;
    item.body.setLinearVelocity({ x: 0, y: 14 });
    for (let i = 0; i < 60; i++) s.step(NO_INPUT);
    expect(snapped).toBeGreaterThan(0);
    expect(item.strap).toBeNull();
  });

  it.each(['engine', 'suspension', 'grip', 'brakes', 'capacity', 'straps', 'all'] as const)('a parked truck with full %s stays still', (id) => {
    const t = tuned(id === 'all' ? all(5) : { [id as UpgradeId]: 5 });
    const s = new Simulation(mill, t, send(mill, t, [[8, -0.75], [7, -1.7], [0, -1.2], [6, -1.2], [5, -1.2]]));
    for (let i = 0; i < 3 * STEP_HZ; i++) s.step(NO_INPUT);
    let fastest = 0;
    for (let i = 0; i < 10 * STEP_HZ; i++) {
      s.step(NO_INPUT);
      for (const c of s.load) fastest = Math.max(fastest, c.body.getLinearVelocity().length());
    }
    expect(s.load.length).toBe(5);
    expect(fastest).toBeLessThan(0.05);
  });
});

describe('roads', () => {
  it('can all be finished with cargo, by the stock pickup and the best one', () => {
    // The other nine have their own tests.
    for (const route of routes.slice(0, 3)) {
      for (const n of [0, 5]) {
        const t = tuned(all(n));
        const s = new Simulation(route, t, send(route, t, trio));
        driveTrip(s, 12, 0.6);
        expect(s.finished, `${route.id} at ${n}`).toBe(true);
        expect(s.result?.total, `${route.id} at ${n}`).toBeGreaterThan(250);
      }
    }
  });

  it('pay for a first upgrade within two ordinary deliveries', () => {
    const t = tuned();
    const c = newCompany();
    const s = new Simulation(mill, t, send(mill, t, trio), toJob(CONTRACTS[0]!, c.reputation));
    driveTrip(s, 14);
    settle(c, s.result!.total, s.result!.stars);
    expect(c.money * 2).toBeGreaterThan(UPGRADE_COST[0]);
    expect(c.money).toBeGreaterThan(UPGRADE_COST[0]);
  });
});

describe('the board with a whole fleet', () => {
  const fleet: readonly VehicleId[] = ['pickup', 'flatbed', 'artic', 'coaster', 'barge'];
  it('shows three tickets, always one for the newest, and gives everyone a turn', () => {
    const seen = new Set<VehicleId>();
    for (let trips = 0; trips < 4; trips++) {
      const board = offers(6, trips, fleet);
      expect(new Set(board).size).toBe(3);
      expect(vehicleFor(board[0]!)).toBe('barge');
      for (const c of board) seen.add(vehicleFor(c));
    }
    expect(seen.size).toBe(fleet.length);
  });
});
