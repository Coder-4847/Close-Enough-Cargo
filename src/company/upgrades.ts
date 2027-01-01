import type { Tuning } from '../config/tuning';
import { liftAt } from '../sim/lift';
import { isBoat, isPlane, standsFor, VEHICLES, vehicleTuning, type VehicleId } from '../config/vehicles';

export type UpgradeId = 'engine' | 'suspension' | 'grip' | 'brakes' | 'capacity' | 'straps';
export type Upgrades = Record<UpgradeId, number>;
export const MAX_LEVEL = 5;
/** Price of each step, first to fifth. */
export const UPGRADE_COST = [300, 600, 1100, 1900, 3200] as const;
export const NO_UPGRADES: Readonly<Upgrades> = { engine: 0, suspension: 0, grip: 0, brakes: 0, capacity: 0, straps: 0 };

export interface UpgradeDef {
  readonly name: string;
  /** What you'll feel. */
  readonly about: string;
  /** What gets bolted on at each level. */
  readonly parts: readonly [string, string, string, string, string];
  /** The same, on anything bigger than the pickup. */
  readonly truckParts: readonly [string, string, string, string, string];
  readonly apply: (t: Tuning, level: number) => void;
  /** The same slot on a boat, where it means something else. */
  readonly boat: OtherPart;
  /** And on a plane. */
  readonly plane: OtherPart;
}

