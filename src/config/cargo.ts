export type CargoKind = 'crate' | 'barrel' | 'sofa' | 'watermelon' | 'tyres' | 'fridge' | 'vase' | 'piano'
  | 'log' | 'pipe' | 'car' | 'statue' | 'drum' | 'container' | 'girder' | 'boat'
  | 'bear' | 'popcorn' | 'balloons' | 'cat' | 'fishbowl' | 'magnet' | 'cake' | 'scrap' | 'mystery';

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
  /** Sticks to magnets. */
  readonly metal?: boolean;
  /** Kilograms it holds up instead of weighing down. */
  readonly lift?: number;
  /** What it does, in one line, for anyone about to pick it up. */
  readonly trait?: string;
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
    metal: true,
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
    metal: true,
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
    size: [1.24, 1.24], mass: 480, friction: 0.55, bounce: 0.05, toughness: 3.2, fragility: 6, pay: 230, depth: 2.2, tight: 0.1,
    metal: true,
  },
  car: {
    name: 'Car',
    // Rolls a little, whatever the handbrake says.
    shape: { type: 'polygons', parts: [[[-1.9, -0.62], [1.9, -0.62], [1.95, 0.02], [1.75, 0.12], [-1.8, 0.16], [-1.95, 0]], [[-1.35, 0.1], [0.95, 0.1], [0.35, 0.68], [-0.95, 0.68]]] },
    size: [3.9, 1.36], mass: 900, friction: 0.24, bounce: 0.12, toughness: 2.6, fragility: 9, pay: 620, depth: 1.7, tight: 0.2,
    metal: true,
  },
  statue: {
    name: 'Giant statue',
    shape: { type: 'polygons', parts: [box(1.7, 0.6, 0, -1.4), [[-0.55, -1.1], [0.55, -1.1], [0.72, 0.4], [0.5, 1.1], [-0.5, 1.1], [-0.72, 0.4]], box(0.62, 0.66, 0, 1.37)] },
    size: [1.7, 3.4], mass: 1350, friction: 0.62, bounce: 0.02, toughness: 2.3, fragility: 11, pay: 980, depth: 1.2, tight: 0.15
  },
  drum: {
    name: 'Cable drum',
    shape: { type: 'circle', radius: 0.86 },
    size: [1.72, 1.72], mass: 700, friction: 0.6, bounce: 0.08, toughness: 4.2, fragility: 4, pay: 340, depth: 1.2, tight: 0.2,
    metal: true,
  },
  container: {
    name: 'Container',
    shape: { type: 'polygons', parts: [box(3.2, 2)] },
    size: [3.2, 2], mass: 1250, friction: 0.5, bounce: 0.02, toughness: 4.6, fragility: 3, pay: 560, depth: 2, tight: 0.16,
    metal: true,
  },
  girder: {
    name: 'Girder',
    shape: { type: 'polygons', parts: [box(6.2, 0.46)] },
    size: [6.2, 0.46], mass: 850, friction: 0.32, bounce: 0.03, toughness: 7, fragility: 1.2, pay: 330, depth: 0.4, tight: 0.1,
    metal: true,
  },
  boat: {
    name: 'Rowing boat',
    // A round bottom on a flat bed. It rocks.
    shape: { type: 'polygons', parts: [[[-1.9, 0.3], [-1.5, -0.12], [-0.8, -0.36], [0, -0.42], [0.8, -0.36], [1.5, -0.12], [1.9, 0.3], [0, 0.3]]] },
    size: [3.8, 0.84], mass: 330, friction: 0.45, bounce: 0.15, toughness: 3, fragility: 8, pay: 420, depth: 1.3, tight: 0.4
  },

  // Cargo with ideas of its own. What it does is in sim/Oddities.ts.
  bear: {
    name: 'Sleeping bear',
    shape: { type: 'polygons', parts: [[[-0.8, -0.42], [0.8, -0.42], [0.84, -0.1], [0.62, 0.3], [0.1, 0.42], [-0.45, 0.36], [-0.8, 0.02]]] },
    size: [1.64, 0.84], mass: 220, friction: 0.9, bounce: 0.05, toughness: 6, fragility: 2, pay: 260, depth: 0.9, tight: 0.5,
    trait: 'Hard bumps wake it. Then it hugs whatever is closest',
  },
  popcorn: {
    name: 'Popcorn',
    shape: { type: 'polygons', parts: [box(0.8, 0.72)] },
    size: [0.8, 0.72], mass: 45, friction: 0.8, bounce: 0.1, toughness: 4, fragility: 4, pay: 80, depth: 0.7, tight: 0.3,
    trait: 'Pops when it gets hot: bigger, softer, worth more. The engine end is warm',
  },
  balloons: {
    name: 'Helium balloons',
    shape: { type: 'polygons', parts: [box(0.56, 0.42)] },
    size: [0.56, 0.42], mass: 20, friction: 1, bounce: 0.05, toughness: 3.4, fragility: 9, pay: 70, depth: 0.5, tight: 0.3, lift: 240,
    trait: 'Each bunch holds up 240 kg. Six will lift a pickup',
  },
  cat: {
    name: 'Cat',
    shape: { type: 'polygons', parts: [[[-0.26, -0.24], [0.26, -0.24], [0.3, 0.05], [0.16, 0.24], [-0.16, 0.24], [-0.3, 0]]] },
    size: [0.6, 0.48], mass: 18, friction: 1.2, bounce: 0.02, toughness: 6, fragility: 2, pay: 110, depth: 0.32, tight: 0.2,
    trait: 'Goes looking for fish. Tall cargo stops it, and a sofa sends it to sleep',
  },
  fishbowl: {
    name: 'Fishbowl',
    shape: { type: 'polygons', parts: [[[-0.16, -0.25], [0.16, -0.25], [0.28, -0.08], [0.28, 0.08], [0.18, 0.25], [-0.18, 0.25], [-0.28, 0.08], [-0.28, -0.08]]] },
    size: [0.56, 0.5], mass: 26, friction: 0.7, bounce: 0.03, toughness: 2.2, fragility: 14, pay: 190, depth: 0.56, tight: 0.2,
    trait: 'Glass, water and one nervous fish. Keep it away from the cat',
  },
  magnet: {
    name: 'Giant magnet',
    shape: { type: 'polygons', parts: [box(1.1, 0.95)] },
    size: [1.1, 0.95], mass: 230, friction: 0.8, bounce: 0.02, toughness: 5, fragility: 3, pay: 240, depth: 0.5, tight: 0.12, metal: true,
    trait: 'Holds on to metal cargo. Drive slowly past scrap and it keeps that too',
  },
  cake: {
    name: 'Wedding cake',
    shape: { type: 'polygons', parts: [box(0.9, 0.42, 0, -0.41), box(0.64, 0.36, 0, -0.02), box(0.38, 0.46, 0, 0.39)] },
    size: [0.9, 1.24], mass: 40, friction: 0.8, bounce: 0.01, toughness: 2, fragility: 12, pay: 420, depth: 0.9, tight: 0.2,
    trait: 'Hates everything. Slightly less if it sits on a sofa or popped popcorn',
  },
  scrap: {
    name: 'Scrap metal',
    shape: { type: 'polygons', parts: [box(0.62, 0.42)] },
    size: [0.62, 0.42], mass: 35, friction: 0.6, bounce: 0.05, toughness: 9, fragility: 1, pay: 55, depth: 0.5, tight: 0.1, metal: true,
  },
  mystery: {
    name: 'Mystery box',
    shape: { type: 'polygons', parts: [box(0.96, 0.96)] },
    size: [0.96, 0.96], mass: 90, friction: 0.75, bounce: 0.05, toughness: 3.2, fragility: 6, pay: 150, depth: 0.96, tight: 0.3,
    trait: 'Pick it up. The weight and the noise tell you what it is',
  },
};

