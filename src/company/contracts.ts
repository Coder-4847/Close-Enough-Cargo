import { BOX_IDS, CARGO, LOAD_LIMITS, layOut, type BoxId, type CargoKind } from '../config/cargo';
import { standsFor, type VehicleId, VEHICLES, vehicleTuning } from '../config/vehicles';
import { ROUTE_IDS, routePar, routeVehicle, routeYard, type RouteId } from '../sim/routes';
import type { Job } from '../sim/Simulation';
import { MODIFIER_IDS, overloadMultiplier, type Clause, type ModifierId } from '../sim/scoring';
import { reputationBonus } from './company';

export type { RouteId };
/** Company level that opens each road. */
export const ROUTE_LEVEL: Record<RouteId, number> = {
  'mill-lane': 1, 'windmill-ridge': 2, 'quarry-road': 3, 'lowbridge-canyon': 4, 'gulch-jump': 5, 'sled-run': 6,
  'timber-line': 3, 'cactus-crossing': 4, 'big-grade': 5, 'rattle-pass': 5, 'crumble-causeway': 6, 'long-white': 6,
  'lagoon-run': 4, 'tidewater-flats': 5, 'driftwood-strait': 5, 'the-corkscrews': 6, 'reef-road': 6, 'cape-calamity': 6,
  'cumulus-hop': 7, 'goose-alley': 7, 'saddle-pass': 7, 'icebox-col': 8, jetstream: 8, thunderhead: 8,
};

export interface Contract {
  readonly id: string;
  readonly client: string;
  readonly title: string;
  readonly note: string;
  readonly route: RouteId;
  /** Company level needed. */
  readonly level: number;
  /** Everything waiting in the yard. You choose what goes on. */
  readonly cargo: readonly CargoKind[];
  /** Multiplies what the goods are worth. */
  readonly rate: number;
  readonly clause: Clause;
  /** Share of a sensible full load's value needed for three stars. */
  readonly ask: number;
  /** What the client says afterwards: thrilled, and otherwise. Special clients only. */
  readonly reply?: readonly [string, string];
  readonly modifier?: ModifierId;
  /** What's in the mystery box. */
  readonly box?: BoxId;
  /** The day this is the daily job for. */
  readonly day?: string;
}

const HOUSE: readonly CargoKind[] = ['piano', 'fridge', 'tyres', 'barrel', 'barrel', 'vase', 'sofa', 'crate', 'crate', 'watermelon', 'watermelon'];

/** The one that teaches. Never on the board. */
export const FIRST_JOB: Contract = {
  id: 'first-delivery', client: 'Mrs Pottle', title: 'First delivery', note: 'Anything that arrives is a good start.',
  route: 'mill-lane', level: 1, cargo: ['barrel', 'watermelon', 'sofa', 'crate', 'crate'], rate: 1, ask: 0.5, clause: { kind: 'count', value: 2, pay: 40 },
};

