import { VEHICLES, type VehicleId } from '../config/vehicles';
import type { DriverId } from './crew';
import type { PaintId, TrinketId } from './style';
import { MAX_LEVEL, NO_UPGRADES, UPGRADE_COST, type UpgradeId, type Upgrades } from './upgrades';

export interface Company {
  name: string;
  /** False until the owner has picked a name. */
  named: boolean;
  /** Has finished, or skipped, the first delivery. */
  taught: boolean;
  money: number;
  /** Every star ever earned. Levels come from this. */
  stars: number;
  /** 0 to 100. */
  reputation: number;
  trips: number;
  /** Every vehicle owned, with the parts fitted to it. */
  fleet: { pickup: Upgrades } & Partial<Record<VehicleId, Upgrades>>;
  /** The one parked outside. */
  vehicle: VehicleId;
  crew: DriverId[];
  /** When the drivers were last paid, in ms since 1970. 0 is never. */
  paidAt: number;
  /** Ids of awards won, oldest first. */
  awards: string[];
  paint: PaintId;
  trinket: TrinketId;
  /** Paints and roof ornaments bought so far. */
  wardrobe: string[];
  /** The last day whose daily job was done, as YYYY-MM-DD, and how many in all. */
  daily: string;
  dailies: number;
}

export const DEFAULT_NAME = 'Close Enough Cargo';
export const MAX_NAME = 20;
export const newCompany = (): Company => ({
  name: DEFAULT_NAME, named: false, taught: false, money: 0, stars: 0, reputation: 40, trips: 0, fleet: { pickup: { ...NO_UPGRADES } }, vehicle: 'pickup',
  crew: [], paidAt: 0, awards: [], paint: 'factory', trinket: 'none', wardrobe: [], daily: '', dailies: 0,
});

export interface CompanyLevel {
  /** Total stars needed. */
  readonly stars: number;
  readonly title: string;
  /** What appears at the base. */
  readonly base: string;
}

export const LEVELS: readonly CompanyLevel[] = [
  { stars: 0, title: 'One tired truck', base: 'A garage with one door' },
  { stars: 3, title: 'Local nuisance', base: 'A petrol pump, sign lamps and glass in the windows' },
  { stars: 16, title: 'Proper business', base: 'A second workshop bay' },
  { stars: 44, title: 'Known in the valley', base: 'An office upstairs' },
  { stars: 62, title: 'Regional concern', base: 'A warehouse and a delivery van' },
  { stars: 80, title: 'Household name', base: 'A lit sign on the roof' },
  { stars: 104, title: 'Cleared for take-off', base: 'A radio mast and a windsock' },
  { stars: 130, title: 'Frankly, an airline', base: 'An old plane on a pole' },
];

export function levelOf(stars: number): number {
  let level = 1;
  LEVELS.forEach((l, i) => {
    if (stars >= l.stars) level = i + 1;
  });
  return level;
}

/** Progress to the next level. `need` is null at the top. */
export function nextLevel(stars: number): { have: number; need: number | null; share: number } {
  const level = levelOf(stars);
  const from = LEVELS[level - 1]?.stars ?? 0;
  const to = LEVELS[level]?.stars;
  if (to === undefined) return { have: stars, need: null, share: 1 };
  return { have: stars - from, need: to - from, share: (stars - from) / (to - from) };
}

export const reputationWord = (r: number): string =>
  r < 20 ? 'Infamous' : r < 40 ? 'Questionable' : r < 60 ? 'Close enough' : r < 80 ? 'Trusted' : 'Legendary';

/** A good name earns up to 20% more. A poor one costs nothing but pride. */
export const reputationBonus = (r: number): number => Math.round(Math.max(r - 40, 0) / 3) / 100;

export interface Outcome {
  readonly reputation: number;
  readonly levelBefore: number;
  readonly levelAfter: number;
}

/** Books a finished delivery. */
export function settle(c: Company, pay: number, stars: number): Outcome {
  const before = { reputation: c.reputation, level: levelOf(c.stars) };
  c.money += pay;
  c.stars += stars;
  c.trips++;
  c.reputation = Math.min(Math.max(c.reputation + ([-4, 1, 4, 7][stars] ?? 0), 0), 100);
  return { reputation: c.reputation - before.reputation, levelBefore: before.level, levelAfter: levelOf(c.stars) };
}

export const partsOf = (c: Company, v: VehicleId): Readonly<Upgrades> => c.fleet[v] ?? NO_UPGRADES;
export const ownedBy = (c: Company): readonly VehicleId[] => (Object.keys(VEHICLES) as VehicleId[]).filter((v) => c.fleet[v]);

/** Null when there is nothing left to fit. Parts for big trucks cost more. */
export function upgradeCost(c: Company, id: UpgradeId, v: VehicleId = 'pickup'): number | null {
  const cost = UPGRADE_COST[partsOf(c, v)[id]];
  return cost === undefined || partsOf(c, v)[id] >= MAX_LEVEL ? null : cost * VEHICLES[v].partsCost;
}

/** Whether a vehicle can be bought today, and if not, why. */
export function saleState(c: Company, v: VehicleId): 'owned' | 'locked' | 'short' | 'ready' {
  if (c.fleet[v]) return 'owned';
  if (levelOf(c.stars) < VEHICLES[v].level) return 'locked';
  return c.money < VEHICLES[v].price ? 'short' : 'ready';
}

export function buyVehicle(c: Company, v: VehicleId): boolean {
  if (saleState(c, v) !== 'ready') return false;
  c.money -= VEHICLES[v].price;
  c.fleet[v] = { ...NO_UPGRADES };
  c.vehicle = v;
  return true;
}

export function buy(c: Company, id: UpgradeId, v: VehicleId = 'pickup'): boolean {
  const cost = upgradeCost(c, id, v);
  const parts = c.fleet[v];
  if (cost === null || !parts || c.money < cost) return false;
  c.money -= cost;
  parts[id]++;
  return true;
}

/** Trims what the player typed. Empty names fall back to the default. */
export const cleanName = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim() || DEFAULT_NAME;

export const NAME_IDEAS = [
  'Close Enough Cargo', 'Mostly Intact Ltd', 'Bump & Sons', 'Gravity Freight', 'Fragile-ish', 'Two Wheels Haulage',
  'Nearly There Co.', 'Oops Logistics', 'The Loose Load', 'Wobble Brothers', 'Handle With Hope', 'Dent & Daughters',
] as const;
