import { PICKUP, type Tuning } from '../config/tuning';

export type UpgradeId = 'engine' | 'suspension' | 'grip' | 'brakes' | 'capacity' | 'straps';
export type Upgrades = Record<UpgradeId, number>;
export const MAX_LEVEL = 5;
/** Price of each step, first to fifth. */
export const UPGRADE_COST = [350, 750, 1500, 2800, 5000] as const;
export const NO_UPGRADES: Readonly<Upgrades> = { engine: 0, suspension: 0, grip: 0, brakes: 0, capacity: 0, straps: 0 };

export interface UpgradeDef {
  readonly name: string;
  /** What you'll feel. */
  readonly about: string;
  /** What gets bolted on at each level. */
  readonly parts: readonly [string, string, string, string, string];
  readonly apply: (t: Tuning, level: number) => void;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  engine: {
    name: 'Engine',
    about: 'Pulls harder, climbs faster. Good at finding out what your tyres can take.',
    parts: ['Bigger exhaust', 'Bonnet scoop', 'Side pipes', 'Twin stacks', 'Blower through the bonnet'],
    apply: (t, n) => {
      t.engine.maxTorque *= 1 + n * 0.24;
      t.engine.powerKw *= 1 + n * 0.24;
      t.engine.topSpeed += n * 1.8;
    },
  },
  suspension: {
    name: 'Suspension',
    about: 'Sits higher and soaks up more, so the load takes less of the beating.',
    parts: ['New dampers', 'Heavy coils', 'Lift kit', 'Twin dampers', 'Long-travel arms'],
    apply: (t, n) => {
      t.suspension.damping *= 1 + n * 0.17;
      t.suspension.stiffness *= 1 + n * 0.04;
      t.suspension.travel += n * 0.03;
      t.suspension.lift += n * 0.035;
    },
  },
  grip: {
    name: 'Tyres',
    about: 'Less spinning on hills, less sliding into the bay.',
    parts: ['Tyres with tread', 'All-terrains', 'Wide all-terrains', 'Mud tyres', 'Quarry tyres'],
    apply: (t, n) => {
      t.wheels.grip += n * 0.17;
    },
  },
  brakes: {
    name: 'Brakes',
    about: 'Stops sooner. Whether the cargo does is up to you.',
    parts: ['Fresh pads', 'Finned drums', 'Front discs', 'Discs all round', 'Racing calipers'],
    apply: (t, n) => {
      t.brakes.maxTorque *= 1 + n * 0.16;
    },
  },
  capacity: {
    name: 'Capacity',
    about: 'Sags less, wheelies less, and a taller tailgate keeps more of it aboard.',
    parts: ['Extra spring leaf', 'Bed rails', 'Stake sides', 'Boxed frame', 'Steel rack'],
    apply: (t, n) => {
      t.cargo.rated += n * 90;
      t.suspension.rearHelper += n * 6500;
      t.chassis.wheelieBelow -= n * 0.022;
      t.chassis.tailgate += n * 0.05;
    },
  },
  straps: {
    name: 'Cargo straps',
    about: 'Holds the load where you left it. Pull hard enough and they snap.',
    parts: ['Old rope', 'Webbing', 'Ratchet straps', 'Double ratchets', 'Freight chains'],
    apply: (t, n) => {
      if (n === 0) return;
      t.cargo.strapPull += [0, 6, 11, 17, 24, 34][n] ?? 0;
      t.cargo.strapGive += n * 0.03;
    },
  },
};
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

/** Copies the base tuning into `out`, then fits the upgrades. */
export function fit(base: Tuning, levels: Readonly<Upgrades>, out: Tuning): Tuning {
  for (const group of Object.keys(base) as (keyof Tuning)[]) Object.assign(out[group], base[group]);
  for (const id of UPGRADE_IDS) UPGRADES[id].apply(out, levels[id]);
  return out;
}