/** Popcorn, after. */
export const POPPED: CargoDef = {
  ...CARGO.popcorn, name: 'Popped popcorn', shape: { type: 'polygons', parts: [box(1.24, 1.08)] },
  size: [1.24, 1.08], friction: 1.1, bounce: 0.3, toughness: 9, fragility: 1.5, pay: 210,
};

/** Between raw and popped. `t` runs from 0 to 1. */
export function popping(t: number): CargoDef {
  if (t >= 1) return POPPED;
  const from = CARGO.popcorn;
  const [w, h] = [0, 1].map((i) => (from.size[i] as number) + ((POPPED.size[i] as number) - (from.size[i] as number)) * t) as [number, number];
  return { ...POPPED, size: [w, h], shape: { type: 'polygons', parts: [box(w, h)] } };
}

/** What can be in a mystery box. Weight and `clue` give it away before it's loaded. */
export type BoxId = 'anvil' | 'china' | 'helium' | 'pillows' | 'clock';
export const BOXES: Record<BoxId, { readonly name: string; readonly clue: string; readonly def: Partial<CargoDef> }> = {
  anvil: { name: 'an anvil', clue: 'The hook groans. Whatever it is, it is not fragile', def: { mass: 330, toughness: 9, fragility: 1, pay: 230 } },
  china: { name: 'the good china', clue: 'It tinkles', def: { mass: 45, toughness: 1.9, fragility: 14, pay: 420 } },
  helium: { name: 'spare helium', clue: 'It is trying to leave', def: { mass: 12, toughness: 4, fragility: 5, pay: 260, lift: 200 } },
  pillows: { name: 'pillows', clue: 'Soft, light and slightly snoring', def: { mass: 25, toughness: 9, fragility: 1, pay: 160 } },
  clock: { name: 'a grandfather clock', clue: 'It ticks. Politely', def: { mass: 130, toughness: 2.7, fragility: 9, pay: 360 } },
};
export const BOX_IDS = Object.keys(BOXES) as BoxId[];

/** The haulage tariff, in kg: heavier than `safe` starts to pay extra. The truck's own rating is in the tuning. */
export const LOAD_LIMITS = { safe: 350, serious: 600, max: 900 } as const;

/** One item waiting in the yard. `on` stacks it on the item at that index. */
export interface YardItem {
  readonly kind: CargoKind;
  /** Metres from the left end of the yard to the item's centre. */
  readonly x: number;
  readonly on?: number;
  /** Mystery boxes only: what's inside. */
  readonly box?: BoxId;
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
