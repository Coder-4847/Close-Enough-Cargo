import { CONTRACTS, toJob, vehicleFor, type Contract } from '../src/company/contracts';
import { UPGRADE_IDS, type Upgrades } from '../src/company/upgrades';
import type { Tuning } from '../src/config/tuning';
import { VEHICLES, vehicleTuning } from '../src/config/vehicles';
import type { HazardEvent } from '../src/sim/Hazards';
import { createRoute, type RouteId } from '../src/sim/routes';
import { Simulation, type Departure } from '../src/sim/Simulation';
import { driveTrip, loadWithCrane, type Plan } from './robot';

export const first = (id: RouteId): Contract => CONTRACTS.find((c) => c.route === id)!;
export const all = (n: number): Upgrades => Object.fromEntries(UPGRADE_IDS.map((id) => [id, n])) as Upgrades;

/** Heaviest first, from the headboard back, in one layer. */
export function pack(c: Contract, t: Tuning, share = 1.1): Departure {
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

export function deliver(id: RouteId, t: Tuning = vehicleTuning(createRoute(id).delivery!.vehicle), cruise?: number): { s: Simulation; events: HazardEvent[]; seconds: number } {
  const c = first(id);
  const route = createRoute(id);
  const s = new Simulation(route, t, pack(c, t), toJob(c, 40));
  const events: HazardEvent[] = [];
  s.hazards.onEvent = (e) => events.push(e);
  const { seconds } = driveTrip(s, cruise ?? route.delivery!.cruise, 1, 220);
  return { s, events, seconds };
}
