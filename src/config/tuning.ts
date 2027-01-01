/**
 * Every tuning value in the game lives here.
 * Units are SI (metres, kilograms, seconds, newtons) unless the name says otherwise.
 * `?debug` builds one live slider per entry from `min`, `max` and `step`.
 */
export interface TuningDef {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

const d = (value: number, min: number, max: number, step: number): TuningDef => ({ value, min, max, step });

export const TUNING_DEFS = {
  world: {
    gravity: d(11, 4, 20, 0.1),
    groundFriction: d(1, 0.1, 2, 0.05),
  },
  engine: {
    /** Total wheel torque at a standstill. */
    maxTorque: d(3300, 500, 60000, 50),
    /** Above the speed where torque × spin reaches this, torque falls away. */
    powerKw: d(92, 20, 300, 1),
    topSpeed: d(29, 8, 60, 0.5),
    reverseTopSpeed: d(8, 2, 20, 0.5),
    reverseTorque: d(0.6, 0.1, 1, 0.05),
    /** Share of torque sent to the rear axle. */
    rearBias: d(0.68, 0, 1, 0.01),
    /** Seconds for the throttle to go from nothing to full. */
    throttleRise: d(0.07, 0.01, 0.6, 0.01),
    coastTorque: d(170, 0, 1000, 10),
  },
  brakes: {
    maxTorque: d(4500, 500, 12000, 100),
    frontBias: d(0.66, 0, 1, 0.01),
    /** Seconds stopped with the brake held before reverse engages. */
    reverseDelay: d(0.22, 0, 1, 0.01),
  },
  suspension: {
    /** Spring rate per axle in N/m. Lower is softer. */
    stiffness: d(41000, 10000, 120000, 500),
    damping: d(3100, 200, 12000, 50),
    /** Compression at which the bump stop starts to push back. */
    travel: d(0.32, 0.1, 0.6, 0.01),
    bumpStiffness: d(240000, 20000, 500000, 5000),
    bumpDamping: d(5000, 0, 12000, 100),
    /** Extra ride height in metres. */
    lift: d(0, 0, 0.3, 0.01),
    /** Extra rear spring rate from overload leaves, N/m. */
    rearHelper: d(0, 0, 60000, 500),
  },
  chassis: {
    mass: d(1150, 500, 3000, 10),
    inertia: d(2300, 800, 8000, 50),
    comX: d(-0.06, -1, 1, 0.01),
    comY: d(0.02, -0.4, 0.8, 0.01),
    drag: d(1.5, 0, 6, 0.05),
    /** Exaggerates how a tail-heavy load lifts the nose under power, in N·m per unit of front share. */
    wheelie: d(60000, 0, 200000, 1000),
    /** Front weight share below which that starts. */
    wheelieBelow: d(0.31, 0, 0.5, 0.01),
    /** Metres added to the top of the tailgate. */
    tailgate: d(0, 0, 0.6, 0.01),
  },
  trailer: {
    /** Push from the trailer that the coupling shrugs off, in newtons. */
    shoveLimit: d(9000, 0, 60000, 500),
    /** Lift at the coupling once it folds, in kilonewtons. */
    shoveLift: d(95, 0, 160, 5),
  },
  wheels: {
    mass: d(42, 15, 200, 1),
    grip: d(1.1, 0.2, 3, 0.05),
  },
  air: {
    tiltAccel: d(6.5, 0, 20, 0.1),
    /** Spin from the wheels in the air: gas lifts the nose, brake drops it. */
    pedalPitch: d(1.3, 0, 5, 0.05),
    maxSpin: d(3.4, 0.5, 8, 0.1),
    /** Gentle spin damping when nobody is steering in the air. */
    settle: d(0.15, 0, 5, 0.05),
    /** Tilt authority while exactly one axle touches the ground. */
    oneWheelFactor: d(0.35, 0, 1, 0.05),
  },
  boat: {
    /** Weight of water a square metre of hull pushes aside, in kg. Seen from the side, so it includes the beam. */
    lift: d(420, 100, 1500, 10),
    /** Most push from the propeller, in newtons. */
    thrust: d(12500, 1000, 120000, 500),
    /** Share of that going backwards. */
    astern: d(0.6, 0.1, 1.2, 0.05),
    drag: d(0.026, 0.005, 0.1, 0.001),
    /** Resistance to bobbing and pitching. */
    heave: d(2.2, 0, 8, 0.1),
    /** How much a boat slides downhill on a wave. */
    surf: d(0.55, 0, 1, 0.05),
    /** Turning acceleration from leaning, rad/s². */
    trim: d(2.6, 0, 8, 0.1),
    /** Water the pump throws out, kg/s. */
    pump: d(60, 0, 600, 5),
    /** Metres out of the water at which the propeller still bites. */
    grab: d(0.15, 0, 1, 0.05),
  },
  plane: {
    /** Lift in newtons per (m/s)² with the wing at a lift coefficient of 1. Sets the stall speed. */
    lift: d(145, 40, 900, 5),
    /** Drag of the empty shape, as a share of that. */
    drag: d(0.055, 0.02, 0.2, 0.005),
    /** Most pull from the propellers, in newtons, and the power that limits it at speed. */
    thrust: d(19500, 2000, 120000, 500),
    /** Angle to the airflow at which the wing lets go, in radians. */
    stallAt: d(0.29, 0.15, 0.5, 0.01),
    /** Speed at which the tail has its full say, m/s. */
    tailSpeed: d(25, 10, 40, 0.5),
    /** How firmly the tail holds the nose where it's asked to be. Heavy ends fight this. */
    steady: d(6.5, 1, 20, 0.5),
    damping: d(4.6, 0, 12, 0.1),
    /** Exaggerates a lopsided load: how far the nose wanders at the end of the balance guide, in radians. */
    lopsided: d(0.24, 0, 1, 0.01),
    /** Metres the weight can sit from the wing before the balance guide runs out. */
    balance: d(0.6, 0.2, 3, 0.05),
    /** Nose up and nose down at full stick, in radians. */
    climb: d(0.36, 0.1, 0.7, 0.01),
    dive: d(0.3, 0.1, 0.7, 0.01),
    /** Extra drag from the air brakes. */
    airbrake: d(0.13, 0, 0.5, 0.01),
    /** Divides damage to the airframe. */
    tough: d(1, 0.3, 4, 0.1),
    /** Metres above the ground where air caught under the wing starts to help. */
    gear: d(3.4, 1, 8, 0.1),
    cushion: d(5, 0, 12, 0.5),
  },
  crane: {
    trolleySpeed: d(7.5, 1, 15, 0.25),
    trolleyAccel: d(14, 2, 60, 1),
    hoistSpeed: d(5.5, 1, 12, 0.25),
    /** Lowering speed for the last half metre above the landing spot. */
    softLanding: d(1.1, 0.2, 5, 0.1),
    /** How strongly a held item is slowed when it swings. 0 swings forever. */
    swingDamping: d(2.7, 0, 8, 0.1),
    grabRange: d(0.6, 0.1, 2, 0.05),
  },
  cargo: {
    /** Multiplies damage from every hit. */
    damageScale: d(1, 0, 4, 0.05),
    gripScale: d(1, 0.2, 2, 0.05),
    /** Load the truck is rated for, in kg. */
    rated: d(350, 100, 2000, 10),
    /** Strongest pull of a strap, in m/s² on its item. 0 means no straps. */
    strapPull: d(0, 0, 60, 1),
    /** Metres an item can shift before its strap snaps. */
    strapGive: d(0.45, 0.1, 2, 0.05),
    /** Metres of stretch before a strap pulls its hardest. Webbing is stiff, cargo nets are not. */
    strapSlack: d(0.11, 0.05, 1.5, 0.01),
  },
  camera: {
    distance: d(25, 12, 60, 0.5),
    speedZoom: d(0.24, 0, 1, 0.01),
    airZoom: d(7, 0, 20, 0.5),
    lookAhead: d(0.3, 0, 1, 0.01),
    lookAheadMax: d(7, 0, 14, 0.5),
    height: d(4.6, 0, 12, 0.1),
    followX: d(9, 1, 20, 0.5),
    followY: d(5, 1, 20, 0.5),
    landingDip: d(0.2, 0, 1, 0.01),
  },
} as const satisfies Record<string, Record<string, TuningDef>>;

type Defs = typeof TUNING_DEFS;
export type Tuning = { -readonly [G in keyof Defs]: { -readonly [K in keyof Defs[G]]: number } };

export function createTuning(): Tuning {
  const out: Record<string, Record<string, number>> = {};
  for (const [group, entries] of Object.entries(TUNING_DEFS)) {
    out[group] = Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, v.value]));
  }
  return out as Tuning;
}

