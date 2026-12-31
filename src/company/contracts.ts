import { CARGO, layOut, type CargoKind } from '../config/cargo';
import type { Job } from '../sim/Simulation';
import { overloadMultiplier, type Clause } from '../sim/scoring';
import { reputationBonus } from './company';

export type RouteId = 'mill-lane' | 'windmill-ridge' | 'quarry-road';
/** Company level that opens each road. */
export const ROUTE_LEVEL: Record<RouteId, number> = { 'mill-lane': 1, 'windmill-ridge': 2, 'quarry-road': 3 };

export interface Contract {
  readonly id: string;
  readonly client: string;
  readonly title: string;
  readonly note: string;
  readonly route: RouteId;
  /** Company level needed. */
  readonly level: number;
  /** Everything waiting in the yard. You choose what goes on. */
  readonly cargo: readonly CargoKind[];
  /** Multiplies what the goods are worth. */
  readonly rate: number;
  readonly clause: Clause;
  /** Share of a sensible full load's value needed for three stars. */
  readonly ask: number;
}

const HOUSE: readonly CargoKind[] = ['piano', 'fridge', 'tyres', 'barrel', 'barrel', 'vase', 'sofa', 'crate', 'crate', 'watermelon', 'watermelon'];

export const CONTRACTS: readonly Contract[] = [
  {
    id: 'house-move', client: 'Mrs Pottle', title: 'House move', note: 'Take what fits. She has already bought new curtains.',
    route: 'mill-lane', level: 1, cargo: HOUSE, rate: 1, ask: 0.55, clause: { kind: 'count', value: 4, pay: 60 },
  },
  {
    id: 'melons', client: 'Valley Greengrocer', title: 'Melon run', note: 'They roll. That is the whole problem.',
    route: 'mill-lane', level: 1, cargo: ['watermelon', 'watermelon', 'crate', 'watermelon', 'watermelon', 'crate', 'watermelon', 'watermelon', 'crate'], rate: 1.45, ask: 0.72, clause: { kind: 'careful', value: 80, pay: 90 },
  },
  {
    id: 'garage', client: 'Hob & Daughter Motors', title: 'Garage restock', note: 'Barrels of something. Best not to ask what.',
    route: 'mill-lane', level: 1, cargo: ['barrel', 'barrel', 'tyres', 'tyres', 'barrel', 'crate', 'crate', 'fridge'], rate: 1.15, ask: 0.55, clause: { kind: 'heavy', value: 360, pay: 80 },
  },
  {
    id: 'mill-cafe', client: 'The Windmill Café', title: 'Kitchen by lunch', note: 'Opening at noon. It is ten to.',
    route: 'windmill-ridge', level: 2, cargo: ['fridge', 'fridge', 'crate', 'crate', 'sofa', 'watermelon', 'watermelon', 'barrel'], rate: 1.35, ask: 0.55, clause: { kind: 'rush', value: 50, pay: 120 },
  },
  {
    id: 'potter', client: 'Orla the potter', title: 'Four vases, no lid', note: 'Handmade. Took a year. No pressure.',
    route: 'mill-lane', level: 2, cargo: ['vase', 'sofa', 'vase', 'tyres', 'vase', 'crate', 'vase'], rate: 1.25, ask: 0.6, clause: { kind: 'careful', value: 70, pay: 150 },
  },
  {
    id: 'choir', client: 'Ridge Choir', title: 'Two pianos up a hill', note: 'They only need one. Bring both, just in case.',
    route: 'windmill-ridge', level: 2, cargo: ['piano', 'sofa', 'piano', 'crate', 'crate', 'vase'], rate: 1.2, ask: 0.45, clause: { kind: 'heavy', value: 500, pay: 160 },
  },
  {
    id: 'quarry', client: 'Grumbold Quarry', title: 'Quarry supplies', note: 'Road surface: optional.',
    route: 'quarry-road', level: 3, cargo: ['barrel', 'barrel', 'barrel', 'tyres', 'tyres', 'crate', 'crate', 'fridge', 'watermelon'], rate: 1.6, ask: 0.5, clause: { kind: 'count', value: 5, pay: 180 },
  },
  {
    id: 'auction', client: 'Bidwell Auctions', title: 'Sold as seen', note: 'Everything must go. Ideally to the right place.',
    route: 'windmill-ridge', level: 3, cargo: ['piano', 'vase', 'sofa', 'vase', 'fridge', 'crate', 'crate', 'barrel'], rate: 1.5, ask: 0.5, clause: { kind: 'careful', value: 65, pay: 220 },
  },
  {
    id: 'foreman', client: "The foreman's wife", title: 'Tea break, urgently', note: 'Fridge, sofa, melon. Do not ask questions.',
    route: 'quarry-road', level: 3, cargo: ['fridge', 'sofa', 'watermelon', 'watermelon', 'crate', 'tyres', 'crate'], rate: 1.8, ask: 0.6, clause: { kind: 'rush', value: 46, pay: 200 },
  },
  {
    id: 'hotel', client: 'Hotel Bellweather', title: 'Grand opening', note: 'The lobby is empty and the mayor is on her way.',
    route: 'mill-lane', level: 4, cargo: HOUSE, rate: 1.9, ask: 0.6, clause: { kind: 'rush', value: 40, pay: 260 },
  },
  {
    id: 'museum', client: 'Quarry Museum', title: 'Priceless, apparently', note: 'Insured for eleven dollars.',
    route: 'quarry-road', level: 4, cargo: ['vase', 'crate', 'vase', 'crate', 'vase', 'sofa', 'piano', 'tyres'], rate: 1.9, ask: 0.45, clause: { kind: 'careful', value: 60, pay: 340 },
  },
  {
    id: 'brewery', client: 'Ridge Brewery', title: 'Six barrels', note: 'The festival starts tonight, with or without you.',
    route: 'windmill-ridge', level: 5, cargo: ['barrel', 'barrel', 'barrel', 'crate', 'crate', 'barrel', 'barrel', 'barrel', 'fridge'], rate: 2.3, ask: 0.5, clause: { kind: 'heavy', value: 650, pay: 420 },
  },
  {
    id: 'orchestra', client: 'Quarry Philharmonic', title: 'Concert in the pit', note: 'Great acoustics. Terrible parking.',
    route: 'quarry-road', level: 5, cargo: ['piano', 'crate', 'crate', 'piano', 'vase', 'sofa', 'barrel'], rate: 2.4, ask: 0.42, clause: { kind: 'heavy', value: 580, pay: 480 },
  },
  {
    id: 'manor', client: 'Lord Ashby-Downe', title: 'The entire manor', note: 'He would like it all in one trip.',
    route: 'windmill-ridge', level: 6, cargo: HOUSE, rate: 2.8, ask: 0.6, clause: { kind: 'count', value: 7, pay: 700 },
  },
];

