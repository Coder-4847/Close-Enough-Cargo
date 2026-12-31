import { LOAD_LIMITS } from '../config/cargo';

export type StyleId = 'air' | 'clean' | 'near' | 'brakes' | 'intact' | 'smooth';
export const STYLE: Record<StyleId, { readonly name: string; readonly pay: number; readonly max: number }> = {
  air: { name: 'Big air', pay: 25, max: 2 },
  clean: { name: 'Clean landing', pay: 15, max: 3 },
  near: { name: 'Near miss', pay: 20, max: 2 },
  brakes: { name: 'No brakes', pay: 30, max: 1 },
  intact: { name: 'Nothing lost', pay: 40, max: 1 },
  smooth: { name: 'Smooth landing', pay: 90, max: 1 },
};

export type LoadZone = 'safe' | 'overloaded' | 'serious';

/** How the truck feels about it. `rated` rises with the capacity upgrade. */
export const loadZone = (kg: number, rated: number = LOAD_LIMITS.safe): LoadZone =>
  kg <= rated ? 'safe' : kg <= seriousFor(rated) ? 'overloaded' : 'serious';

export const seriousFor = (rated: number): number => Math.round((rated * LOAD_LIMITS.serious) / LOAD_LIMITS.safe);

/** Extra a contract pays for one thing done well. */
export type Clause =
  | { readonly kind: 'rush'; readonly value: number; readonly pay: number }
  | { readonly kind: 'careful'; readonly value: number; readonly pay: number }
  | { readonly kind: 'heavy'; readonly value: number; readonly pay: number }
  | { readonly kind: 'count'; readonly value: number; readonly pay: number };

export function clauseText(c: Clause): string {
  switch (c.kind) {
    case 'rush': return `Arrive within ${c.value} seconds`;
    case 'careful': return `Every item at ${c.value}% or better`;
    case 'heavy': return `Deliver ${c.value} kg or more`;
    case 'count': return `Deliver ${c.value} items or more`;
  }
}

/** A twist on a job, and what it's worth on top of the cargo. */
export type ModifierId = 'fog' | 'night' | 'rush' | 'nobrakes' | 'double' | 'fragile' | 'mystery';
export const MODIFIERS: Record<ModifierId, { readonly name: string; readonly about: string; readonly share: number }> = {
  fog: { name: 'Fog', about: 'You will see it when you hit it', share: 0.2 },
  night: { name: 'Night', about: 'Headlights and optimism', share: 0.15 },
  rush: { name: 'Rush job', about: 'The bonus is only for being on time', share: 0.4 },
  nobrakes: { name: 'No brakes', about: 'The pedal is mostly decorative', share: 0.35 },
  double: { name: 'Double weight', about: 'Somebody packed bricks', share: 0.25 },
  fragile: { name: 'Fragile only', about: 'Nothing in the yard bounces', share: 0.35 },
  mystery: { name: 'Mystery box', about: 'Lift it and listen', share: 0.1 },
};
export const MODIFIER_IDS = Object.keys(MODIFIERS) as ModifierId[];
/** Share of the brake pedal that still works on a job without brakes. */
export const NO_BRAKES = 0.13;

/** What the customer agreed to, on top of the plain value of the goods. */
export interface Deal {
  readonly rate: number;
  readonly clause: Clause | null;
  /** Weight that starts to pay extra, in kg. Bigger trucks have a bigger tariff. */
  readonly tariff?: number;
  /** Share added for a good name, 0 to 0.2. */
  readonly reputation: number;
  readonly modifier?: ModifierId;
  /** Seconds allowed on a rush job. */
  readonly limit?: number;
}
const PLAIN: Deal = { rate: 1, clause: null, reputation: 0 };

function clauseMet(c: Clause, items: readonly PayItem[], seconds: number): boolean {
  if (items.length === 0) return false;
  switch (c.kind) {
    case 'rush': return seconds <= c.value;
    case 'careful': return items.every((i) => i.condition >= c.value);
    case 'heavy': return items.reduce((s, i) => s + i.mass, 0) >= c.value;
    case 'count': return items.length >= c.value;
  }
}

