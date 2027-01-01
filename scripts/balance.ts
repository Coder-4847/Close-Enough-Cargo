/** Prints how long simulated players need for everything, and what each contract pays a minute. `npx rolldown scripts/balance.ts --platform node -o /tmp/b.mjs && node /tmp/b.mjs` */
import { CONTRACTS, starTargets, vehicleFor } from '../src/company/contracts';
import { LEVELS } from '../src/company/company';
import { VEHICLE_IDS } from '../src/config/vehicles';
import { career, earn, handling, PLAYERS, trip } from '../tests/career';

const median = (l: number[]): number => l.sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? NaN;
for (const [name, p] of Object.entries(PLAYERS)) {
  const runs = Array.from({ length: 40 }, (_, i) => career(p, i + 1));
  const at = (f: (r: (typeof runs)[number]) => number | undefined): string => median(runs.map((r) => f(r) ?? 999)).toFixed(0);
  console.log(`${name.padEnd(9)} ${VEHICLE_IDS.slice(1).map((v) => `${v} ${at((r) => r.bought[v])}`).join('  ')} | levels ${LEVELS.slice(1).map((_, i) => at((r) => r.levels[i + 2])).join(' ')} | trips ${median(runs.map((r) => r.trips))} drought ${median(runs.map((r) => r.drought))}`);
}
console.log('\ncontract            lvl vehicle  parts0/2/4 pay (stars) $/min at 2 | bold at 2');
for (const c of CONTRACTS) {
  const cell = (parts: number, share: 1 | 1.4): string => { const m = trip(c, parts, share); if (!m?.done) return '-'.padStart(9); const e = earn(c, m, 60); return `${e.total}(${e.stars})`.padStart(9); };
  const rate = (share: 1 | 1.4): string => { const m = trip(c, 2, share); return m?.done ? ((earn(c, m, 60).total / (m.seconds + handling(c, m.loaded))) * 60).toFixed(0).padStart(6) : '     -'; };
  console.log(c.id.padEnd(16), c.level, vehicleFor(c).padEnd(8), cell(0, 1), cell(2, 1), cell(4, 1), rate(1), '|', cell(2, 1.4), rate(1.4), starTargets(c)[2]);
}
