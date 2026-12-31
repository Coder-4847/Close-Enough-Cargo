import type { VehicleId } from '../config/vehicles';
import { Route, RouteBuilder, type BiomeId } from './Route';

export type RouteId =
  | 'mill-lane' | 'windmill-ridge' | 'quarry-road' | 'lowbridge-canyon' | 'gulch-jump' | 'sled-run'
  | 'timber-line' | 'cactus-crossing' | 'big-grade' | 'rattle-pass' | 'crumble-causeway' | 'long-white';

/** How much room each vehicle needs at both ends of a road. */
const ROOM: Record<VehicleId, { lead: number; yard: { from: number; to: number }; bay: number; stop: number; pad: number }> = {
  pickup: { lead: 44, yard: { from: -17, to: -3.6 }, bay: 17, stop: 5, pad: 4.6 },
  flatbed: { lead: 60, yard: { from: -30, to: -7 }, bay: 21, stop: 8.5, pad: 6 },
  artic: { lead: 74, yard: { from: -41, to: -13.6 }, bay: 29, stop: 15, pad: 6 },
};

interface Plan {
  readonly name: string;
  readonly vehicle: VehicleId;
  readonly biome: BiomeId;
  readonly idea: string;
  /** Seconds. */
  readonly par: number;
  readonly cruise: number;
  readonly surface: { readonly name: string; readonly friction: number };
  readonly lay: (b: RouteBuilder) => unknown;
}

const DRY = { name: 'Dry tarmac', friction: 1 };