/** ×1 up to the tariff weight, then climbing faster the sillier it gets. */
export function overloadMultiplier(kg: number, safe: number = LOAD_LIMITS.safe): number {
  const serious = seriousFor(safe);
  if (kg <= safe) return 1;
  const over = (kg - safe) / (serious - safe);
  const m = over <= 1 ? 1 + over * 0.4 : 1.4 + (over - 1) * 0.7;
  return Math.round(Math.min(m, 3) * 100) / 100;
}

export interface PayItem {
  readonly pay: number;
  readonly mass: number;
  /** 0 to 100. */
  readonly condition: number;
}

export interface Payslip {
  readonly cargo: number;
  readonly multiplier: number;
  readonly overload: number;
  readonly time: number;
  readonly style: number;
  readonly styles: readonly string[];
  readonly clause: number;
  readonly reputation: number;
  /** Paid for the twist. */
  readonly modifier: number;
  readonly total: number;
  /** 0 to 3. */
  readonly stars: number;
  /** Came down somewhere else. Only part of the cargo money was paid. */
  readonly emergency?: boolean;
}

/** Share of the cargo money paid for getting it down in one piece in the wrong place. */
export const EMERGENCY_SHARE = 0.45;

/** Cargo pay only. The multiplier uses the weight still aboard, so spilled ballast earns nothing. */
export function cargoPay(items: readonly PayItem[], rate = 1, tariff?: number): { base: number; multiplier: number } {
  const base = items.reduce((sum, i) => sum + (i.pay * i.condition * rate) / 100, 0);
  return { base: Math.round(base), multiplier: overloadMultiplier(items.reduce((s, i) => s + i.mass, 0), tariff) };
}

export function payslip(
  items: readonly PayItem[],
  seconds: number,
  par: number,
  stars: readonly number[],
  styles: Partial<Record<StyleId, number>>,
  deal: Deal = PLAIN,
  emergency = false,
): Payslip {
  const { base: full, multiplier } = cargoPay(items, deal.rate, deal.tariff);
  if (emergency) {
    const base = Math.round(full * EMERGENCY_SHARE);
    const overload = Math.round(full * multiplier * EMERGENCY_SHARE) - base;
    const total = base + overload;
    return { cargo: base, multiplier, overload, time: 0, style: 0, styles: [], clause: 0, reputation: 0, modifier: 0, total, stars: Math.min(stars.filter((s) => total >= s).length, 1), emergency };
  }
  const base = full;
  const overload = Math.round(base * multiplier) - base;
  // Turning up with nothing worth having earns nothing, however stylishly.
  const paid = base > 0;
  const time = paid ? Math.round(Math.min(Math.max(par - seconds, 0) * 4, 100)) : 0;
  let style = 0;
  const names: string[] = [];
  if (paid) {
    for (const id of Object.keys(STYLE) as StyleId[]) {
      const s = STYLE[id];
      const n = Math.min(styles[id] ?? 0, s.max);
      if (n === 0) continue;
      style += n * s.pay;
      names.push(n > 1 ? `${s.name} ×${n}` : s.name);
    }
  }
  const clause = paid && deal.clause && clauseMet(deal.clause, items, seconds) ? deal.clause.pay : 0;
  const reputation = Math.round((base + overload) * deal.reputation);
  const late = deal.modifier === 'rush' && seconds > (deal.limit ?? Infinity);
  const modifier = deal.modifier && !late ? Math.round((base + overload) * MODIFIERS[deal.modifier].share) : 0;
  const total = base + overload + time + style + clause + reputation + modifier;
  return { cargo: base, multiplier, overload, time, style, styles: names, clause, reputation, modifier, total, stars: stars.filter((s) => total >= s).length };
}
