import { describe, expect, it } from 'vitest';
import { FIRST_JOB, toJob } from '../src/company/contracts';
import { vehicleTuning } from '../src/config/vehicles';
import { autopilot } from '../src/sim/autopilot';
import { createRoute, ROUTE_IDS, type RouteId } from '../src/sim/routes';
import { Simulation } from '../src/sim/Simulation';
import { tourLoad, tourOver } from '../src/sim/tour';

describe('the title screen', () => {
  const trip = (id: RouteId): { sim: Simulation; sent: number; seconds: number } => {
    const route = createRoute(id);
    const { vehicle, cruise } = route.delivery!;
    const tuning = vehicleTuning(vehicle);
    const load = tourLoad(route, tuning, vehicle === 'pickup' ? toJob(FIRST_JOB, 0) : null, vehicle);
    expect(load).not.toBeNull();
    const sim = new Simulation(route, tuning, load, null, vehicle);
    const sent = sim.load.length;
    let n = 0;
    while (n < 120 * 100 && !tourOver(sim)) {
      sim.step(autopilot(sim, cruise));
      n++;
    }
    return { sim, sent, seconds: n / 120 };
  };
  it('sets off with a pile and gets somewhere before starting again', () => {
    const { sim, sent, seconds } = trip('mill-lane');
    expect(sent).toBeGreaterThan(2);
    expect(seconds).toBeGreaterThan(20);
    expect(seconds).toBeLessThan(95);
    expect(sim.progress).toBeGreaterThan(0.5);
  });
  it('keeps going for a while on every route, whatever is parked there', () => {
    for (const id of ROUTE_IDS) expect(trip(id).seconds, id).toBeGreaterThan(10);
  });
});