/** Every delivery road. Each one is about a single thing, and nothing else gets in its way. */
const PLANS: Record<RouteId, Plan> = {
  // Pickup
  'mill-lane': {
    name: 'Mill Lane', vehicle: 'pickup', biome: 'valley', cruise: 14, par: 48, surface: DRY,
    idea: 'Keep the load balanced',
    lay: (b) => {
      b.to(0, 30);
      b.mark('Rollers').to(4, 11).to(-5, 15).to(6, 15).to(-5, 14).to(0, 10);
      b.mark('Mill Hill').to(14, 20).hold(24).to(0, 15).to(0, 8).to(-12, 18).hold(20).to(0, 18).to(0, 12);
      b.mark('Washboard').washboard(36, 3.7, 0.15).to(0, 14);
      b.mark('Hopper').to(13, 13).to(-9, 9).to(0, 14).to(0, 14);
      b.mark('The ford').to(-13, 11).to(13, 16).to(0, 11).to(5, 12).to(-5, 13).to(0, 10).to(0, 18);
    },
  },
  'windmill-ridge': {
    name: 'Windmill Ridge', vehicle: 'pickup', biome: 'valley', cruise: 14, par: 56, surface: { name: 'Damp tarmac', friction: 0.6 },
    idea: 'Up is power, down is brakes',
    lay: (b) => {
      b.to(0, 26);
      b.mark('Lower field').to(6, 14).to(-4, 14).to(0, 10);
      b.mark('The ridge').to(17, 24).hold(30).to(7, 12).to(19, 16).hold(14).to(0, 18).to(0, 20);
      b.mark('Long way down').to(-9, 16).hold(18).to(-17, 14).hold(26).to(-6, 12).to(-14, 12).hold(8).to(0, 20).to(0, 14);
      b.mark('Second wind').to(15, 18).hold(20).to(0, 14).to(-11, 18).hold(16).to(0, 18).to(0, 26);
    },
  },
  'quarry-road': {
    name: 'Quarry Road', vehicle: 'pickup', biome: 'valley', cruise: 12, par: 52, surface: { name: 'Loose gravel', friction: 0.32 },
    idea: 'Go easy over the steps',
    lay: (b) => {
      b.to(0, 26);
      b.mark('Loose slabs').washboard(30, 5.2, 0.24).to(0, 8);
      b.mark('First step').to(7, 14).hold(4).ledge(0.55, -3).to(0, 14).to(8, 14).hold(4).ledge(0.75, -4).to(0, 20);
      b.mark('The pit').to(-16, 16).hold(10).to(0, 12).washboard(26, 3.6, 0.17).to(17, 16).hold(14).to(0, 14).to(0, 8);
      b.mark('Haul road').to(8, 11).to(-8, 13).to(9, 13).to(-9, 14).to(8, 12).to(0, 10);
      b.mark('Last blast').to(12, 14).hold(3).ledge(0.9, -8).to(-6, 12).to(0, 18).washboard(22, 4.4, 0.18).to(0, 26);
    },
  },
  'lowbridge-canyon': {
    name: 'Lowbridge Canyon', vehicle: 'pickup', biome: 'desert', cruise: 12, par: 50, surface: { name: 'Sandy tarmac', friction: 0.8 },
    idea: 'Pack low: the tunnels are lower',
    lay: (b) => {
      b.to(0, 30);
      b.mark('Dry wash').to(-6, 12).to(6, 16).to(0, 12).to(0, 6);
      b.mark('Letterbox').zone('tunnel', (t) => t.to(0, 34), 2.75).to(0, 16);
      b.mark('Camel humps').to(9, 14).to(-9, 18).to(9, 18).to(-9, 18).to(0, 14).to(0, 6);
      // The road bucks inside the tunnel, so a tall load finds the roof.
      b.mark('The ribcage').zone('tunnel', (t) => t.to(3, 10).to(-3, 12).to(3, 12).to(-3, 12).to(0, 8), 2.6).to(0, 14);
      b.mark('Mesa steps').to(12, 16).hold(10).to(0, 12).to(-12, 16).hold(10).to(0, 14).to(0, 8);
      b.mark('Mousehole').zone('tunnel', (t) => t.to(-5, 12).hold(16).to(0, 12), 2.45).to(0, 26);
    },
  },
  'gulch-jump': {
    name: 'Gulch Jump', vehicle: 'pickup', biome: 'desert', cruise: 26, par: 40, surface: { name: 'Sandy tarmac', friction: 0.8 },
    idea: 'The bridge is out. Do not slow down',
    lay: (b) => {
      b.to(0, 34);
      b.mark('Practice hop').to(-7, 14).hold(12).to(8, 16).hold(3).gap(4.5, 5).to(-5, 12).to(0, 16).to(0, 18);
      b.mark('Run-up').to(-9, 16).hold(26).to(0, 12).to(10, 13).hold(3);
      b.mark('Broken bridge').gap(8.5, 9).to(-7, 14).hold(10).to(0, 18).to(0, 28);
      b.mark('One more').to(-10, 16).hold(32).to(0, 12).to(12, 14).hold(2);
      b.mark('Dead Man’s Gulch').gap(11, 12).to(-9, 16).hold(14).to(0, 22).to(0, 34);
    },
  },
  'sled-run': {
    name: 'Sled Run', vehicle: 'pickup', biome: 'frost', cruise: 9, par: 58, surface: { name: 'Packed snow', friction: 0.4 },
    idea: 'On ice, do everything early and softly',
    lay: (b) => {
      b.to(0, 26);
      b.mark('Frozen pond').zone('ice', (i) => i.to(0, 34)).to(0, 12);
      b.mark('Snow bank').to(9, 16).hold(10).to(0, 14).zone('ice', (i) => i.to(-7, 14).hold(24).to(0, 14)).to(0, 12);
      b.mark('Take a run at it').to(0, 14).zone('ice', (i) => i.to(9, 14).hold(12).to(0, 12)).to(0, 14);
      b.mark('Black ice bends').to(-8, 12).zone('ice', (i) => i.to(6, 16).to(-6, 18).to(5, 16)).to(-9, 14).hold(12).zone('ice', (i) => i.to(0, 14).to(0, 16)).to(0, 30);
    },
  },

  // Trucks
  'timber-line': {
    name: 'Timber Line', vehicle: 'flatbed', biome: 'valley', cruise: 12, par: 72, surface: { name: 'Forest track', friction: 0.5 },
    idea: 'Hit the mud with speed, leave it with patience',
    lay: (b) => {
      b.to(0, 34);
      b.mark('Logging gate').to(3, 18).to(-3, 22).to(0, 14);
      b.mark('First wallow').to(-4, 14).zone('mud', (m) => m.to(0, 10).to(0, 26)).to(4, 14).to(0, 14).to(0, 16);
      b.mark('Stump hill').to(8, 24).hold(26).to(0, 20).to(-8, 24).hold(10);
      b.mark('The bog').zone('mud', (m) => m.to(0, 16).washboard(34, 8.5, 0.28).to(5, 16)).to(6, 10).hold(10).to(0, 18).to(0, 14);
      b.mark('Last soup').to(-5, 14).zone('mud', (m) => m.to(0, 12).to(0, 20).to(6, 18).hold(8)).to(0, 16).to(0, 32);
    },
  },
  'cactus-crossing': {
    name: 'Cactus Crossing', vehicle: 'flatbed', biome: 'desert', cruise: 12, par: 82, surface: { name: 'Sandy tarmac', friction: 0.8 },
    idea: 'Trains do not stop. You have to',
    lay: (b) => {
      b.to(0, 40);
      b.mark('Halt sign').to(2, 14).to(-2, 18).to(0, 14).crossing();
      b.to(0, 30).to(-5, 20).hold(24).to(0, 18);
      // The second one hides at the bottom of a hill.
      b.mark('Blind dip').crossing().to(5, 20).hold(14).to(-3, 24).to(0, 16);
      b.mark('Junction').to(0, 26).crossing().to(0, 24).crossing().to(4, 20).to(-4, 24).to(0, 16).to(0, 30);
    },
  },
  'big-grade': {
    name: 'Big Grade', vehicle: 'flatbed', biome: 'frost', cruise: 12, par: 96, surface: { name: 'Gritted snow', friction: 0.4 },
    idea: 'Weight over the back wheels, or it will not climb',
    lay: (b) => {
      b.to(0, 38);
      b.mark('Foothills').to(6, 20).to(1, 16).to(8, 20).hold(14);
      b.mark('Big Grade').to(14, 28).hold(56).to(8, 18).hold(16).to(16, 20).hold(34).to(0, 26).to(0, 18);
      b.mark('Hot brakes').to(-9, 24).hold(30).to(-15, 20).hold(48).to(-5, 20).hold(16).to(-12, 18).hold(18).to(0, 28).to(0, 32);
    },
  },
  'rattle-pass': {
    name: 'Rattle Pass', vehicle: 'artic', biome: 'desert', cruise: 10, par: 98, surface: { name: 'Broken tarmac', friction: 0.75 },
    idea: 'Watch the cliff, thread the rocks',
    lay: (b) => {
      b.to(0, 48);
      b.mark('Pebbles').rubble(9, [0.14, 0.24], (r) => r.to(0, 42)).to(4, 22).to(-3, 26).to(0, 16);
      b.mark('Falling rocks').rubble(5, [0.24, 0.34], (r) => r.to(5, 24).hold(22).to(0, 20), 8).to(0, 24);
      b.mark('Scree slope').to(-6, 24).rubble(12, [0.15, 0.27], (r) => r.hold(40)).to(0, 24).to(0, 14);
      b.mark('The slide').rubble(8, [0.24, 0.36], (r) => r.to(4, 24).to(-4, 34).to(0, 20), 9).to(0, 40);
    },
  },
  'crumble-causeway': {
    name: 'Crumble Causeway', vehicle: 'artic', biome: 'frost', cruise: 13, par: 84, surface: { name: 'Cleared road', friction: 0.7 },
    idea: 'The road is falling down. Keep rolling',
    lay: (b) => {
      b.to(0, 54);
      b.mark('First arch').to(2, 20).to(0, 14).gap(24, 10, 3).to(-2, 20).to(0, 30);
      b.mark('Long arch').to(4, 24).to(0, 18).to(0, 14).gap(48, 13, 3).to(-4, 24).to(0, 34);
      b.mark('Hump arch').to(-3, 22).hold(14).to(3, 20).gap(30, 14, 3).to(0, 24).to(-3, 22).to(0, 42);
    },
  },
  'long-white': {
    name: 'The Long White', vehicle: 'artic', biome: 'frost', cruise: 8, par: 118, surface: { name: 'Packed snow', friction: 0.42 },
    idea: 'Brake before the hill, not on it',
    lay: (b) => {
      b.to(0, 52);
      b.mark('Out of town').to(4, 26).to(-4, 30).to(0, 20);
      b.mark('Shoulder').to(7, 26).hold(30).to(0, 24).to(0, 14);
      // The trailer wants to overtake here.
      b.mark('The toboggan').to(-8, 26).zone('ice', (i) => i.hold(46).to(0, 26)).to(0, 30);
      b.mark('Drift road').washboard(40, 11, 0.24).to(0, 16).to(6, 24).hold(14).to(0, 22);
      b.mark('Slip road').to(-6, 24).hold(18).zone('ice', (i) => i.to(-9, 16).hold(30).to(0, 24).to(0, 16)).to(0, 46);
    },
  },
};
export const routeVehicle = (id: RouteId): VehicleId => PLANS[id].vehicle;
export const routeYard = (id: RouteId): { from: number; to: number } => ROOM[PLANS[id].vehicle].yard;
export const ROUTE_IDS = Object.keys(PLANS) as RouteId[];

