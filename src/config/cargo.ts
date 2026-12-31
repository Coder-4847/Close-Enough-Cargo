export type CargoKind = 'crate' | 'barrel' | 'sofa' | 'watermelon' | 'tyres' | 'fridge' | 'vase' | 'piano'
  | 'log' | 'pipe' | 'car' | 'statue' | 'drum' | 'container' | 'girder' | 'boat';

type Point = readonly [number, number];
export type CargoShape =
  | { readonly type: 'circle'; readonly radius: number }
  | { readonly type: 'polygons'; readonly parts: readonly (readonly Point[])[] };

export interface CargoDef {
  readonly name: string;
  readonly shape: CargoShape;
  /** Overall width and height in metres. */
  readonly size: Point;
  readonly mass: number;
  readonly friction: number;
  readonly bounce: number;
  /** Speed change in m/s that the item shrugs off. */
  readonly toughness: number;
  /** Percent of condition lost per m/s beyond that. */
  readonly fragility: number;
  readonly pay: number;
  /** Metres from front to back. */
  readonly depth: number;
  /** Share of its size that keeps the water out. Together with its weight this decides whether it floats. */
  readonly tight: number;
}

const box = (w: number, h: number, x = 0, y = 0): Point[] => [
  [x - w / 2, y - h / 2],
  [x + w / 2, y - h / 2],
  [x + w / 2, y + h / 2],
  [x - w / 2, y + h / 2],
];

const ellipse = (a: number, b: number, n = 12): Point[] =>
  Array.from({ length: n }, (_, i): Point => {
    const t = ((i + 0.5) / n) * Math.PI * 2;
    return [Math.cos(t) * a, Math.sin(t) * b];
  });

/**
 * Masses are compressed on purpose: real vases weigh far less, but very light
 * items under very heavy ones make stacks jitter.
 */
export const CARGO: Record<CargoKind, CargoDef> = {
  crate: {
    name: 'Crate',
    shape: { type: 'polygons', parts: [box(0.9, 0.9)] },
    size: [0.9, 0.9],
    mass: 80,
    friction: 0.75,
    bounce: 0.05,
    toughness: 3.4,
    fragility: 6,
    pay: 60,
    depth: 0.9,
    tight: 0.35,
  },
  barrel: {
    name: 'Barrel',
    shape: { type: 'circle', radius: 0.36 },
    size: [0.72, 0.72],
    mass: 110,
    friction: 0.5,
    bounce: 0.12,
    toughness: 4.2,
    fragility: 4,
    pay: 75,
    depth: 0.9,
    tight: 0.5,
  },
  sofa: {
    name: 'Sofa',
    // Arms stick up at both ends, so small things can ride on the seat.
    shape: { type: 'polygons', parts: [box(1.9, 0.46, 0, -0.16), box(0.26, 0.32, -0.82, 0.23), box(0.26, 0.32, 0.82, 0.23)] },
    size: [1.9, 0.78],
    mass: 60,
    friction: 0.9,
    bounce: 0.18,
    toughness: 5,
    fragility: 3,
    pay: 90,
    depth: 0.85,
    tight: 0.2,
  },
  watermelon: {
    name: 'Watermelon',
    shape: { type: 'polygons', parts: [ellipse(0.27, 0.21)] },
    size: [0.54, 0.42],
    mass: 20,
    friction: 0.4,
    bounce: 0.3,
    toughness: 2.6,
    fragility: 16,
    pay: 40,
    depth: 0.42,
    tight: 0.36,
  },
  tyres: {
    name: 'Tyres',
    shape: { type: 'polygons', parts: [box(0.84, 0.75)] },
    size: [0.84, 0.75],
    mass: 45,
    friction: 1.1,
    bounce: 0.45,
    toughness: 9,
    fragility: 1.5,
    pay: 45,
    depth: 0.84,
    tight: 0.12,
  },
  fridge: {
    name: 'Fridge',
    shape: { type: 'polygons', parts: [box(0.78, 1.6)] },
    size: [0.78, 1.6],
    mass: 95,
    friction: 0.42,
    bounce: 0.04,
    toughness: 3,
    fragility: 8,
    pay: 130,
    depth: 0.75,
    tight: 0.3,
  },
  vase: {
    name: 'Vase',
    shape: {
      type: 'polygons',
      parts: [
        [[-0.12, -0.36], [0.12, -0.36], [0.22, -0.05], [0.2, 0.1], [0.1, 0.24], [-0.1, 0.24], [-0.2, 0.1], [-0.22, -0.05]],
        [[-0.1, 0.22], [0.1, 0.22], [0.14, 0.36], [-0.14, 0.36]],
      ],
    },
    size: [0.44, 0.72],
    mass: 15,
    friction: 0.55,
    bounce: 0.06,
    toughness: 2,
    fragility: 20,
    pay: 160,
    depth: 0.4,
    tight: 0.1,
  },
  piano: {
    name: 'Piano',
    shape: { type: 'polygons', parts: [box(1.5, 1.24)] },
    size: [1.5, 1.24],
    mass: 260,
    friction: 0.6,
    bounce: 0.03,
    toughness: 2.8,
    fragility: 9,
    pay: 320,
    depth: 0.6,
    tight: 0.18,
  },

  // Truck cargo
  log: {
    name: 'Log',
    shape: { type: 'polygons', parts: [box(4.4, 0.52)] },
    size: [4.4, 0.52], mass: 520, friction: 0.42, bounce: 0.04, toughness: 6, fragility: 1.5, pay: 190, depth: 0.52, tight: 0.65
  },
  pipe: {
    name: 'Pipe',
    shape: { type: 'circle', radius: 0.62 },
    size: [1.24, 1.24], mass: 480, friction: 0.55, bounce: 0.05, toughness: 3.2, fragility: 6, pay: 230, depth: 2.2, tight: 0.1
  },
  car: {
    name: 'Car',
    // Rolls a little, whatever the handbrake says.
    shape: { type: 'polygons', parts: [[[-1.9, -0.62], [1.9, -0.62], [1.95, 0.02], [1.75, 0.12], [-1.8, 0.16], [-1.95, 0]], [[-1.35, 0.1], [0.95, 0.1], [0.35, 0.68], [-0.95, 0.68]]] },
    size: [3.9, 1.36], mass: 900, friction: 0.24, bounce: 0.12, toughness: 2.6, fragility: 9, pay: 620, depth: 1.7, tight: 0.2
  },
  statue: {
    name: 'Giant statue',
    shape: { type: 'polygons', parts: [box(1.7, 0.6, 0, -1.4), [[-0.55, -1.1], [0.55, -1.1], [0.72, 0.4], [0.5, 1.1], [-0.5, 1.1], [-0.72, 0.4]], box(0.62, 0.66, 0, 1.37)] },
    size: [1.7, 3.4], mass: 1350, friction: 0.62, bounce: 0.02, toughness: 2.3, fragility: 11, pay: 980, depth: 1.2, tight: 0.15
  },
  drum: {
    name: 'Cable drum',
    shape: { type: 'circle', radius: 0.86 },
    size: [1.72, 1.72], mass: 700, friction: 0.6, bounce: 0.08, toughness: 4.2, fragility: 4, pay: 340, depth: 1.2, tight: 0.2
  },
  container: {
    name: 'Container',
    shape: { type: 'polygons', parts: [box(3.2, 2)] },
    size: [3.2, 2], mass: 1250, friction: 0.5, bounce: 0.02, toughness: 4.6, fragility: 3, pay: 560, depth: 2, tight: 0.16
  },
  girder: {
    name: 'Girder',
    shape: { type: 'polygons', parts: [box(6.2, 0.46)] },
    size: [6.2, 0.46], mass: 850, friction: 0.32, bounce: 0.03, toughness: 7, fragility: 1.2, pay: 330, depth: 0.4, tight: 0.1
  },
  boat: {
    name: 'Rowing boat',
    // A round bottom on a flat bed. It rocks.
    shape: { type: 'polygons', parts: [[[-1.9, 0.3], [-1.5, -0.12], [-0.8, -0.36], [0, -0.42], [0.8, -0.36], [1.5, -0.12], [1.9, 0.3], [0, 0.3]]] },
    size: [3.8, 0.84], mass: 330, friction: 0.45, bounce: 0.15, toughness: 3, fragility: 8, pay: 420, depth: 1.3, tight: 0.4
  },
};