export const CONTRACTS: readonly Contract[] = [
  {
    id: 'house-move', client: 'Mrs Pottle', title: 'House move', note: 'Take what fits. She has already bought new curtains.',
    route: 'mill-lane', level: 1, cargo: HOUSE, rate: 1, ask: 0.55, clause: { kind: 'count', value: 4, pay: 60 },
  },
  {
    id: 'melons', client: 'Valley Greengrocer', title: 'Melon run', note: 'They roll. That is the whole problem.',
    route: 'mill-lane', level: 1, cargo: ['watermelon', 'watermelon', 'crate', 'watermelon', 'watermelon', 'crate', 'watermelon', 'watermelon', 'crate'], rate: 1.85, ask: 0.72, clause: { kind: 'careful', value: 80, pay: 90 },
  },
  {
    id: 'garage', client: 'Hob & Daughter Motors', title: 'Garage restock', note: 'Barrels of something. Best not to ask what.',
    route: 'mill-lane', level: 1, cargo: ['barrel', 'barrel', 'tyres', 'tyres', 'barrel', 'crate', 'crate', 'fridge'], rate: 1.55, ask: 0.55, clause: { kind: 'heavy', value: 360, pay: 80 },
  },
  {
    id: 'mill-cafe', client: 'The Windmill Café', title: 'Kitchen by lunch', note: 'Opening at noon. It is ten to.',
    route: 'windmill-ridge', level: 2, cargo: ['fridge', 'fridge', 'crate', 'crate', 'sofa', 'watermelon', 'watermelon', 'barrel'], rate: 1.75, ask: 0.55, clause: { kind: 'rush', value: 50, pay: 120 },
  },
  {
    id: 'potter', client: 'Orla the potter', title: 'Four vases, no lid', note: 'Handmade. Took a year. No pressure.',
    route: 'mill-lane', level: 2, cargo: ['vase', 'sofa', 'vase', 'tyres', 'vase', 'crate', 'vase'], rate: 1.7, ask: 0.6, clause: { kind: 'careful', value: 70, pay: 150 },
  },
  {
    id: 'choir', client: 'Ridge Choir', title: 'Two pianos up a hill', note: 'They only need one. Bring both, just in case.',
    route: 'windmill-ridge', level: 2, cargo: ['piano', 'sofa', 'piano', 'crate', 'crate', 'vase'], rate: 1.2, ask: 0.45, clause: { kind: 'heavy', value: 500, pay: 160 },
  },
  {
    id: 'quarry', client: 'Grumbold Quarry', title: 'Quarry supplies', note: 'Road surface: optional.',
    route: 'quarry-road', level: 3, cargo: ['barrel', 'barrel', 'barrel', 'tyres', 'tyres', 'crate', 'crate', 'fridge', 'watermelon'], rate: 2.15, ask: 0.5, clause: { kind: 'count', value: 5, pay: 180 },
  },
  {
    id: 'auction', client: 'Bidwell Auctions', title: 'Sold as seen', note: 'Everything must go. Ideally to the right place.',
    route: 'windmill-ridge', level: 3, cargo: ['piano', 'vase', 'sofa', 'vase', 'fridge', 'crate', 'crate', 'barrel'], rate: 0.9, ask: 0.5, clause: { kind: 'careful', value: 65, pay: 220 },
  },
  {
    id: 'foreman', client: "The foreman's wife", title: 'Tea break, urgently', note: 'Fridge, sofa, melon. Do not ask questions.',
    route: 'quarry-road', level: 3, cargo: ['fridge', 'sofa', 'watermelon', 'watermelon', 'crate', 'tyres', 'crate'], rate: 1.8, ask: 0.6, clause: { kind: 'rush', value: 46, pay: 200 },
  },
  {
    id: 'hotel', client: 'Hotel Bellweather', title: 'Grand opening', note: 'The lobby is empty and the mayor is on her way.',
    route: 'mill-lane', level: 4, cargo: HOUSE, rate: 1, ask: 0.6, clause: { kind: 'rush', value: 40, pay: 260 },
  },
  {
    id: 'museum', client: 'Quarry Museum', title: 'Priceless, apparently', note: 'Insured for eleven dollars.',
    route: 'quarry-road', level: 4, cargo: ['vase', 'crate', 'vase', 'crate', 'vase', 'sofa', 'piano', 'tyres'], rate: 0.95, ask: 0.45, clause: { kind: 'careful', value: 60, pay: 340 },
  },
  {
    id: 'brewery', client: 'Ridge Brewery', title: 'Six barrels', note: 'The festival starts tonight, with or without you.',
    route: 'windmill-ridge', level: 5, cargo: ['barrel', 'barrel', 'barrel', 'crate', 'crate', 'barrel', 'barrel', 'barrel', 'fridge'], rate: 3.1, ask: 0.5, clause: { kind: 'heavy', value: 650, pay: 420 },
  },
  {
    id: 'orchestra', client: 'Quarry Philharmonic', title: 'Concert in the pit', note: 'Great acoustics. Terrible parking.',
    route: 'quarry-road', level: 5, cargo: ['piano', 'crate', 'crate', 'piano', 'vase', 'sofa', 'barrel'], rate: 2.15, ask: 0.42, clause: { kind: 'heavy', value: 580, pay: 480 },
  },
  {
    id: 'manor', client: 'Lord Ashby-Downe', title: 'The entire manor', note: 'He would like it all in one trip.',
    route: 'windmill-ridge', level: 6, cargo: HOUSE, rate: 2.8, ask: 0.6, clause: { kind: 'count', value: 7, pay: 700 },
  },

  // Red Desert and Frost Pass, by pickup
  {
    id: 'saloon', client: 'The Flat Hat Saloon', title: 'Mind your head', note: 'Three tunnels. One piano. You do the maths.',
    route: 'lowbridge-canyon', level: 4, cargo: ['piano', 'barrel', 'barrel', 'barrel', 'sofa', 'crate', 'crate', 'watermelon'], rate: 1.8, ask: 0.5, clause: { kind: 'careful', value: 60, pay: 260 },
  },
  {
    id: 'cold-drinks', client: 'Last Chance Petrol', title: 'Cold drinks', note: 'Fridges travel upright. In theory.',
    route: 'lowbridge-canyon', level: 4, cargo: ['fridge', 'fridge', 'fridge', 'crate', 'crate', 'barrel', 'watermelon'], rate: 2.7, ask: 0.5, clause: { kind: 'count', value: 5, pay: 280 },
  },
  {
    id: 'stunt', client: 'Dusty Knox Stunt Show', title: 'The understudy', note: 'Their driver quit halfway across.',
    route: 'gulch-jump', level: 5, cargo: ['tyres', 'tyres', 'tyres', 'crate', 'crate', 'sofa', 'barrel', 'barrel'], rate: 2.8, ask: 0.5, clause: { kind: 'rush', value: 36, pay: 360 },
  },
  {
    id: 'airmail', client: 'Gulch Post Office', title: 'Airmail, technically', note: 'Melons, by air, for about a second.',
    route: 'gulch-jump', level: 5, cargo: ['watermelon', 'watermelon', 'crate', 'watermelon', 'watermelon', 'crate', 'vase', 'sofa', 'fridge'], rate: 2.3, ask: 0.5, clause: { kind: 'careful', value: 45, pay: 420 },
  },
  {
    id: 'igloo', client: 'Hotel Minus Ten', title: 'Fridges to the snow', note: 'Do not mention the irony. They know.',
    route: 'sled-run', level: 6, cargo: ['fridge', 'fridge', 'piano', 'sofa', 'vase', 'vase', 'crate'], rate: 3.8, ask: 0.5, clause: { kind: 'careful', value: 75, pay: 520 },
  },
  {
    id: 'presents', client: 'A Mr Klaus', title: 'Late for the season', note: 'His usual transport has a cold.',
    route: 'sled-run', level: 6, cargo: ['crate', 'crate', 'crate', 'crate', 'sofa', 'tyres', 'barrel', 'vase'], rate: 4.6, ask: 0.5, clause: { kind: 'rush', value: 56, pay: 560 },
  },

  // By flatbed
  {
    id: 'sawmill', client: 'Splinter Sawmill', title: 'Heartwood', note: 'Six logs. No sides on the truck. Think about it.',
    route: 'timber-line', level: 3, cargo: ['log', 'log', 'log', 'log', 'log', 'log'], rate: 2.05, ask: 0.62, clause: { kind: 'heavy', value: 2500, pay: 260 },
  },
  {
    id: 'pipes', client: 'Valley Water Board', title: 'Pipe dream', note: 'Round things on a flat thing. What could go wrong?',
    route: 'timber-line', level: 3, cargo: ['pipe', 'pipe', 'log', 'log', 'log', 'pipe', 'pipe'], rate: 1.6, ask: 0.52, clause: { kind: 'count', value: 4, pay: 280 },
  },
  {
    id: 'classic', client: 'Red Rock Motors', title: 'One careful owner', note: 'It has never been driven in the wet. Or at all.',
    route: 'cactus-crossing', level: 4, cargo: ['car', 'drum', 'girder', 'girder', 'log', 'log'], rate: 1.35, ask: 0.55, clause: { kind: 'careful', value: 70, pay: 420 },
  },
  {
    id: 'telegraph', client: 'Desert Telegraph', title: 'Long distance call', note: 'Four drums of cable. They want to roll home.',
    route: 'cactus-crossing', level: 4, cargo: ['drum', 'drum', 'girder', 'girder', 'drum', 'drum'], rate: 1.8, ask: 0.5, clause: { kind: 'rush', value: 84, pay: 400 },
  },
  {
    id: 'founder', client: 'Town of Upper Drift', title: 'Our glorious founder', note: 'He looked better in the drawings.',
    route: 'big-grade', level: 5, cargo: ['statue', 'girder', 'girder', 'log', 'log', 'drum'], rate: 1, ask: 0.55, clause: { kind: 'careful', value: 55, pay: 640 },
  },
  {
    id: 'regatta', client: 'Summit Yacht Club', title: 'The mountain regatta', note: 'There is a lake up there. Allegedly.',
    route: 'big-grade', level: 5, cargo: ['boat', 'boat', 'container', 'drum', 'boat'], rate: 2.75, ask: 0.55, clause: { kind: 'count', value: 3, pay: 560 },
  },

  // By lorry
  {
    id: 'boxes', client: 'Rattlesnake Freight', title: 'Three boxes, no questions', note: 'One of them is humming.',
    route: 'rattle-pass', level: 5, cargo: ['container', 'container', 'container', 'drum', 'girder', 'girder'], rate: 1.35, ask: 0.61, clause: { kind: 'heavy', value: 3700, pay: 700 },
  },
  {
    id: 'showroom', client: 'Red Rock Motors', title: 'New showroom', note: 'Same cars. Bigger lorry. More confidence.',
    route: 'rattle-pass', level: 5, cargo: ['car', 'car', 'car', 'boat', 'drum'], rate: 1.3, ask: 0.8, clause: { kind: 'careful', value: 60, pay: 900 },
  },
  {
    id: 'repairs', client: 'Department of Bridges', title: 'Parts for the bridge', note: 'Yes, that bridge. Yes, today.',
    route: 'crumble-causeway', level: 6, cargo: ['girder', 'girder', 'girder', 'pipe', 'pipe', 'log', 'log', 'pipe'], rate: 2.6, ask: 0.69, clause: { kind: 'rush', value: 88, pay: 900 },
  },
  {
    id: 'turbine', client: 'Frost Pass Power', title: 'Keep the lights on', note: 'The town has one candle left.',
    route: 'crumble-causeway', level: 6, cargo: ['drum', 'drum', 'container', 'container', 'drum', 'girder', 'girder'], rate: 2.6, ask: 0.55, clause: { kind: 'heavy', value: 4200, pay: 950 },
  },
  {
    id: 'gallery', client: 'The Far Gallery', title: 'Two founders', note: 'The first one did not survive the unveiling.',
    route: 'long-white', level: 6, cargo: ['statue', 'statue', 'car', 'container', 'boat'], rate: 1.35, ask: 0.79, clause: { kind: 'careful', value: 60, pay: 1400 },
  },
  {
    id: 'firewood', client: 'Outpost Nine', title: 'Winter fuel', note: 'Bring wood. Bring all the wood.',
    route: 'long-white', level: 6, cargo: ['log', 'log', 'log', 'log', 'log', 'log', 'pipe', 'pipe', 'boat'], rate: 3.2, ask: 0.86, clause: { kind: 'count', value: 6, pay: 1100 },
  },

  // By coaster
  {
    id: 'beach-bar', client: 'The Listing Parrot', title: 'Opening night', note: 'The bar is ready. The bar is also empty.',
    route: 'lagoon-run', level: 4, cargo: ['barrel', 'barrel', 'barrel', 'fridge', 'crate', 'crate', 'piano', 'sofa', 'watermelon', 'watermelon'], rate: 2.85, ask: 0.68, clause: { kind: 'count', value: 7, pay: 300 },
  },
  {
    id: 'island-piano', client: 'Isla Bonanza Resort', title: 'Three pianos, one island', note: 'It is going to be a very specific holiday.',
    route: 'lagoon-run', level: 4, cargo: ['piano', 'piano', 'piano', 'vase', 'vase', 'crate', 'crate', 'sofa'], rate: 1.4, ask: 0.78, clause: { kind: 'careful', value: 70, pay: 360 },
  },
  {
    id: 'sandcastle', client: 'Turtle Bank Rangers', title: 'Turtles need fridges', note: 'For the ice cream. Please do not ask the turtles.',
    route: 'tidewater-flats', level: 5, cargo: ['fridge', 'fridge', 'fridge', 'crate', 'crate', 'barrel', 'barrel', 'boat', 'tyres'], rate: 2.6, ask: 0.61, clause: { kind: 'careful', value: 75, pay: 440 },
  },
  {
    id: 'shallow-grave', client: 'Low Tide Antiques', title: 'Mind the bottom', note: 'The boat has one too. They must not meet.',
    route: 'tidewater-flats', level: 5, cargo: ['piano', 'vase', 'vase', 'drum', 'sofa', 'crate', 'crate', 'fridge'], rate: 2.35, ask: 0.77, clause: { kind: 'rush', value: 70, pay: 420 },
  },
  {
    id: 'more-wood', client: 'Strait Timber', title: 'More wood', note: 'Yes, there is wood in the water. This is different wood.',
    route: 'driftwood-strait', level: 5, cargo: ['log', 'log', 'log', 'barrel', 'barrel', 'crate', 'crate', 'tyres'], rate: 2.6, ask: 0.65, clause: { kind: 'heavy', value: 1300, pay: 460 },
  },
  {
    id: 'lifeboat', client: 'Strait Rescue', title: 'A boat for the boat', note: 'Theirs sank. They would rather not talk about it.',
    route: 'driftwood-strait', level: 5, cargo: ['boat', 'crate', 'crate', 'fridge', 'barrel', 'barrel', 'tyres', 'sofa'], rate: 3.6, ask: 0.55, clause: { kind: 'count', value: 5, pay: 420 },
  },
  {
    id: 'ringmaster', client: 'Spindrift Circus', title: 'The show must go round', note: 'They wanted a venue with atmosphere.',
    route: 'the-corkscrews', level: 6, cargo: ['piano', 'barrel', 'barrel', 'barrel', 'sofa', 'crate', 'crate', 'watermelon', 'tyres'], rate: 4.3, ask: 0.86, clause: { kind: 'careful', value: 65, pay: 620 },
  },
  {
    id: 'lighthouse', client: 'Keeper of the Corkscrew Light', title: 'Forty years of post', note: 'He has asked that nobody spill the news.',
    route: 'the-corkscrews', level: 6, cargo: ['crate', 'crate', 'crate', 'crate', 'fridge', 'sofa', 'vase', 'vase', 'drum'], rate: 3.8, ask: 0.67, clause: { kind: 'rush', value: 64, pay: 640 },
  },

  // By barge
  {
    id: 'boxes-again', client: 'Rattlesnake Freight', title: 'The boxes again', note: 'The humming one has started singing.',
    route: 'reef-road', level: 6, cargo: ['container', 'container', 'container', 'container', 'drum', 'girder', 'girder'], rate: 2.7, ask: 0.54, clause: { kind: 'heavy', value: 5200, pay: 1300 },
  },
  {
    id: 'reef-parking', client: 'Coral Coast Council', title: 'A car park at sea', note: 'Nobody has a car there yet. That is where you come in.',
    route: 'reef-road', level: 6, cargo: ['car', 'car', 'car', 'boat', 'boat', 'pipe', 'pipe'], rate: 2.3, ask: 0.84, clause: { kind: 'careful', value: 65, pay: 1400 },
  },
  {
    id: 'rig', client: 'Storm Sea Drilling', title: 'Things for the rig', note: 'They sent the weather forecast. It is just a scream.',
    route: 'cape-calamity', level: 6, cargo: ['girder', 'girder', 'girder', 'container', 'container', 'container', 'drum', 'drum'], rate: 2.95, ask: 0.53, clause: { kind: 'heavy', value: 5600, pay: 1700 },
  },
  {
    id: 'three-founders', client: 'The Cape Founders Society', title: 'Third time lucky', note: 'This statue faces the sea. So did the last one, briefly.',
    route: 'cape-calamity', level: 6, cargo: ['statue', 'container', 'container', 'car', 'boat', 'drum', 'log', 'log'], rate: 1.85, ask: 0.8, clause: { kind: 'careful', value: 55, pay: 1900 },
  },
  // Flights.
  {
    id: 'hilltop', client: 'St Ouse Hilltop School', title: 'Two pianos, one runway', note: 'The music teacher has not been told about the runway.',
    route: 'cumulus-hop', level: 7, cargo: ['piano', 'crate', 'piano', 'crate', 'crate', 'sofa', 'drum', 'barrel'], rate: 3.4, ask: 0.81, clause: { kind: 'careful', value: 80, pay: 800 },
  },
  {
    id: 'post', client: 'Cloud Line Post', title: 'Second class airmail', note: 'It says urgent on every single one.',
    route: 'cumulus-hop', level: 7, cargo: ['crate', 'crate', 'crate', 'barrel', 'barrel', 'fridge', 'drum', 'drum', 'tyres', 'tyres'], rate: 3.5, ask: 0.71, clause: { kind: 'heavy', value: 1300, pay: 820 },
  },
  {
    id: 'goose', client: 'Goose Alley Wildlife Trust', title: 'Nest boxes for geese', note: 'A peace offering. They have not accepted it yet.',
    route: 'goose-alley', level: 7, cargo: ['crate', 'crate', 'crate', 'crate', 'sofa', 'barrel', 'barrel', 'drum', 'tyres'], rate: 5.15, ask: 0.89, clause: { kind: 'count', value: 6, pay: 880 },
  },
  {
    id: 'upstairs', client: 'The Upstairs Gallery', title: 'Art, at altitude', note: 'Vases. In a plane. With geese. You do you.',
    route: 'goose-alley', level: 7, cargo: ['vase', 'sofa', 'vase', 'crate', 'vase', 'piano', 'crate', 'drum'], rate: 4.9, ask: 0.65, clause: { kind: 'careful', value: 70, pay: 960 },
  },
  {
    id: 'hut', client: 'High Peaks Rescue', title: 'Restock the hut', note: 'Soup, blankets and one frankly unnecessary fridge.',
    route: 'saddle-pass', level: 7, cargo: ['fridge', 'barrel', 'barrel', 'barrel', 'crate', 'crate', 'sofa', 'drum'], rate: 5.4, ask: 0.89, clause: { kind: 'rush', value: 84, pay: 980 },
  },
  {
    id: 'chairlift', client: 'Old Baldy Ski Lift', title: 'Spare chairs', note: 'It is a chairlift. They ran out of chairs.',
    route: 'saddle-pass', level: 7, cargo: ['sofa', 'sofa', 'sofa', 'drum', 'drum', 'crate', 'tyres'], rate: 5.7, ask: 0.65, clause: { kind: 'count', value: 5, pay: 920 },
  },
  {
    id: 'icecream', client: 'Icebox Dairy', title: 'Ice cream to a glacier', note: 'They insisted. The fridges are not plugged in.',
    route: 'icebox-col', level: 8, cargo: ['fridge', 'fridge', 'fridge', 'barrel', 'barrel', 'drum', 'crate', 'crate'], rate: 6.2, ask: 0.89, clause: { kind: 'careful', value: 75, pay: 1300 },
  },
  {
    id: 'observatory', client: 'Col Observatory', title: 'One heavy telescope', note: 'It is in the drums. Some assembly required.',
    route: 'icebox-col', level: 8, cargo: ['drum', 'drum', 'drum', 'piano', 'crate', 'crate', 'vase'], rate: 3.45, ask: 0.62, clause: { kind: 'heavy', value: 1500, pay: 1350 },
  },
  {
    id: 'motors', client: 'Skyline Motors', title: 'Cars above the clouds', note: 'Zero miles on the clock. Technically still true.',
    route: 'jetstream', level: 8, cargo: ['car', 'car', 'car', 'boat', 'drum', 'drum', 'pipe'], rate: 4.5, ask: 0.73, clause: { kind: 'careful', value: 75, pay: 2100 },
  },
  {
    id: 'tower', client: 'Signal Hill Radio', title: 'A mast in pieces', note: 'Taller than it needs to be. So is the invoice.',
    route: 'jetstream', level: 8, cargo: ['girder', 'girder', 'girder', 'girder', 'container', 'drum', 'drum', 'pipe', 'pipe'], rate: 5.15, ask: 0.55, clause: { kind: 'heavy', value: 4200, pay: 2000 },
  },
  {
    id: 'dam', client: 'High Peaks Power', title: 'Parts for the dam', note: 'It leaks a bit. Everyone below is very calm.',
    route: 'thunderhead', level: 8, cargo: ['container', 'container', 'container', 'girder', 'girder', 'drum', 'drum'], rate: 4.4, ask: 0.78, clause: { kind: 'heavy', value: 4600, pay: 2600 },
  },
  {
    id: 'four-founders', client: 'The Summit Founders Society', title: 'The founder ascends', note: 'The last three are at the bottom of something. Fourth time lucky.',
    route: 'thunderhead', level: 8, cargo: ['statue', 'container', 'container', 'drum', 'drum', 'boat'], rate: 2.85, ask: 0.89, clause: { kind: 'careful', value: 60, pay: 2900 },
  },

  // Special clients, with cargo that has ideas of its own.
  {
    id: 'zoo', client: 'Valley Zoo', title: 'Do not wake Gerald', note: 'He is asleep. He weighs 220 kg. These facts are related.',
    route: 'mill-lane', level: 2, cargo: ['bear', 'crate', 'vase', 'crate', 'barrel', 'sofa', 'watermelon'], rate: 1.15, ask: 0.55, clause: { kind: 'careful', value: 75, pay: 130 },
    reply: ['Gerald slept through it, or made a friend. Either is fine.', 'Gerald would like to speak to whoever was driving.'],
  },
  {
    id: 'birthday', client: 'Timothy, aged seven', title: 'The biggest party', note: 'MORE BALOONS PLEASE. Signed, Timothy.',
    route: 'windmill-ridge', level: 2, cargo: ['balloons', 'balloons', 'piano', 'balloons', 'fridge', 'balloons', 'balloons', 'balloons', 'cake'], rate: 1.25, ask: 0.5, clause: { kind: 'heavy', value: 380, pay: 150 },
    reply: ['BEST BIRTHDAY EVER. The dog can fly now.', 'It is ok. Mum says you tried. Mum says that a lot.'],
  },
  {
    id: 'wedding', client: 'The Bunt–Pottle wedding', title: 'Three tiers of trouble', note: 'The cake took four days. The marriage took longer.',
    route: 'mill-lane', level: 3, cargo: ['cake', 'sofa', 'vase', 'crate', 'crate', 'watermelon', 'vase', 'piano'], rate: 1.3, ask: 0.5, clause: { kind: 'careful', value: 80, pay: 240 },
    reply: ['There was not a dry eye in the house, or a dent in the cake.', 'We cut it with a shovel. It was still lovely.'],
  },
  {
    id: 'cat-lady', client: "Mrs Pottle's sister", title: 'They get along fine', note: 'The cat and the fish are old friends, she says. The fish has not confirmed.',
    route: 'quarry-road', level: 3, cargo: ['cat', 'fridge', 'fishbowl', 'sofa', 'crate', 'crate', 'fishbowl'], rate: 1.6, ask: 0.5, clause: { kind: 'careful', value: 70, pay: 230 },
    reply: ['Both alive! I mean, of course they are.', 'The fish has asked to live somewhere else.'],
  },
  {
    id: 'scrapyard', client: 'Magnus Scrap', title: 'Attractive offer', note: 'If you pass any metal on the way, he says keep it. You will not have a choice.',
    route: 'windmill-ridge', level: 3, cargo: ['magnet', 'barrel', 'barrel', 'fridge', 'barrel', 'crate', 'vase'], rate: 1.75, ask: 0.45, clause: { kind: 'count', value: 5, pay: 220 },
    reply: ['Magnificent. That road sign was ours all along.', 'I had hoped for more metal. I always hope for more metal.'],
  },
  {
    id: 'drive-in', client: 'Starlite Drive-In', title: 'Popcorn, unpopped', note: 'They would rather it popped here. The desert would rather it did not wait.',
    route: 'lowbridge-canyon', level: 4, cargo: ['popcorn', 'popcorn', 'crate', 'vase', 'popcorn', 'barrel', 'fridge', 'popcorn'], rate: 2.7, ask: 0.5, clause: { kind: 'count', value: 5, pay: 300 },
    reply: ['Warm, fluffy and slightly on fire. Five stars.', 'We found your truck by following the popcorn.'],
  },
  {
    id: 'fairground', client: "Bixby's Travelling Fair", title: 'All of the fair', note: 'The bear is part of the act. The bear has not been told.',
    route: 'cactus-crossing', level: 4, cargo: ['bear', 'popcorn', 'popcorn', 'magnet', 'car', 'drum', 'girder', 'balloons', 'balloons'], rate: 1.9, ask: 0.5, clause: { kind: 'heavy', value: 1700, pay: 460 },
    reply: ['The crowd loved it. So did the bear, eventually.', 'The show must go on. Just not with that.'],
  },
  {
    id: 'island-wedding', client: 'Isla Bonanza Weddings', title: 'Something borrowed', note: 'A cake, by sea, in this economy.',
    route: 'lagoon-run', level: 4, cargo: ['cake', 'sofa', 'popcorn', 'piano', 'vase', 'balloons', 'barrel', 'barrel', 'crate'], rate: 2.2, ask: 0.59, clause: { kind: 'careful', value: 75, pay: 380 },
    reply: ['The cake outlived the dance floor. Wonderful.', 'The top tier is being served to the turtles.'],
  },
  {
    id: 'aquarium', client: 'The Reef Aquarium', title: 'Fish to the sea', note: 'Yes, they know. No, they do not want to discuss it. Ignore the cat.',
    route: 'reef-road', level: 6, cargo: ['fishbowl', 'container', 'fishbowl', 'container', 'cat', 'drum', 'statue', 'fishbowl', 'car'], rate: 1.55, ask: 0.9, clause: { kind: 'careful', value: 70, pay: 1400 },
    reply: ['The fish say thank you. The cat says nothing, meaningfully.', 'One of the fish has filed a complaint about the cat.'],
  },
  {
    id: 'balloonist', client: 'Ascent & Daughters', title: 'Coals to Newcastle', note: 'Balloons, by plane. They assure us there is a reason.',
    route: 'cumulus-hop', level: 7, cargo: ['balloons', 'balloons', 'piano', 'balloons', 'crate', 'cake', 'drum', 'sofa', 'barrel'], rate: 3.8, ask: 0.84, clause: { kind: 'careful', value: 80, pay: 860 },
    reply: ['Splendid! We are going up in the world. Again.', 'They came down before you did.'],
  },
  {
    id: 'circus-air', client: 'Spindrift Circus', title: 'Gerald takes the plane', note: 'He has a window seat and a cousin. Fly gently.',
    route: 'jetstream', level: 8, cargo: ['bear', 'container', 'bear', 'car', 'popcorn', 'magnet', 'drum', 'cake', 'drum'], rate: 4.8, ask: 0.77, clause: { kind: 'careful', value: 75, pay: 2200 },
    reply: ['Both bears rested, both pilots pale. Perfect.', 'Gerald has asked to go home by boat.'],
  },
];

