import { grant, type Trip } from '../src/company/awards';
import { buy, buyVehicle, levelOf, newCompany, ownedBy, partsOf, reputationBonus, saleState, settle, upgradeCost, type Company } from '../src/company/company';
import { board, CONTRACTS, rushLimit, starTargets, tariffFor, vehicleFor, type Contract } from '../src/company/contracts';
import { UPGRADE_IDS } from '../src/company/upgrades';
import { standsFor, VEHICLE_IDS, VEHICLES, type VehicleId } from '../src/config/vehicles';
import { routePar } from '../src/sim/routes';
import { payslip, type Payslip, type StyleId } from '../src/sim/scoring';
import measured from './measured.json';

export interface Measured {
  readonly loaded: number;
  readonly seconds: number;
  readonly done: boolean;
  readonly styles: Partial<Record<StyleId, number>>;
  /** Pay, mass and condition of each thing that arrived. */
  readonly kept: readonly (readonly [number, number, number])[];
}
const TRIPS = measured as unknown as Record<string, Measured>;
export const PARTS = [0, 2, 4] as const;
export const trip = (c: Contract, parts: number, share: 1 | 1.4): Measured => TRIPS[`${c.id} ${parts} ${share}`]!;

/** How somebody plays. */
export interface Player {
  /** Chance that a trip goes wrong and has to be driven again. Falls with practice. */
  readonly slips: number;
  /** How much longer than the robot everything takes. */
  readonly pace: number;
  readonly share: 1 | 1.4;
  /** Which ticket they take: the best paid per minute, whatever is new, or any. */
  readonly picks: 'pay' | 'new' | 'any';
  /** Share of the next vehicle's price they'd rather spend on one part. */
  readonly parts: number;
}
export const PLAYERS = {
  steady: { slips: 0.15, pace: 1.15, share: 1, picks: 'new', parts: 0.3 },
  bold: { slips: 0.25, pace: 1, share: 1.4, picks: 'pay', parts: 0.25 },
  beginner: { slips: 0.35, pace: 1.35, share: 1, picks: 'any', parts: 0.3 },
  saver: { slips: 0.15, pace: 1.1, share: 1, picks: 'pay', parts: 0.06 },
  tinkerer: { slips: 0.15, pace: 1.1, share: 1.4, picks: 'any', parts: 1 },
} satisfies Record<string, Player>;

/** Seconds to load and go through the screens, for a practised hand. */
export const handling = (c: Contract, items: number): number => 32 + items * (VEHICLES[vehicleFor(c)].wing ? 15 : 11);

/** The payslip a measured trip would get today, with the cargo in a little worse shape than the robot's. */
export function earn(c: Contract, m: Measured, reputation: number, worse = 1, late = 1): Payslip {
  const items = m.kept.map(([pay, mass, condition]) => ({ pay, mass: mass * (c.modifier === 'double' ? 2 : 1), condition: condition * worse }));
  return payslip(items, m.seconds * late, routePar(c.route), starTargets(c), m.styles, {
    rate: c.rate, clause: c.clause, tariff: tariffFor(vehicleFor(c)), reputation: reputationBonus(reputation), ...(c.modifier && { modifier: c.modifier, limit: rushLimit(c.route) }),
  });
}

export interface Career {
  /** Minutes of play when each vehicle was bought, and each level reached. */
  readonly bought: Partial<Record<VehicleId, number>>;
  readonly levels: Partial<Record<number, number>>;
  readonly trips: number;
  readonly company: Company;
  /** Trips made with each contract. */
  readonly jobs: ReadonlyMap<string, number>;
  /** Most trips in a row without a level, a part or a vehicle. */
  readonly drought: number;
}

const average = (c: Company, v: VehicleId): number => UPGRADE_IDS.reduce((n, u) => n + partsOf(c, v)[u], 0) / UPGRADE_IDS.length;

