import { LOAD_LIMITS } from '../config/cargo';

export type StyleId = 'air' | 'clean' | 'near' | 'brakes' | 'intact';
export const STYLE: Record<StyleId, { readonly name: string; readonly pay: number; readonly max: number }> = {
  air: { name: 'Big air', pay: 25, max: 2 },
  clean: { name: 'Clean landing', pay: 15, max: 3 },
  near: { name: 'Near miss', pay: 20, max: 2 },
  brakes: { name: 'No brakes', pay: 30, max: 1 },
  intact: { name: 'Nothing lost', pay: 40, max: 1 },
};

export type LoadZone = 'safe' | 'overloaded' | 'serious';

export const loadZone = (kg: number): LoadZone =>
  kg <= LOAD_LIMITS.safe ? 'safe' : kg <= LOAD_LIMITS.serious ? 'overloaded' : 'serious';

/** ×1 up to the safe weight, then climbing faster the sillier it gets. */
export function overloadMultiplier(kg: number): number {
  const { safe, serious } = LOAD_LIMITS;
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
  readonly total: number;
  /** 0 to 3. */
  readonly stars: number;
}

/** Cargo pay only. The multiplier uses the weight still aboard, so spilled ballast earns nothing. */
export function cargoPay(items: readonly PayItem[]): { base: number; multiplier: number } {
  const base = items.reduce((sum, i) => sum + (i.pay * i.condition) / 100, 0);
  return { base: Math.round(base), multiplier: overloadMultiplier(items.reduce((s, i) => s + i.mass, 0)) };
}

export function payslip(
  items: readonly PayItem[],
  seconds: number,
  par: number,
  stars: readonly number[],
  styles: Partial<Record<StyleId, number>>,
): Payslip {
  const { base, multiplier } = cargoPay(items);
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
  const total = base + overload + time + style;
  return { cargo: base, multiplier, overload, time, style, styles: names, total, stars: stars.filter((s) => total >= s).length };
}