export interface OtherPart {
  readonly name: string;
  readonly about: string;
  readonly parts: readonly [string, string, string, string, string];
  readonly apply: (t: Tuning, level: number) => void;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  engine: {
    name: 'Engine',
    about: 'Pulls harder, climbs faster. Good at finding out what your tyres can take.',
    parts: ['Bigger exhaust', 'Bonnet scoop', 'Side pipes', 'Twin stacks', 'Blower through the bonnet'],
    truckParts: ['Tall exhaust', 'Air horns of an intake', 'Twin stacks', 'Chrome stacks', 'Turbo with a whistle'],
    apply: (t, n) => {
      t.engine.maxTorque *= 1 + n * 0.24;
      t.engine.powerKw *= 1 + n * 0.24;
      t.engine.topSpeed += n * 1.8;
    },
    boat: {
      name: 'Engine', about: 'More push. Waves arrive sooner, and so do you.',
      parts: ['Bigger funnel', 'Second cylinder', 'Twin funnels', 'Marine diesel', 'Turbo diesel'],
      apply: (t, n) => {
        t.boat.thrust *= 1 + n * 0.15;
        t.engine.powerKw *= 1 + n * 0.22;
      },
    },
    plane: {
      name: 'Engine', about: 'Shorter take-off, quicker climb. The first cure for tall mountains.',
      parts: ['Cleaned carburettor', 'Three-blade propeller', 'Tuned exhausts', 'Supercharger', 'Four-blade propeller'],
      apply: (t, n) => {
        t.plane.thrust *= 1 + n * 0.1;
        t.engine.powerKw *= 1 + n * 0.13;
      },
    },
  },
  suspension: {
    name: 'Suspension',
    about: 'Sits higher and soaks up more, so the load takes less of the beating.',
    parts: ['New dampers', 'Heavy coils', 'Lift kit', 'Twin dampers', 'Long-travel arms'],
    truckParts: ['New dampers', 'Heavy springs', 'Lift kit', 'Air bags', 'Long-travel air ride'],
    apply: (t, n) => {
      t.suspension.damping *= 1 + n * 0.17;
      t.suspension.stiffness *= 1 + n * 0.04;
      t.suspension.travel += n * 0.03;
      t.suspension.lift += n * 0.035;
    },
    boat: {
      name: 'Keel', about: 'Pitches less and settles sooner, so the deck stays under the cargo.',
      parts: ['Bilge keels', 'Deep keel', 'Bulb bow', 'Ballast keel', 'Stabiliser fins'],
      apply: (t, n) => {
        t.boat.heave += n * 0.45;
        t.chassis.inertia *= 1 + n * 0.09;
        t.boat.trim *= 1 + n * 0.08;
      },
    },
    plane: {
      name: 'Landing gear', about: 'Forgives a firmer arrival, and passes less of it on to the cargo.',
      parts: ['Fresh oil', 'Fat tyres', 'Long struts', 'Double struts', 'Bush gear'],
      apply: (t, n) => {
        t.plane.gear += n * 0.3;
        t.suspension.damping *= 1 + n * 0.08;
        t.suspension.travel += n * 0.02;
      },
    },
  },
  grip: {
    name: 'Tyres',
    about: 'Less spinning on hills, less sliding into the bay.',
    parts: ['Tyres with tread', 'All-terrains', 'Wide all-terrains', 'Mud tyres', 'Quarry tyres'],
    truckParts: ['Tyres with tread', 'All-weathers', 'Deep lugs', 'Mud tyres', 'Quarry tyres'],
    apply: (t, n) => {
      t.wheels.grip += n * 0.2;
    },
    boat: {
      name: 'Propeller', about: 'Bites deeper, slips less, and keeps pushing when the stern lifts.',
      parts: ['New blades', 'Bronze propeller', 'Four blades', 'Propeller ring', 'Contra-rotating pair'],
      apply: (t, n) => {
        t.boat.drag *= 1 - n * 0.055;
        t.boat.grab += n * 0.08;
      },
    },
    plane: {
      name: 'Controls', about: 'Answers sooner, and puts up with a more lopsided load.',
      parts: ['Oiled cables', 'Bigger elevator', 'Trim tab', 'Balanced tail', 'Powered controls'],
      apply: (t, n) => {
        t.plane.tailSpeed -= n * 0.8;
        t.plane.steady += n * 0.4;
        t.plane.balance *= 1 + n * 0.1;
      },
    },
  },
  brakes: {
    name: 'Brakes',
    about: 'Stops sooner. Whether the cargo does is up to you.',
    parts: ['Fresh pads', 'Finned drums', 'Front discs', 'Discs all round', 'Racing calipers'],
    truckParts: ['Fresh shoes', 'Bigger drums', 'Air brakes', 'Discs all round', 'Engine brake'],
    apply: (t, n) => {
      t.brakes.maxTorque *= 1 + n * 0.16;
    },
    boat: {
      name: 'Reverse gear', about: 'Boats have no brakes. This is the next best thing.',
      parts: ['Oiled gearbox', 'Quick clutch', 'Reversing buckets', 'Bow thruster', 'Emergency astern'],
      apply: (t, n) => {
        t.boat.astern += n * 0.13;
      },
    },
    plane: {
      name: 'Flaps', about: 'Flies slower without falling out of the sky, and slows down harder.',
      parts: ['Rigged flaps', 'Slotted flaps', 'Leading-edge slats', 'Double-slotted flaps', 'Drag parachute'],
      apply: (t, n) => {
        t.plane.lift *= 1 + n * 0.035;
        t.plane.airbrake += n * 0.022;
        t.brakes.maxTorque *= 1 + n * 0.08;
      },
    },
  },
  capacity: {
    name: 'Capacity',
    about: 'Sags less, wheelies less, and a taller tailgate keeps more of it aboard.',
    parts: ['Extra spring leaf', 'Bed rails', 'Stake sides', 'Boxed frame', 'Steel rack'],
    truckParts: ['Extra spring leaf', 'Taller tail stop', 'Boxed frame', 'Double frame', 'Heavy haul kit'],
    apply: (t, n) => {
      // The same share of whatever the vehicle could carry when new.
      t.cargo.rated += n * Math.round(t.cargo.rated * 0.0257) * 10;
      t.suspension.rearHelper += n * t.suspension.stiffness * 0.155;
      t.chassis.wheelieBelow -= n * 0.022;
      t.chassis.tailgate += n * 0.05;
    },
    boat: {
      name: 'Buoyancy', about: 'Floats higher with the same load. Taller sides and a bigger pump deal with the rest.',
      parts: ['Second pump', 'Side floats', 'Raised sides', 'Double hull', 'Sponsons'],
      apply: (t, n) => {
        t.cargo.rated += n * Math.round(t.cargo.rated * 0.0257) * 10;
        t.boat.lift *= 1 + n * 0.07;
        t.boat.pump *= 1 + n * 0.35;
        t.chassis.tailgate += n * 0.04;
      },
    },
    plane: {
      name: 'Airframe', about: 'Carries more, and shrugs off more geese.',
      parts: ['New rivets', 'Doubled ribs', 'Steel spar', 'Armoured nose', 'Bridge-grade frame'],
      apply: (t, n) => {
        t.cargo.rated += n * Math.round(t.cargo.rated * 0.0257) * 10;
        t.plane.lift *= 1 + n * 0.02;
        t.plane.tough *= 1 + n * 0.14;
      },
    },
  },
  straps: {
    name: 'Cargo straps',
    about: 'Holds the load where you left it. Pull hard enough and they snap.',
    parts: ['Old rope', 'Webbing', 'Ratchet straps', 'Double ratchets', 'Freight chains'],
    truckParts: ['Better rope', 'Webbing', 'Ratchet straps', 'Double ratchets', 'Freight chains'],
    apply: (t, n) => {
      if (n === 0) return;
      t.cargo.strapPull += [0, 6, 11, 17, 24, 34][n] ?? 0;
      t.cargo.strapGive += n * 0.03;
    },
    boat: {
      name: 'Cargo straps', about: 'Holds the load where you left it. Pull hard enough and they snap.',
      parts: ['Better rope', 'Webbing', 'Ratchet straps', 'Double ratchets', 'Freight chains'],
      apply: (t, n) => UPGRADES.straps.apply(t, n),
    },
    plane: {
      name: 'Cargo nets', about: 'Holds the load where you left it, even nose down. Pull hard enough and they snap.',
      parts: ['Newer nets', 'Webbing', 'Ratchet straps', 'Double ratchets', 'Freight chains'],
      apply: (t, n) => {
        t.cargo.strapPull += [0, 1.5, 3.5, 6, 9, 13][n] ?? 0;
        // Newer ones stretch less, so the load moves about less.
        t.cargo.strapSlack *= 0.76 ** n;
      },
    },
  },
};
/** What an upgrade is called, says and fits on this vehicle. */
export function partInfo(id: UpgradeId, v: VehicleId): { readonly name: string; readonly about: string; readonly parts: readonly string[] } {
  const def = UPGRADES[id];
  if (isPlane(v)) return def.plane;
  return isBoat(v) ? def.boat : { name: def.name, about: def.about, parts: standsFor(v) === 'pickup' ? def.parts : def.truckParts };
}
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