/** Fixed shape of the pickup, in chassis space. Shared by the colliders and the 3D model. */
export const PICKUP = {
  wheelRadius: 0.42,
  rearAxleX: -1.2,
  frontAxleX: 1.5,
  /** Wheel height with the spring fully extended. */
  droopY: -0.64,
  rear: -2.6,
  nose: 2.2,
  frameBottom: -0.35,
  bedFloor: 0,
  bedWall: 0.42,
  cabRear: -0.25,
  cabFront: 1.0,
  roof: 1.15,
  hoodRear: 0.46,
  hoodFront: 0.32,
  /** Wheel arches: radius, and height of the middle. */
  arch: 0.53,
  archY: -0.38,
} as const;
export type PickupShape = { readonly [K in keyof typeof PICKUP]: number };

/** The off-roader: the same idea with a longer bed, on much bigger wheels. */
export const OFFROAD: PickupShape = {
  ...PICKUP, wheelRadius: 0.56, rearAxleX: -1.72, frontAxleX: 1.56, droopY: -0.8, rear: -3.2, nose: 2.4, bedWall: 0.5, roof: 1.22, hoodRear: 0.52, hoodFront: 0.42, arch: 0.66, archY: -0.42,
};

/** Physics rate. Changing this changes how the game feels, so it isn't a slider. */
export const STEP_HZ = 120;
export const STEP_DT = 1 / STEP_HZ;
