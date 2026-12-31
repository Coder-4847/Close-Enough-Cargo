import './ui/style.css';
import { Thud } from './audio/Thud';
import { buy, cleanName, DEFAULT_NAME, levelOf, newCompany, settle, upgradeCost } from './company/company';
import { CONTRACTS, offers, ROUTE_LEVEL, toJob, type Contract, type RouteId } from './company/contracts';
import { fit, MAX_LEVEL, stats, UPGRADE_IDS, type UpgradeId } from './company/upgrades';
import { createTuning, STEP_DT } from './config/tuning';
import { InputManager, type Device } from './input/InputManager';
import { FixedStepper } from './physics/FixedStepper';
import { GameRenderer } from './render/GameRenderer';
import { AutoQuality, QUALITY_SETTINGS, type QualitySetting } from './render/quality';
import { loadSave, writeSave } from './save/save';
import { autopilot } from './sim/autopilot';
import type { CargoItem } from './sim/Cargo';
import { createDeliveryRoutes, createProvingGround, type Route } from './sim/Route';
import { STYLE } from './sim/scoring';
import { Simulation, type Departure, type LandingEvent } from './sim/Simulation';
import { NO_INPUT } from './sim/Truck';
import { DebugPanel } from './ui/DebugPanel';
import { money, Ui, type Screen, type UiActions } from './ui/Ui';

declare const __COMMIT__: string;
const PHASE = 4;
const BUILD = `Phase ${PHASE} · ${__COMMIT__}`;
const RESTART_HOLD = 0.4;

const RESTART_HOW: Record<Device, string> = {
  keyboard: 'Hold R to restart',
  gamepad: 'Hold View to restart',
  touch: 'Tap pause to restart',
};
const GO_HOW: Record<Device, string> = {
  keyboard: 'Hold D to drive',
  gamepad: 'Hold RT to drive',
  touch: 'Hold Gas to drive',
};

function averageCondition(items: readonly CargoItem[]): number {
  const pay = items.reduce((s, c) => s + c.def.pay, 0);
  return pay ? items.reduce((s, c) => s + c.condition * c.def.pay, 0) / pay : 0;
}