export function createRoute(id: RouteId): Route {
  const plan = PLANS[id];
  const room = ROOM[plan.vehicle];
  const b = new RouteBuilder(-room.lead).to(0, room.lead);
  plan.lay(b);
  const bay = { from: b.x, to: b.x + room.bay };
  b.to(0, room.bay + 35);
  return new Route(id, plan.name, b, bay.from + room.stop, {
    pad: room.pad, cruise: plan.cruise, vehicle: plan.vehicle, biome: plan.biome, idea: plan.idea, yard: room.yard, bay, par: plan.par, surface: plan.surface, stars: [250, 550, 875],
  });
}

/** Every delivery road, easiest first. */
export const createDeliveryRoutes = (): readonly Route[] => ROUTE_IDS.map(createRoute);

/** Where trucks go for a test drive: long, open and forgiving. */
export function createHaulLoop(): Route {
  const b = new RouteBuilder(-60).to(0, 100);
  b.mark('Swells').to(5, 24).to(-5, 34).to(6, 34).to(-6, 34).to(0, 26);
  b.mark('Long hill').to(12, 30).hold(30).to(0, 26).to(0, 14).to(-10, 30).hold(30).to(0, 28).to(0, 26);
  b.mark('Ripples').washboard(60, 10, 0.22).to(0, 60);
  const finishX = b.x;
  b.to(0, 80);
  return new Route('haul-loop', 'Haul Loop', b, finishX);
}
