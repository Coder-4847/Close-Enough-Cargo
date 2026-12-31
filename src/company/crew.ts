import { levelOf, type Company } from './company';

export type DriverId = 'dot' | 'gus' | 'marisol' | 'pete' | 'captain' | 'twins';
export interface Driver {
  readonly id: DriverId;
  readonly name: string;
  readonly about: string;
  readonly level: number;
  /** One-off. */
  readonly hire: number;
  /** Dollars an hour, whether or not you're looking. */
  readonly wage: number;
}

/** Hired hands. They bring in a little on the side; the real money is in driving yourself. */
export const DRIVERS: readonly Driver[] = [
  { id: 'dot', name: 'Dot', about: 'Has a moped and a strong rope.', level: 2, hire: 150, wage: 12 },
  { id: 'gus', name: 'Gus', about: 'Never late. Never says where he has been.', level: 3, hire: 500, wage: 26 },
  { id: 'marisol', name: 'Marisol', about: 'Reverses everything, everywhere, perfectly.', level: 4, hire: 1500, wage: 60 },
  { id: 'pete', name: 'Old Pete', about: 'Remembers when this was all roads.', level: 5, hire: 3500, wage: 120 },
  { id: 'captain', name: 'The Captain', about: 'Not a real captain. Do not bring it up.', level: 6, hire: 8000, wage: 230 },
  { id: 'twins', name: 'The Twins', about: 'Two for the price of three.', level: 8, hire: 18000, wage: 450 },
];
export const DRIVER_IDS = DRIVERS.map((d) => d.id);
/** Hours of work that pile up while the game is closed. */
export const MAX_HOURS = 8;
const HOUR = 3600000;

export const wages = (c: Company): number => DRIVERS.reduce((n, d) => n + (c.crew.includes(d.id) ? d.wage : 0), 0);

export function hireState(c: Company, id: DriverId): 'hired' | 'locked' | 'short' | 'ready' {
  const d = DRIVERS.find((x) => x.id === id) as Driver;
  if (c.crew.includes(id)) return 'hired';
  if (levelOf(c.stars) < d.level) return 'locked';
  return c.money < d.hire ? 'short' : 'ready';
}

/** What the drivers have earned since they were last paid. */
export function owed(c: Company, now: number): { hours: number; pay: number } {
  // A clock that has gone backwards earns nothing.
  const hours = c.paidAt > 0 ? Math.min(Math.max(now - c.paidAt, 0) / HOUR, MAX_HOURS) : 0;
  return { hours, pay: Math.floor(hours * wages(c)) };
}

/** Moves it into the till. Less than a dollar stays on the clock. */
export function collect(c: Company, now: number): { hours: number; pay: number } {
  const due = owed(c, now);
  if (due.pay === 0) {
    if (c.crew.length === 0 || c.paidAt > now || c.paidAt === 0) c.paidAt = now;
    return due;
  }
  c.money += due.pay;
  c.paidAt = now;
  return due;
}

export function hire(c: Company, id: DriverId, now: number): boolean {
  if (hireState(c, id) !== 'ready') return false;
  // Settle up first, so nobody is paid for hours before they started.
  collect(c, now);
  c.paidAt = now;
  c.money -= (DRIVERS.find((d) => d.id === id) as Driver).hire;
  c.crew.push(id);
  return true;
}