const roundTo = (n: number, step: number): number => Math.round(n / step) * step;

export const vehicleFor = (c: Contract): VehicleId => routeVehicle(c.route);
/** The off-roader does pickup work, except under bridges it doesn't fit. */
export const fits = (r: RouteId, v: VehicleId): boolean => routeVehicle(r) === standsFor(v) && !(v === 'offroad' && r === 'lowbridge-canyon');
/** The one that will really go. Pickup work goes to whichever pickup is parked outside, or the off-roader if neither is. */
export function sentOn(c: Contract, fleet: Partial<Record<VehicleId, unknown>>, parked: VehicleId): VehicleId {
  const v = vehicleFor(c);
  return !fleet.offroad || !fits(c.route, 'offroad') ? v : parked === 'pickup' ? 'pickup' : 'offroad';
}
/** What the vehicle carries before it counts as a heavy load, whatever upgrades it has. */
export const tariffFor = (id: VehicleId): number => (standsFor(id) === 'pickup' ? LOAD_LIMITS.safe : vehicleTuning(id).cargo.rated);

/** Star targets, from what a sensible full load would be worth. */
export function starTargets(c: Contract): readonly [number, number, number] {
  const worth = c.cargo.reduce((s, k) => s + CARGO[k].pay, 0) * c.rate;
  // Priced for what's really in the yard, so a twist never moves the goalposts.
  const plain = c.cargo.reduce((s, k) => s + CARGO[k].mass, 0);
  const kg = plain * (c.modifier === 'double' ? 2 : 1);
  const tariff = tariffFor(vehicleFor(c));
  const most = tariff * 1.77;
  // At double weight less of the yard fits, so less is asked for.
  const fits = Math.min(most / kg, 1) / Math.min(most / plain, 1);
  const top = worth * fits * overloadMultiplier(Math.min(kg, most), tariff) * c.ask;
  return [roundTo(top * 0.3, 10), roundTo(top * 0.63, 25), roundTo(top, 25)];
}

