import type { Company } from './company';

export type PaintId = 'factory' | 'custard' | 'harbour' | 'racing' | 'salmon' | 'plum' | 'slate' | 'midnight' | 'gold';
export interface Paint {
  readonly id: PaintId;
  readonly name: string;
  /** Bodywork, then trim. Factory leaves both as they were. */
  readonly colours: readonly [string, string] | null;
  readonly price: number;
  /** Awards needed first. */
  readonly awards?: number;
}
export const PAINTS: readonly Paint[] = [
  { id: 'factory', name: 'Factory paint', colours: null, price: 0 },
  { id: 'custard', name: 'Custard', colours: ['#d8a030', '#efe2c4'], price: 200 },
  { id: 'harbour', name: 'Harbour blue', colours: ['#2c5f8e', '#efe2c4'], price: 200 },
  { id: 'racing', name: 'Racing green', colours: ['#2a5a38', '#e8d9a8'], price: 400 },
  { id: 'salmon', name: 'Salmon', colours: ['#d9765f', '#f3ead8'], price: 400 },
  { id: 'plum', name: 'Plum', colours: ['#63294a', '#e9d3c0'], price: 800 },
  { id: 'slate', name: 'Slate', colours: ['#48545c', '#d8d4c8'], price: 800 },
  { id: 'midnight', name: 'Midnight', colours: ['#18233f', '#d9b25c'], price: 1500 },
  { id: 'gold', name: 'Mostly gold', colours: ['#c1912c', '#2a2622'], price: 2500, awards: 10 },
];

export type TrinketId = 'none' | 'duck' | 'flag' | 'antlers' | 'propeller' | 'gnome' | 'swan';
export interface Trinket {
  readonly id: TrinketId;
  readonly name: string;
  readonly price: number;
  readonly awards?: number;
}
/** Bolted to the roof. They do nothing at all. */
export const TRINKETS: readonly Trinket[] = [
  { id: 'none', name: 'Bare roof', price: 0 },
  { id: 'duck', name: 'Rubber duck', price: 150 },
  { id: 'flag', name: 'Pennant', price: 150 },
  { id: 'antlers', name: 'Antlers', price: 500 },
  { id: 'propeller', name: 'Hat propeller', price: 500 },
  { id: 'gnome', name: 'Garden gnome', price: 1200 },
  { id: 'swan', name: 'Golden duck', price: 3000, awards: 15 },
];

export type StyleItem = Paint | Trinket;
export const itemsOf = (kind: 'paint' | 'trinket'): readonly StyleItem[] => (kind === 'paint' ? PAINTS : TRINKETS);
export const worn = (c: Company, kind: 'paint' | 'trinket'): string => (kind === 'paint' ? c.paint : c.trinket);

export function styleState(c: Company, item: StyleItem): 'owned' | 'locked' | 'short' | 'ready' {
  if (item.price === 0 || c.wardrobe.includes(item.id)) return 'owned';
  if ((item.awards ?? 0) > c.awards.length) return 'locked';
  return c.money < item.price ? 'short' : 'ready';
}

/** Buys it if it's new, and puts it on. */
export function wear(c: Company, kind: 'paint' | 'trinket', id: string): boolean {
  const item = itemsOf(kind).find((i) => i.id === id);
  if (!item) return false;
  const state = styleState(c, item);
  if (state === 'locked' || state === 'short') return false;
  if (state === 'ready') {
    c.money -= item.price;
    c.wardrobe.push(item.id);
  }
  if (kind === 'paint') c.paint = item.id as PaintId;
  else c.trinket = item.id as TrinketId;
  return true;
}
