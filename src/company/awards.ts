import { VEHICLES, type VehicleId } from '../config/vehicles';
import type { CargoKind } from '../config/cargo';
import type { ModifierId } from '../sim/scoring';
import { levelOf, ownedBy, partsOf, type Company } from './company';
import { MAX_LEVEL, UPGRADE_IDS } from './upgrades';

/** What happened on a trip that ended in a payslip. */
export interface Trip {
  readonly vehicle: VehicleId;
  readonly total: number;
  readonly stars: number;
  readonly kg: number;
  /** What was handed over, with its condition. */
  readonly kept: readonly { readonly kind: CargoKind; readonly condition: number; readonly popped: boolean; readonly bonus: boolean }[];
  /** How many items set off. */
  readonly sent: number;
  readonly longestAir: number;
  readonly seconds: number;
  readonly emergency: boolean;
  readonly modifier: ModifierId | null;
  readonly daily: boolean;
  /** Things the odd cargo did. */
  readonly hugs: number;
}

export interface Award {
  readonly id: string;
  readonly name: string;
  readonly how: string;
  readonly prize: number;
  readonly won: (c: Company, t: Trip) => boolean;
}

const has = (t: Trip, k: CargoKind, least = 1): boolean => t.kept.some((i) => i.kind === k && i.condition >= least);
const count = (t: Trip, k: CargoKind): number => t.kept.filter((i) => i.kind === k && i.condition > 0).length;

export const AWARDS: readonly Award[] = [
  { id: 'first', name: 'Close enough', how: 'Finish a delivery', prize: 50, won: (_, t) => t.kept.length > 0 },
  { id: 'three', name: 'Show-off', how: 'Earn three stars on one job', prize: 100, won: (_, t) => t.stars === 3 },
  { id: 'spotless', name: 'Not a scratch', how: 'Deliver five or more items at 98% or better', prize: 150, won: (_, t) => t.kept.length >= 5 && t.kept.length >= t.sent && t.kept.every((i) => i.condition >= 98) },
  { id: 'one-left', name: 'The survivor', how: 'Set off with six or more items and deliver exactly one', prize: 100, won: (_, t) => t.sent >= 6 && t.kept.length === 1 },
  { id: 'air', name: 'Not a plane', how: 'Stay in the air for two seconds in a truck, and still deliver', prize: 200, won: (_, t) => t.kept.length > 0 && t.longestAir >= 2 && !VEHICLES[t.vehicle].wing && !VEHICLES[t.vehicle].hull },
  { id: 'heavy', name: 'Technically legal', how: 'Deliver a pickup load of 700 kg or more', prize: 200, won: (_, t) => t.vehicle === 'pickup' && t.kg >= 700 },
  { id: 'hug', name: 'Load-bearing bear', how: 'Get something hugged, and deliver the bear', prize: 250, won: (_, t) => t.hugs > 0 && has(t, 'bear') },
  { id: 'pop', name: 'Freshly made', how: 'Deliver popcorn that popped on the way', prize: 250, won: (_, t) => t.kept.some((i) => i.popped) },
  { id: 'balloon', name: 'Lighter than it looks', how: 'Deliver a piano and two bunches of balloons together', prize: 250, won: (_, t) => has(t, 'piano') && count(t, 'balloons') >= 2 },
  { id: 'peace', name: 'Peace talks', how: 'Deliver a cat and a fishbowl, both at 90% or better', prize: 300, won: (_, t) => has(t, 'cat', 90) && has(t, 'fishbowl', 90) },
  { id: 'scrap', name: 'Finders keepers', how: 'Deliver three pieces of scrap a magnet picked up', prize: 300, won: (_, t) => t.kept.filter((i) => i.bonus).length >= 3 },
  { id: 'cake', name: 'Let them have it', how: 'Deliver a wedding cake at 95% or better', prize: 400, won: (_, t) => has(t, 'cake', 95) },
  { id: 'no-brakes', name: 'Who needs them', how: 'Finish a job with no brakes', prize: 300, won: (_, t) => t.modifier === 'nobrakes' && t.kept.length > 0 },
  { id: 'foggy', name: 'By ear', how: 'Finish a job in fog or at night with nothing lost', prize: 200, won: (_, t) => (t.modifier === 'fog' || t.modifier === 'night') && t.sent > 1 && t.kept.filter((i) => !i.bonus).length === t.sent },
  { id: 'daily', name: 'Regular', how: 'Finish five daily jobs', prize: 500, won: (c) => c.dailies >= 5 },
  { id: 'sailor', name: 'Mostly dry', how: 'Finish a job by boat', prize: 300, won: (_, t) => VEHICLES[t.vehicle].hull !== undefined && t.kept.length > 0 },
  { id: 'pilot', name: 'Any landing', how: 'Finish a job by plane', prize: 600, won: (_, t) => VEHICLES[t.vehicle].wing !== undefined && t.kept.length > 0 && !t.emergency },
  { id: 'field', name: 'Close enough to the runway', how: 'Get paid for an emergency landing', prize: 600, won: (_, t) => t.emergency && t.total > 0 },
  { id: 'crew', name: 'Delegation', how: 'Have three drivers on the books', prize: 400, won: (c) => c.crew.length >= 3 },
  { id: 'maxed', name: 'Nothing left to bolt on', how: 'Fit every part to one vehicle', prize: 800, won: (c) => ownedBy(c).some((v) => UPGRADE_IDS.every((u) => partsOf(c, v)[u] >= MAX_LEVEL)) },
  { id: 'fleet', name: 'By land, sea and air', how: 'Own a truck, a boat and a plane', prize: 1000, won: (c) => ownedBy(c).some((v) => VEHICLES[v].hull) && ownedBy(c).some((v) => VEHICLES[v].wing) },
  { id: 'legend', name: 'Frankly, legendary', how: 'Reach level 8 with a legendary reputation', prize: 2000, won: (c) => levelOf(c.stars) >= 8 && c.reputation >= 80 },
];
export const AWARD_IDS = AWARDS.map((a) => a.id);

/** Hands out whatever has just been earned, with the prize money. */
export function grant(c: Company, t: Trip): readonly Award[] {
  const won = AWARDS.filter((a) => !c.awards.includes(a.id) && a.won(c, t));
  for (const a of won) {
    c.awards.push(a.id);
    c.money += a.prize;
  }
  return won;
}
