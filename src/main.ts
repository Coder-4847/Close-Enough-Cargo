import './ui/style.css';
import { Thud } from './audio/Thud';
import { createTuning, STEP_DT } from './config/tuning';
import { InputManager, type Device } from './input/InputManager';
import { FixedStepper } from './physics/FixedStepper';
import { GameRenderer } from './render/GameRenderer';
import { AutoQuality, QUALITY_SETTINGS, type QualitySetting } from './render/quality';
import { loadSave, writeSave } from './save/save';
import { autopilot } from './sim/autopilot';
import type { CargoItem } from './sim/Cargo';
import { createMillLane, createProvingGround, type Route } from './sim/Route';
import { STYLE } from './sim/scoring';
import { Simulation, type Departure, type LandingEvent } from './sim/Simulation';
import { NO_INPUT } from './sim/Truck';
import { DebugPanel } from './ui/DebugPanel';
import { money, Ui, type Screen } from './ui/Ui';

declare const __COMMIT__: string;
const PHASE = 3;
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
  const millLane = createMillLane();
  const save = loadSave();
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
    sim = new Simulation(route, tuning, load);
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
    sim.onStyle = (id) => {
      const s = STYLE[id];
      if ((sim.styles[id] ?? 0) <= s.max) ui.toast(`${s.name} +${money(s.pay)}`);
    };
    stepper.reset();
    renderer.restart(sim);
    resultsDelay = 0;
    ui.hint('');
    ui.trip(route.delivery !== null, sim.phase === 'loading');
    if (route.delivery) ui.job(route.name, route.delivery.stars);
  };

  const go = (next: Screen): void => {
    screen = next;
    input.setMode(next === 'drive' || next === 'load' ? next : 'menu');
    renderer.menuShift = next === 'menu' ? (window.innerHeight <= 460 ? 0.13 : 0) : 0;
    renderer.hour = next === 'menu' ? 0.8 : null;
    if (next === 'menu') ui.records(save.bestTimes[provingGround.id], save.deliveries[millLane.id]);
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
  /** Same route, same load. In the yard it empties the truck. */
  const restart = (): void => {
    run(sim.route, departure);
    play();
  };

  const ui = new Ui(
    document.querySelector('#ui') as HTMLElement,
    {
      deliver: () => {
        run(millLane, null);
        play();
      },
      testDrive: () => {
        run(provingGround, null);
        play();
      },
      depart,
      reload: () => {
        run(sim.route, null);
        play();
      },
      resume: play,
      restart,
      quit: () => {
        run(millLane, null);
        go('menu');
      },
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
    },
    BUILD,
  );

  ui.touchRoots.forEach((root) => input.bindTouch(root));
  input.onDevice = (d) => ui.device(d);
  input.onMenu = (c) => {
    const playing = screen === 'drive' || screen === 'load';
    if (c === 'depart') depart();
    else if (c === 'pause' || c === 'back') {
      if (playing) go('paused');
      else if (screen === 'paused') play();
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
  window.addEventListener('resize', () => renderer.resize());
  renderer.onContextLost(() => fail('The graphics driver stopped. Reload the page to keep playing.'));

  const debug = params.has('debug')
    ? new DebugPanel(tuning, {
        changed: () => sim.applyTuning(),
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
      writeSave(save);
      const sent = sim.cargo.filter((c) => c.aboard).length;
      ui.payslip(sim.result, sim.load.length, sent, averageCondition(sim.load), record);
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
    ui.scale(kg, sim.payNow(), sim.frontShare, load.length > 0 && !crane.held);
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
    const held = screen !== 'menu' && screen !== 'paused' && input.restartHeld;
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
    else if (screen !== 'menu' && screen !== 'paused') updateDrive(dt);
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
  run(millLane, null);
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
