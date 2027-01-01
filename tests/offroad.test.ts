import { describe, expect, it } from 'vitest';
import { buyVehicle, newCompany, saleState } from '../src/company/company';
import { board, CONTRACTS, fits, sentOn, tariffFor, toJob, vehicleFor } from '../src/company/contracts';
import { fit, NO_UPGRADES } from '../src/company/upgrades';
import { createTuning } from '../src/config/tuning';
import { vehicleTuning } from '../src/config/vehicles';
import { createRoute, ROUTE_IDS } from '../src/sim/routes';
import { Simulation } from '../src/sim/Simulation';
import { all, first, pack } from './haul';
import { earn, type Measured } from './career';
import measured from './measured.json';
import { driveTrip } from './robot';

const work = CONTRACTS.filter((c) => vehicleFor(c) === 'pickup');

describe('the off-roader', () => {
  it('goes on sale with the coaster, and is parked outside once bought', () => {
    const c = newCompany();
    c.money = 5000;
    expect(saleState(c, 'offroad')).toBe('locked');
    c.stars = 44;
    expect(buyVehicle(c, 'offroad')).toBe(true);
    expect(c.vehicle).toBe('offroad');
  });
  it('does pickup work unless the pickup is parked or the bridges are low', () => {
    const fleet = { pickup: NO_UPGRADES, offroad: NO_UPGRADES };
    const mill = first('mill-lane');
    expect(sentOn(mill, { pickup: NO_UPGRADES }, 'pickup')).toBe('pickup');
    expect(sentOn(mill, fleet, 'offroad')).toBe('offroad');
    expect(sentOn(mill, fleet, 'flatbed')).toBe('offroad');
    expect(sentOn(mill, fleet, 'pickup')).toBe('pickup');
    expect(sentOn(first('lowbridge-canyon'), fleet, 'offroad')).toBe('pickup');
    expect(sentOn(first('timber-line'), fleet, 'offroad')).toBe('flatbed');
    expect(tariffFor('offroad')).toBe(tariffFor('pickup'));
  });
  it('changes nothing about which jobs are on the board', () => {
    for (let level = 4; level < 9; level++) for (let trips = 0; trips < 9; trips++) expect(board(level, trips, ['pickup', 'offroad', 'flatbed'])).toEqual(board(level, trips, ['pickup', 'flatbed']));
  });
  it('gets every parts level down every road it fits', () => {
    for (const id of ROUTE_IDS.filter((r) => fits(r, 'offroad'))) for (const n of [0, 5]) {
      const c = first(id);
      const t = fit(vehicleTuning('offroad'), all(n), createTuning(), 'offroad');
      const s = new Simulation(createRoute(id), t, pack(c, t, 1, 'offroad'), toJob(c, 40, 'offroad'), 'offroad');
      driveTrip(s, s.route.delivery!.cruise, 1, 220);
      expect(s.finished, `${id} at ${n}`).toBe(true);
      expect(s.load.length, `${id} at ${n}`).toBeGreaterThan(0);
    }
  });
  it('earns more than the pickup, but not so much that nobody needs a lorry', () => {
    const rows = measured as unknown as Record<string, Measured>;
    let old = 0;
    let now = 0;
    for (const c of work.filter((w) => fits(w.route, 'offroad'))) {
      const [a, b] = [rows[`${c.id} 2 1`]!, rows[`${c.id}@offroad 2 1`]!];
      expect(b.done, c.id).toBe(true);
      old += earn(c, a, 40).total;
      now += earn(c, b, 40).total;
    }
    expect(now / old).toBeGreaterThan(1.05);
    expect(now / old).toBeLessThan(1.5);
  });
});
