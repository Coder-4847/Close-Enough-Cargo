import './ui/style.css';
import type { Ground } from './audio/Engine';
import type { ThemeId } from './audio/Music';
import { Sound } from './audio/Sound';
import { buy, buyVehicle, cleanName, DEFAULT_NAME, levelOf, newCompany, ownedBy, partsOf, settle, upgradeCost } from './company/company';
import { grant, type Award, type Trip } from './company/awards';
import { collect, DRIVERS, hire, MAX_HOURS } from './company/crew';
import { wear } from './company/style';
import { BOXES } from './config/cargo';
import { emptyMass, FLOATS, type OddEvent } from './sim/Oddities';
import { DESKS, type Desk } from './ui/officeScreens';
import { board, CONTRACTS, dailyJob, FIRST_JOB, reply, ROUTE_LEVEL, tariffFor, today, toJob, twist, sentOn, type Contract, type RouteId } from './company/contracts';
import { fit, MAX_LEVEL, stats, UPGRADE_IDS, type UpgradeId } from './company/upgrades';
import { createTuning, STEP_DT, type Tuning } from './config/tuning';
import { isBoat, isPlane, standsFor, VEHICLE_IDS, type VehicleId, VEHICLES, vehicleTuning } from './config/vehicles';
import { InputManager, type Device } from './input/InputManager';
import { FixedStepper } from './physics/FixedStepper';
import { GameRenderer } from './render/GameRenderer';
import { AutoQuality, QUALITY_SETTINGS, type QualitySetting } from './render/quality';
import { platform } from './platform';
import { loadSave, writeSave } from './save/save';
import { bind, DEFAULT_KEYS, KEY_ACTIONS, type KeyAction } from './save/settings';
import { autopilot } from './sim/autopilot';
import { tourLoad, tourOver } from './sim/tour';
import type { CargoItem } from './sim/Cargo';
import { dangerOf, Drama } from './sim/Drama';
import { Playback, Recorder } from './sim/Replay';
import { createProvingGround, type Route } from './sim/Route';
import { createDeliveryRoutes, createHaulLoop, createSeaTrial, createTestFlight } from './sim/routes';
import { MODIFIERS, STYLE, type ModifierId } from './sim/scoring';
import { Simulation, type Departure, type Job, type LandingEvent } from './sim/Simulation';
import type { Plane } from './sim/Plane';
import { NO_INPUT } from './sim/Truck';
import type { HazardEvent } from './sim/Hazards';
import { WARNING, type AirEvent } from './sim/Skies';
import type { SeaEvent } from './sim/Waters';
import { firstRoadIn } from './ui/companyScreens';
import { roadLesson, yardLesson } from './ui/lesson';
import { SETTINGS_TABS, TOGGLES, type SettingsTab } from './ui/settingsScreen';
import { DebugPanel } from './ui/DebugPanel';
import { money, Ui, type Screen, type UiActions } from './ui/Ui';

declare const __COMMIT__: string;
declare const __VERSION__: string;
const BUILD = `v${__VERSION__} · Phase 10 · ${__COMMIT__}`;
const RESTART_HOLD = 0.4;

const RESTART_HOW: Record<Device, string> = {
  keyboard: 'Hold {restart} to restart',
  gamepad: 'Hold View to restart',
  touch: 'Tap pause to restart',
};
const GO_HOW: Record<Device, string> = {
  keyboard: 'Hold {gas} to drive',
  gamepad: 'Hold RT to drive',
  touch: 'Hold Gas to drive',
};

const SAIL_HOW: Record<Device, string> = {
  keyboard: 'Hold {gas} to sail',
  gamepad: 'Hold RT to sail',
  touch: 'Hold Gas to sail',
};

const FLY_HOW: Record<Device, string> = {
  keyboard: 'Hold {gas} to open the throttle',
  gamepad: 'Hold RT to open the throttle',
  touch: 'Push the throttle lever up',
};
const PULL_HOW: Record<Device, string> = {
  keyboard: 'Hold {noseUp} to lift off',
  gamepad: 'Pull the stick back to lift off',
  touch: 'Slide the stick up to lift off',
};
const STOP_HOW: Record<Device, string> = {
  keyboard: 'Throttle shut. Hold {brake} to brake',
  gamepad: 'Throttle shut. Hold LT to brake',
  touch: 'Pull the lever down to Brake',
};

/** What the tyres are rolling on, by what the sign calls it. */
const GROUND: Record<string, Ground> = { 'Loose gravel': 'gravel', 'Forest track': 'gravel', 'Broken tarmac': 'gravel', 'Packed snow': 'snow', 'Gritted snow': 'snow', 'Cleared road': 'snow' };

/** A truck parked in a yard laid out for something else: nothing to load. */
const NO_JOB: Job = { yard: [], stars: [0, 0, 0], rate: 1, clause: null, reputation: 0 };

/** Nothing delivered. For awards that are about owning things. */
const IDLE: Trip = { vehicle: 'pickup', total: 0, stars: 0, kg: 0, kept: [], sent: 0, longestAir: 0, seconds: 0, emergency: false, modifier: null, daily: false, hugs: 0 };

function averageCondition(items: readonly CargoItem[]): number {
  const pay = items.reduce((s, c) => s + c.def.pay, 0);
  return pay ? items.reduce((s, c) => s + c.condition * c.def.pay, 0) / pay : 0;
}

