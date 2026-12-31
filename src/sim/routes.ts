import { VEHICLES, type VehicleId } from '../config/vehicles';
import { Route, RouteBuilder, SeaBuilder, type BiomeId } from './Route';
import type { Tide, WaveTrain } from './Sea';

export type SeaRouteId = 'lagoon-run' | 'tidewater-flats' | 'reef-road' | 'driftwood-strait' | 'the-corkscrews' | 'cape-calamity';
export type RouteId = SeaRouteId | RoadId;
type RoadId =
  | 'mill-lane' | 'windmill-ridge' | 'quarry-road' | 'lowbridge-canyon' | 'gulch-jump' | 'sled-run'
  | 'timber-line' | 'cactus-crossing' | 'big-grade' | 'rattle-pass' | 'crumble-causeway' | 'long-white';

/** How much room each vehicle needs at both ends of a road. */
const ROOM: Record<VehicleId, { lead: number; yard: { from: number; to: number }; bay: number; stop: number; pad: number }> = {
  pickup: { lead: 44, yard: { from: -17, to: -3.6 }, bay: 17, stop: 5, pad: 4.6 },
  flatbed: { lead: 60, yard: { from: -30, to: -7 }, bay: 21, stop: 8.5, pad: 6 },
  artic: { lead: 74, yard: { from: -41, to: -13.6 }, bay: 29, stop: 15, pad: 6 },
  coaster: { lead: 52, yard: { from: -25, to: -5.8 }, bay: 21, stop: 9, pad: 5.2 },
  barge: { lead: 66, yard: { from: -38, to: -11.6 }, bay: 33, stop: 16, pad: 8.2 },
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
const PLANS: Record<RoadId, Plan> = {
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

interface SeaPlan extends Omit<Plan, 'lay' | 'surface'> {
  /** What the map card calls the water. */
  readonly water: string;
  readonly trains: readonly WaveTrain[];
  readonly tide?: Tide;
  readonly wind?: number;
  readonly calm?: number;
  readonly lay: (b: SeaBuilder) => unknown;
}
const SEA_LEVEL = -1.15;

/** Every crossing. The numbers are what the sea does there every single time. */
const SEAS: Record<SeaRouteId, SeaPlan> = {
  'lagoon-run': {
    name: 'Lagoon Run', vehicle: 'coaster', biome: 'coral', cruise: 8.5, par: 52, water: 'Easy rollers',
    idea: 'Load the middle. Heavy ends go under first',
    trains: [{ height: 0.85, length: 27, way: -1, phase: 0.6 }, { height: 0.1, length: 9, way: -1, phase: 2 }],
    lay: (b) => {
      b.sail(34, 0.12, 5.5);
      b.mark('Out of the lagoon').sail(40, 0.5, 6.5).sail(50);
      b.mark('Long rollers').sail(40, 0.85, 7).sail(56).sail(26, 0.4, 5.5);
      b.mark('The big three').sail(30, 1, 8).sail(44).sail(34, 0.3, 5.5).sail(26, 0.1);
    },
  },
  'tidewater-flats': {
    name: 'Tidewater Flats', vehicle: 'coaster', biome: 'coral', cruise: 8.5, par: 66, water: 'Tide, up and down',
    idea: 'Cross the sandbars while the tide is up',
    trains: [{ height: 0.22, length: 19, way: -1, phase: 0 }], tide: { range: 0.75, period: 38, phase: 0.4 },
    lay: (b) => {
      b.sail(36, 0.3, 4.5);
      b.mark('First bar').hump(1.15, 14, 9).sail(48, 0.8);
      b.mark('Turtle bank').hump(0.95, 20, 10).sail(56);
      b.mark('The doorstep').hump(0.85, 12, 8).sail(40, 0.5, 4.5).sail(28, 0.12);
    },
  },
  'reef-road': {
    name: 'Reef Road', vehicle: 'barge', biome: 'coral', cruise: 7, par: 78, water: 'Swell over reefs',
    idea: 'Every tonne sits you deeper. Ride over the coral on a crest',
    trains: [{ height: 0.75, length: 46, way: -1, phase: 1 }, { height: 0.12, length: 13, way: -1, phase: 0 }],
    lay: (b) => {
      b.sail(44, 0.2, 6);
      b.mark('Outer reef').sail(40, 0.8, 6).hump(1.95, 2, 5).sail(34, 1).hump(1.8, 2, 5);
      b.mark('Coral garden').sail(56, 1, 7).hump(1.75, 4, 6).sail(16).hump(1.85, 2, 5).sail(54);
      b.mark('Shipwreck shoal').hump(1.65, 3, 6).sail(50, 0.5, 6).sail(34, 0.1);
    },
  },
  'driftwood-strait': {
    name: 'Driftwood Strait', vehicle: 'coaster', biome: 'storm', cruise: 8, par: 72, water: 'Chop and driftwood',
    idea: 'Nudge the driftwood aside. Ram it and it comes through the hull',
    trains: [{ height: 0.75, length: 24, way: -1, phase: 0 }, { height: 0.2, length: 11, way: -1, phase: 1.4 }],
    lay: (b) => {
      b.sail(36, 0.3, 6);
      b.mark('Sawmill slip').flotsam(['timber', 'box', 'timber', 'keg'], (s) => s.sail(76, 0.6, 7));
      b.mark('Open water').sail(56, 1);
      b.mark('The logjam').flotsam(['timber', 'timber', 'keg', 'timber', 'box', 'timber'], (s) => s.sail(74, 0.9)).sail(34, 1);
      b.mark('Harbour sweep').flotsam(['keg', 'timber', 'box'], (s) => s.sail(46, 0.4, 6)).sail(28, 0.12);
    },
  },
  'the-corkscrews': {
    name: 'The Corkscrews', vehicle: 'coaster', biome: 'storm', cruise: 9.5, par: 62, water: 'Whirlpools',
    idea: 'Whirlpools pull, then rest. Cross while they rest',
    trains: [{ height: 0.6, length: 23, way: -1, phase: 0.5 }, { height: 0.12, length: 9, way: -1, phase: 0 }],
    lay: (b) => {
      b.sail(38, 0.3, 7);
      b.mark('Little Sister').sail(30, 0.5, 9).whirl({ radius: 7, depth: 1, pull: 6, period: 12, phase: 0.1 }, 28).sail(34);
      b.mark('The twins').whirl({ radius: 7, depth: 1.25, pull: 7.5, period: 12, phase: 0.45 }, 26).sail(22).whirl({ radius: 7, depth: 1.25, pull: 7.5, period: 12, phase: 0.95 }, 26).sail(50, 0.9);
      b.mark('Big Sister').whirl({ radius: 10, depth: 1.8, pull: 9, period: 14, phase: 0.3 }, 38).sail(46, 0.4, 7).sail(30, 0.12);
    },
  },
  'cape-calamity': {
    name: 'Cape Calamity', vehicle: 'barge', biome: 'storm', cruise: 6.5, par: 92, water: 'Storm swell',
    idea: 'Slow down for the crests. Every fourth one is the big one',
    trains: [{ height: 1.5, length: 48, way: -1, phase: 0 }, { height: 0.6, length: 34, way: -1, phase: 0.8 }, { height: 0.16, length: 13, way: -1, phase: 0 }], wind: 0.8,
    lay: (b) => {
      b.sail(46, 0.1, 7);
      b.mark('Last lighthouse').sail(50, 0.45, 9).sail(30);
      b.mark('Round the cape').squall((s) => s.sail(46, 1, 12).sail(130).sail(46, 0.6));
      b.mark('Second wind').squall((s) => s.sail(30, 0.95).sail(56).sail(40, 0.35, 8)).sail(40, 0.06, 7);
    },
  },
};
export const SEA_IDS = Object.keys(SEAS) as SeaRouteId[];
const isSea = (id: RouteId): id is SeaRouteId => id in SEAS;
const planOf = (id: RouteId): Plan | SeaPlan => (isSea(id) ? SEAS[id] : PLANS[id]);

function createCrossing(id: SeaRouteId): Route {
  const plan = SEAS[id];
  const room = ROOM[plan.vehicle];
  const b = new SeaBuilder(-room.lead, VEHICLES[plan.vehicle].rear - 0.6, SEA_LEVEL, plan.calm ?? 0.05).drop(4.5);
  plan.lay(b);
  const bay = { from: b.x, to: b.x + room.bay };
  b.sail(room.bay, 0.05, 5).sail(6);
  const landAt = b.x;
  b.land(46);
  return new Route(id, plan.name, b, bay.from + room.stop, {
    pad: room.pad, cruise: plan.cruise, vehicle: plan.vehicle, biome: plan.biome, idea: plan.idea, yard: room.yard, bay, par: plan.par, surface: { name: plan.water, friction: 1 }, stars: [250, 550, 875],
  }, b.info(plan.trains, plan.tide ?? null, plan.wind ?? 0, landAt));
}

export const routeVehicle = (id: RouteId): VehicleId => planOf(id).vehicle;
export const routeYard = (id: RouteId): { from: number; to: number } => ROOM[planOf(id).vehicle].yard;
export const ROAD_IDS = Object.keys(PLANS) as RoadId[];
export const ROUTE_IDS: readonly RouteId[] = [...ROAD_IDS, ...SEA_IDS];

export function createRoute(id: RouteId): Route {
  if (isSea(id)) return createCrossing(id);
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

/** Where boats go for a test drive: a bay with every size of wave in it, smallest first. */
export function createSeaTrial(): Route {
  const b = new SeaBuilder(-66, -11.1, SEA_LEVEL, 0.03).drop(5);
  b.sail(40, 0.15, 6);
  b.mark('Ripples').sail(60, 0.35, 7);
  b.mark('Rollers').sail(90, 0.7, 8);
  b.mark('The big ones').sail(60, 1.1, 10).sail(80).sail(60, 0.15, 6);
  const finishX = b.x;
  b.sail(60, 0.04, 5);
  const landAt = b.x;
  b.land(46);
  return new Route('sea-trial', 'Sea Trial', b, finishX, null, b.info([{ height: 1.2, length: 34, way: -1, phase: 0 }, { height: 0.12, length: 11, way: -1, phase: 0 }], null, 0, landAt));
}
