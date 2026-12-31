import { describe, expect, it } from 'vitest';
import { CONTRACTS, toJob, vehicleFor } from '../src/company/contracts';
import { fit } from '../src/company/upgrades';
import { createTuning } from '../src/config/tuning';
import { vehicleTuning } from '../src/config/vehicles';
import { createRoute } from '../src/sim/routes';
import { Simulation } from '../src/sim/Simulation';
import { all, pack } from './haul';
import { driveTrip } from './robot';

describe('every contract', () => {
  it.each(CONTRACTS.filter((c) => vehicleFor(c) !== 'pickup' || c.level >= 4 || c.reply).map((c) => [c.id, c] as const))('%s can be packed and delivered with some parts fitted', (_, c) => {
    const v = vehicleFor(c);
    const t = fit(vehicleTuning(v), all(2), createTuning(), v);
    const route = createRoute(c.route);
    const s = new Simulation(route, t, pack(c, t), toJob(c, 40));
    driveTrip(s, route.delivery!.cruise, 1, 220);
    expect(s.finished, `stopped at ${s.truck.chassis.body.getPosition().x.toFixed(0)}`).toBe(true);
    expect(s.result!.stars).toBeGreaterThan(0);
  }, 60000);
});