function start(): void {
  const params = new URLSearchParams(location.search);
  const tuning = createTuning();
  const provingGround = createProvingGround();
  const haulLoop = createHaulLoop();
  const seaTrial = createSeaTrial();
  const testFlight = createTestFlight();
  const roads = createDeliveryRoutes();
  const road = (id: RouteId): Route => roads.find((r) => r.id === id) ?? (roads[0] as Route);
  const special = (v: VehicleId): boolean => isBoat(v) || isPlane(v);
  /** A base this vehicle can park at. Any truck fits any yard, but boats need water, planes need a runway, and both need room for all of it. */
  const yardFor = (v: VehicleId, now: Route | null = null): Route => {
    const { delivery } = now ?? {};
    if (now && delivery && (special(v) ? delivery.vehicle === v : !now.sea && !now.air)) return now;
    return special(v) ? (roads.find((r) => r.delivery?.vehicle === v) as Route) : road('mill-lane');
  };
  const save = loadSave(platform.storage);
  const { company } = save;
  /** Each vehicle as it stands: base tuning plus upgrades. Runs keep a reference, so these are changed in place. */
  const setups = Object.fromEntries(VEHICLE_IDS.map((v) => [v, createTuning()])) as Record<VehicleId, Tuning>;
  const refit = (): void => {
    for (const v of VEHICLE_IDS) fit(vehicleTuning(v, tuning), partsOf(company, v), setups[v], v);
  };
  refit();
  const input = new InputManager();
  const { settings } = save;
  const sound = new Sound();
  const { fx } = sound;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const guess = AutoQuality.guess(touch, navigator.hardwareConcurrency || 4);
  // `?quality=ultra` overrides the saved setting for one visit.
  let quality: QualitySetting = QUALITY_SETTINGS.find((q) => q === params.get('quality')) ?? save.settings.quality;
  let auto = new AutoQuality(guess);
  const renderer = new GameRenderer(document.querySelector('canvas') as HTMLCanvasElement, tuning, quality === 'auto' ? guess : quality);
  // The automated playtest runs without a graphics card, so it draws small and seldom.
  const fast = params.has('fast');
  if (fast) {
    renderer.scale = 0.35;
    renderer.resize();
  }
  let frames = 0;
  input.toWorld = (x, y) => renderer.toWorld(x, y);
  const stepper = new FixedStepper(STEP_DT);

  let sim!: Simulation;
  /** The title screen drives itself about. */
  let touring = false;
  let fading = 0;
  let screen: Screen = 'menu';
  /** The current load, so a restart can put it straight back. */
  let departure: Departure | null = null;
  let contract: Contract | null = null;
  /** Where leaving a test drive, or the settings, goes back to. */
  let home: Screen = 'menu';
  let settingsFrom: Screen = 'menu';
  let desk: Desk = 'crew';
  let line: UpgradeId = 'engine';
  /** The vehicle on show in the workshop, owned or not. */
  let shown: VehicleId = company.vehicle;
  let place: RouteId = 'mill-lane';
  let sure = false;
  /** Company level the base was last drawn at, so new buildings get an entrance. */
  let seenLevel = levelOf(company.stars);
  let resultsDelay = 0;
  /** Seconds until the next wave may be heard. */
  let slap = 0;
  /** Seconds until the next warning beep. */
  let beep = 0;
  let restartHold = 0;
  let timeScale = 1;
  let quietUntil = 0;
  let strokes = 0;
  /** The grab label goes away once the player has the hang of it. */
  let drops = 0;
  let settingsTab: SettingsTab = 'sound';
  let waiting: KeyAction | null = null;
  let recorder = new Recorder();
  let drama = new Drama();
  let playback: Playback | null = null;
  let replayFrom: Screen = 'delivered';
  /** Real seconds left at the end of a replay before it goes back by itself. */
  let linger = 0;
  /** Real seconds of slow motion left, and how fast time is passing. */
  let slow = 0;
  let pace = 1;
  let upset = false;
  let squash: number[] = [];

  /** The trip is stopped, perhaps with the settings open on top of it. */
  const frozen = (): boolean => screen === 'paused' || (screen === 'settings' && settingsFrom === 'paused');
  const learning = (): boolean => contract === FIRST_JOB;
  /** Stretches the next second, if there hasn't been one of these lately. */
  const savour = (): void => {
    if (!settings.calm && drama.allow(sim.stats.time)) slow = 0.85;
  };

  const land = (e: LandingEvent): void => {
    renderer.landing(e, sim);
    const power = Math.min(e.impact / 14, 1);
    if (e.airTime > 0.25 || e.impact > 3.5) recorder.mark(e.airTime > 0.25 ? `${e.airTime.toFixed(1)} seconds in the air` : e.impact > 8 ? 'A hard landing' : 'A landing, technically', e.impact + Math.min(e.airTime, 2.5) * 6, power);
    if (power > 0.1) {
      fx.play(power);
      input.rumble(power, 120 + power * 200);
    }
  };

  const look = (v: VehicleId): void => renderer.dressUp({ name: company.name, level: levelOf(company.stars) }, partsOf(company, v), v);
  const wearIt = (): void => renderer.style(company.paint, company.trinket);

  const happen = (e: HazardEvent, x: number): void => {
    renderer.hazard(e, x, sim);
    const words: Partial<Record<HazardEvent, string>> = { rocks: 'Falling rocks', bells: 'Train coming', trainHit: 'That was a train', jackknife: 'Jackknifed' };
    const text = words[e];
    if (text) ui.toast(text, e !== 'bells');
    if (e === 'train') fx.train();
    const shown: Partial<Record<HazardEvent, readonly [string, number]>> = { trainHit: ['That was a train', 70], jackknife: ['Jackknifed', 30], fallen: ['The road gave way', 50] };
    if (shown[e]) recorder.mark(...shown[e], 0.9);
    const power = { rocks: 0.45, bells: 0, train: 0, trainHit: 1, collapse: 0.4, jackknife: 0.55, crumble: 0.3, fallen: 0.9, bogged: 0 }[e];
    if (power) {
      fx.play(power);
      input.rumble(power, 160);
    }
  };

  const wash = (e: SeaEvent, x: number): void => {
    renderer.seaEvent(e, x, sim);
    const words: Partial<Record<SeaEvent, string>> = { holed: 'Holed. Taking on water', swamped: 'Taking on water', capsized: 'Capsized', sunk: 'Sunk', whirl: 'Whirlpool' };
    const text = words[e];
    if (text) ui.toast(text, e !== 'whirl');
    if (e === 'capsized') recorder.mark('Capsized', 50, 0.8);
    if (e === 'holed') recorder.mark('Holed', 28, 0.8);
    if (e === 'thunder') return fx.thunder();
    const power = { holed: 0.8, swamped: 0.2, capsized: 0.9, sunk: 0.6, whirl: 0, thump: 0.4, aground: 0.3, thunder: 0 }[e];
    if (!power) return;
    fx.play(power);
    if (e !== 'thump') fx.splash(power);
    input.rumble(power, 180);
  };

  const fly = (e: AirEvent, x: number, y: number): void => {
    renderer.airEvent(e, x, y, sim);
    const words: Partial<Record<AirEvent, string>> = { planeHit: 'Clipped the mail plane', miss: 'Near miss', stall: 'Stalling', ice: 'Ice on the wings', door: 'The cargo door is gone', engine: 'Engine out', wrecked: 'Wrecked', around: 'Overshot. Here is the runway again', hard: 'Hard landing', high: 'Too high. The air is thin' };
    const text = words[e];
    if (text) ui.toast(text, e !== 'around' && e !== 'miss' && e !== 'high');
    if (e === 'birds' || e === 'plane') beep = 0;
    if (e === 'miss') savour();
    // The plane is about to be somewhere else entirely.
    if (e === 'around') recorder.cut();
    const shown: Partial<Record<AirEvent, readonly [string, number]>> = { planeHit: ['Met the mail plane', 60], wrecked: ['End of the plane', 65], engine: ['Engine out', 30], birdHit: ['Goose', 20], miss: ['Near miss', 24] };
    if (shown[e]) recorder.mark(...shown[e], e === 'miss' ? 0 : 0.8);
    if (e === 'thunder') return fx.thunder();
    const power: Partial<Record<AirEvent, number>> = { birdHit: 0.35, planeHit: 1, door: 0.6, engine: 0.7, wrecked: 1, scrape: 0.35, hard: 0.6 };
    if (e === 'birdHit') fx.honk();
    const p = power[e];
    if (!p) return;
    fx.play(p);
    input.rumble(p, 180);
  };
  const act = (e: OddEvent, item: CargoItem, other: CargoItem | null): void => {
    renderer.oddEvent(e, item);
    const it = other?.def.name.toLowerCase();
    const words: Partial<Record<OddEvent, readonly [string, boolean?]>> = {
      wake: [it ? `The bear is hugging the ${it}` : 'The bear is awake'], sleep: ['The bear nodded off'], popped: ['Popped. Worth more now'], burst: ['Pop. One bunch fewer', true],
      cat: ['The cat is on the move'], paw: ['The cat reached the fishbowl', true], nap: [`The cat fell asleep on the ${it ?? 'load'}`], grab: ['Got some scrap'], missed: ['Too fast. The scrap stayed put'], slide: ['The cake slid', true],
    };
    const text = words[e];
    if (text) ui.toast(text[0], text[1]);
    if (e === 'wake') fx.growl();
    if (e === 'popped') fx.pops();
    if (e === 'burst') fx.bang();
    if (e === 'cat' || e === 'paw' || e === 'scared') fx.mew();
    if (e === 'rattle' || e === 'grab') fx.clink();
    const power: Partial<Record<OddEvent, number>> = { wake: 0.4, popped: 0.4, burst: 0.4, grab: 0.35, slide: 0.25, paw: 0.15, rattle: 0.12 };
    const p = power[e];
    if (!p) return;
    if (e === 'grab' || e === 'slide') fx.play(p);
    input.rumble(p, 160);
  };
  const craft = (): 'plane' | 'boat' | 'truck' => (sim.plane ? 'plane' : sim.boat ? 'boat' : 'truck');

  const run = (route: Route, load: Departure | null, vehicle: VehicleId = contract ? sentOn(contract, company.fleet, company.vehicle) : (sim?.vehicle ?? company.vehicle)): void => {
    departure = load;
    look(vehicle);
    sim = new Simulation(route, setups[vehicle], load, route.delivery && contract ? toJob(contract, company.reputation, vehicle) : standsFor(vehicle) === 'pickup' && route.delivery?.vehicle === 'pickup' ? null : NO_JOB, vehicle);
    sim.hazards.onEvent = happen;
    if (sim.waters) sim.waters.onEvent = wash;
    if (sim.skies) sim.skies.onEvent = fly;
    sim.onOdd = act;
    recorder = new Recorder();
    drama = new Drama();
    playback = null;
    slow = 0;
    pace = 1;
    upset = false;
    squash = [];
    ui.moods([]);
    ui.marker(null);
    ui.clip(null);
    ui.rush(null);
    slap = 0;
    ui.warn(null);
    sim.onLanding = land;
    sim.onDamage = (item, percent) => {
      if (percent > 2) renderer.hurt(item, percent);
      const now = performance.now();
      if (percent < 1 || now < quietUntil) return;
      quietUntil = now + 70;
      fx.crack(item.kind, Math.min(percent / 35, 1));
    };
    sim.onKnock = (item, speed) => fx.knock(item.kind, item.def.mass, Math.min((speed - 0.6) / 6, 1));
    sim.onLost = (item) => {
      renderer.spill(item, sim);
      recorder.mark(`Goodbye, ${item.def.name.toLowerCase()}`, 15 + Math.min(item.def.mass / 60, 8), 0.5);
      if (sim.sea) fx.splash(0.7);
      ui.toast(`Lost: ${item.def.name.toLowerCase()}`, true);
      fx.play(0.5);
    };
    sim.onSnap = () => {
      ui.toast('Strap snapped', true);
      fx.snap();
    };
    sim.onStyle = (id) => {
      if (id === 'near' && (sim.styles.near ?? 0) <= 1) fx.clink();
      const s = STYLE[id];
      if ((sim.styles[id] ?? 0) <= s.max) ui.toast(`${s.name} +${money(s.pay)}`);
    };
    touring = false;
    stepper.reset();
    renderer.restart(sim);
    resultsDelay = 0;
    ui.hint('');
    ui.trip(route.delivery !== null, sim.phase === 'loading', craft());
    ui.lesson(learning());
    if (route.delivery) ui.job(contract ? contract.title + (contract.modifier ? `. ${MODIFIERS[contract.modifier].name}` : '') : route.name, sim.job?.stars ?? route.delivery.stars);
  };

  /** An optimistic load sets off behind the title. Nobody is playing, so nothing makes a noise or a message. */
  const tour = (): void => {
    const now = sim ? sim.route : null;
    const route = now?.delivery ? now : yardFor(company.vehicle);
    const vehicle = special(route.delivery?.vehicle ?? 'pickup') ? (route.delivery?.vehicle ?? 'pickup') : special(company.vehicle) ? 'pickup' : company.vehicle;
    contract = null;
    refit();
    const load = tourLoad(route, setups[vehicle], standsFor(vehicle) === 'pickup' && route.delivery?.vehicle === 'pickup' ? toJob(FIRST_JOB, 0) : null, vehicle);
    run(route, load, vehicle);
    sim.hazards.onEvent = sim.onLanding = sim.onDamage = sim.onKnock = sim.onSnap = sim.onStyle = sim.onOdd = null;
    if (sim.waters) sim.waters.onEvent = null;
    if (sim.skies) sim.skies.onEvent = null;
    sim.onLost = (item) => renderer.spill(item, sim);
    touring = true;
  };

  /** Screens that look at the base or the parked truck instead of playing. */
  const aim = (): void => {
    const ground = sim.route.yardY;
    const { innerWidth: w, innerHeight: h } = window;
    if (screen === 'workshop') {
      // The truck fills the gap between the two panels.
      const gap = h <= 460 && w <= 760 ? w - 468 : Math.max(w - Math.min(w * 0.58, 700) - 56, 240);
      const { spec } = sim.truck;
      const from = Math.min(spec.rear, spec.bed.from);
      const long = spec.nose - from + 0.6;
      // Lifted a little, clear of the vehicle tabs.
      const distance = renderer.distanceFor((long * w) / gap, standsFor(spec.id) === 'pickup' ? 5 : 7);
      renderer.focus = { x: (from + spec.nose) / 2, y: ground - (standsFor(spec.id) === 'pickup' ? 1.9 : 1.5) - distance * (h <= 460 ? 0.035 : 0.01), distance };
    } else if (screen === 'company') {
      // The vehicle stands in what the panel leaves over.
      const panel = Math.min(w * 0.56, 620) + 24;
      const { spec } = sim.truck;
      // A long one shows its front end, where the paint and the roof are.
      const from = Math.max(Math.min(spec.rear, spec.bed.from), spec.nose - 9);
      const distance = renderer.distanceFor(((spec.nose - from + 1.4) * w) / Math.max(w - panel, 200), 6.4);
      const wide = (distance * 2 * Math.tan(Math.PI / 12) * w) / h;
      renderer.focus = { x: (from + spec.nose) / 2 + (wide * panel) / w / 2, y: ground - 0.6, distance };
    } else if (['base', 'board', 'map', 'settings', 'name'].includes(screen) && !(screen === 'settings' && settingsFrom !== 'base')) {
      const wide = seenLevel >= 5;
      const distance = renderer.distanceFor(wide ? 36 : 25.5, 13.5);
      const tall = distance * 2 * Math.tan(Math.PI / 12);
      const dock = (h <= 460 ? 80 : 104) / h;
      renderer.focus = { x: wide ? -1.4 : -6.9, y: ground + tall * (0.44 - dock) - 2.75, distance };
    } else renderer.focus = null;
  };

  /** The three on the board, then today's, until it's done. */
  const jobs = (): readonly Contract[] => {
    const level = levelOf(company.stars);
    const daily = company.daily === today() ? null : dailyJob(today(), level, ownedBy(company));
    return [...board(level, company.trips, ownedBy(company)), ...(daily ? [daily] : [])];
  };
  /** Today's job pays its bonus once. */
  const spent = (): boolean => contract?.day !== undefined && contract.day === company.daily;
  const praise = (won: readonly Award[]): void => {
    for (const a of won) ui.toast(`Award: ${a.name} +${money(a.prize)}`);
  };
  /** Awards for owning things, checked whenever something is bought. */
  const bought = (): void => {
    praise(grant(company, IDLE));
    writeSave(save, platform.storage);
  };
  const showOffice = (focus: string | null): void => ui.office(company, desk, focus);
  const payday = (): void => {
    const before = company.paidAt;
    const { pay, hours } = collect(company, Date.now());
    if (pay > 0) ui.toast(`Your drivers earned ${money(pay)}${hours >= MAX_HOURS ? `, then stopped at ${MAX_HOURS} hours` : ''}`);
    if (company.paidAt !== before) writeSave(save, platform.storage);
  };
  const cheapest = (): number | null => {
    const costs = ownedBy(company).flatMap((v) => UPGRADE_IDS.map((id) => upgradeCost(company, id, v))).filter((c) => c !== null);
    return costs.length ? Math.min(...costs) : null;
  };
  const showWorkshop = (focus: 'line' | 'buy' | 'tab' | null): void => {
    const parts = partsOf(company, shown);
    const level = parts[line];
    const next = level < MAX_LEVEL ? stats(line, fit(vehicleTuning(shown, tuning), { ...parts, [line]: level + 1 }, createTuning(), shown), shown) : null;
    ui.workshop(company, shown, line, stats(line, setups[shown], shown), next, focus);
  };
  /** Rolls another vehicle out in front of the garage. */
  const rollOut = (v: VehicleId, after: () => void = () => undefined): void => {
    shown = v;
    if (company.fleet[v]) company.vehicle = v;
    if (sim.vehicle === v) return after();
    const yard = yardFor(v, sim.route);
    travel(yard, `Fetching the ${VEHICLES[v].name.toLowerCase()}`, () => {
      run(yard, null, v);
      aim();
      after();
    }, isPlane(v) ? 'The airfield' : isBoat(v) ? 'The docks' : 'The yard');
  };
  const showMap = (focus: 'pin' | 'tab' | null): void => ui.map(company, place, road(place), save.deliveries[place], jobs(), focus);

  const showSettings = (focus: string | null): void => {
    const actual = renderer.qualityName;
    const name = (q: string): string => q.charAt(0).toUpperCase() + q.slice(1);
    ui.settings({ settings, tab: settingsTab, quality: quality === 'auto' ? `Auto (${name(actual)})` : name(quality), waiting, sure, canErase: settingsFrom !== 'paused' }, focus);
  };
  /** Puts every setting to work. */
  const applySettings = (): void => {
    sound.apply(settings);
    input.bindings = settings.keys;
    input.latch = settings.latch;
    ui.keys = settings.keys;
    renderer.shake = settings.calm ? 0 : settings.shake / 7;
    renderer.calm = settings.calm;
    renderer.thumbs = input.device === 'touch' ? 0.4 * (0.8 + settings.pads * 0.04) : 0;
    const { body } = document;
    body.classList.toggle('calm', settings.calm);
    body.classList.toggle('large', settings.largeText);
    body.style.setProperty('--pads', String(0.8 + settings.pads * 0.04));
    ui.device(input.device);
  };
  const setting = (focus: string | null): void => {
    applySettings();
    writeSave(save, platform.storage);
    showSettings(focus);
  };

  const go = (next: Screen): void => {
    const before = screen;
    // A vehicle that was only being looked at goes back where it came from.
    if (before === 'workshop' && !company.fleet[shown] && next !== 'workshop') rollOut(company.vehicle);
    screen = next;
    const live = next === 'load' || next === 'drive';
    if (live !== (before === 'load' || before === 'drive')) platform.playing(live);
    if (next === 'menu' && !touring && !settings.calm) tour();
    // The yard again, to put a name to.
    if (next === 'name' && touring) run(sim.route, null);
    input.capture = waiting = null;
    input.setMode(next === 'drive' || next === 'load' ? next : 'menu');
    const title = next === 'menu' || (next === 'settings' && settingsFrom === 'menu');
    const { innerWidth: w, innerHeight: h } = window;
    // Slide the view so the truck stands beside the card instead of behind it.
    renderer.menuShift = title && touring ? (h <= 460 ? 0.48 : 0.3) : title && h <= 460 ? 0.13 : next === 'delivered' && w >= 1000 ? (w * 0.94 - 720) / w / 2 - (standsFor(sim.vehicle) === 'pickup' ? 0.5 : 0.59) : 0;
    // Time passes at the base too: a different light after every job.
    const playing = ['load', 'drive', 'paused', 'finished', 'delivered', 'replay'].includes(next) || frozen();
    renderer.hour = title ? 0.8 : playing ? null : ([0.35, 0.85, 1.25][company.trips % 3] ?? 0.5);
    if (next === 'menu') ui.records(save.bestTimes[provingGround.id], company);
    if (next === 'base') ui.base(company, jobs().length, cheapest(), before !== 'menu');
    if (next === 'company') showOffice(null);
    if (next === 'board') ui.board(jobs(), roads, (c) => sentOn(c, company.fleet, company.vehicle));
    if (next === 'workshop') showWorkshop(null);
    if (next === 'map') showMap(null);
    if (next === 'name') ui.naming(company.name);
    if (next === 'settings') {
      sure = false;
      if (settingsTab === 'company' && settingsFrom === 'paused') settingsTab = 'sound';
      showSettings(null);
    }
    if (next === 'paused' || next === 'finished' || next === 'delivered') ui.clip(sim.phase === 'driving' ? (recorder.clip?.title ?? null) : null);
    aim();
    ui.show(next);
    if (next === 'base') {
      payday();
      ui.base(company, jobs().length, cheapest(), true);
    }
  };
  const play = (): void => go(sim.phase === 'loading' ? 'load' : 'drive');

  const depart = (): void => {
    if (screen !== 'load') return;
    if (sim.crane?.held) return ui.toast('Let go of that first');
    if (sim.blocked) return ui.toast(sim.blocked === 'tall' ? 'The hatch won\'t shut. Something is too tall' : 'Something is sticking out of the hold');
    const load = sim.depart();
    if (!load) return ui.toast(`The ${craft()} is empty`);
    departure = load;
    ui.trip(true, false, craft());
    ui.hint('');
    go('drive');
  };
  const dressUp = (): void => {
    refit();
    look(sim.vehicle);
  };

  /** Runs `work` behind a title card when it means building a different road. */
  const travel = (to: Route, note: string, work: () => void, title = to.name): void => {
    if (to === sim.route) work();
    else ui.veil(title, note, work);
  };

  /** Back to the yard, empty and tidy, on whichever delivery road is already built. */
  const park = (next: Screen): void => {
    const yard = yardFor(company.vehicle, sim.route);
    travel(yard, 'Back to base', () => {
      contract = null;
      refit();
      run(yard, null, company.vehicle);
      go(next);
      const level = levelOf(company.stars);
      if (next !== 'base' || level <= seenLevel) return;
      seenLevel = level;
      aim();
      ui.toast(`Level ${level}`);
      platform.happy();
      fx.play(0.7);
      const ground = yard.yardY;
      // Dust where the new part of the base went up.
      const spot = [0, 0, -9.7, -2.1, -2.1, 10.5, -12, -18.8, 4.2][level] ?? -8;
      renderer.celebrate([-2.6, -1.2, 0, 1.2, 2.6].map((dx) => ({ x: spot + dx, y: ground + (level === 6 ? 6 : level === 4 ? 4 : 0.2), z: -4 })), 0.9);
    });
  };

  /** Same route, same load. In the yard it empties the truck. */
  const restart = (): void => {
    if (spent()) return park('base');
    run(sim.route, departure);
    play();
  };

  /** The truck hops as something new goes on. */
  const celebrate = (): void => {
    run(sim.route, null, shown);
    const { chassis, trailer, spec } = sim.truck;
    for (const b of [chassis, trailer]) b?.body.setLinearVelocity({ x: 0, y: standsFor(shown) === 'pickup' ? 1.9 : 1.1 });
    const { x } = chassis.body.getPosition();
    const y = sim.surfaceAt(x);
    if (sim.boat) fx.splash(0.4);
    renderer.celebrate([x + spec.rear + 0.9, x + 1.6, ...(trailer ? [x - 10, x - 6] : [])].map((at) => ({ x: at, y, z: 1.2 })), 0.35);
    fx.play(0.6);
    input.rumble(0.6, 160);
  };

  const dressAs = (kind: 'paint' | 'trinket', id: string): void => {
    if (!wear(company, kind, id)) return;
    writeSave(save, platform.storage);
    fx.coin();
    wearIt();
    shown = sim.vehicle;
    celebrate();
    showOffice(`[data-arg="${id}"]`);
  };

  const begin = (job: Contract): void => {
    const route = road(job.route);
    travel(route, route.delivery?.idea ?? job.title, () => {
      contract = job;
      company.vehicle = sentOn(job, company.fleet, company.vehicle);
      run(route, null);
      play();
    });
  };

  const actions: UiActions & { pause(): void } = {
    work: () => (!company.named ? go('name') : company.taught ? park('base') : begin(FIRST_JOB)),
    openBoard: () => go('board'),
    openWorkshop: (id) => {
      rollOut(VEHICLE_IDS.find((v) => v === id) ?? company.vehicle, () => go('workshop'));
    },
    openMap: () => go('map'),
    openName: () => go('name'),
    openSettings: () => {
      settingsFrom = screen === 'base' || screen === 'paused' ? screen : 'menu';
      go('settings');
    },
    back: () => {
      if (screen === 'settings') go(settingsFrom);
      else if (screen === 'name') go(company.named ? 'company' : 'menu');
      else if (screen === 'base') go('menu');
      else if (screen === 'delivered') park('base');
      else if (screen === 'finished') actions.quit();
      else if (screen === 'replay') endReplay();
      else if (screen === 'board' || screen === 'workshop' || screen === 'map' || screen === 'company') go('base');
    },
    openCompany: () => go('company'),
    openDesk: (id) => {
      desk = DESKS.find((d) => d === id) ?? desk;
      showOffice('.tab.chosen');
    },
    hire: (id) => {
      const d = DRIVERS.find((x) => x.id === id);
      if (!d || !hire(company, d.id, Date.now())) return;
      fx.coin();
      ui.toast(`${d.name} starts today`);
      bought();
      showOffice(`[data-arg="${id}"]`);
    },
    wearPaint: (id) => dressAs('paint', id),
    wearTrinket: (id) => dressAs('trinket', id),
    take: (id) => {
      const job = jobs().find((c) => c.id === id);
      if (job && screen === 'board') begin(job);
    },
    chooseLine: (id) => {
      line = UPGRADE_IDS.find((u) => u === id) ?? line;
      showWorkshop('buy');
    },
    chooseRoad: (id) => {
      if (id in ROUTE_LEVEL) place = id as RouteId;
      showMap('pin');
    },
    chooseRegion: (id) => {
      place = firstRoadIn(id);
      showMap('tab');
    },
    chooseVehicle: (id) => {
      rollOut(VEHICLE_IDS.find((v) => v === id) ?? 'pickup', () => {
        aim();
        showWorkshop('tab');
      });
    },
    buyVehicle: () => {
      if (!buyVehicle(company, shown)) return;
      fx.coin();
      writeSave(save, platform.storage);
      refit();
      celebrate();
      ui.toast(`${VEHICLES[shown].name} bought`);
      bought();
      showWorkshop('line');
    },
    buy: () => {
      if (!buy(company, line, shown)) return;
      fx.coin();
      bought();
      refit();
      celebrate();
      showWorkshop('buy');
    },
    saveName: (text) => {
      const fresh = !company.named;
      company.name = cleanName(text);
      company.named = true;
      writeSave(save, platform.storage);
      dressUp();
      fx.press();
      if (!fresh) go('company');
      else actions.work();
    },
    eraseCompany: () => {
      if (!sure) {
        sure = true;
        return showSettings('[data-do="eraseCompany"]');
      }
      Object.assign(company, newCompany(), { name: DEFAULT_NAME });
      save.deliveries = {};
      writeSave(save, platform.storage);
      seenLevel = 1;
      wearIt();
      shown = 'pickup';
      contract = null;
      refit();
      travel(yardFor('pickup', sim.route), 'A fresh start', () => {
        run(yardFor('pickup', sim.route), null, 'pickup');
        go('menu');
      });
    },
    testDrive: () => {
      home = screen === 'workshop' ? 'workshop' : 'menu';
      const vehicle = home === 'workshop' ? shown : company.vehicle;
      const track = isPlane(vehicle) ? testFlight : isBoat(vehicle) ? seaTrial : standsFor(vehicle) === 'pickup' ? provingGround : haulLoop;
      travel(track, home === 'workshop' ? 'Proving the new parts' : 'No cargo, no customers', () => {
        contract = null;
        run(track, null, vehicle);
        play();
      });
    },
    depart,
    reload: () => {
      if (spent()) return park('base');
      run(sim.route, null);
      play();
    },
    resume: play,
    restart,
    quit: () => {
      // Walking out of the first delivery counts as not needing it.
      if (learning() && !company.taught) return actions.skipLesson();
      park(sim.route.delivery ? 'base' : home);
    },
    skipLesson: () => {
      company.taught = true;
      writeSave(save, platform.storage);
      park('base');
    },
    replay: () => {
      const { clip } = recorder;
      if (!clip || !['paused', 'finished', 'delivered'].includes(screen)) return;
      replayFrom = screen;
      playback = new Playback(sim, clip);
      linger = 0.5;
      stepper.reset();
      go('replay');
      renderer.cut(sim, true);
    },
    pause: () => {
      if (screen === 'drive' || screen === 'load') go('paused');
    },
    nextQuality: () => {
      const at = QUALITY_SETTINGS.indexOf(quality);
      quality = QUALITY_SETTINGS[(at + 1) % QUALITY_SETTINGS.length] ?? 'auto';
      auto = new AutoQuality(guess);
      renderer.setQuality(quality === 'auto' ? guess : quality);
      settings.quality = quality;
      setting('[data-do="nextQuality"]');
    },
    openSettingsTab: (id) => {
      settingsTab = SETTINGS_TABS.find((t) => t === id) ?? settingsTab;
      input.capture = waiting = null;
      sure = false;
      showSettings('.tab.chosen');
    },
    toggle: (id) => {
      const which = TOGGLES.find((t) => t === id);
      if (!which) return;
      settings[which] = !settings[which];
      setting(`[data-arg="${id}"]`);
    },
    slide: (id, value) => {
      settings[id] = value;
      applySettings();
      writeSave(save, platform.storage);
      // Something to judge it by.
      if (id === 'effects') fx.knock('crate', 80, 0.6);
      if (id === 'shake') renderer.landing({ impact: 11, airTime: 0, x: 0, y: 0 }, sim);
    },
    rebind: (id) => {
      const action = KEY_ACTIONS.find((a) => a === id);
      if (!action) return;
      waiting = action;
      const focus = `[data-arg="${id}"]`;
      showSettings(focus);
      input.capture = (code) => {
        if (code && !bind(settings.keys, action, code)) return ui.toast('That key is taken. Try another');
        input.capture = waiting = null;
        setting(focus);
      };
    },
    resetKeys: () => {
      input.capture = waiting = null;
      settings.keys = { ...DEFAULT_KEYS };
      setting('[data-arg="gas"]');
    },
  };
  const ui: Ui = new Ui(document.querySelector('#ui') as HTMLElement, actions, BUILD);

  ui.touchRoots.forEach((root) => {
    input.bindTouch(root);
    input.bindSlides(root);
  });
  input.onDevice = (d) => {
    renderer.followHook = d !== 'keyboard';
    applySettings();
  };
  renderer.followHook = input.device !== 'keyboard';
  input.onHorn = () => {
    fx.horn(sim.vehicle);
    input.rumble(0.2, 120);
  };
  input.onTouched = () => sound.unlock();
  ui.onPress = (dead) => (dead ? fx.tick() : fx.press());
  ui.onMove = () => fx.tick();
  input.onMenu = (c) => {
    const playing = screen === 'drive' || screen === 'load';
    if (c === 'depart') depart();
    else if (c === 'pause' || c === 'back') {
      if (playing) go('paused');
      else if (screen === 'paused') play();
      else actions.back();
    } else if (!playing) ui.menu(c);
  };
  for (const type of ['pointerup', 'keydown']) window.addEventListener(type, () => sound.unlock());

  const autoPause = (): void => {
    if (screen === 'drive' || screen === 'load') go('paused');
  };
  platform.onHold((held) => {
    if (held) autoPause();
    sound.hide(held);
  });
  const portrait = window.matchMedia('(orientation: portrait) and (pointer: coarse)');
  portrait.addEventListener('change', () => {
    if (portrait.matches) autoPause();
  });
  window.addEventListener('resize', () => {
    renderer.resize();
    aim();
  });
  let notice: HTMLElement | null = null;
  renderer.onContext(
    () => {
      autoPause();
      notice ??= fail('Graphics stopped. Trying to bring them back. If nothing happens, reload: your company is saved.');
    },
    () => {
      notice?.remove();
      notice = null;
    },
  );

  const debug = params.has('debug')
    ? new DebugPanel(tuning, {
        changed: () => {
          refit();
          sim.applyTuning();
        },
        colliders: (on) => renderer.setCollidersVisible(on),
        timeScale: (v) => (timeScale = v),
      })
    : null;
  const robot = params.has('autopilot');

  const step = (): void => {
    if (screen === 'load') {
      const wasHolding = sim.crane?.held;
      sim.step(NO_INPUT, input.crane());
      const holding = sim.crane?.held;
      if (wasHolding && !holding) drops++;
      if (!wasHolding !== !holding) {
        fx.latch(Boolean(holding));
        input.rumble(0.25, 60);
      }
    } else {
      sim.step(touring ? autopilot(sim, sim.route.delivery?.cruise) : screen !== 'drive' ? NO_INPUT : robot ? autopilot(sim) : input.drive());
    }
    renderer.step(sim);
    if (screen !== 'drive') return;
    recorder.record(sim);
    if (!settings.calm && drama.watch(sim)) slow = 0.85;
    if (!upset && sim.flippedFor > 0.3) {
      upset = true;
      recorder.mark('The wrong way up', 40, 0.6);
    }
  };

  const endReplay = (): void => {
    if (!playback) return;
    playback.restore();
    playback = null;
    recorder.cut();
    stepper.reset();
    renderer.cut(sim, false);
    go(replayFrom);
  };
  /** The same few seconds again, with the real truck. */
  const stepReplay = (): void => {
    if (!playback) return;
    const { clip, time } = playback;
    playback.step();
    renderer.step(sim);
    if (time >= clip.at || playback.time < clip.at || clip.power === 0) return;
    fx.play(clip.power);
    const p = sim.truck.chassis.body.getPosition();
    if (sim.boat) fx.splash(clip.power);
    else if (!sim.plane || sim.plane.groundedCount > 0) renderer.celebrate([-1.5, 0, 1.5].map((dx) => ({ x: p.x + dx, y: sim.surfaceAt(p.x + dx) })), clip.power * 0.6);
  };

  /** Hands the moment to everything that hums. */
  const hear = (dt: number): void => {
    const { truck, boat, plane, crane, route } = sim;
    const live = screen === 'drive' && !sim.finished;
    const p = truck.chassis.body.getPosition();
    const biome = route.delivery?.biome ?? (boat ? 'coral' : plane ? 'cloud' : 'valley');
    const playing = screen === 'drive' || screen === 'load' || screen === 'finished' || screen === 'delivered' || screen === 'replay' || frozen();
    const down = truck.axles.filter((a) => a.grounded);
    if (live && dt > 0) {
      const now = truck.axles.map((a) => a.compression);
      const hit = Math.max(0, ...now.map((c, i) => (c - (squash[i] ?? c)) / Math.max(dt, 1 / 60)));
      if (squash.length && hit > 1.5) fx.creak(Math.min((hit - 1.5) / 4, 1));
      squash = now;
    }
    const zone = route.zoneAt(p.x)?.kind;
    const mass = sim.cargo.reduce((n, c) => n + (c.aboard && !c.lost ? c.felt : 0), 0);
    const hook = crane ? (crane.held ?? crane.hook).body.getLinearVelocity() : null;
    const breeze: Partial<Record<ThemeId, number>> = { storm: 0.5, peaks: 0.4, frost: 0.3, desert: 0.2 };
    const theme: ThemeId = playing ? biome : 'base';
    sound.update({
      vehicle: sim.vehicle,
      on: live && !boat?.sunk && !plane?.engineOut && !plane?.wrecked,
      throttle: truck.throttle,
      load: mass / Math.max(sim.tuning.cargo.rated, 1),
      speed: truck.forwardSpeed,
      wheels: down.length || boat || plane ? truck.forwardSpeed : truck.forwardSpeed * 1.25,
      ground: !live || boat || down.length === 0 ? 'none' : zone === 'mud' ? 'mud' : zone === 'ice' ? 'none' : (GROUND[route.delivery?.surface.name ?? ''] ?? 'tarmac'),
      skid: live && zone !== 'ice' ? Math.max(0, ...down.map((a) => Math.abs(a.slip))) : 0,
      wind: frozen() ? 0 : playing ? (breeze[biome] ?? 0.08) + (live ? Math.abs(plane?.airspeed ?? truck.forwardSpeed) / 62 : 0) : 0.06,
      water: !playing || frozen() ? 0 : boat ? (biome === 'storm' ? 1 : 0.6) : 0,
      crane: screen === 'load' && hook ? Math.hypot(hook.x, hook.y) : 0,
      pace,
    }, theme, live ? dangerOf(sim) : 0, frozen() ? 0.72 : Math.min((1 - pace) * 1.1, 0.75), dt);
  };

  const finish = (): void => {
    const { route } = sim;
    if (sim.result) {
      const best = save.deliveries[route.id];
      const record = !best || sim.result.total > best.pay;
      save.deliveries[route.id] = {
        pay: Math.max(best?.pay ?? 0, sim.result.total),
        stars: Math.max(best?.stars ?? 0, sim.result.stars),
      };
      const { load, result, sent } = sim;
      company.taught = true;
      const words = contract && !result.emergency && result.cargo > 0 ? reply(contract, result.stars, company.trips) : '';
      const outcome = settle(company, result.total, result.stars);
      const daily = contract?.day !== undefined && result.total > 0;
      if (daily && contract?.day) {
        company.daily = contract.day;
        company.dailies++;
      }
      const story = sim.odd?.story ?? [];
      const won = grant(company, {
        vehicle: sim.vehicle, total: result.total, stars: result.stars, kg: load.reduce((n, c) => n + c.def.mass, 0),
        kept: load.map((c) => ({ kind: c.kind, condition: c.condition, popped: c.look === 'popped', bonus: c.bonus })), sent,
        longestAir: sim.stats.longestAir, seconds: sim.stats.time, emergency: result.emergency === true, modifier: contract?.modifier ?? null, daily, hugs: story.filter((l) => l.includes('hugged')).length,
      });
      writeSave(save, platform.storage);
      ui.payslip(result, load.filter((c) => !c.bonus).length, sent, averageCondition(load), record, sim.job?.clause ?? null, contract?.modifier ?? null, words);
      const box = contract?.box && load.some((c) => c.kind === 'mystery') ? [`In the mystery box: ${BOXES[contract.box].name}.`] : [];
      ui.news([...box, ...story].slice(0, 2), won.map((a) => `${a.name} +${money(a.prize)}`), !spent());
      ui.growth(company, outcome);
      go('delivered');
      if (result.stars === 3 || won.length > 0) platform.happy();
      return sound.flourish(result.stars);
    }
    const previous = save.bestTimes[route.id];
    const record = previous === undefined || sim.stats.time < previous;
    if (record) {
      save.bestTimes[route.id] = sim.stats.time;
      writeSave(save, platform.storage);
    }
    ui.results(sim.stats, save.bestTimes[route.id] ?? sim.stats.time, record);
    go('finished');
  };

  const updateLoad = (): void => {
    const { crane, load } = sim;
    if (!crane) return;
    const kg = load.reduce((s, c) => s + c.def.mass, 0);
    const felt = load.reduce((s, c) => s + c.felt, 0);
    const floats = felt < kg && emptyMass(sim.tuning, sim.truck.spec) + felt < FLOATS && !sim.boat && !sim.plane;
    ui.scale(Math.round(felt), sim.payNow(), sim.frontShare, load.length > 0 && !crane.held, sim.tuning.cargo.rated, tariffFor(sim.vehicle), sim.truck.trailer !== null, kg, floats);
    const hook = crane.hookPose(1);
    const at = renderer.toScreen(hook.x, hook.y);
    const state = crane.held ? 'drop' : crane.candidate ? 'grab' : null;
    ui.tag(input.device === 'touch' || drops < 3 ? state : null, at.x, at.y);
    if (learning()) {
      const tip = yardLesson(sim, input.device);
      ui.marker(tip?.at ? renderer.toScreen(tip.at.x, tip.at.y) : null);
      return ui.hint(tip?.text ?? '');
    }
    ui.hint(traitOf(crane.held ?? crane.candidate, crane.held !== null) || (load.length === 0 && !crane.held ? sim.plane ? 'Load the hold. Keep the weight over the wing' : `Pick something up and put it on the ${craft()}` : ''));
  };

  /** What an odd item does, while it's on the hook or about to be. */
  const traitOf = (item: CargoItem | null, held: boolean): string => {
    if (!item?.def.trait) return '';
    const { box } = item.packing;
    if (box && held) return `${item.def.mass} kg. ${BOXES[box].clue}`;
    return `${item.def.name}. ${item.def.trait}`;
  };

  const updateMoods = (): void => {
    const live = screen === 'drive' && !sim.finished && sim.odd;
    const list = live ? [...sim.cargo, ...live.scrap] : [];
    ui.moods(
      list.filter((c) => c.mood && !c.lost && (c.mood.text !== 'Barely touching the road' || c === list.find((o) => o.mood?.text === c.mood?.text)))
        .sort((a, b) => Number(b.mood?.warn) - Number(a.mood?.warn)).slice(0, 5)
        .map((c) => {
          const p = c.body.getPosition();
          return { ...(c.mood as NonNullable<CargoItem['mood']>), ...renderer.toScreen(p.x, p.y + c.def.size[1] / 2 + 0.55) };
        }),
    );
    const limit = sim.job?.modifier === 'rush' ? sim.job.limit : undefined;
    ui.rush(limit === undefined || !sim.route.delivery ? null : limit - sim.stats.time);
  };

  const flyHint = (plane: Plane): string => {
    const again = RESTART_HOW[input.device];
    const { air, delivery } = sim.route;
    if (!air) return '';
    if (plane.wrecked) return `That was the plane. ${again}`;
    if (sim.flippedFor > 0.8) return `Wrong way up. ${again}`;
    if (delivery && sim.load.length === 0) return `Nothing left to deliver. ${again}`;
    const { x } = plane.chassis.body.getPosition();
    const down = plane.groundedCount > 0;
    const speed = plane.airspeed;
    if (!sim.flown) {
      if (!down) return '';
      if (plane.lever < 0.5) return FLY_HOW[input.device];
      if (speed > plane.stallSpeed * 1.08) return PULL_HOW[input.device];
      return x > air.runway.to - 60 ? PULL_HOW[input.device] : 'Let it build up speed';
    }
    if (sim.givingUp > 0) return 'Calling it an emergency landing';
    const over = x > air.strip.from && x < air.strip.to + 20;
    if (down) {
      if (Math.abs(plane.forwardSpeed) > 1) return plane.lever > 0.05 ? 'Shut the throttle' : delivery && x > delivery.bay.from - 90 && x < delivery.bay.to ? 'Stop in the bay' : STOP_HOW[input.device];
      if (!delivery || sim.inBay) return '';
      if (over) return x < delivery.bay.from ? 'Taxi to the bay' : 'Too far. Back up into the bay';
      return plane.engineOut ? '' : { keyboard: 'Hold {brake} to land here for part pay, or take off again', gamepad: 'Hold LT to land here for part pay, or take off again', touch: 'Hold the lever on Brake for part pay, or take off again' }[input.device];
    }
    if (plane.stall > 0.35) return 'Nose down, throttle up';
    if (plane.engineOut) return over ? 'Hold it off, then let it settle' : 'Engine out. Glide to somewhere flat';
    if (plane.ice > 0.3) return 'Ice. Get out of the cloud';
    if (x > air.strip.from - 260) {
      if (!over) return plane.lever > 0.6 ? 'Runway ahead. Ease the throttle back' : 'Runway ahead. Come down gently';
      return plane.altitude < 5 ? 'Shut the throttle and hold the nose just up' : 'Down a little';
    }
    if (speed < plane.stallSpeed * 1.12) return 'Too slow. More throttle';
    return '';
  };

  /** Points at whatever is coming, for as long as there is time to do something about it. */
  const updateFlight = (plane: Plane, dt: number): void => {
    const { skies } = sim;
    const slow = plane.groundedCount > 0 ? 0 : Math.max(plane.stall, plane.airspeed < plane.stallSpeed * 1.1 ? 0.6 : 0);
    ui.flight(Math.max(plane.altitude, 0), plane.lever, plane.hull, plane.ice, slow);
    beep -= dt;
    const live = screen === 'drive' && !sim.finished;
    const next = live ? skies?.traffic.find((t) => t.state === 'coming' && t.hit < 0 && skies.eta(t, plane) > 0) : undefined;
    if (!next || !skies) {
      ui.warn(null);
      if (live && slow > 0.5 && beep <= 0) {
        beep = 0.42;
        fx.reed();
      }
      return;
    }
    const eta = skies.eta(next, plane);
    const at = renderer.toScreen(next.x, next.y);
    ui.warn(next.kind, Math.min(at.x - 14, window.innerWidth - 16), Math.min(Math.max(at.y, 96), window.innerHeight - 120), eta);
    if (beep > 0) return;
    const near = 1 - Math.min(eta / WARNING[next.kind], 1);
    beep = 0.62 - near * 0.4;
    if (next.kind === 'birds') fx.honk();
    else fx.alarm(near);
    input.rumble(0.12 + near * 0.15, 50);
  };

  const driveHint = (): string => {
    if (sim.finished) return '';
    if (sim.hazards.fallen) return `The road won. ${RESTART_HOW[input.device]}`;
    if (sim.plane) return flyHint(sim.plane);
    const { boat, waters } = sim;
    if (boat?.sunk) return `Gone. ${RESTART_HOW[input.device]}`;
    if (boat && Math.cos(boat.chassis.body.getAngle()) < 0) return `Wrong way up. ${RESTART_HOW[input.device]}`;
    if (sim.flippedFor > 0.8) return `Wrong way up. ${RESTART_HOW[input.device]}`;
    const { delivery } = sim.route;
    if (!delivery) return '';
    if (sim.load.length === 0) return `Nothing left to deliver. ${RESTART_HOW[input.device]}`;
    const x = sim.truck.chassis.body.getPosition().x;
    if (sim.stats.time === 0) return (boat ? SAIL_HOW : GO_HOW)[input.device];
    const nose = x + sim.truck.spec.nose;
    if (waters && boat) {
      const { sea } = waters;
      if (waters.stranded) return sea.info.tide ? (sea.rising ? 'Aground. The tide will lift you' : 'Aground. Back off and wait for the tide') : 'Aground. Back off and take it on a crest';
      if (boat.swamped > 0.45) return 'Slow down and let the pump work';
      if (sea.info.whirls.some((w) => nose < w.x - w.radius && nose > w.x - w.radius - 16 && sea.awake(w) > 0.35)) return 'Wait for the whirlpool to rest';
      if (sea.info.tide && !sea.rising && sim.route.features.some((f) => nose < f.x && nose > f.x - 22) && Math.abs(boat.forwardSpeed) < 5) return 'Wait here for the tide';
    }
    if (sim.hazards.crossings.some((c) => c.state !== 'open' && !c.broken && nose < c.x - 3 && nose > c.x - 50)) return 'Stop before the barrier';
    if (sim.hazards.stuck) return 'Bogged down. Back up and take a run at it';
    if (x > delivery.bay.to) return `Too far. Back up ${boat ? 'to the berth' : 'into the bay'}`;
    if (x > delivery.bay.from - 45) return boat ? 'Stop at the berth' : 'Stop in the bay';
    return '';
  };

  const updateDrive = (dt: number): void => {
    // The crossing bell, while the lights flash and you're near enough to hear it.
    const at = sim.truck.chassis.body.getPosition().x;
    const ringing = screen === 'drive' && sim.hazards.crossings.some((c) => c.state !== 'open' && Math.abs(c.x - at) < 55);
    strokes = ringing ? strokes + dt * 2.6 : 0;
    if (ringing && Math.floor(strokes) !== Math.floor(strokes - dt * 2.6)) fx.bell(Math.floor(strokes) % 2 === 0);
    ui.hud(sim.progress, sim.truck.forwardSpeed);
    if (sim.boat) {
      ui.water(sim.boat.swamped);
      slap -= dt;
      const hit = Math.max((sim.boat.slam - 1.4) / 3.5, sim.boat.overside > 150 ? 0.5 : 0);
      if (hit > 0 && slap <= 0 && screen === 'drive') {
        slap = 0.7;
        fx.splash(Math.min(hit, 1));
        input.rumble(Math.min(hit, 1) * 0.6, 140);
      }
    }
    if (sim.plane) updateFlight(sim.plane, dt);
    if (sim.route.delivery) {
      const { load } = sim;
      const extra = load.filter((c) => c.bonus).length;
      ui.cargo(averageCondition(load), load.length - extra, sim.sent, sim.payNow(), extra);
    }
    updateMoods();
    const left = sim.job?.modifier === 'rush' && sim.job.limit !== undefined ? sim.job.limit - sim.stats.time : 99;
    if (!sim.plane && screen === 'drive' && !sim.finished && ((left < 10 && left > 0) || (sim.boat && sim.boat.swamped > 0.4))) {
      beep -= dt;
      if (beep <= 0) {
        beep = left < 4 ? 0.5 : 1;
        fx.pip();
      }
    }
    if (sim.finished && screen === 'drive') {
      resultsDelay += dt;
      if (resultsDelay > 0.9) return finish();
    }
    const tip = learning() && screen === 'drive' && !sim.finished ? roadLesson(sim, input.device) : null;
    ui.marker(tip?.at ? renderer.toScreen(tip.at.x, tip.at.y) : null);
    ui.hint(tip?.text || driveHint());
  };

  const updateRestart = (dt: number): void => {
    const held = ['load', 'drive', 'finished', 'delivered'].includes(screen) && input.restartHeld;
    restartHold = held ? restartHold + dt : 0;
    ui.restartHold(Math.min(restartHold / RESTART_HOLD, 1));
    if (restartHold < RESTART_HOLD) return;
    // Stay below zero until the key is let go, so one hold is one restart.
    restartHold = Number.NEGATIVE_INFINITY;
    restart();
  };

  let last = performance.now();
  let fps = 60;
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const dt = Math.max((now - last) / 1000, 0);
    last = now;
    input.poll();
    // A paused game is frozen. On the menu and the results screen the world keeps settling.
    slow = screen === 'drive' ? Math.max(slow - dt, 0) : 0;
    const wanted = playback ? playback.pace : slow > 0 ? 0.3 : 1;
    pace += (wanted - pace) * (1 - Math.exp(-Math.min(dt, 0.1) * (wanted < pace ? 16 : 7)));
    const alpha = stepper.advance(frozen() ? 0 : dt * timeScale * pace, playback ? stepReplay : step);
    if (playback) {
      ui.reel(playback.time / playback.length);
      if (playback.done && (linger -= dt) <= 0) endReplay();
    }
    if (touring && !fading && tourOver(sim)) {
      document.body.classList.add('cut');
      fading = window.setTimeout(() => {
        fading = 0;
        document.body.classList.remove('cut');
        if (touring) tour();
      }, 260);
    }
    hear(dt);
    if (screen === 'load') updateLoad();
    else if (screen === 'drive' || screen === 'finished' || screen === 'delivered') updateDrive(dt);
    updateRestart(dt);
    if (!fast || frames++ % 10 === 0) renderer.render(sim, alpha, frozen() ? 0 : Math.min(dt, 0.1) * timeScale * pace);
    if (quality === 'auto' && !document.hidden) {
      const level = auto.sample(dt);
      if (level) {
        renderer.setQuality(level);
        if (screen === 'settings' && settingsTab === 'picture' && !input.capture) showSettings(null);
      }
    }
    if (debug) {
      if (dt > 0) fps += (1 / dt - fps) * 0.05;
      const t = sim.truck;
      const p = t.chassis.body.getPosition();
      debug.update(
        [
          `${renderer.qualityName}   ${renderer.drawCalls}`,
          `${fps.toFixed(0)} fps   x ${p.x.toFixed(1)}  y ${p.y.toFixed(1)}`,
          `speed ${t.forwardSpeed.toFixed(1)} m/s   air ${sim.airTime.toFixed(2)} s`,
          `spring  ${t.axles.map((a) => a.compression.toFixed(2)).join('  ')}`,
          `slip    ${t.axles.map((a) => a.slip.toFixed(1)).join('  ')}`,
          sim.boat ? `water   ${sim.boat.bilge.toFixed(0)} kg   leak ${sim.boat.leak.toFixed(0)}` : '',
          sim.plane ? `air     ${sim.plane.airspeed.toFixed(1)} m/s   stall ${sim.plane.stall.toFixed(2)}   ice ${sim.plane.ice.toFixed(2)}   ${sim.plane.altitude.toFixed(1)} m` : '',
          `${sim.vehicle}   fold ${((t.fold * 180) / Math.PI).toFixed(0)}°`,
          `front weight ${(sim.frontShare * 100).toFixed(0)}%`,
        ].join('\n'),
      );
    }
  };

  applySettings();
  wearIt();
  run(yardFor(company.vehicle), null, company.vehicle);
  go('menu');
  renderer.settleShift();
  if (params.has('debug') || robot) {
    // Read by the automated playtest.
    Object.assign(window, {
      __game: {
        get sim() { return sim; },
        get screen() { return screen; },
        toScreen: (x: number, y: number) => renderer.toScreen(x, y),
        renderer,
        company,
        settings,
        sound,
        get pace() { return pace; },
        get clip() { return recorder.clip; },
        mark: (title: string, score: number) => recorder.mark(title, score, 0.8),
        jobs,
        /** Any job, with or without a twist, whatever is on the board. */
        play: (id: string, m?: ModifierId) => {
          const c = CONTRACTS.find((x) => x.id === id);
          if (c) begin(m ? twist(c, m, id) : c);
        },
        autopilot,
        BUILD,
      },
    });
  }
  requestAnimationFrame(frame);
}

function fail(message: string): HTMLElement {
  const box = document.createElement('p');
  box.className = 'hint on';
  box.setAttribute('role', 'alert');
  box.textContent = message;
  document.body.append(box);
  return box;
}

const splash = document.querySelector('#splash');
function begin(): void {
  try {
    start();
    // Two frames on, the scene has really been drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      splash?.classList.add('gone');
      platform.ready();
    }));
    window.setTimeout(() => splash?.remove(), 6000);
  } catch (error) {
    splash?.remove();
    console.error(error);
    fail('The game could not start. Check that WebGL is turned on in your browser.');
  }
}
// Give the title card a chance to appear before the heavy lifting.
window.setTimeout(begin, 40);