export interface Stat {
  readonly name: string;
  readonly value: number;
  readonly unit: string;
  readonly digits: number;
  /** True when a smaller number is an improvement. */
  readonly less?: boolean;
}

const totalMass = (t: Tuning): number => t.chassis.mass + t.wheels.mass * 2;

/** Seconds to 60 km/h with an empty truck, worked out from the same forces the physics uses. */
function sprint(t: Tuning): number {
  const m = totalMass(t);
  let v = 0;
  let s = 0;
  while (v < 60 / 3.6 && s < 30) {
    const power = (t.engine.powerKw * 1000 * PICKUP.wheelRadius) / Math.max(v, 0.1);
    const torque = Math.min(t.engine.maxTorque, power);
    // Rear wheels carry a little over half the weight when pulling away.
    const share = (bias: number, weight: number): number => Math.min((torque * bias) / PICKUP.wheelRadius, t.wheels.grip * weight * m * t.world.gravity);
    v += ((share(t.engine.rearBias, 0.6) + share(1 - t.engine.rearBias, 0.4)) / m) * 0.01;
    s += 0.01;
  }
  return s;
}

/** Metres to stop from 60 km/h, carrying the load the truck is rated for when new. */
function stopping(t: Tuning): number {
  const m = totalMass(t) + 350;
  const v = 60 / 3.6;
  const force = Math.min(t.brakes.maxTorque / PICKUP.wheelRadius, t.wheels.grip * m * t.world.gravity);
  return (v * v * m) / (2 * force);
}

/** Steepest slope the tyres can hold, in degrees. */
const steepest = (t: Tuning): number => (Math.atan(t.wheels.grip * 0.72) * 180) / Math.PI;
const sag = (t: Tuning): number => (350 * t.world.gravity * 0.85) / (t.suspension.stiffness + t.suspension.rearHelper) * 100;

/** The numbers shown in the workshop. All come from the tuning the truck really drives with. */
export function stats(id: UpgradeId, t: Tuning): readonly Stat[] {
  switch (id) {
    case 'engine':
      return [
        { name: '0 to 60 km/h', value: sprint(t), unit: 's', digits: 1, less: true },
        { name: 'Power', value: t.engine.powerKw, unit: 'kW', digits: 0 },
        { name: 'Top speed', value: t.engine.topSpeed * 3.6, unit: 'km/h', digits: 0 },
      ];
    case 'suspension':
      return [
        { name: 'Wheel travel', value: t.suspension.travel * 100, unit: 'cm', digits: 0 },
        { name: 'Damping', value: t.suspension.damping / 100, unit: '', digits: 0 },
        { name: 'Ride height', value: 27 + t.suspension.lift * 100, unit: 'cm', digits: 0 },
      ];
    case 'grip':
      return [
        { name: 'Grip', value: t.wheels.grip * 100, unit: '%', digits: 0 },
        { name: 'Steepest hill', value: steepest(t), unit: '°', digits: 0 },
      ];
    case 'brakes':
      return [
        { name: '60 km/h to stop', value: stopping(t), unit: 'm', digits: 1, less: true },
        { name: 'Brake force', value: t.brakes.maxTorque / PICKUP.wheelRadius / 1000, unit: 'kN', digits: 1 },
      ];
    case 'capacity':
      return [
        { name: 'Safe load', value: t.cargo.rated, unit: 'kg', digits: 0 },
        { name: 'Sag at 350 kg', value: sag(t), unit: 'cm', digits: 1, less: true },
        { name: 'Tailgate', value: (PICKUP.bedWall + t.chassis.tailgate) * 100, unit: 'cm', digits: 0 },
      ];
    case 'straps':
      return [
        { name: 'Holding pull', value: t.cargo.strapPull / t.world.gravity, unit: 'g', digits: 1 },
        { name: 'Shift before it snaps', value: t.cargo.strapPull ? t.cargo.strapGive * 100 : 0, unit: 'cm', digits: 0 },
      ];
  }
}
