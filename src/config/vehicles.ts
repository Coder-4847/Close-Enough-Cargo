import { createTuning, OFFROAD, PICKUP, type PickupShape, type Tuning } from './tuning';

export type VehicleId = 'pickup' | 'offroad' | 'flatbed' | 'artic' | 'coaster' | 'barge' | 'prop' | 'heavy';
type Point = readonly [number, number];

export interface AxleSpec {
  /** Metres from the origin of the body it hangs from. */
  readonly x: number;
  readonly on: 'cab' | 'trailer';
  readonly role: 'rear' | 'front' | 'trailer';
  /** Share of that body's weight it carries when empty, to start at the right height. */
  readonly carries: number;
}

export interface TrailerSpec {
  readonly mass: number;
  readonly inertia: number;
  readonly com: Point;
  /** The coupling, in cab space and in trailer space. */
  readonly hitch: Point;
  readonly kingpin: Point;
  /** Share of the brakes on the trailer. */
  readonly brakes: number;
}

export interface HullSpec {
  /** The bottom and the top edge from stern to bow. The top is measured from `side`. */
  readonly keel: readonly Point[];
  readonly sheer: readonly Point[];
  /** Height of the sides above the deck. */
  readonly side: number;
  /** How many of the `cab` outlines are hull. The rest is wheelhouse. */
  readonly parts: number;
  readonly screw: Point;
  /** Half the width amidships. Drawn, not simulated. */
  readonly beam: number;
  /** Water that sinks it, in kg. */
  readonly holds: number;
  /** Scales how fast water comes over the sides: the beam, in metres. */
  readonly gulp: number;
  /** Where the wind pushes. */
  readonly windage: number;
}

export interface WingSpec {
  /** Where the lift acts. The load belongs under here. */
  readonly at: Point;
  /** Front to back, for drawing. */
  readonly chord: number;
  /** Tip distance from the middle. Drawn, not simulated. */
  readonly span: number;
  /** The propellers, in side view. */
  readonly screw: Point;
  /** Height of the hold's roof above its floor. */
  readonly roof: number;
  /** The tail's lower end and its fin. */
  readonly tail: { readonly x: number; readonly y: number; readonly fin: number };
  /** The rear door, which can come off. */
  readonly door: readonly Point[];
}

/** Outlines are in metres with the bed floor at y = 0, in the space of the body that carries the bed. */
export interface VehicleSpec {
  readonly id: VehicleId;
  readonly name: string;
  readonly blurb: string;
  readonly price: number;
  /** Company level at which it can be bought. */
  readonly level: number;
  /** Multiplies the price of upgrades. */
  readonly partsCost: number;
  readonly wheelRadius: number;
  /** Wheel height with the spring fully extended. */
  readonly droopY: number;
  readonly axles: readonly AxleSpec[];
  /** Ends of the vehicle that has the cab, bumper to bumper. */
  readonly rear: number;
  readonly nose: number;
  readonly cab: readonly (readonly Point[])[];
  readonly bed: { readonly from: number; readonly to: number; readonly wall: number; readonly deck: readonly (readonly Point[])[] };
  readonly trailer: TrailerSpec | null;
  /** Boats only. */
  readonly hull?: HullSpec;
  /** Planes only. */
  readonly wing?: WingSpec;
  readonly crane: { readonly height: number; /** Load that halves the crane's speed, in kg. */ readonly strength: number };
  /** Changes the pickup's tuning into this vehicle's. */
  readonly tune: (t: Tuning) => void;
}

/** Both pickups are built the same way, from different measurements. */
const pickupShape = (p: PickupShape): Pick<VehicleSpec, 'wheelRadius' | 'droopY' | 'axles' | 'rear' | 'nose' | 'cab' | 'bed'> => ({
  wheelRadius: p.wheelRadius, droopY: p.droopY,
  axles: [
    { x: p.rearAxleX, on: 'cab', role: 'rear', carries: 0.5 },
    { x: p.frontAxleX, on: 'cab', role: 'front', carries: 0.5 },
  ],
  rear: p.rear, nose: p.nose,
  cab: [
    // Frame, with both ends cut away so ramps don't snag the bumpers.
    [[p.rear, -0.12], [p.rear + 0.3, p.frameBottom], [p.nose - 0.35, p.frameBottom], [p.nose, -0.1], [p.nose, p.bedFloor], [p.rear, p.bedFloor]],
    [[p.cabRear, p.bedFloor], [p.cabFront, p.bedFloor], [p.cabFront, p.hoodRear], [p.cabFront - 0.42, p.roof], [p.cabRear, p.roof]],
    [[p.cabFront, p.bedFloor], [p.nose, p.bedFloor], [p.nose - 0.06, p.hoodFront], [p.cabFront, p.hoodRear]],
  ],
  bed: { from: p.rear, to: p.cabRear, wall: p.bedWall, deck: [] },
});