export function career(p: Player, seed: number, minutes = 240): Career {
  let r = seed * 7919 + 1;
  const roll = (): number => ((r = (r * 48271) % 2147483647) / 2147483647);
  const c = newCompany();
  const bought: Career['bought'] = {};
  const levels: Record<number, number> = {};
  const jobs = new Map<string, number>();
  const flown = new Map<VehicleId, number>();
  // The lesson.
  let time = 150 * p.pace;
  settle(c, 190, 2);
  c.money += 50;
  let dry = 0;
  let drought = 0;
  while (time / 60 < minutes && !(bought.heavy && levels[8])) {
    const known = (j: Contract): Measured => {
      const level = average(c, vehicleFor(j));
      return trip(CONTRACTS.find((x) => x.id === j.id)!, PARTS.reduce((a, b) => (Math.abs(b - level) < Math.abs(a - level) ? b : a)), p.share);
    };
    const worth = (j: Contract): number => earn(j, known(j), c.reputation).total / (known(j).seconds + handling(j, known(j).loaded));
    const open = board(levelOf(c.stars), c.trips, ownedBy(c)).filter((j) => known(j)?.done);
    if (!open.length) { c.trips++; continue; }
    const job = p.picks === 'any' ? open[Math.floor(roll() * open.length)]! : [...open].sort((a, b) => (p.picks === 'new' ? b.level - a.level || worth(b) - worth(a) : worth(b) - worth(a)))[0]!;
    const m = known(job);
    const v = vehicleFor(job);
    const practice = flown.get(v) ?? 0;
    flown.set(v, practice + 1);
    // New vehicles go wrong more often at first.
    while (roll() < p.slips * (1 + 1.2 * Math.exp(-practice / 2))) time += m.seconds * p.pace * 0.55 + 6;
    time += (handling(job, m.loaded) + m.seconds) * p.pace;
    const pay = earn(job, m, c.reputation, 1 - roll() * 0.2, p.pace);
    const before = levelOf(c.stars);
    settle(c, pay.total, pay.stars);
    const t: Trip = {
      vehicle: v, total: pay.total, stars: pay.stars, kg: m.kept.reduce((n, i) => n + i[1], 0), kept: m.kept.map((i, n) => ({ kind: job.cargo[n] ?? 'crate', condition: i[2], popped: false, bonus: false })),
      sent: m.loaded, longestAir: 0.5, seconds: m.seconds, emergency: false, modifier: job.modifier ?? null, daily: false, hugs: 0,
    };
    grant(c, t);
    jobs.set(job.id, (jobs.get(job.id) ?? 0) + 1);
    dry++;
    if (levelOf(c.stars) > before) {
      for (let l = before + 1; l <= levelOf(c.stars); l++) levels[l] = time / 60;
      dry = 0;
    }
    // To the workshop: the next vehicle first, then whatever part feels cheap next to it.
    for (let again = true; again; ) {
      again = false;
      const next = VEHICLE_IDS.filter((x) => !c.fleet[x] && standsFor(x) === x).sort((a, b) => VEHICLES[a].level - VEHICLES[b].level || VEHICLES[a].price - VEHICLES[b].price)[0];
      if (next && saleState(c, next) === 'ready') {
        buyVehicle(c, next);
        bought[next] = time / 60;
        again = true;
        dry = 0;
        continue;
      }
      const goal = next ? VEHICLES[next].price : Infinity;
      // Once it's on sale, most people stop tinkering and save up.
      const spare = p.parts < 1 && next && saleState(c, next) === 'short' ? p.parts / 3 : p.parts;
      for (const x of [v, ...ownedBy(c)].filter((a, i, l) => l.indexOf(a) === i)) {
        const u = [...UPGRADE_IDS].sort((a, b) => partsOf(c, x)[a] - partsOf(c, x)[b])[0]!;
        const cost = upgradeCost(c, u, x);
        if (cost === null || cost > c.money || cost > goal * spare) continue;
        buy(c, u, x);
        again = true;
        dry = 0;
        break;
      }
    }
    drought = Math.max(drought, dry);
  }
  return { bought, levels, trips: c.trips, company: c, jobs, drought };
}