function start(): void {
  const params = new URLSearchParams(location.search);
  const tuning = createTuning();
  const provingGround = createProvingGround();
  const roads = createDeliveryRoutes();
  const road = (id: RouteId): Route => roads.find((r) => r.id === id) ?? (roads[0] as Route);
  const save = loadSave();
  const { company } = save;
  /** The truck as it stands: base tuning plus upgrades. */
  const truckTuning = fit(tuning, company.upgrades, createTuning());
  const input = new InputManager();
  const thud = new Thud();
  thud.enabled = save.settings.sound;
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

  let sim: Simulation;
  let screen: Screen = 'menu';
  /** The current load, so a restart can put it straight back. */
  let departure: Departure | null = null;
  let contract: Contract | null = null;
  /** Where leaving a test drive, or the settings, goes back to. */
  let home: Screen = 'menu';
  let settingsFrom: Screen = 'menu';
  let line: UpgradeId = 'engine';
  let place: RouteId = 'mill-lane';
  let sure = false;
  /** Company level the base was last drawn at, so new buildings get an entrance. */
  let seenLevel = levelOf(company.stars);
  let resultsDelay = 0;
  let restartHold = 0;
  let timeScale = 1;
  let quietUntil = 0;
  /** The grab label goes away once the player has the hang of it. */
  let drops = 0;

  const land = (e: LandingEvent): void => {
    renderer.landing(e, sim);
    const power = Math.min(e.impact / 14, 1);
    if (power > 0.1) {
      thud.play(power);
      input.rumble(power, 120 + power * 200);
    }
  };

  const run = (route: Route, load: Departure | null): void => {
    departure = load;
    sim = new Simulation(route, truckTuning, load, route.delivery && contract ? toJob(contract, company.reputation) : null);
    sim.onLanding = land;
    sim.onDamage = (item, percent) => {
      if (percent > 2) renderer.hurt(item, percent);
      const now = performance.now();
      if (percent < 1 || now < quietUntil) return;
      quietUntil = now + 70;
      thud.play(Math.min(0.12 + percent / 50, 0.8));
    };
    sim.onLost = (item) => {
      renderer.spill(item);
      ui.toast(`Lost: ${item.def.name.toLowerCase()}`, true);
      thud.play(0.5);
    };
    sim.onSnap = () => {
      ui.toast('Strap snapped', true);
      thud.play(0.3);
    };
    sim.onStyle = (id) => {
      const s = STYLE[id];
      if ((sim.styles[id] ?? 0) <= s.max) ui.toast(`${s.name} +${money(s.pay)}`);
    };
    stepper.reset();
    renderer.restart(sim);
    resultsDelay = 0;
    ui.hint('');
    ui.trip(route.delivery !== null, sim.phase === 'loading');
    if (route.delivery) ui.job(contract?.title ?? route.name, sim.job?.stars ?? route.delivery.stars);
  };

  /** Screens that look at the base or the parked truck instead of playing. */
  const aim = (): void => {
    const ground = sim.route.heightAt(0);
    const { innerWidth: w, innerHeight: h } = window;
    if (screen === 'workshop') {
      // The truck fills the gap between the two panels.
      const gap = Math.max(w - Math.min(w * 0.58, 700), 240);
      renderer.focus = { x: 0.05, y: ground - 1.7, distance: renderer.distanceFor((6.4 * w) / gap, 5) };
    } else if (['base', 'board', 'map', 'settings', 'name'].includes(screen) && !(screen === 'settings' && settingsFrom === 'menu')) {
      const wide = seenLevel >= 5;
      const distance = renderer.distanceFor(wide ? 36 : 25.5, 13.5);
      const tall = distance * 2 * Math.tan(Math.PI / 12);
      const dock = (h <= 460 ? 80 : 104) / h;
      renderer.focus = { x: wide ? -1.4 : -6.9, y: ground + tall * (0.44 - dock) - 2.75, distance };
    } else renderer.focus = null;
  };

  const jobs = (): readonly Contract[] => offers(levelOf(company.stars), company.trips);
  const cheapest = (): number | null => {
    const costs = UPGRADE_IDS.map((id) => upgradeCost(company, id)).filter((c) => c !== null);
    return costs.length ? Math.min(...costs) : null;
  };
  const showWorkshop = (focus: 'line' | 'buy' | null): void => {
    const level = company.upgrades[line];
    const next = level < MAX_LEVEL ? stats(line, fit(tuning, { ...company.upgrades, [line]: level + 1 }, createTuning())) : null;
    ui.workshop(company, line, stats(line, truckTuning), next, focus);
  };
  const showMap = (focus: boolean): void => ui.map(company, place, road(place), save.deliveries[place], jobs(), focus);

  const go = (next: Screen): void => {
    const before = screen;
    screen = next;
    input.setMode(next === 'drive' || next === 'load' ? next : 'menu');
    const title = next === 'menu' || (next === 'settings' && settingsFrom === 'menu');
    const { innerWidth: w, innerHeight: h } = window;
    // Slide the view so the truck stands beside the card instead of behind it.
    renderer.menuShift = title && h <= 460 ? 0.13 : next === 'delivered' && w >= 1000 ? (w * 0.94 - 720) / w / 2 - 0.5 : 0;
    // Time passes at the base too: a different light after every job.
    const playing = ['load', 'drive', 'paused', 'finished', 'delivered'].includes(next);
    renderer.hour = title ? 0.8 : playing ? null : ([0.35, 0.85, 1.25][company.trips % 3] ?? 0.5);
    if (next === 'menu') ui.records(save.bestTimes[provingGround.id], company);
    if (next === 'base') ui.base(company, jobs().length, cheapest(), before !== 'menu');
    if (next === 'board') ui.board(jobs(), roads);
    if (next === 'workshop') showWorkshop(null);
    if (next === 'map') showMap(false);
    if (next === 'name') ui.naming(company.name);
    if (next === 'settings') ui.erase((sure = false));
    aim();
    ui.show(next);
  };
  const play = (): void => go(sim.phase === 'loading' ? 'load' : 'drive');

  const depart = (): void => {
    if (screen !== 'load') return;
    if (sim.crane?.held) return ui.toast('Let go of that first');
    const load = sim.depart();
    if (!load) return ui.toast('The truck is empty');
    departure = load;
    ui.trip(true, false);
    ui.hint('');
    go('drive');
  };
  const dressUp = (): void => {
    fit(tuning, company.upgrades, truckTuning);
    renderer.dressUp({ name: company.name, level: levelOf(company.stars) }, company.upgrades);
  };

  /** Runs `work` behind a title card when it means building a different road. */
  const travel = (to: Route, note: string, work: () => void): void => {
    if (to === sim.route) work();
    else ui.veil(to.name, note, work);
  };

  /** Back to the yard, empty and tidy, on whichever delivery road is already built. */
  const park = (next: Screen): void => {
    const yard = sim.route.delivery ? sim.route : road('mill-lane');
    travel(yard, 'Back to base', () => {
      contract = null;
      dressUp();
      run(yard, null);
      go(next);
      const level = levelOf(company.stars);
      if (next !== 'base' || level <= seenLevel) return;
      seenLevel = level;
      aim();
      ui.toast(`Level ${level}`);
      thud.play(0.7);
      const ground = yard.heightAt(0);
      // Dust where the new part of the base went up.
      const spot = [0, 0, -9.7, -2.1, -2.1, 10.5, -12][level] ?? -8;
      renderer.celebrate([-2.6, -1.2, 0, 1.2, 2.6].map((dx) => ({ x: spot + dx, y: ground + (level === 6 ? 6 : level === 4 ? 4 : 0.2), z: -4 })), 0.9);
    });
  };

  /** Same route, same load. In the yard it empties the truck. */
  const restart = (): void => {
    run(sim.route, departure);
    play();
  };

  const actions: UiActions & { pause(): void } = {
    work: () => (company.named ? park('base') : go('name')),
    openBoard: () => go('board'),
    openWorkshop: () => go('workshop'),
    openMap: () => go('map'),
    openName: () => go('name'),
    openSettings: () => {
      settingsFrom = screen === 'base' ? 'base' : 'menu';
      go('settings');
    },
    back: () => {
      if (screen === 'settings') go(settingsFrom);
      else if (screen === 'name') go(company.named ? 'base' : 'menu');
      else if (screen === 'base') go('menu');
      else if (screen === 'delivered') park('base');
      else if (screen === 'board' || screen === 'workshop' || screen === 'map') go('base');
    },
    take: (id) => {
      const job = CONTRACTS.find((c) => c.id === id);
      if (!job || screen !== 'board') return;
      const route = road(job.route);
      travel(route, job.title, () => {
        contract = job;
        run(route, null);
        play();
      });
    },
    chooseLine: (id) => {
      line = UPGRADE_IDS.find((u) => u === id) ?? line;
      showWorkshop('buy');
    },
    chooseRoad: (id) => {
      if (id in ROUTE_LEVEL) place = id as RouteId;
      showMap(true);
    },
    buy: () => {
      if (!buy(company, line)) return;
      writeSave(save);
      dressUp();
      run(sim.route, null);
      // The truck hops as the new part goes on.
      sim.truck.chassis.body.setLinearVelocity({ x: 0, y: 1.9 });
      const x = sim.truck.chassis.body.getPosition().x;
      const y = sim.route.heightAt(x);
      renderer.celebrate([{ x: x - 1.6, y, z: 1.2 }, { x: x + 1.6, y, z: 1.2 }], 0.35);
      thud.play(0.6);
      input.rumble(0.6, 160);
      showWorkshop('buy');
    },
    saveName: (text) => {
      company.name = cleanName(text);
      company.named = true;
      writeSave(save);
      dressUp();
      thud.play(0.35);
      go('base');
    },
    eraseCompany: () => {
      if (!sure) return ui.erase((sure = true));
      Object.assign(company, newCompany(), { name: DEFAULT_NAME });
      save.deliveries = {};
      writeSave(save);
      seenLevel = 1;
      dressUp();
      run(road('mill-lane'), null);
      go('menu');
    },
    testDrive: () => {
      home = screen === 'workshop' ? 'workshop' : 'menu';
      travel(provingGround, home === 'workshop' ? 'Proving the new parts' : 'No cargo, no customers', () => {
        run(provingGround, null);
        play();
      });
    },
    depart,
    reload: () => {
      run(sim.route, null);
      play();
    },
    resume: play,
    restart,
    quit: () => park(sim.route.delivery ? 'base' : home),
    pause: () => {
      if (screen === 'drive' || screen === 'load') go('paused');
    },
    toggleSound: () => {
      save.settings.sound = thud.enabled = !thud.enabled;
      ui.sound(thud.enabled);
      writeSave(save);
      thud.play(0.4);
    },
    nextQuality: () => {
      const at = QUALITY_SETTINGS.indexOf(quality);
      quality = QUALITY_SETTINGS[(at + 1) % QUALITY_SETTINGS.length] ?? 'auto';
      auto = new AutoQuality(guess);
      renderer.setQuality(quality === 'auto' ? guess : quality);
      ui.quality(quality, renderer.qualityName);
      save.settings.quality = quality;
      writeSave(save);
    },
  };
  const ui: Ui = new Ui(document.querySelector('#ui') as HTMLElement, actions, BUILD);

  ui.touchRoots.forEach((root) => input.bindTouch(root));
  input.onDevice = (d) => ui.device(d);
  input.onMenu = (c) => {
    const playing = screen === 'drive' || screen === 'load';
    if (c === 'depart') depart();
    else if (c === 'pause' || c === 'back') {
      if (playing) go('paused');
      else if (screen === 'paused') play();
      else actions.back();
    } else if (!playing) ui.menu(c);
  };
  for (const type of ['pointerup', 'keydown']) window.addEventListener(type, () => thud.unlock());

  const autoPause = (): void => {
    if (screen === 'drive' || screen === 'load') go('paused');
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) autoPause();
  });
  const portrait = window.matchMedia('(orientation: portrait) and (pointer: coarse)');
  portrait.addEventListener('change', () => {
    if (portrait.matches) autoPause();
  });
  window.addEventListener('resize', () => {
    renderer.resize();
    aim();
  });
  renderer.onContextLost(() => fail('The graphics driver stopped. Reload the page to keep playing.'));

  const debug = params.has('debug')
    ? new DebugPanel(tuning, {
        changed: () => {
          fit(tuning, company.upgrades, truckTuning);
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
        thud.play(0.16);
        input.rumble(0.25, 60);
      }
    } else {
      sim.step(screen !== 'drive' ? NO_INPUT : robot ? autopilot(sim) : input.drive());
    }
    renderer.step(sim);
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
      const outcome = settle(company, sim.result.total, sim.result.stars);
      writeSave(save);
      const sent = sim.cargo.filter((c) => c.aboard).length;
      ui.payslip(sim.result, sim.load.length, sent, averageCondition(sim.load), record, sim.job?.clause ?? null);
      ui.growth(company, outcome);
      return go('delivered');
    }
    const previous = save.bestTimes[route.id];
    const record = previous === undefined || sim.stats.time < previous;
    if (record) {
      save.bestTimes[route.id] = sim.stats.time;
      writeSave(save);
    }
    ui.results(sim.stats, save.bestTimes[route.id] ?? sim.stats.time, record);
    go('finished');
  };

  const updateLoad = (): void => {
    const { crane, load } = sim;
    if (!crane) return;
    const kg = load.reduce((s, c) => s + c.def.mass, 0);
    ui.scale(kg, sim.payNow(), sim.frontShare, load.length > 0 && !crane.held, truckTuning.cargo.rated);
    const hook = crane.hookPose(1);
    const at = renderer.toScreen(hook.x, hook.y);
    const state = crane.held ? 'drop' : crane.candidate ? 'grab' : null;
    ui.tag(input.device === 'touch' || drops < 3 ? state : null, at.x, at.y);
    ui.hint(load.length === 0 && !crane.held ? 'Pick something up and put it on the truck' : '');
  };

  const driveHint = (): string => {
    if (sim.finished) return '';
    if (sim.flippedFor > 0.8) return `Wrong way up. ${RESTART_HOW[input.device]}`;
    const { delivery } = sim.route;
    if (!delivery) return '';
    if (sim.load.length === 0) return `Nothing left to deliver. ${RESTART_HOW[input.device]}`;
    const x = sim.truck.chassis.body.getPosition().x;
    if (sim.stats.time === 0) return GO_HOW[input.device];
    if (x > delivery.bay.to) return 'Too far. Back up into the bay';
    if (x > delivery.bay.from - 45) return 'Stop in the bay';
    return '';
  };

  const updateDrive = (dt: number): void => {
    ui.hud(sim.progress, sim.truck.forwardSpeed);
    if (sim.route.delivery) {
      const { load } = sim;
      ui.cargo(averageCondition(load), load.length, sim.cargo.filter((c) => c.aboard).length, sim.payNow());
    }
    if (sim.finished && screen === 'drive') {
      resultsDelay += dt;
      if (resultsDelay > 0.9) return finish();
    }
    ui.hint(driveHint());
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
    const alpha = stepper.advance(screen === 'paused' ? 0 : dt * timeScale, step);
    if (screen === 'load') updateLoad();
    else if (screen === 'drive' || screen === 'finished' || screen === 'delivered') updateDrive(dt);
    updateRestart(dt);
    if (!fast || frames++ % 10 === 0) renderer.render(sim, alpha, screen === 'paused' ? 0 : Math.min(dt, 0.1) * timeScale);
    if (quality === 'auto' && !document.hidden) {
      const level = auto.sample(dt);
      if (level) {
        renderer.setQuality(level);
        ui.quality(quality, level);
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
          `spring  rear ${t.rear.compression.toFixed(3)}  front ${t.front.compression.toFixed(3)}`,
          `slip    rear ${t.rear.slip.toFixed(1)}  front ${t.front.slip.toFixed(1)}`,
          `front weight ${(sim.frontShare * 100).toFixed(0)}%`,
        ].join('\n'),
      );
    }
  };

  ui.device(input.device);
  ui.sound(thud.enabled);
  ui.quality(quality, renderer.qualityName);
  renderer.dressUp({ name: company.name, level: seenLevel }, company.upgrades);
  run(road('mill-lane'), null);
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
        BUILD,
      },
    });
  }
  requestAnimationFrame(frame);
}

function fail(message: string): void {
  const box = document.createElement('p');
  box.className = 'hint on';
  box.setAttribute('role', 'alert');
  box.textContent = message;
  document.body.append(box);
}

const splash = document.querySelector('#splash');
function begin(): void {
  try {
    start();
    // Two frames on, the scene has really been drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => splash?.classList.add('gone')));
    window.setTimeout(() => splash?.remove(), 6000);
  } catch (error) {
    splash?.remove();
    console.error(error);
    fail('The game could not start. Check that WebGL is turned on in your browser.');
  }
}
// Give the title card a chance to appear before the heavy lifting.
window.setTimeout(begin, 40);
