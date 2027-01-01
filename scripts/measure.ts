/**
 * Drives every contract in the real physics, at several upgrade levels and two ways of loading,
 * and writes down what arrived. tests/balance.test.ts plays whole careers with these numbers.
 * Run with scripts/measure.sh after changing physics, routes, cargo or contracts.
 */
import { writeFileSync } from 'node:fs';
import { CONTRACTS, fits, toJob, vehicleFor } from '../src/company/contracts';
import { fit } from '../src/company/upgrades';
import { createTuning } from '../src/config/tuning';
import { vehicleTuning, type VehicleId } from '../src/config/vehicles';
import { createRoute } from '../src/sim/routes';
import { Simulation } from '../src/sim/Simulation';
import { all, pack } from '../tests/haul';
import { driveTrip } from '../tests/robot';

const [shard = 0, shards = 1, out = 'measured.json'] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]!];
const rows: Record<string, unknown> = {};
let n = 0;
/** Pickup work is measured in the off-roader as well. */
const trips = CONTRACTS.flatMap((c): [typeof c, VehicleId][] => (fits(c.route, 'offroad') ? [[c, 'pickup'], [c, 'offroad']] : [[c, vehicleFor(c)]]));
for (const [c, v] of trips) for (const parts of [0, 2, 4]) for (const share of [1, 1.4]) {
  if (n++ % shards !== shard) continue;
  const t = fit(vehicleTuning(v), all(parts), createTuning(), v);
  const route = createRoute(c.route);
  let row: unknown = null;
  try {
    const d = pack(c, t, share, v);
    const s = new Simulation(route, t, d, toJob(c, 40, v), v);
    const { seconds } = driveTrip(s, route.delivery!.cruise, 1, 220);
    row = {
      loaded: s.sent, seconds: Math.round(s.stats.time || seconds), done: s.finished, styles: s.styles,
      kept: s.finished ? s.cargo.filter((i) => i.isOn(s.truck)).map((i) => [i.def.pay, i.def.mass, Math.round(i.condition)]) : [],
    };
  } catch (e) { row = { error: String(e).slice(0, 80) }; }
  rows[`${c.id}${v === 'offroad' ? '@offroad' : ''} ${parts} ${share}`] = row;
}
writeFileSync(out, JSON.stringify(rows));