const roundTo = (n: number, step: number): number => Math.round(n / step) * step;

/** Star targets, from what a sensible full load would be worth. */
export function starTargets(c: Contract): readonly [number, number, number] {
  const worth = c.cargo.reduce((s, k) => s + CARGO[k].pay, 0) * c.rate;
  const kg = c.cargo.reduce((s, k) => s + CARGO[k].mass, 0);
  const top = worth * overloadMultiplier(Math.min(kg, 620)) * c.ask;
  return [roundTo(top * 0.3, 10), roundTo(top * 0.63, 25), roundTo(top, 25)];
}

export function toJob(c: Contract, reputation: number): Job {
  return { yard: layOut(c.cargo), rate: c.rate, clause: c.clause, stars: starTargets(c), reputation: reputationBonus(reputation) };
}

/** Three jobs on the board. The same company at the same point always sees the same ones. */
export function offers(level: number, trips: number): readonly Contract[] {
  const open = CONTRACTS.filter((c) => c.level <= level);
  // Newest work first, so a level-up changes the board straight away.
  const fresh = open.filter((c) => c.level >= level - 1);
  const rest = open.filter((c) => c.level < level - 1);
  const pick = (list: readonly Contract[], n: number, turn: number): Contract[] =>
    Array.from({ length: Math.min(n, list.length) }, (_, i) => list[(turn + i) % list.length] as Contract);
  if (rest.length === 0) return pick(fresh, 3, trips);
  // Two at your level and one easy earner.
  return [...pick(rest, 1, trips), ...pick(fresh, 2, trips * 2)];
}

/** What the next level brings, for the base screen. */
export const newRouteAt = (level: number): RouteId | null =>
  (Object.keys(ROUTE_LEVEL) as RouteId[]).find((r) => ROUTE_LEVEL[r] === level && level > 1) ?? null;

export const summary = (cargo: readonly CargoKind[]): string => {
  const count = new Map<CargoKind, number>();
  for (const k of cargo) count.set(k, (count.get(k) ?? 0) + 1);
  const plural: Partial<Record<CargoKind, string>> = { tyres: 'stacks of tyres' };
  const text = [...count].map(([k, n]) => (n === 1 ? CARGO[k].name.toLowerCase() : `${n} ${plural[k] ?? `${CARGO[k].name.toLowerCase()}s`}`)).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