export function toJob(c: Contract, reputation: number, vehicle: VehicleId = vehicleFor(c)): Job {
  const yard = routeYard(c.route);
  const items = layOut(c.cargo, yard.to - yard.from - 0.5).map((i) => (i.kind === 'mystery' && c.box ? { ...i, box: c.box } : i));
  return { ...(c.modifier && { modifier: c.modifier, limit: rushLimit(c.route) }), yard: items, tariff: tariffFor(vehicle), rate: c.rate, clause: c.clause, stars: starTargets(c), reputation: reputationBonus(reputation) };
}

/** A number from 0 up to 1 that is always the same for the same words. */
export function dice(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const choose = <T>(list: readonly T[], seed: string): T => list[Math.floor(dice(seed) * list.length)] as T;

/** Seconds allowed for a rush job, with a little for the bay. */
export const rushLimit = (id: RouteId): number => Math.round((routePar(id) * 0.95) / 5) * 5;

/** Roads where running out of brakes is funny rather than fatal. */
const ROLLS: readonly RouteId[] = ['mill-lane', 'windmill-ridge', 'quarry-road', 'timber-line', 'lowbridge-canyon'];
const DELICATE: readonly CargoKind[] = ['vase', 'sofa', 'fishbowl', 'watermelon', 'cake', 'watermelon', 'vase', 'fishbowl', 'piano'];
const DELICATE_BIG: readonly CargoKind[] = ['car', 'fishbowl', 'statue', 'cake', 'vase', 'boat', 'piano', 'vase'];

/** Twists that make sense for a job. */
export function twistsFor(c: Contract): readonly ModifierId[] {
  const v = vehicleFor(c);
  const { wing, hull } = VEHICLES[v];
  return MODIFIER_IDS.filter((m) => {
    if (m === 'nobrakes') return ROLLS.includes(c.route);
    // Landing by instruments is a different game.
    if (m === 'fog' || m === 'double') return !wing;
    if (m === 'fragile') return !wing && !(hull && v === 'barge');
    if (m === 'rush') return c.clause.kind !== 'rush';
    return true;
  });
}

export function twist(c: Contract, m: ModifierId, seed: string): Contract {
  if (m === 'mystery') return { ...c, modifier: m, cargo: ['mystery', ...c.cargo.slice(0, 10)], box: choose(BOX_IDS, `${seed} box`) };
  if (m === 'fragile') {
    const v = vehicleFor(c);
    return { ...c, modifier: m, cargo: v === 'pickup' || v === 'coaster' ? DELICATE : DELICATE_BIG, clause: { kind: 'careful', value: 70, pay: c.clause.pay } };
  }
  if (m === 'double' && c.clause.kind === 'heavy') return { ...c, modifier: m, clause: { ...c.clause, value: c.clause.value * 1.5 } };
  return { ...c, modifier: m };
}

/** What a day's job pays compared with an ordinary one. */
export const DAILY_RATE = 1.5;
/** Company level from which there's a daily job. */
export const DAILY_LEVEL = 2;
const GUESTS: readonly CargoKind[] = ['bear', 'popcorn', 'balloons', 'cat', 'magnet', 'cake'];
/** Today's job is about whoever is riding along. */
const ERRANDS: Partial<Record<CargoKind, Pick<Contract, 'title' | 'client' | 'note'>>> = {
  bear: { title: 'Gerald, again', client: 'The zoo', note: 'He liked the last one. We think.' },
  popcorn: { title: 'Matinee today', client: 'The drive-in', note: 'Keep it off the engine. It gets ideas.' },
  balloons: { title: 'Somebody turned forty', client: 'A surprised person', note: 'The balloons do help. Up to a point.' },
  cat: { title: 'Cat, fish, one road', client: 'A hopeful owner', note: 'They have been seated together. Sorry.' },
  magnet: { title: 'A strong attraction', client: 'The scrapyard', note: 'Anything it picks up, we never saw.' },
  cake: { title: 'The second wedding', client: 'A nervous baker', note: 'We do not talk about the first cake.' },
};

/** One job a day, worked out from the date, so everybody with the same company gets the same one. */
export function dailyJob(day: string, level: number, owned: readonly VehicleId[] = ['pickup']): Contract | null {
  if (level < DAILY_LEVEL) return null;
  const open = CONTRACTS.filter((c) => c.level <= level && !c.reply && owned.includes(vehicleFor(c)));
  const good = open.filter((c) => c.level >= level - 2);
  const base = choose(good.length ? good : open, `${day} job`);
  const guest = choose(GUESTS, `${day} guest`);
  const extra: CargoKind[] = guest === 'cat' ? ['cat', 'fishbowl'] : guest === 'balloons' ? ['balloons', 'balloons'] : [guest];
  const twists = twistsFor(base).filter((m) => m !== 'fragile');
  const job = twist({ ...base, ...ERRANDS[guest], cargo: [...extra, ...base.cargo.slice(0, 9)], rate: base.rate * DAILY_RATE }, choose(twists, `${day} twist`), day);
  return { ...job, id: 'daily', day };
}

/** The player's own calendar day. */
export const today = (now = new Date()): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

const THRILLED = ['Everything arrived. I had prepared a speech in case it did not.', 'Beautiful. I shall tell both of my friends.', 'Perfect. Frankly, suspicious.', 'You can come again. Slowly, like this time.'] as const;
const FINE = ['Close enough.', 'Most of it is here, and most of it is mine.', 'I have seen worse. Last week, also you.', 'We will call that a delivery.'] as const;
const POOR = ['I ordered cargo, not a jigsaw.', 'Is the rest coming separately?', 'I will be writing a letter. A long one.', 'My expectations were low. Well done.'] as const;

/** What the client says when you hand it over. */
export function reply(c: Contract, stars: number, trips: number): string {
  if (c.reply) return c.reply[stars >= 2 ? 0 : 1];
  return choose(stars === 3 ? THRILLED : stars > 0 ? FINE : POOR, `${c.id} ${trips}`);
}

/** The board as pinned up: from level 2 one job has a twist, and from level 5 two do. */
export function board(level: number, trips: number, owned: readonly VehicleId[] = ['pickup']): readonly Contract[] {
  const jobs = offers(level, trips, owned);
  if (level < 2) return jobs;
  const plain = jobs.filter((c) => !c.reply);
  const twisted = plain.filter((_, i) => (i + trips) % plain.length < (level >= 5 ? 2 : 1));
  return jobs.map((c) => (twisted.includes(c) ? twist(c, choose(twistsFor(c), `${c.id} ${trips}`), `${c.id} ${trips}`) : c));
}

/** Three jobs on the board. The same company at the same point always sees the same ones. */
export function offers(level: number, trips: number, fleet: readonly VehicleId[] = ['pickup']): readonly Contract[] {
  // Two pickups still do one pickup's work.
  const owned = fleet.filter((v) => standsFor(v) === v);
  const open = CONTRACTS.filter((c) => c.level <= level && owned.includes(vehicleFor(c)));
  // Newest work first, so a level-up changes the board straight away.
  const fresh = open.filter((c) => c.level >= level - 1);
  const rest = open.filter((c) => c.level < level - 1);
  const pick = (list: readonly Contract[], n: number, turn: number): Contract[] =>
    Array.from({ length: Math.min(n, list.length) }, (_, i) => list[(turn + i) % list.length] as Contract);
  if (owned.length > 1) {
    // The newest vehicle always has work. The others take turns, so three tickets cover any fleet.
    const [newest, ...others] = [...owned].reverse() as [VehicleId, ...VehicleId[]];
    const turn = Array.from({ length: Math.min(2, others.length) }, (_, i) => others[(trips * 2 + i) % others.length] as VehicleId);
    const board = [newest, ...others.filter((v) => turn.includes(v))].flatMap((v) => {
      const mine = open.filter((c) => vehicleFor(c) === v);
      const best = mine.filter((c) => c.level >= level - 1);
      // Every third time round, an older job comes back.
      return pick(best.length > 1 && trips % 3 !== 2 ? best : mine, 1, trips);
    });
    const spare = open.filter((c) => !board.includes(c));
    return [...board, ...pick(spare, 3 - board.length, trips * 2)];
  }
  if (rest.length === 0) return pick(fresh, 3, trips);
  // Two at your level and one easy earner. A pickup among airliners has only old roads left.
  return [...pick(rest, Math.max(3 - fresh.length, 1), trips), ...pick(fresh, 2, trips * 2)];
}

/** What the next level brings, for the base screen. */
export const newRoutesAt = (level: number): readonly RouteId[] => (level > 1 ? ROUTE_IDS.filter((r) => ROUTE_LEVEL[r] === level) : []);
/** What goes on sale at this level. */
export const newVehicleAt = (level: number): VehicleId | null => (level > 1 ? (Object.values(VEHICLES).find((v) => v.level === level && standsFor(v.id) === v.id)?.id ?? null) : null);

export const summary = (cargo: readonly CargoKind[]): string => {
  const count = new Map<CargoKind, number>();
  for (const k of cargo) count.set(k, (count.get(k) ?? 0) + 1);
  const plural: Partial<Record<CargoKind, string>> = { tyres: 'stacks of tyres', statue: 'giant statues', balloons: 'bunches of balloons', popcorn: 'boxes of popcorn', mystery: 'mystery boxes' };
  const text = [...count].map(([k, n]) => (n === 1 ? CARGO[k].name.toLowerCase() : `${n} ${plural[k] ?? `${CARGO[k].name.toLowerCase()}s`}`)).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