/** The haulage tariff, in kg: heavier than `safe` starts to pay extra. The truck's own rating is in the tuning. */
export const LOAD_LIMITS = { safe: 350, serious: 600, max: 900 } as const;

/** One item waiting in the yard. `on` stacks it on the item at that index. */
export interface YardItem {
  readonly kind: CargoKind;
  /** Metres from the left end of the yard to the item's centre. */
  readonly x: number;
  readonly on?: number;
}

export const YARD: readonly YardItem[] = [
  { kind: 'piano', x: 0.9 },
  { kind: 'fridge', x: 2.35 },
  { kind: 'tyres', x: 3.45 },
  { kind: 'barrel', x: 4.55 },
  { kind: 'barrel', x: 5.45 },
  { kind: 'vase', x: 6.3 },
  { kind: 'sofa', x: 7.75 },
  { kind: 'crate', x: 9.5 },
  { kind: 'crate', x: 9.5, on: 7 },
  { kind: 'watermelon', x: 10.55 },
  { kind: 'watermelon', x: 11.3 },
];

/** Lines items up from the left, small things stacked on a twin where the yard gets full. */
export function layOut(kinds: readonly CargoKind[], length = 12.9): YardItem[] {
  const width = (k: CargoKind): number => CARGO[k].size[0];
  const stackable = (k: CargoKind): boolean => k === 'crate' || k === 'tyres' || k === 'log' || k === 'girder' || k === 'container';
  const out: YardItem[] = [];
  let used = kinds.reduce((s, k) => s + width(k), 0) + (kinds.length - 1) * 0.28;
  // Pair up stackable items until everything fits.
  const riders = new Map<number, number>();
  kinds.forEach((k, i) => {
    const under = i - 1;
    // Long things go in piles, whether or not there's room.
    const pile = k === 'log' || k === 'girder';
    if ((used <= length && !pile) || !stackable(k) || kinds[under] !== k || (riders.has(under) && !(pile && kinds[i - 3] !== k))) return;
    riders.set(i, under);
    used -= width(k) + 0.28;
  });
  const gap = Math.min(0.28 + Math.max(length - used, 0) / Math.max(kinds.length - riders.size, 1), 0.75);
  let x = 0.15;
  kinds.forEach((kind, i) => {
    const on = riders.get(i);
    if (on !== undefined) {
      out.push({ kind, x: out[on]?.x ?? x, on });
      return;
    }
    x += width(kind) / 2;
    out.push({ kind, x });
    x += width(kind) / 2 + gap;
  });
  return out;
}