export const VEHICLES: Record<VehicleId, VehicleSpec> = {
  pickup: {
    id: 'pickup', name: 'Pickup', blurb: 'Small, eager and easily overwhelmed.', price: 0, level: 1, partsCost: 1,
    ...pickupShape(PICKUP),
    trailer: null,
    crane: { height: 6.6, strength: 500 },
    tune: () => undefined,
  },
  offroad: {
    id: 'offroad', name: 'Off-roader', blurb: 'Pickup work, with a longer bed and far bigger wheels. Too tall for Lowbridge Canyon.', price: 3200, level: 4, partsCost: 1.25,
    ...pickupShape(OFFROAD),
    trailer: null,
    crane: { height: 6.6, strength: 700 },
    tune: (t) => {
      Object.assign(t.engine, { maxTorque: 6600, powerKw: 128, topSpeed: 30, rearBias: 0.55, coastTorque: 260 });
      Object.assign(t.brakes, { maxTorque: 8200, frontBias: 0.6 });
      Object.assign(t.suspension, { stiffness: 54000, damping: 4700, travel: 0.42, bumpStiffness: 320000, bumpDamping: 7000 });
      Object.assign(t.chassis, { mass: 1550, inertia: 4200, comX: -0.08, comY: -0.02, wheelie: 62000 });
      Object.assign(t.wheels, { mass: 64, grip: 1.3 });
      Object.assign(t.air, { tiltAccel: 5.6, maxSpin: 3 });
      Object.assign(t.cargo, { rated: 560 });
      Object.assign(t.crane, { trolleySpeed: 7.5 });
      Object.assign(t.camera, { distance: 24 });
    },
  },
  flatbed: {
    id: 'flatbed', name: 'Flatbed', blurb: 'Six wheels, no sides, no hurry. Everything takes twice as long, including stopping.', price: 2400, level: 3, partsCost: 1.5,
    wheelRadius: 0.54, droopY: -0.92,
    axles: [
      { x: -3.95, on: 'cab', role: 'rear', carries: 0.31 },
      { x: -2.7, on: 'cab', role: 'rear', carries: 0.31 },
      { x: 2.35, on: 'cab', role: 'front', carries: 0.38 },
    ],
    rear: -5.7, nose: 3.75,
    cab: [
      [[-5.7, -0.2], [-5.2, -0.5], [3.3, -0.55], [3.75, -0.25], [3.75, 0], [-5.7, 0]],
      [[1.55, 0], [3.75, 0], [3.7, 0.75], [3.3, 1.85], [1.55, 1.85]],
    ],
    bed: { from: -5.7, to: 1.2, wall: 0.16, deck: [[[1.2, 0], [1.36, 0], [1.36, 1.2], [1.2, 1.2]]] },
    trailer: null,
    crane: { height: 9, strength: 4500 },
    tune: (t) => {
      Object.assign(t.engine, { maxTorque: 12800, powerKw: 128, topSpeed: 23, reverseTopSpeed: 5, rearBias: 1, throttleRise: 0.45, coastTorque: 900 });
      Object.assign(t.brakes, { maxTorque: 18500, frontBias: 0.4, reverseDelay: 0.4 });
      Object.assign(t.suspension, { stiffness: 165000, damping: 12500, travel: 0.3, bumpStiffness: 1000000, bumpDamping: 20000 });
      Object.assign(t.chassis, { mass: 5200, inertia: 33000, comX: -0.3, comY: 0.05, drag: 4, wheelie: 0 });
      Object.assign(t.wheels, { mass: 130, grip: 1.05 });
      Object.assign(t.air, { tiltAccel: 1.6, pedalPitch: 0.25, maxSpin: 1.2 });
      Object.assign(t.cargo, { rated: 2600, strapPull: 6 });
      Object.assign(t.crane, { trolleySpeed: 8 });
      Object.assign(t.camera, { distance: 34, lookAheadMax: 10 });
    },
  },
  artic: {
    id: 'artic', name: 'Lorry', blurb: 'A cab with opinions, towing a trailer with different ones.', price: 6000, level: 5, partsCost: 2,
    wheelRadius: 0.54, droopY: -0.92,
    axles: [
      { x: -1.95, on: 'cab', role: 'rear', carries: 0.52 },
      { x: -0.72, on: 'cab', role: 'rear', carries: 0.52 },
      { x: 2.35, on: 'cab', role: 'front', carries: 0.38 },
      { x: -10.7, on: 'trailer', role: 'trailer', carries: 0.36 },
      { x: -9.45, on: 'trailer', role: 'trailer', carries: 0.36 },
    ],
    rear: -2.9, nose: 3.75,
    cab: [
      [[-2.9, -0.25], [-2.5, -0.55], [3.3, -0.55], [3.75, -0.25], [3.75, 0], [0.3, 0], [0.1, -0.16], [-2.9, -0.2]],
      [[0.55, 0], [3.75, 0], [3.7, 0.8], [3.35, 2.15], [0.55, 2.15]],
    ],
    bed: {
      from: -12.2, to: -0.25, wall: 0.16,
      deck: [
        [[-12.2, -0.12], [-11.7, -0.42], [-8.2, -0.42], [-7.4, -0.14], [-0.4, -0.14], [-0.25, 0], [-12.2, 0]],
        [[-0.4, 0], [-0.25, 0], [-0.25, 1.25], [-0.4, 1.25]],
      ],
    },
    trailer: { mass: 3600, inertia: 44000, com: [-6.6, -0.1], hitch: [-1.35, -0.18], kingpin: [-1.35, -0.18], brakes: 0.4 },
    crane: { height: 9, strength: 5500 },
    tune: (t) => {
      Object.assign(t.engine, { maxTorque: 19500, powerKw: 185, topSpeed: 24, reverseTopSpeed: 4, rearBias: 1, throttleRise: 0.6, coastTorque: 1400 });
      Object.assign(t.brakes, { maxTorque: 29000, frontBias: 0.32, reverseDelay: 0.45 });
      Object.assign(t.suspension, { stiffness: 185000, damping: 13500, travel: 0.3, bumpStiffness: 1100000, bumpDamping: 22000 });
      Object.assign(t.chassis, { mass: 4600, inertia: 15000, comX: 0.7, comY: 0.05, drag: 6, wheelie: 0 });
      Object.assign(t.wheels, { mass: 130, grip: 1.05 });
      Object.assign(t.air, { tiltAccel: 1.2, pedalPitch: 0.2, maxSpin: 1 });
      Object.assign(t.cargo, { rated: 4200, strapPull: 6 });
      Object.assign(t.crane, { trolleySpeed: 9 });
      Object.assign(t.camera, { distance: 42, lookAheadMax: 11 });
    },
  },
  coaster: {
    id: 'coaster', name: 'Coaster', blurb: 'A small cargo boat. Put the heavy things in the middle, or go home by swimming.', price: 4000, level: 4, partsCost: 1.5,
    wheelRadius: 0.4, droopY: -1.15, axles: [],
    rear: -4.7, nose: 5,
    cab: [
      [[-4.7, -0.9], [-4.2, -1.15], [2.4, -1.15], [4.1, -0.55], [4.9, 0], [-4.7, 0]],
      [[1.55, 0], [3.6, 0], [3.5, 1], [3.2, 1.95], [1.55, 1.95]],
      [[3.6, 0], [4.9, 0], [5.15, 0.98], [3.6, 0.62]],
    ],
    bed: { from: -4.6, to: 1.4, wall: 0.36, deck: [] },
    trailer: null,
    hull: {
      keel: [[-4.7, -0.9], [-4.2, -1.15], [2.4, -1.15], [4.1, -0.55], [5, 0.05]], sheer: [[-4.7, 0.04], [0, 0], [2.2, 0.12], [5, 0.75]],
      side: 0.3, parts: 1, screw: [-4.1, -1.05], beam: 1.5, holds: 4300, gulp: 0.5, windage: 2,
    },
    crane: { height: 8.4, strength: 1600 },
    tune: (t) => {
      Object.assign(t.engine, { powerKw: 95, throttleRise: 0.5 });
      Object.assign(t.chassis, { mass: 2200, inertia: 15000, comX: 0, comY: -0.55 });
      Object.assign(t.cargo, { rated: 1200, strapPull: 6 });
      Object.assign(t.crane, { trolleySpeed: 8 });
      Object.assign(t.camera, { distance: 31, lookAheadMax: 10, followY: 2.2 });
    },
  },
  barge: {
    id: 'barge', name: 'Container barge', blurb: 'Carries anything. Turns up eventually. Do not ask it to hurry over a reef.', price: 9000, level: 6, partsCost: 2.5,
    wheelRadius: 0.4, droopY: -1.5, axles: [],
    rear: -10.5, nose: 8.6,
    cab: [
      [[-10.5, -0.9], [-9.3, -1.5], [6.2, -1.5], [7.8, -0.75], [8.5, 0], [-10.5, 0]],
      [[4.65, 0], [7.1, 0], [7, 2], [6.7, 3.1], [4.65, 3.1]],
      [[7.1, 0], [8.5, 0], [8.8, 1.45], [7.1, 0.95]],
    ],
    bed: { from: -10.3, to: 4.45, wall: 0.5, deck: [] },
    trailer: null,
    hull: {
      keel: [[-10.5, -0.9], [-9.3, -1.5], [6.2, -1.5], [7.8, -0.75], [8.6, 0.05]], sheer: [[-10.5, 0.05], [0, 0], [4.5, 0.15], [8.6, 1]],
      side: 0.45, parts: 1, screw: [-9.7, -1.35], beam: 1.95, holds: 19500, gulp: 0.8, windage: 6,
    },
    crane: { height: 10, strength: 5500 },
    tune: (t) => {
      Object.assign(t.engine, { powerKw: 420, throttleRise: 1.1 });
      Object.assign(t.chassis, { mass: 9000, inertia: 270000, comX: -0.85, comY: -0.6 });
      Object.assign(t.boat, { lift: 780, thrust: 42000, drag: 0.03, heave: 2, trim: 1.1, pump: 260, astern: 0.7 });
      Object.assign(t.cargo, { rated: 5600, strapPull: 6 });
      Object.assign(t.crane, { trolleySpeed: 10 });
      Object.assign(t.camera, { distance: 44, lookAheadMax: 11, followY: 2 });
    },
  },
  prop: {
    id: 'prop', name: 'Prop plane', blurb: 'One engine, one hold, one chance to get the balance right.', price: 14000, level: 7, partsCost: 3,
    wheelRadius: 0.46, droopY: -1.02,
    axles: [
      { x: -2, on: 'cab', role: 'rear', carries: 0.7 },
      { x: 3.3, on: 'cab', role: 'front', carries: 0.3 },
    ],
    rear: -9, nose: 5.3,
    cab: [
      [[-4.4, -0.3], [-3.9, -0.55], [3.6, -0.55], [4.7, -0.25], [4.7, 0], [-4.4, 0]],
      [[2.4, 0], [3.9, 0], [3.9, 1.35], [3.3, 2.4], [2.4, 2.4]],
      [[3.9, -0.3], [5.3, 0], [5.3, 1.1], [3.9, 1.35]],
      [[-9, 1.75], [-4.4, 1.9], [-4.4, 2.45], [-9, 2.35]],
    ],
    bed: { from: -4.4, to: 2.4, wall: 0.16, deck: [] },
    trailer: null,
    wing: {
      at: [-0.85, -0.2], chord: 2.7, span: 8.2, screw: [5.35, 0.55], roof: 2.2, tail: { x: -9, y: 1.75, fin: 4.6 },
      door: [[-4.4, -0.3], [-4.4, 1.9], [-7.1, 1.81]],
    },
    crane: { height: 8.6, strength: 1800 },
    tune: (t) => {
      Object.assign(t.engine, { powerKw: 430, throttleRise: 0.5, coastTorque: 90 });
      Object.assign(t.brakes, { maxTorque: 9500, frontBias: 0.3 });
      Object.assign(t.suspension, { stiffness: 92000, damping: 9500, travel: 0.42, bumpStiffness: 420000, bumpDamping: 12000 });
      Object.assign(t.chassis, { mass: 2300, inertia: 25000, comX: -0.75, comY: 0.45, drag: 0 });
      Object.assign(t.wheels, { mass: 60, grip: 1.1 });
      Object.assign(t.cargo, { rated: 1400, strapPull: 8, strapGive: 1.6, strapSlack: 1.3 });
      Object.assign(t.crane, { trolleySpeed: 9 });
      Object.assign(t.camera, { distance: 48, speedZoom: 0.12, airZoom: 16, lookAhead: 0.62, lookAheadMax: 13, followY: 3.2, height: 4.2 });
    },
  },
  heavy: {
    id: 'heavy', name: 'Heavy plane', blurb: 'Four engines, fourteen metres of hold and the reactions of a cathedral.', price: 26000, level: 8, partsCost: 4,
    wheelRadius: 0.62, droopY: -1.5,
    axles: [
      { x: -5.1, on: 'cab', role: 'rear', carries: 0.36 },
      { x: -3.7, on: 'cab', role: 'rear', carries: 0.36 },
      { x: 6.2, on: 'cab', role: 'front', carries: 0.28 },
    ],
    rear: -17.5, nose: 9.6,
    cab: [
      [[-9.5, -0.5], [-8.8, -0.85], [7.4, -0.85], [8.8, -0.35], [8.8, 0], [-9.5, 0]],
      [[4.5, 0], [8.8, 0], [8.6, 1.7], [7.4, 3.3], [4.5, 3.45]],
      [[8.8, -0.35], [9.6, 0.35], [9.5, 1.1], [8.6, 1.7]],
      [[-17.5, 2.75], [-9.5, 2.75], [-9.5, 3.5], [-17.5, 3.6]],
    ],
    bed: { from: -9.5, to: 4.5, wall: 0.16, deck: [] },
    trailer: null,
    wing: {
      at: [-2.3, -0.3], chord: 4.6, span: 13.5, screw: [1.5, -0.45], roof: 3.2, tail: { x: -17.5, y: 2.75, fin: 7.6 },
      door: [[-9.5, -0.5], [-9.5, 2.75], [-14, 2.75]],
    },
    crane: { height: 11.6, strength: 6500 },
    tune: (t) => {
      Object.assign(t.engine, { powerKw: 1750, throttleRise: 0.9, coastTorque: 300 });
      Object.assign(t.brakes, { maxTorque: 42000, frontBias: 0.2 });
      Object.assign(t.suspension, { stiffness: 250000, damping: 27000, travel: 0.5, bumpStiffness: 1300000, bumpDamping: 34000 });
      Object.assign(t.chassis, { mass: 9000, inertia: 330000, comX: -2.1, comY: 0.8, drag: 0 });
      Object.assign(t.wheels, { mass: 180, grip: 1.1 });
      Object.assign(t.plane, { lift: 440, thrust: 68000, steady: 5.5, damping: 4.2, climb: 0.32, dive: 0.26, cushion: 8, balance: 0.75 });
      Object.assign(t.cargo, { rated: 5600, strapPull: 8, strapGive: 1.6, strapSlack: 1.3 });
      Object.assign(t.crane, { trolleySpeed: 11 });
      Object.assign(t.camera, { distance: 68, speedZoom: 0.1, airZoom: 12, lookAhead: 0.62, lookAheadMax: 14, followY: 2.8, height: 4.6 });
    },
  },
};
export const isPlane = (id: VehicleId): boolean => VEHICLES[id].wing !== undefined;
export const isBoat = (id: VehicleId): boolean => VEHICLES[id].hull !== undefined;
/** Which of the vehicles a route can be built for this one counts as. */
export const standsFor = (id: VehicleId): VehicleId => (id === 'offroad' ? 'pickup' : id);
export const VEHICLE_IDS = Object.keys(VEHICLES) as VehicleId[];

/** Base tuning for a vehicle. `base` is the pickup's, as changed by the debug sliders. */
export function vehicleTuning(id: VehicleId, base: Tuning = createTuning()): Tuning {
  const out = createTuning();
  for (const group of Object.keys(base) as (keyof Tuning)[]) Object.assign(out[group], base[group]);
  VEHICLES[id].tune(out);
  return out;
}