/** Copies the base tuning into `out`, then fits the upgrades. */
export function fit(base: Tuning, levels: Readonly<Upgrades>, out: Tuning, vehicle: VehicleId = 'pickup'): Tuning {
  for (const group of Object.keys(base) as (keyof Tuning)[]) Object.assign(out[group], base[group]);
  for (const id of UPGRADE_IDS) (isBoat(vehicle) ? UPGRADES[id].boat : isPlane(vehicle) ? UPGRADES[id].plane : UPGRADES[id]).apply(out, levels[id]);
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

const totalMass = (t: Tuning, v: VehicleId): number =>
  t.chassis.mass + (VEHICLES[v].trailer?.mass ?? 0) + t.wheels.mass * VEHICLES[v].axles.length;
/** What the vehicle is rated for when new. */
const ratedNew = (v: VehicleId): number => vehicleTuning(v).cargo.rated;

/** Seconds to 60 km/h with an empty truck, worked out from the same forces the physics uses. */
function sprint(t: Tuning, vehicle: VehicleId): number {
  const m = totalMass(t, vehicle);
  const { wheelRadius, trailer } = VEHICLES[vehicle];
  // Rear wheels carry a little over half the weight when pulling away.
  const rear = trailer ? 0.42 : 0.6;
  let v = 0;
  let s = 0;
  while (v < 60 / 3.6 && s < 30) {
    const power = (t.engine.powerKw * 1000 * wheelRadius) / Math.max(v, 0.1);
    const torque = Math.min(t.engine.maxTorque, power);
    const share = (bias: number, weight: number): number => Math.min((torque * bias) / wheelRadius, t.wheels.grip * weight * m * t.world.gravity);
    v += ((share(t.engine.rearBias, rear) + share(1 - t.engine.rearBias, 0.4)) / m) * 0.01;
    s += 0.01;
  }
  return s;
}

/** Metres to stop from 60 km/h, carrying the load the truck is rated for when new. */
function stopping(t: Tuning, vehicle: VehicleId): number {
  const m = totalMass(t, vehicle) + ratedNew(vehicle);
  const { wheelRadius } = VEHICLES[vehicle];
  const v = 60 / 3.6;
  const force = Math.min(t.brakes.maxTorque / wheelRadius, t.wheels.grip * m * t.world.gravity);
  return (v * v * m) / (2 * force);
}

/** Steepest slope the tyres can hold, in degrees. */
const steepest = (t: Tuning): number => (Math.atan(t.wheels.grip * 0.72) * 180) / Math.PI;
const sag = (t: Tuning, v: VehicleId): number => {
  const springs = VEHICLES[v].axles.filter((a) => a.role === (VEHICLES[v].trailer ? 'trailer' : 'rear')).length;
  return ((ratedNew(v) * t.world.gravity * (VEHICLES[v].trailer ? 0.6 : 0.85)) / (springs * (t.suspension.stiffness + t.suspension.rearHelper))) * 100;
};

/** The numbers shown in the workshop. All come from the tuning the truck really drives with. */
export function stats(id: UpgradeId, t: Tuning, vehicle: VehicleId = 'pickup'): readonly Stat[] {
  const { wheelRadius, bed, droopY } = VEHICLES[vehicle];
  if (isBoat(vehicle)) return boatStats(id, t, vehicle);
  if (isPlane(vehicle)) return planeStats(id, t, vehicle);
  switch (id) {
    case 'engine':
      return [
        { name: '0 to 60 km/h', value: sprint(t, vehicle), unit: 's', digits: 1, less: true },
        { name: 'Power', value: t.engine.powerKw, unit: 'kW', digits: 0 },
        { name: 'Top speed', value: t.engine.topSpeed * 3.6, unit: 'km/h', digits: 0 },
      ];
    case 'suspension':
      return [
        { name: 'Wheel travel', value: t.suspension.travel * 100, unit: 'cm', digits: 0 },
        { name: 'Damping', value: t.suspension.damping / 100, unit: '', digits: 0 },
        { name: 'Ride height', value: Math.round((vehicle === 'pickup' ? 0.27 : vehicle === 'offroad' ? 0.55 : -droopY - 0.51) * 100) + t.suspension.lift * 100, unit: 'cm', digits: 0 },
      ];
    case 'grip':
      return [
        { name: 'Grip', value: t.wheels.grip * 100, unit: '%', digits: 0 },
        { name: 'Steepest hill', value: steepest(t), unit: '°', digits: 0 },
      ];
    case 'brakes':
      return [
        { name: '60 km/h to stop', value: stopping(t, vehicle), unit: 'm', digits: 1, less: true },
        { name: 'Brake force', value: t.brakes.maxTorque / wheelRadius / 1000, unit: 'kN', digits: 1 },
      ];
    case 'capacity':
      return [
        { name: 'Safe load', value: t.cargo.rated, unit: 'kg', digits: 0 },
        { name: `Sag at ${ratedNew(vehicle).toLocaleString('en-GB')} kg`, value: sag(t, vehicle), unit: 'cm', digits: 1, less: true },
        { name: 'Tailgate', value: (bed.wall + t.chassis.tailgate) * 100, unit: 'cm', digits: 0 },
      ];
    case 'straps':
      return [
        { name: 'Holding pull', value: t.cargo.strapPull / t.world.gravity, unit: 'g', digits: 1 },
        { name: 'Shift before it snaps', value: t.cargo.strapPull ? t.cargo.strapGive * 100 : 0, unit: 'cm', digits: 0 },
      ];
  }
}

/** Metres of hull below the water, level and in still water. */
const draught = (t: Tuning, v: VehicleId, load: number): number => (t.chassis.mass + load) / (t.boat.lift * (VEHICLES[v].nose - VEHICLES[v].rear) * 0.9);

/** Speed at which the push matches the drag, with the rated load, m/s. */
function flatOut(t: Tuning, v: VehicleId): number {
  const m = t.chassis.mass + ratedNew(v);
  let speed = 1;
  while (speed < 40 && Math.min(t.boat.thrust, (t.engine.powerKw * 1000) / speed) > m * t.boat.drag * speed * speed) speed += 0.05;
  return speed;
}

function boatStats(id: UpgradeId, t: Tuning, v: VehicleId): readonly Stat[] {
  const m = t.chassis.mass + ratedNew(v);
  switch (id) {
    case 'engine':
      return [
        { name: 'Top speed', value: flatOut(t, v) * 1.944, unit: 'kn', digits: 1 },
        { name: 'Power', value: t.engine.powerKw, unit: 'kW', digits: 0 },
        { name: 'Push', value: t.boat.thrust / 1000, unit: 'kN', digits: 1 },
      ];
    case 'suspension':
      return [
        { name: 'Steadiness', value: t.boat.heave * 10, unit: '', digits: 0 },
        { name: 'Trim control', value: t.boat.trim * 10, unit: '', digits: 0 },
      ];
    case 'grip':
      return [
        { name: 'Top speed', value: flatOut(t, v) * 1.944, unit: 'kn', digits: 1 },
        { name: 'Bites when clear by', value: t.boat.grab * 100, unit: 'cm', digits: 0 },
      ];
    case 'brakes': {
      const push = (t.boat.thrust * t.boat.astern) / m;
      return [
        { name: '10 knots to stop', value: 5.144 ** 2 / (2 * (push + t.boat.drag * 13)), unit: 'm', digits: 1, less: true },
        { name: 'Push astern', value: (t.boat.thrust * t.boat.astern) / 1000, unit: 'kN', digits: 1 },
      ];
    }
    case 'capacity': {
      const { hull, droopY } = VEHICLES[v];
      return [
        { name: 'Safe load', value: t.cargo.rated, unit: 'kg', digits: 0 },
        { name: 'Freeboard', value: (-droopY - draught(t, v, ratedNew(v)) + (hull?.side ?? 0) + t.chassis.tailgate) * 100, unit: 'cm', digits: 0 },
        { name: 'Pump', value: t.boat.pump, unit: 'kg/s', digits: 0 },
      ];
    }
    case 'straps':
      return stats(id, t);
  }
}

/** Slowest flying speed with the rated load, m/s. The same sum the plane uses. */
const slowest = (t: Tuning, m: number): number => Math.sqrt((m * t.world.gravity) / (t.plane.lift * liftAt(t.plane.stallAt)));

function planeStats(id: UpgradeId, t: Tuning, v: VehicleId): readonly Stat[] {
  const m = totalMass(t, v) + ratedNew(v);
  const { gravity } = t.world;
  switch (id) {
    case 'engine': {
      const off = slowest(t, m) * 1.15;
      // Nobody shoves the lever open in no time, or leaves the ground at the first possible moment.
      let run = 0;
      for (let s = 0; s < off; s += 0.1) run += (s * 0.1 * m) / Math.max(Math.min(t.plane.thrust, (t.engine.powerKw * 1000) / Math.max(s, 1)) - t.plane.lift * t.plane.drag * s * s, 1);
      const cruise = off * 1.5;
      const need = (m * gravity) / (t.plane.lift * cruise * cruise);
      const spare = Math.min(t.plane.thrust * cruise, t.engine.powerKw * 1000) - t.plane.lift * cruise ** 3 * (t.plane.drag + 0.05 * need * need);
      return [
        { name: 'Take-off run', value: run * 2.1, unit: 'm', digits: 0, less: true },
        { name: 'Climb', value: spare / (m * gravity), unit: 'm/s', digits: 1 },
        { name: 'Power', value: t.engine.powerKw, unit: 'kW', digits: 0 },
      ];
    }
    case 'suspension':
      return [
        { name: 'Shrugs off', value: t.plane.gear, unit: 'm/s', digits: 1 },
        { name: 'Wheel travel', value: t.suspension.travel * 100, unit: 'cm', digits: 0 },
      ];
    case 'grip':
      return [
        { name: 'Forgives off-balance by', value: t.plane.balance * 100, unit: 'cm', digits: 0 },
        { name: 'Response', value: t.plane.steady * 10, unit: '', digits: 0 },
      ];
    case 'brakes':
      return [
        { name: 'Stalls below, loaded', value: slowest(t, m) * 3.6, unit: 'km/h', digits: 0, less: true },
        { name: 'Air brakes', value: t.plane.airbrake * 1000, unit: '', digits: 0 },
      ];
    case 'capacity':
      return [
        { name: 'Safe load', value: t.cargo.rated, unit: 'kg', digits: 0 },
        { name: 'Geese it can take', value: Math.ceil((78 * t.plane.tough) / 8), unit: '', digits: 0 },
      ];
    case 'straps':
      return [
        { name: 'Holding pull', value: t.cargo.strapPull / gravity, unit: 'g', digits: 1 },
        { name: 'Shift before it snaps', value: t.cargo.strapGive * 100, unit: 'cm', digits: 0 },
      ];
  }
}
