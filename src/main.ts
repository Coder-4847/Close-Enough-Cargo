import './ui/style.css';
import { Thud } from './audio/Thud';
import { createTuning, STEP_DT } from './config/tuning';
import { InputManager } from './input/InputManager';
import { FixedStepper } from './physics/FixedStepper';
import { GameRenderer } from './render/GameRenderer';
import { loadSave, writeSave } from './save/save';
import { autopilot } from './sim/autopilot';
import { createProvingGround } from './sim/Route';
import { Simulation, type LandingEvent } from './sim/Simulation';
import { NO_INPUT } from './sim/Truck';
import { DebugPanel } from './ui/DebugPanel';
import { Ui, type Screen } from './ui/Ui';

declare const __COMMIT__: string;
const PHASE = 1;
const BUILD = `Phase ${PHASE} · ${__COMMIT__}`;
const RESTART_HOLD = 0.4;

function start(): void {
  const params = new URLSearchParams(location.search);
  const tuning = createTuning();
  const route = createProvingGround();
  const save = loadSave();
  const input = new InputManager();
  const thud = new Thud();
  thud.enabled = save.settings.sound;
  const renderer = new GameRenderer(document.querySelector('canvas') as HTMLCanvasElement, route, tuning);
  const stepper = new FixedStepper(STEP_DT);

  let sim: Simulation;
  let screen: Screen = 'menu';
  let resultsDelay = 0;
  let restartHold = 0;
  let timeScale = 1;

  const land = (e: LandingEvent): void => {
    renderer.landing(e, sim);
    const power = Math.min(e.impact / 14, 1);
    if (power > 0.1) {
      thud.play(power);
      input.rumble(power, 120 + power * 200);
    }
  };

  const newRun = (): void => {
    sim = new Simulation(route, tuning);
    sim.onLanding = land;
    stepper.reset();
    renderer.restart(sim);
    resultsDelay = 0;
    ui.hint('');
  };

  const go = (next: Screen): void => {
    screen = next;
    input.driving = next === 'drive';
    if (next !== 'drive') input.release();
    renderer.menuShift = next === 'menu' ? (window.innerHeight <= 460 ? 0.36 : 0.16) : 0;
    if (next === 'menu') ui.best(save.bestTimes[route.id]);
    ui.show(next);
  };

  const ui = new Ui(
    document.querySelector('#ui') as HTMLElement,
    {
      start: () => {
        newRun();
        go('drive');
      },
      resume: () => go('drive'),
      restart: () => {
        newRun();
        go('drive');
      },
      quit: () => {
        newRun();
        go('menu');
      },
      pause: () => {
        if (screen === 'drive') go('paused');
      },
      toggleSound: () => {
        save.settings.sound = thud.enabled = !thud.enabled;
        ui.sound(thud.enabled);
        writeSave(save);
        thud.play(0.4);
      },
    },
    BUILD,
  );

  input.bindTouch(ui.touchRoot);
  input.onDevice = (d) => ui.device(d);
  input.onMenu = (c) => {
    if (c === 'pause' || c === 'back') {
      if (screen === 'drive') go('paused');
      else if (screen === 'paused') go('drive');
      return;
    }
    if (screen !== 'drive') ui.menu(c);
  };
  for (const type of ['pointerup', 'keydown']) window.addEventListener(type, () => thud.unlock());

  const autoPause = (): void => {
    if (screen === 'drive') go('paused');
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
    const drive = screen !== 'drive' ? NO_INPUT : robot ? autopilot(sim) : input.drive();
    sim.step(drive);
    renderer.step(sim);
  };

  const finish = (): void => {
    const previous = save.bestTimes[route.id];
    const record = previous === undefined || sim.stats.time < previous;
    if (record) {
      save.bestTimes[route.id] = sim.stats.time;
      writeSave(save);
    }
    ui.results(sim.stats, save.bestTimes[route.id] ?? sim.stats.time, record);
    go('finished');
  };

  const updateDrive = (dt: number): void => {
    ui.hud(sim.progress, sim.truck.forwardSpeed);
    if (sim.finished && screen === 'drive') {
      resultsDelay += dt;
      if (resultsDelay > 0.9) return finish();
    }
    const stuck = sim.flippedFor > 0.8 && !sim.finished;
    const how = { keyboard: 'Hold R to restart', gamepad: 'Hold View to restart', touch: 'Tap pause to restart' };
    ui.hint(stuck ? `Wrong way up. ${how[input.device]}` : '');

    const held = (screen === 'drive' || screen === 'finished') && input.restartHeld;
    restartHold = held ? restartHold + dt : 0;
    ui.restartHold(Math.min(restartHold / RESTART_HOLD, 1));
    if (restartHold >= RESTART_HOLD) {
      // Stay below zero until the key is let go, so one hold is one restart.
      restartHold = Number.NEGATIVE_INFINITY;
      newRun();
      go('drive');
    }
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
    if (screen !== 'menu') updateDrive(dt);
    renderer.render(sim, alpha, screen === 'paused' ? 0 : Math.min(dt, 0.1) * timeScale);
    if (debug) {
      if (dt > 0) fps += (1 / dt - fps) * 0.05;
      const t = sim.truck;
      const p = t.chassis.body.getPosition();
      debug.update(
        [
          `${fps.toFixed(0)} fps   x ${p.x.toFixed(1)}  y ${p.y.toFixed(1)}`,
          `speed ${t.forwardSpeed.toFixed(1)} m/s   air ${sim.airTime.toFixed(2)} s`,
          `spring  rear ${t.rear.compression.toFixed(3)}  front ${t.front.compression.toFixed(3)}`,
          `slip    rear ${t.rear.slip.toFixed(1)}  front ${t.front.slip.toFixed(1)}`,
        ].join('\n'),
      );
    }
  };

  ui.device(input.device);
  ui.sound(thud.enabled);
  newRun();
  go('menu');
  renderer.settleShift();
  if (params.has('debug') || robot) {
    // Read by the automated playtest.
    Object.assign(window, { __game: { get sim() { return sim; }, get screen() { return screen; }, BUILD } });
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

try {
  start();
} catch (error) {
  console.error(error);
  fail('The game could not start. Check that WebGL is turned on in your browser.');
}
