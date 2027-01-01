// Plays the built game in a real browser: node scripts/playtest.mjs [url] [outDir] [scenario,...]
// Scenarios: keyboard, route, phone, controller, debug, delivery, company, phoneload, padload, graphics, flatbed, offroad, lorry, phonelorry, coaster, barge, phoneboat, padboat, prop, heavy, phoneplane, padplane, strange, daily, solokeys, solopad, solotouch, options. Run them as separate processes to save time.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:4173/';
const out = process.argv[3] ?? 'shots';
const only = process.argv[4]?.split(',');
const wants = (name) => !only || only.includes(name);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${detail}`);
  if (!ok) problems.push(name);
};
const open = async (query, options) => {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  page.on('console', (m) => m.type() === 'error' && check('no console errors', false, m.text()));
  await page.goto(url + query);
  await page.waitForFunction(() => window.__game);
  return page;
};
const state = (page) =>
  page.evaluate(() => {
    const { sim, screen } = window.__game;
    const b = sim.truck.chassis.body;
    return { screen, x: b.getPosition().x, v: sim.truck.forwardSpeed, angle: b.getAngle(), air: sim.airTime, time: sim.stats.time, done: sim.finished };
  });
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` });
/** Waits out the title card shown while another road is built. */
const arrive = (page, screen) =>
  page.waitForFunction((s) => window.__game.screen === s && getComputedStyle(document.querySelector('.veil')).visibility === 'hidden', screen, { timeout: 30000 }).catch(() => check(`reaches ${screen}`, false));
const desktop = { viewport: { width: 1280, height: 720 } };

// Keyboard: menu, drive, tilt, pause, hold R.
if (wants('keyboard')) {
  const page = await open('?debug&quality=low&fast', desktop);
  await page.addStyleTag({ content: '.debug{display:none}' });
  await page.waitForTimeout(600);
  await shot(page, '01-menu');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await arrive(page, 'drive');
  check('Arrow and Enter start the test drive', (await state(page)).screen === 'drive');
  await page.keyboard.down('d');
  await page.waitForFunction(() => window.__game.sim.truck.forwardSpeed > 3, null, { timeout: 15000 }).catch(() => {});
  await shot(page, '02-accelerate');
  const moving = await state(page);
  check('D accelerates', moving.v > 3, `${moving.v.toFixed(1)} m/s`);
  await page.keyboard.up('d');
  await page.keyboard.down('a');
  await page.waitForTimeout(350);
  await shot(page, '03-brake');
  await page.keyboard.up('a');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await shot(page, '04-pause');
  const p1 = await state(page);
  await page.waitForTimeout(400);
  const p2 = await state(page);
  check('Esc freezes the game', p1.screen === 'paused' && p1.x === p2.x);
  await page.keyboard.press('Escape');
  await page.keyboard.down('r');
  await page.waitForTimeout(200);
  await shot(page, '05-restart-hold');
  await page.waitForTimeout(700);
  await page.keyboard.up('r');
  const r = await state(page);
  check('Hold R restarts', r.screen === 'drive' && Math.abs(r.x) < 0.3 && r.time === 0, `x ${r.x.toFixed(2)}`);
  await page.context().close();
}

// Full route with screenshots along the way, then the results screen.
if (wants('route')) {
  const page = await open('?autopilot&quality=low&fast', desktop);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await arrive(page, 'drive');
  const marks = [[70, 'rollers'], [135, 'hill'], [243, 'dip'], [305, 'washboard'], [385, 'climb'], [522, 'jump-air'], [640, 'big-rollers']];
  const start = Date.now();
  let s = await state(page);
  while (s.screen !== 'finished' && Date.now() - start < 240000) {
    if (marks.length && s.x > marks[0][0]) await shot(page, `1${7 - marks.length}-${marks.shift()[1]}`);
    await page.waitForTimeout(40);
    s = await state(page);
  }
  await page.waitForTimeout(500);
  await shot(page, '20-results');
  check('no dead pause button on results', !(await page.isVisible('.pause')));
  check('route finishes in the browser', s.screen === 'finished', `${s.time.toFixed(1)} s`);
  await page.reload();
  await page.waitForFunction(() => window.__game);
  check('best time survives a refresh', (await page.textContent('[data-id=best]')).includes('Best time'));
  await page.context().close();
}

// Phone, landscape: real touch events.
if (wants('phone')) {
  const phone = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
  const page = await open('?debug&quality=low&fast', phone);
  await page.addStyleTag({ content: '.debug{display:none}' });
  await page.waitForTimeout(400);
  await shot(page, '30-phone-menu');
  await page.tap('.screen.on [data-do=testDrive]');
  await arrive(page, 'drive');
  await page.waitForTimeout(400);
  const cdp = await page.context().newCDPSession(page);
  const gas = await page.locator('[data-action=gas]').boundingBox();
  const at = { x: gas.x + gas.width / 2, y: gas.y + gas.height / 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await page.waitForTimeout(1500);
  await shot(page, '31-phone-drive');
  const v = (await state(page)).v;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check('gas pedal drives', v > 3, `${v.toFixed(1)} m/s`);
  const small = await page.$$eval('.pad,.icon,.depart', (els) => els.filter((e) => e.offsetParent && (e.offsetWidth < 48 || e.offsetHeight < 48)).length);
  check('touch targets are at least 48 px', small === 0);
  await page.tap('.pause');
  await page.waitForTimeout(300);
  await shot(page, '32-phone-pause');
  check('pause button works', (await state(page)).screen === 'paused');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await shot(page, '33-phone-portrait');
  await page.context().close();
}

// Controller, simulated through the Gamepad API.
if (wants('controller')) {
  const page = await open('?debug&quality=low&fast', desktop);
  await page.addStyleTag({ content: '.debug{display:none}' });
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    window.__pad = (i, value) => Object.assign(buttons[i], { pressed: value > 0.1, value });
    navigator.getGamepads = () => [pad];
  });
  const press = async (i) => {
    await page.evaluate((b) => window.__pad(b, 1), i);
    await page.waitForTimeout(200);
    await page.evaluate((b) => window.__pad(b, 0), i);
    await page.waitForTimeout(200);
  };
  await press(13);
  await press(0);
  await arrive(page, 'drive');
  check('D-pad and A start the test drive', (await state(page)).screen === 'drive');
  await page.evaluate(() => window.__pad(7, 1));
  await page.waitForTimeout(1200);
  check('RT accelerates', (await state(page)).v > 3);
  await page.evaluate(() => window.__pad(7, 0));
  await press(9);
  check('Menu pauses', (await state(page)).screen === 'paused');
  await shot(page, '40-controller-pause');
  await press(13);
  await press(0);
  const s = await state(page);
  check('D-pad and A pick Restart', s.screen === 'drive' && Math.abs(s.x) < 0.5, `x ${s.x.toFixed(2)}`);
  await page.context().close();
}

// Debug panel.
if (wants('debug')) {
  const page = await open('?debug&quality=low&fast', desktop);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await arrive(page, 'drive');
  await page.click('.debug summary >> nth=3');
  await page.locator('.debug label:has-text("stiffness") input').first().fill('15000');
  await page.waitForTimeout(1000);
  await page.click('text=Colliders');
  await page.waitForTimeout(200);
  const sag = await page.evaluate(() => window.__game.sim.truck.rear.compression);
  check('debug slider changes the suspension live', sag > 0.3, `sag ${sag.toFixed(2)} m`);
  await shot(page, '50-debug');
  await page.context().close();
}

// Shared by the loading scenarios.
const yard = (page) =>
  page.evaluate(() => {
    const { sim, screen, toScreen } = window.__game;
    const at = (x, y) => toScreen(x, y);
    const c = sim.crane;
    return {
      screen,
      held: c?.held?.kind ?? null,
      candidate: c?.candidate?.kind ?? null,
      hook: c ? c.hookPose(1) : null,
      swing: c ? Math.abs((c.held ?? c.hook).body?.getLinearVelocity().x ?? 0) : 0,
      // How far the hook still has to go to where it was told to be.
      lag: c ? { x: c.target.x - c.trolley.body.getPosition().x, y: c.held ? 0 : c.target.y - c.hookPose(1).y } : null,
      landing: c?.landing,
      load: sim.load.map((i) => `${i.kind} ${i.condition.toFixed(0)}`),
      items: sim.cargo.map((i) => {
        const p = i.body.getPosition();
        return { kind: i.kind, x: p.x, y: p.y, h: i.def.size[1], reach: i.reach, top: at(p.x, p.y + i.def.size[1] / 2) };
      }),
      result: sim.result,
    };
  });
const until = async (page, test, ms = 45000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const s = await yard(page);
    if (test(s)) return s;
    await page.waitForTimeout(60);
  }
  await shot(page, 'stuck');
  const s = await yard(page);
  throw new Error(`Timed out waiting for the crane: ${test} ${JSON.stringify({ ...s, items: undefined })}`);
};
const hideDebug = (page) => page.addStyleTag({ content: '.debug{display:none}' });
/** Drive the loaded truck with real keys, gently, and stop in the bay. */
const driveKeys = async (page, down, up, shots, top = 11.5) => {
  let gas = false;
  let brake = false;
  const set = async (g, b) => {
    if (g !== gas) await (g ? down : up)('gas');
    if (b !== brake) await (b ? down : up)('brake');
    gas = g;
    brake = b;
  };
  const end = Date.now() + 200000;
  while (Date.now() < end) {
    const s = await page.evaluate(() => {
      const { sim, screen } = window.__game;
      const { bay } = sim.route.delivery;
      const { reach, axles } = sim.truck;
      const x = sim.truck.chassis.body.getPosition().x;
      return { screen, x, slow: sim.boat ? 0.55 : axles.length > 2 ? 2 : 3, v: sim.truck.forwardSpeed, left: (bay.from + bay.to) / 2 - (reach.back + reach.front) / 2 - x, flipped: sim.flippedFor };
    });
    if (s.screen === 'delivered') break;
    if (s.flipped > 2) throw new Error('Flipped');
    const want = s.left < 0 ? 0 : Math.min(top, Math.sqrt(s.slow * s.left));
    // Overshot: hold the brake to back up.
    if (s.left < -1 && Math.abs(s.v) < 3) await set(false, s.v > -1.2);
    else await set(s.v < want - 0.7 && s.left > 1, s.v > want + 1 || (s.left < 2 && s.v > 0.3));
    if (shots.length && s.x > shots[0][0]) await shot(page, shots.shift()[1]);
    await page.waitForTimeout(25);
  }
  await set(false, false);
};
const keys = (page) => {
  const key = { gas: 'd', brake: 'a' };
  return [(k) => page.keyboard.down(key[k]), (k) => page.keyboard.up(key[k])];
};
/** Picks items up and sets them down with a real mouse: (yard index, x on the truck, screenshot name). */
const settled = (page) =>
  page.waitForFunction(() => {
    const { x } = window.__game.toScreen(0, 0);
    const same = Math.abs(x - (window.__was ?? 1e9)) < 0.2;
    window.__was = x;
    window.__still = same ? (window.__still ?? 0) + 1 : 0;
    return window.__still > 9;
  }, null, { timeout: 40000, polling: 300 });
const mouseCrane = (page) => {
  const point = async (x, y, steps) => {
    const p = await page.evaluate(([a, b]) => window.__game.toScreen(a, b), [x, y]);
    await page.mouse.move(p.x, p.y, { steps });
  };
  const click = async () => {
    await page.mouse.down();
    await page.mouse.up();
  };
  return async (index, x, name) => {
    const item = (await yard(page)).items[index];
    const top = item.y + item.h / 2;
    await point(item.x, top + 1.6, 4);
    // In a wide yard the view follows the pointer, so aim again once it has caught up.
    await settled(page);
    await point(item.x, top + 1.6, 4);
    // On a slow machine the view may still be drifting, so keep aiming until the hook is really there.
    for (let i = 0; i < 40; i++) {
      const q = await yard(page);
      if (Math.abs(q.hook.x - item.x) < 0.12 && q.swing < 0.3) break;
      await point(item.x, top + 1.6, 1);
      await page.waitForTimeout(250);
    }
    await until(page, (q) => Math.abs(q.hook.x - item.x) < 0.12 && q.swing < 0.3);
    await point(item.x, top, 3);
    await until(page, (q) => q.candidate === item.kind && q.hook.y < top + 0.35);
    if (name) await shot(page, `${name}-reach`);
    await click();
    await until(page, (q) => q.held === item.kind);
    // From here the pointer moves the item relative to where it was grabbed.
    // Over a plane's tail, not through it.
    const high = await page.evaluate(() => (window.__game.sim.plane ? window.__game.sim.crane.rail.y - 1.6 : 0));
    const y = Math.max(top + 3, high);
    await point(item.x, y, 4);
    await until(page, (q) => q.items[index].y > item.y + Math.min(2.4, y - top - 0.6));
    await point(x, y, 10);
    await until(page, (q) => Math.abs(q.items[index].x - x) < 0.1 && q.swing < 0.15);
    if (name) await shot(page, `${name}-hang`);
    const s = await yard(page);
    await point(x, y - (s.items[index].y - s.landing.y + 0.05), 6);
    const low = (q) => q.items[index].y - (q.landing?.y ?? q.items[index].y) < 0.12;
    // The view may still have been catching up: if it stopped short, aim again.
    for (let n = 0; n < 4; n++) {
      await settled(page);
      const q = await yard(page);
      if (low(q)) break;
      const at = await page.evaluate(() => window.__game.sim.crane.target.y - window.__game.sim.crane.aimOffset.y);
      const aim = at - (q.items[index].y - q.landing.y + 0.05);
      await point(x, aim, 3);
      await page.waitForTimeout(400);
    }
    await until(page, low);
    await page.waitForTimeout(250);
    await click();
    await until(page, (q) => q.held === null);
    await page.waitForTimeout(400);
  };
};

// A whole delivery with a real mouse and keyboard.
if (wants('delivery')) {
  const page = await open('?debug&quality=low&fast', desktop);
  await hideDebug(page);
  // Start, name, and straight into the first delivery. Skip that, then base, board, first job.
  for (const screen of ['name', 'load']) {
    await page.keyboard.press('Enter');
    await arrive(page, screen);
  }
  await page.click('.skip');
  await arrive(page, 'base');
  for (const screen of ['board', 'load']) {
    await page.keyboard.press('Enter');
    await arrive(page, screen);
  }
  await page.waitForTimeout(700);
  await shot(page, '60-yard');
  check('Enter leads all the way to the yard', (await yard(page)).screen === 'load');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('an empty truck cannot leave', (await yard(page)).screen === 'load');
  const put = mouseCrane(page);
  await put(0, -1.05, '61');
  await put(6, -1.1);
  await put(5, -1.1, '62');
  await shot(page, '63-loaded');
  const s = await yard(page);
  check('mouse loads three items without breaking them', s.load.length === 3, s.load.join(', '));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check('Enter drives off', (await yard(page)).screen === 'drive');
  await driveKeys(page, ...keys(page), [[40, '64-rollers'], [118, '65-hill'], [300, '66-hop'], [425, '67-bay']]);
  await page.waitForTimeout(1900);
  await shot(page, '68-payslip');
  // Awards listed on the payslip pay a prize on top.
  const prizes = await page.evaluate(() => [...document.querySelectorAll('.tidings li')].reduce((n, li) => n + Number(/\+\$([\d,]+)/.exec(li.textContent)?.[1].replace(',', '') ?? 0), 0));
  const done = await yard(page);
  check('delivery is paid', done.screen === 'delivered' && done.result?.total > 250, JSON.stringify(done.result));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const again = await yard(page);
  check('same load again', again.screen === 'drive' && again.load.length === 3, again.load.join(', '));
  // Spend it: the first upgrade has to be within reach, change the truck, and outlive a refresh.
  await page.keyboard.press('Escape');
  await page.click('.screen.on [data-do=quit]');
  await arrive(page, 'base');
  await shot(page, '69-base-after');
  const money = () => page.evaluate(() => window.__game.company.money);
  const earned = await money();
  check('money reaches the company', earned === done.result.total + prizes, `$${earned}, prizes $${prizes}`);
  await page.click('[data-do=openWorkshop]');
  const power = () => page.evaluate(() => window.__game.sim.truck.tuning.engine.powerKw);
  const stock = await power();
  await page.click('.screen.on [data-do=buy]');
  await page.waitForTimeout(500);
  await shot(page, '69-fitted');
  check('first upgrade is affordable after one delivery', (await money()) === earned - 300 && (await power()) > stock, `${stock} to ${await power()} kW`);
  await page.reload();
  await page.waitForFunction(() => window.__game);
  const kept = await page.evaluate(() => window.__game.company);
  check('company survives a refresh', kept.money === earned - 300 && kept.fleet.pickup.engine === 1 && kept.trips === 1 && (await power()) > stock, JSON.stringify(kept));
  await page.context().close();
}

// Every company screen, by keyboard on a desktop and by touch on two phones: nothing cut off, nothing too small, nothing dead.
if (wants('company')) {
  const rich = { version: 5, settings: { sound: false, quality: 'low' }, bestTimes: {}, deliveries: { 'mill-lane': { pay: 642, stars: 2 } }, company: { name: 'Wobbly Wheels & Sons', named: true, money: 12345, stars: 17, reputation: 80, trips: 7, fleet: { pickup: { engine: 5, suspension: 2, grip: 3, brakes: 0, capacity: 4, straps: 1 } }, vehicle: 'pickup' } };
  const phone = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
  const sizes = [['desktop', desktop], ['phone', { ...phone, viewport: { width: 844, height: 390 } }], ['small phone', { ...phone, viewport: { width: 667, height: 375 } }]];
  for (const [name, options] of sizes) {
    const page = await open('?debug&quality=low&fast', options);
    await hideDebug(page);
    await page.evaluate((s) => localStorage.setItem('close-enough-cargo', JSON.stringify(s)), rich);
    await page.reload();
    await page.waitForFunction(() => window.__game);
    await hideDebug(page);
    const press = (sel) => (options.hasTouch ? page.tap(`.screen.on ${sel} >> nth=0`) : page.click(`.screen.on ${sel} >> nth=0`));
    const look = async (screen) => {
      await arrive(page, screen);
      await page.waitForTimeout(450);
      const bad = await page.evaluate(() => {
        const out = [];
        const strips = [...document.querySelectorAll('.screen.on .tabs')].map((t) => [t, t.scrollLeft]);
        for (const el of document.querySelectorAll('.screen.on :is(button, input)')) {
          // Tabs may sit in a strip that slides sideways.
          el.closest('.tabs')?.scrollTo({ left: el.offsetLeft - el.closest('.tabs').offsetLeft - 8 });
          // Long lists and wide boards scroll.
          if (el.closest('.page, .jobs')) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          const b = el.getBoundingClientRect();
          if (!b.width) continue;
          const what = el.textContent.trim().slice(0, 18);
          if (b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) out.push(`${what} off screen`);
          if (b.width < 48 || b.height < 47.5) out.push(`${what} ${b.width.toFixed(0)}x${b.height.toFixed(0)}`);
          const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          if (!el.contains(hit)) out.push(`${what} is covered`);
        }
        for (const [t, left] of strips) t.scrollLeft = left;
        for (const el of document.querySelectorAll('.screen.on *')) if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth && getComputedStyle(el).display !== 'inline' && getComputedStyle(el).overflow !== 'hidden' && !el.closest('svg, input') && !el.matches('.tabs, .jobs, .page')) out.push(`${el.className || el.tagName} overflows`);
        return [...new Set(out)];
      });
      await shot(page, `75-${name.replace(' ', '-')}-${screen}`);
      check(`${screen} fits a ${name}`, bad.length === 0, bad.join('; '));
    };
    await press('[data-do=work]');
    await look('base');
    for (const [button, screen] of [['openBoard', 'board'], ['openWorkshop', 'workshop'], ['openMap', 'map'], ['openCompany', 'company'], ['openSettings', 'settings']]) {
      await press(`[data-do=${button}]`);
      await look(screen);
      if (screen === 'workshop') {
        check('a finished line has nothing to sell', !(await page.isVisible('.part [data-do=buy]')));
        await press('[data-arg=brakes]');
        await press('[data-do=buy]');
        check('buying takes the money and fits the part', await page.evaluate(() => window.__game.company.money === 12345 - 300 && window.__game.company.fleet.pickup.brakes === 1));
        await press('[data-arg=capacity]');
        await look('workshop');
        await press('[data-arg=artic]');
        await look('workshop');
        check('a lorry waits for its level', await page.evaluate(() => window.__game.sim.vehicle === 'artic' && !document.querySelector('.part [data-do=buyVehicle]:not([aria-disabled=true]):not([disabled])')));
        for (const boat of ['coaster', 'barge', 'prop', 'heavy']) {
          await press(`[data-arg=${boat}]`);
          await look('workshop');
          await shot(page, `75-${name.replace(' ', '-')}-shop-${boat}`);
        }
        await press('[data-arg=flatbed]');
        await look('workshop');
        await press('[data-do=buyVehicle]');
        check('a flatbed can be bought', await page.evaluate(() => window.__game.company.money === 12345 - 300 - 2400 && !!window.__game.company.fleet.flatbed));
        await look('workshop');
        await press('[data-do=testDrive]');
        await arrive(page, 'drive');
        await page.evaluate(() => document.querySelector('.pause').click());
        await press('[data-do=quit]');
        await look('workshop');
        check('the test drive comes back to the same truck', await page.evaluate(() => window.__game.sim.vehicle === 'flatbed'));
      }
      if (screen === 'settings') {
        for (const tab of ['picture', 'controls', 'keys', 'company']) {
          await press(`[data-arg=${tab}]`);
          await look('settings');
        }
      }
      if (screen === 'company') {
        const before = await page.evaluate(() => window.__game.company.money);
        await press('[data-arg=dot]');
        check('a driver can be hired', await page.evaluate((m) => window.__game.company.crew.join() === 'dot' && window.__game.company.money === m - 150, before));
        await press('[data-arg=style]');
        await look('company');
        await press('[data-arg=custard]');
        await press('[data-arg=duck]');
        await look('company');
        await shot(page, `75-${name.replace(' ', '-')}-paint`);
        check('paint and a roof duck can be bought', await page.evaluate(() => window.__game.company.paint === 'custard' && window.__game.company.trinket === 'duck'));
        await press('[data-arg=awards]');
        await look('company');
        await shot(page, `75-${name.replace(' ', '-')}-awards`);
        await press('[data-do=openName]');
        await look('name');
        await press('[data-do=back]');
        await arrive(page, 'company');
      }
      if (screen === 'map') {
        for (const region of ['coral', 'storm', 'cloud', 'peaks']) {
          await press(`[data-arg=${region}]`);
          await look('map');
          await shot(page, `75-${name.replace(' ', '-')}-map-${region}`);
        }
        await press('[data-arg=valley]');
        await press('[data-arg=quarry-road]');
        check('map shows the quarry', (await page.textContent('.road h3')) === 'Quarry Road');
        for (const region of ['desert', 'frost']) {
          await press(`[data-arg=${region}]`);
          await look('map');
          await page.screenshot({ path: `${out}/75-${name.replace(' ', '-')}-map-${region}.png` });
        }
      }
      await press('[data-do=back]');
      await arrive(page, 'base');
    }
    if (name === 'desktop') {
      // Arrow keys alone reach every button on every screen, and Escape always leads back out.
      for (const open of ['', 'openBoard', 'openWorkshop', 'openMap', 'openCompany', 'openSettings']) {
        if (open) await press(`[data-do=${open}]`);
        const missed = await page.evaluate(() => {
          const all = [...document.querySelectorAll('.screen.on :is(button, input, li[tabindex])')].filter((e) => e.offsetParent);
          const seen = new Set([document.activeElement]);
          const queue = [document.activeElement];
          while (queue.length) {
            const from = queue.shift();
            for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
              from.focus();
              from.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
              if (!seen.has(document.activeElement)) { seen.add(document.activeElement); queue.push(document.activeElement); }
            }
          }
          return all.filter((e) => !seen.has(e)).map((e) => e.textContent.slice(0, 20));
        });
        check(`arrow keys reach everything on ${open || 'base'}`, missed.length === 0, missed.join('; '));
        if (open) await page.keyboard.press('Escape');
        await arrive(page, 'base');
      }
      await press('[data-do=openSettings]');
      await press('[data-arg=company]');
      const stars = await page.evaluate(() => window.__game.company.stars);
      await press('[data-do=eraseCompany]');
      check('erasing asks first', stars > 0 && (await page.evaluate(() => window.__game.company.stars)) === stars, `${stars} stars`);
      await press('[data-do=eraseCompany]');
      check('then starts over', await page.evaluate(() => window.__game.company.stars === 0 && window.__game.sim.truck.tuning.engine.powerKw < 100));
    }
    await page.context().close();
  }
}

const touchCrane = async (page) => {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  // Pixels to a metre, and the crane moves 1.8 times as far as the finger.
  const scale = await page.evaluate(() => window.__game.toScreen(1, 0).x - window.__game.toScreen(0, 0).x);
  /** Drags the crane until `value` is where we want it, one swipe at a time. */
  return async (value, target) => {
    for (let i = 0; i < 40; i++) {
      const s = await yard(page);
      const d = target(s);
      if (Math.hypot(d.x, d.y) < 0.12 && s.swing < 0.25) return;
      const k = scale / 1.8;
      const dx = Math.max(Math.min(d.x * k, 150), -150);
      const dy = Math.max(Math.min(-d.y * k, 90), -90);
      await touch('touchStart', 420, 190);
      for (let j = 1; j <= 4; j++) await touch('touchMove', 420 + (dx * j) / 4, 190 + (dy * j) / 4);
      await touch('touchEnd');
      // Let the crane arrive before judging where it is, or each swipe overcorrects the last.
      await page.waitForTimeout(150);
      await page
        .waitForFunction(() => {
          const c = window.__game.sim.crane;
          const load = (c.held ?? c.hook).body;
          const v = load.getLinearVelocity();
          const x = c.trolley.body.getPosition().x;
          // Hanging straight down as well as still: a swinging load also stops at the end of each swing.
          return Math.abs(x - c.target.x) < 0.1 && Math.abs(load.getPosition().x - x) < 0.08 && Math.hypot(v.x, v.y) < 0.2;
        }, null, { timeout: 8000 })
        .catch(() => {});
    }
    throw new Error(`Could not drag to ${value}`);
  };
};

// Crane by touch on a phone.
if (wants('phoneload')) {
  const page = await open('?debug&quality=low&fast', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await hideDebug(page);
  for (const [button, screen] of [['.screen.on [data-do=work]', 'name'], ['.screen.on [type=submit]', 'load'], ['.skip', 'base'], ['.screen.on [data-do=openBoard]', 'board'], ['.screen.on .job', 'load']]) {
    await page.tap(`${button} >> nth=0`);
    await arrive(page, screen);
  }
  await page.waitForTimeout(700);
  await shot(page, '70-phone-yard');
  const dragTo = await touchCrane(page);
  const crate = (await yard(page)).items[8];
  await dragTo('crate', (s) => ({ x: crate.x - s.hook.x, y: crate.y + 0.6 - s.hook.y }));
  await shot(page, '71-phone-reach');
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === 'crate');
  await dragTo('up', (s) => ({ x: 0, y: 4.2 - s.items[8].y }));
  await dragTo('truck', (s) => ({ x: -1.2 - s.items[8].x, y: 0 }));
  await page.tap('[data-action=turnLeft]');
  await page.waitForTimeout(700);
  await shot(page, '72-phone-hang');
  const turned = await page.evaluate(() => window.__game.sim.crane.held.body.getAngle());
  check('turn button turns the item', Math.abs(turned - Math.PI / 4) < 0.15, `${turned.toFixed(2)} rad`);
  await page.tap('[data-action=turnRight]');
  await dragTo('bed', (s) => ({ x: 0, y: s.landing ? s.landing.y + 0.04 - s.items[8].y : 0 }));
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === null);
  await page.waitForTimeout(500);
  check('touch loads a crate', (await yard(page)).load.length === 1, (await yard(page)).load.join());
  await page.tap('.depart');
  await page.waitForTimeout(400);
  await shot(page, '73-phone-off');
  check('Drive off works by touch', (await yard(page)).screen === 'drive');
  await page.context().close();
}

// Crane by controller.
if (wants('padload')) {
  const page = await open('?debug&quality=low&fast', desktop);
  await hideDebug(page);
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    window.__pad = (i, value) => Object.assign(buttons[i], { pressed: value > 0.1, value });
    window.__stick = (x, y) => { pad.axes[0] = x; pad.axes[1] = y; };
    navigator.getGamepads = () => [pad];
  });
  const press = async (i) => {
    await page.evaluate((b) => window.__pad(b, 1), i);
    await page.waitForTimeout(150);
    await page.evaluate((b) => window.__pad(b, 0), i);
    await page.waitForTimeout(150);
  };
  const steer = async (target) => {
    const end = Date.now() + 25000;
    while (Date.now() < end) {
      const s = await yard(page);
      const d = target(s);
      if (Math.hypot(d.x, d.y) < 0.15 && s.swing < 0.25) break;
      const c = (v) => (Math.abs(v) < 0.07 ? 0 : Math.sign(v) * Math.min(0.28 + Math.abs(v) * 0.3, 1));
      await page.evaluate(([x, y]) => window.__stick(x, y), [c(d.x), -c(d.y)]);
      await page.waitForTimeout(40);
    }
    await page.evaluate(() => window.__stick(0, 0));
  };
  await press(0);
  await press(13);
  await press(0);
  check('controller can pick a name', (await page.inputValue('[data-id=nameInput]')) !== 'Close Enough Cargo', await page.inputValue('[data-id=nameInput]'));
  await press(12);
  await press(0);
  await arrive(page, 'load');
  // Out of the first delivery by way of the pause menu.
  await press(9);
  await press(12);
  await press(0);
  await arrive(page, 'base');
  check('leaving the first delivery skips the lesson', await page.evaluate(() => window.__game.company.taught));
  // Right to the workshop, B back out, left to contracts.
  await press(15);
  await press(0);
  await arrive(page, 'workshop');
  await press(13);
  await press(0);
  check('controller picks an upgrade line', (await page.getAttribute('.line.chosen', 'data-arg')) === 'suspension');
  await press(1);
  await arrive(page, 'base');
  await press(0);
  await arrive(page, 'board');
  await press(0);
  await arrive(page, 'load');
  const start = await yard(page);
  check('A opens the yard without firing the crane', start.screen === 'load' && start.held === null);
  const tyres = start.items[2];
  await steer((s) => ({ x: tyres.x - s.hook.x, y: 4 - s.hook.y }));
  await steer((s) => ({ x: tyres.x - s.hook.x, y: tyres.y + 0.5 - s.hook.y }));
  await press(0);
  check('A grabs', (await yard(page)).held === 'tyres');
  await steer((s) => ({ x: 0, y: 4 - s.items[2].y }));
  await steer((s) => ({ x: -1.2 - s.items[2].x, y: 0 }));
  await shot(page, '80-pad-hang');
  await steer((s) => ({ x: 0, y: s.landing ? s.landing.y + 0.04 - s.items[2].y : 0 }));
  await press(0);
  await page.waitForTimeout(600);
  check('controller loads the tyres', (await yard(page)).load.length === 1);
  await press(2);
  check('X drives off', (await yard(page)).screen === 'drive');
  await press(9);
  await shot(page, '81-pad-pause');
  await page.context().close();
}

// The two trucks, from a save that can afford them: buy one, take its job, load it, drive it there.
const fleetSave = (stars, money, owned) => ({
  version: 8, settings: { sound: false, quality: 'low' }, bestTimes: {}, deliveries: {},
  company: { name: 'Bump & Sons', named: true, money, stars, reputation: 60, trips: 0, vehicle: 'pickup', awards: owned.length > 3 ? ['fleet'] : [], fleet: Object.fromEntries(owned.map((v) => [v, { engine: 0, suspension: 0, grip: 0, brakes: 0, capacity: 0, straps: 0 }])) },
});
const openWith = async (save, options) => {
  const page = await open('?debug&quality=low&fast', options);
  await page.evaluate((s) => localStorage.setItem('close-enough-cargo', JSON.stringify(s)), save);
  await page.reload();
  await page.waitForFunction(() => window.__game);
  await hideDebug(page);
  return page;
};
/**
 * Flies with real input. A pilot in the page says what it would like; `act` turns that into keys,
 * fingers or a stick, about thirty times a second, as a person would.
 */
const flyBy = async (page, act, shots, ends = ['delivered']) => {
  const seen = { warned: Infinity, spread: 0 };
  const end = Date.now() + 230000;
  while (Date.now() < end) {
    const s = await page.evaluate(() => {
      const { sim, screen, autopilot } = window.__game;
      const p = sim.plane;
      const { x } = p.chassis.body.getPosition();
      const want = autopilot(sim);
      const coming = (sim.skies?.traffic ?? []).filter((t) => t.state === 'coming').length;
      return { screen, x, want, lever: p.lever, v: p.forwardSpeed, coming, marker: document.body.innerText.length > 0, wrecked: p.wrecked, alt: p.altitude };
    });
    if (ends.includes(s.screen) || s.wrecked) break;
    await act(s);
    if (shots.length && s.x > shots[0][0]) await shot(page, shots.shift()[1]);
    await page.waitForTimeout(20);
  }
  await act({ want: { tilt: 0, lever: 0, gas: 0, brake: 0 }, lever: 0, v: 0, done: true });
  return seen;
};
/** Keys are all or nothing, so tap them for as much of the time as the pilot wants. */
const flyKeys = (page) => {
  const held = {};
  let owed = 0;
  const set = async (key, on) => {
    if (!!held[key] === on) return;
    held[key] = on;
    await (on ? page.keyboard.down(key) : page.keyboard.up(key));
  };
  return async (s) => {
    const { tilt, gas, brake } = s.want;
    owed = Math.max(-1.2, Math.min(1.2, owed + tilt));
    const push = s.done ? 0 : owed > 0.5 ? 1 : owed < -0.5 ? -1 : 0;
    owed -= push;
    const lever = gas > 0 ? 1 : brake > 0 ? -1 : (s.want.lever ?? 0);
    await set('w', push > 0);
    await set('s', push < 0);
    await set('d', !s.done && lever > s.lever + 0.08);
    await set('a', !s.done && lever < s.lever - 0.08);
  };
};
const haul = [
  { name: 'flatbed', stars: 9, money: 2600, owned: ['pickup'], kind: 'log', at: [2.4, 2.4], road: 'timber-line', top: 11, shots: [[120, 'mud'], [320, 'bog'], [500, 'nearly']] },
  { name: 'offroad', price: 3200, stars: 17, money: 3300, owned: ['pickup'], kind: 'tyres', at: [0.5, 1.7], job: 'quarry', road: 'quarry-road', top: 12, least: 80, shots: [[120, 'early'], [300, 'middle']] },
  { name: 'lorry', id: 'artic', stars: 30, money: 6100, owned: ['pickup', 'flatbed'], kind: 'container', at: [2, 5.4], road: 'rattle-pass', top: 9, shots: [[170, 'rocks'], [300, 'middle'], [440, 'nearly']] },
  { name: 'coaster', price: 4000, stars: 18, money: 4400, owned: ['pickup', 'flatbed'], kind: 'barrel', at: [2.6, 4], job: 'beach-bar', road: 'lagoon-run', top: 8, shots: [[60, 'swell'], [185, 'big'], [330, 'nearly']] },
  { name: 'barge', price: 9000, stars: 60, money: 9100, owned: ['pickup', 'flatbed', 'artic', 'coaster'], kind: 'container', at: [5.2, 8.6], job: 'boxes-again', road: null, top: 7, shots: [[90, 'early'], [220, 'middle'], [380, 'nearly']] },
  { name: 'prop', price: 14000, stars: 200, money: 14100, owned: ['pickup', 'flatbed', 'artic', 'coaster', 'barge'], kind: 'piano', spots: [-2.4, 0.4], job: 'hilltop', road: 'cumulus-hop', shots: [[150, 'off'], [500, 'cruise'], [1100, 'approach'], [1265, 'down']] },
  { name: 'heavy', price: 26000, stars: 400, money: 26100, owned: ['pickup', 'flatbed', 'artic', 'coaster', 'barge', 'prop'], kind: 'car', spots: [-4.6, -0.3], job: 'motors', road: 'jetstream', shots: [[200, 'off'], [900, 'traffic'], [2000, 'approach'], [2150, 'down']] },
];
for (const h of haul) {
  if (!wants(h.name)) continue;
  const id = h.id ?? h.name;
  const page = await openWith(fleetSave(h.stars, h.money, h.owned), desktop);
  await page.keyboard.press('Enter');
  await arrive(page, 'base');
  await page.click('.screen.on [data-do=openWorkshop]');
  await arrive(page, 'workshop');
  await page.click(`.screen.on [data-arg=${id}]`);
  await page.waitForTimeout(500);
  await shot(page, `100-${h.name}-sale`);
  await page.click('.screen.on [data-do=buyVehicle]');
  await page.waitForTimeout(300);
  check(`${h.name} is bought`, await page.evaluate(([v, left]) => !!window.__game.company.fleet[v] && window.__game.company.money === left, [id, h.money - (h.price ?? (id === 'artic' ? 6000 : 2400))]));
  await page.keyboard.press('Escape');
  await arrive(page, 'base');
  await page.click('.screen.on [data-do=openBoard]');
  await arrive(page, 'board');
  await shot(page, `100-${h.name}-board`);
  if (h.job) await page.click(`.screen.on .job[data-arg=${h.job}]`);
  else await page.keyboard.press('Enter');
  await arrive(page, 'load');
  if (h.road) check(`its first job is on ${h.road}`, await page.evaluate(() => window.__game.sim.route.id) === h.road);
  await settled(page);
  await shot(page, `101-${h.name}-yard`);
  const put = mouseCrane(page);
  const { from, to: front } = await page.evaluate(() => window.__game.sim.truck.spec.bed);
  const spots = h.spots ?? h.at.map((x) => front - x);
  for (const [n, x] of spots.entries()) {
    // Whatever lies on top, nearest the truck.
    const { items } = await yard(page);
    const next = items.map((it, i) => ({ ...it, i })).filter((it) => it.kind === h.kind && it.x < Math.min(-4.5, from)).sort((a, b) => b.y - a.y || b.x - a.x)[0];
    await put(next.i, x, n ? undefined : `102-${h.name}`);
  }
  const s = await yard(page);
  check(`mouse loads the ${h.name}`, s.load.length === 2, s.load.join(', '));
  await shot(page, `103-${h.name}-loaded`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const shots = h.shots.map(([x, n]) => [x, `104-${h.name}-${n}`]);
  if (h.spots) await flyBy(page, flyKeys(page), shots);
  else await driveKeys(page, ...keys(page), shots, h.top);
  await page.waitForTimeout(1900);
  await shot(page, `105-${h.name}-paid`);
  const done = await yard(page);
  check(`${h.name} delivery is paid`, done.screen === 'delivered' && done.result?.total > (h.least ?? 400), JSON.stringify(done.result));
  await page.context().close();
}

// The biggest yard on a small screen, by touch: the view follows the hook.
if (wants('phonelorry')) {
  const page = await openWith(fleetSave(30, 0, ['pickup', 'flatbed', 'artic']), { viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  for (const [button, screen] of [['[data-do=work]', 'base'], ['[data-do=openBoard]', 'board'], ['.job', 'load']]) {
    await page.tap(`.screen.on ${button} >> nth=0`);
    await arrive(page, screen);
  }
  await settled(page);
  await shot(page, '110-phone-lorry-yard');
  const dragTo = await touchCrane(page);
  const { items } = await yard(page);
  const i = items.findIndex((it) => it.kind === 'drum');
  await dragTo('over the drum', (s) => ({ x: items[i].x - s.hook.x, y: items[i].y + items[i].h / 2 + 1.5 - s.hook.y }));
  await dragTo('drum', (s) => ({ x: items[i].x - s.hook.x, y: items[i].y + items[i].h / 2 + 0.1 - s.hook.y }));
  await shot(page, '111-phone-lorry-reach');
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === 'drum');
  await dragTo('up', (s) => ({ x: 0, y: 4.6 - s.items[i].y }));
  await dragTo('trailer', (s) => ({ x: -4 - s.items[i].x, y: 0 }));
  await shot(page, '112-phone-lorry-hang');
  await dragTo('deck', (s) => ({ x: 0, y: s.landing ? s.landing.y + 0.04 - s.items[i].y : 0 }));
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === null);
  await page.waitForTimeout(500);
  check('touch loads the lorry', (await yard(page)).load.length === 1, (await yard(page)).load.join());
  await page.tap('.depart');
  await page.waitForTimeout(900);
  await shot(page, '113-phone-lorry-off');
  check('the lorry drives off by touch', (await yard(page)).screen === 'drive');
  await page.context().close();
}

// A boat by touch, on the smallest phone, all the way across.
if (wants('phoneboat')) {
  const page = await openWith(fleetSave(24, 0, ['pickup', 'flatbed', 'coaster']), { viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  for (const [button, screen] of [['[data-do=work]', 'base'], ['[data-do=openBoard]', 'board'], ['.job[data-arg=beach-bar]', 'load']]) {
    await page.locator(`.screen.on ${button}`).first().scrollIntoViewIfNeeded();
    await page.tap(`.screen.on ${button} >> nth=0`);
    await arrive(page, screen);
  }
  await settled(page);
  await shot(page, '120-phone-boat-yard');
  const dragTo = await touchCrane(page);
  const { items } = await yard(page);
  const i = items.findIndex((it) => it.kind === 'barrel');
  await dragTo('over the barrel', (s) => ({ x: items[i].x - s.hook.x, y: items[i].y + items[i].h / 2 + 1.5 - s.hook.y }));
  await dragTo('barrel', (s) => ({ x: items[i].x - s.hook.x, y: items[i].y + items[i].h / 2 + 0.1 - s.hook.y }));
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === 'barrel');
  await dragTo('up', (s) => ({ x: 0, y: 4.6 - s.items[i].y }));
  await dragTo('hold', (s) => ({ x: -1.6 - s.items[i].x, y: 0 }));
  await shot(page, '121-phone-boat-hang');
  await dragTo('deck', (s) => ({ x: 0, y: s.landing ? s.landing.y + 0.04 - s.items[i].y : 0 }));
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === null);
  await page.waitForTimeout(500);
  check('touch loads the boat', (await yard(page)).load.length === 1, (await yard(page)).load.join());
  await page.tap('.depart');
  await page.waitForTimeout(900);
  check('the boat casts off by touch', (await yard(page)).screen === 'drive');
  const cdp = await page.context().newCDPSession(page);
  const at = {};
  for (const name of ['gas', 'brake']) {
    const b = await page.locator(`[data-action=${name}]`).boundingBox();
    at[name] = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: name === 'gas' ? 1 : 2 };
    check(`${name} is big enough to hold`, Math.min(b.width, b.height) >= 48);
  }
  const held = new Set();
  // A start lists every finger that is down. An end lists the one that lifts.
  const send = (type, fingers) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map((k) => at[k]) });
  await driveKeys(page, async (k) => { held.add(k); await send('touchStart', [...held]); }, async (k) => { held.delete(k); await send('touchEnd', [k]); }, [[60, '122-phone-boat-sea'], [330, '123-phone-boat-nearly']], 8);
  await page.waitForTimeout(1900);
  await shot(page, '124-phone-boat-paid');
  const done = await yard(page);
  check('the crossing is paid', done.screen === 'delivered' && done.result?.total > 0, JSON.stringify(done.result));
  await page.context().close();
}

// A boat by controller: cast off, full ahead into the big ones, go down, start again.
if (wants('padboat')) {
  const page = await openWith(fleetSave(60, 0, ['pickup', 'flatbed', 'artic', 'coaster', 'barge']), desktop);
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    window.__pad = (i, value) => Object.assign(buttons[i], { pressed: value > 0.1, value });
    navigator.getGamepads = () => [pad];
    window.dispatchEvent(new Event('gamepadconnected'));
  });
  const press = async (i, ms = 120) => {
    await page.evaluate((b) => window.__pad(b, 1), i);
    await page.waitForTimeout(ms);
    await page.evaluate((b) => window.__pad(b, 0), i);
    await page.waitForTimeout(250);
  };
  await press(0);
  await arrive(page, 'base');
  await page.click('.screen.on [data-do=openWorkshop]');
  await arrive(page, 'workshop');
  await page.click('.screen.on [data-arg=coaster]');
  await page.waitForTimeout(300);
  await page.click('.screen.on [data-do=testDrive]');
  await arrive(page, 'drive');
  check('the sea trial is afloat', await page.evaluate(() => !!window.__game.sim.boat && window.__game.sim.vehicle === 'coaster'));
  await page.evaluate(() => window.__pad(7, 1));
  await page.waitForFunction(() => window.__game.sim.truck.forwardSpeed > 5, null, { timeout: 25000 }).catch(() => {});
  const fast = await state(page);
  check('the trigger sails', fast.v > 5, `${fast.v.toFixed(1)} m/s`);
  await shot(page, '130-pad-boat-trial');
  await page.evaluate(() => window.__pad(7, 0));
  // Sink it, and see that the way out works.
  await page.evaluate(() => { const { boat } = window.__game.sim; boat.bilge = boat.capacity; });
  await page.waitForFunction(() => window.__game.sim.boat.sunk, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  check('a full boat sinks', await page.evaluate(() => window.__game.sim.boat.sunk));
  check('and says how to start again', /restart/i.test(await page.textContent('.hint')), await page.textContent('.hint'));
  await shot(page, '131-pad-boat-sunk');
  await press(8, 1500);
  await page.waitForTimeout(500);
  check('holding View starts again, afloat', await page.evaluate(() => window.__game.sim.boat.bilge === 0 && !window.__game.sim.boat.sunk));
  await page.context().close();
}

// A plane by touch, on the smallest phone: load it, take off with the lever and the stick, land it.
if (wants('phoneplane')) {
  const page = await openWith(fleetSave(62, 0, ['pickup', 'flatbed', 'artic', 'coaster', 'barge', 'prop']), { viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  for (const [button, screen] of [['[data-do=work]', 'base'], ['[data-do=openBoard]', 'board'], ['.job[data-arg=hilltop]', 'load']]) {
    await page.locator(`.screen.on ${button}`).first().scrollIntoViewIfNeeded();
    await page.tap(`.screen.on ${button} >> nth=0`);
    await arrive(page, screen);
  }
  await settled(page);
  await shot(page, '140-phone-plane-yard');
  const dragTo = await touchCrane(page);
  const { items } = await yard(page);
  const i = items.map((it, n) => ({ ...it, n })).filter((it) => it.kind === 'piano').sort((a, b) => b.x - a.x)[0].n;
  const high = await page.evaluate(() => window.__game.sim.crane.rail.y - 2.5);
  await dragTo('over the piano', (s) => ({ x: items[i].x - s.hook.x, y: items[i].y + items[i].h / 2 + 1.5 - s.hook.y }));
  await dragTo('piano', (s) => ({ x: items[i].x - s.hook.x, y: items[i].y + items[i].h / 2 + 0.1 - s.hook.y }));
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === 'piano');
  await dragTo('up', (s) => ({ x: 0, y: high - s.items[i].y }));
  await dragTo('hold', (s) => ({ x: -0.9 - s.items[i].x, y: 0 }));
  await shot(page, '141-phone-plane-hang');
  await dragTo('deck', (s) => ({ x: 0, y: s.landing ? s.landing.y + 0.04 - s.items[i].y : 0 }));
  await page.tap('[data-action=grab]');
  await until(page, (s) => s.held === null);
  await page.waitForTimeout(500);
  check('touch loads the plane', (await yard(page)).load.length === 1, (await yard(page)).load.join());
  await page.tap('.depart');
  await page.waitForTimeout(900);
  check('the hatch shuts by touch', (await yard(page)).screen === 'drive');
  const box = {};
  for (const name of ['pitch', 'throttle']) {
    box[name] = await page.locator(`[data-slide=${name}]`).boundingBox();
    check(`${name} is big enough to hold`, Math.min(box[name].width, box[name].height) >= 48, JSON.stringify(box[name]));
  }
  const pause = await page.locator('.pause').boundingBox();
  check('the pause button is on the screen', pause.x + pause.width <= 667 && pause.y >= 0, JSON.stringify(pause));
  const cdp = await page.context().newCDPSession(page);
  const at = (name, share) => ({ x: box[name].x + box[name].width / 2, y: box[name].y + box[name].height * (1 - share), id: name === 'pitch' ? 1 : 2 });
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  let down = false;
  await flyBy(page, async (s) => {
    if (s.done) return down ? send('touchEnd', []) : undefined;
    const lever = s.want.gas > 0 ? 1 : s.want.brake > 0 ? -1 : (s.want.lever ?? 0);
    const points = [at('pitch', 0.5 + s.want.tilt * 0.45), at('throttle', lever < 0 ? 0.06 : 0.2 + lever * 0.74)];
    await send(down ? 'touchMove' : 'touchStart', points);
    down = true;
  }, [[150, '142-phone-plane-off'], [600, '143-phone-plane-cruise'], [1230, '144-phone-plane-nearly']]);
  await page.waitForTimeout(1900);
  await shot(page, '145-phone-plane-paid');
  const done = await yard(page);
  check('the flight is paid', done.screen === 'delivered' && done.result?.total > 0, JSON.stringify(done.result));
  await page.context().close();
}

// A plane by controller: the test flight, then a real job with the engine shot, down on a spare strip for part pay.
if (wants('padplane')) {
  const page = await openWith(fleetSave(90, 0, ['pickup', 'flatbed', 'artic', 'coaster', 'barge', 'heavy', 'prop']), desktop);
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    window.__pad = (i, value) => Object.assign(buttons[i], { pressed: value > 0.1, value });
    window.__stick = (v) => { pad.axes[1] = v; };
    navigator.getGamepads = () => [pad];
    window.dispatchEvent(new Event('gamepadconnected'));
  });
  const press = async (i, ms = 120) => {
    await page.evaluate((b) => window.__pad(b, 1), i);
    await page.waitForTimeout(ms);
    await page.evaluate((b) => window.__pad(b, 0), i);
    await page.waitForTimeout(250);
  };
  await press(0);
  await arrive(page, 'base');
  await page.click('.screen.on [data-do=openWorkshop]');
  await arrive(page, 'workshop');
  await page.click('.screen.on [data-arg=heavy]');
  await arrive(page, 'workshop');
  await page.waitForTimeout(500);
  await shot(page, '150-pad-plane-shop');
  await page.click('.screen.on [data-do=testDrive]');
  await arrive(page, 'drive');
  check('the test flight has a plane', await page.evaluate(() => window.__game.sim.plane?.spec.id === 'heavy'));
  const flyPad = async (s) => {
    const lever = s.want.gas > 0 ? 1 : s.want.brake > 0 ? -1 : (s.want.lever ?? 0);
    const rt = !s.done && lever > s.lever + 0.03 ? Math.min((lever - s.lever) * 4, 1) : 0;
    const lt = !s.done && lever < s.lever - 0.03 ? Math.min((s.lever - lever) * 4, 1) : 0;
    await page.evaluate(([y, r, l]) => { window.__stick(y); window.__pad(7, r); window.__pad(6, l); }, [-s.want.tilt, rt, lt]);
  };
  await page.evaluate(() => window.__pad(7, 1));
  await page.waitForFunction(() => window.__game.sim.plane.lever > 0.95, null, { timeout: 8000 }).catch(() => {});
  check('the trigger opens the throttle', await page.evaluate(() => window.__game.sim.plane.lever > 0.95));
  await page.evaluate(() => { window.__pad(7, 0); window.__stick(-0.8); });
  await page.waitForFunction(() => window.__game.sim.plane.altitude > 6, null, { timeout: 40000 }).catch(() => {});
  check('stick back takes off', await page.evaluate(() => window.__game.sim.plane.altitude > 6));
  await shot(page, '151-pad-plane-trial');
  await press(8, 1500);
  await page.waitForTimeout(500);
  check('holding View puts it back on the runway', await page.evaluate(() => window.__game.sim.plane.altitude < 1));
  // Hit something hard, and see that it says so.
  await page.evaluate(() => { window.__stick(0); window.__game.sim.plane.harm(100); });
  await page.waitForTimeout(1200);
  check('a wreck says how to start again', /restart/i.test(await page.textContent('.hint')), await page.textContent('.hint'));
  await shot(page, '152-pad-plane-wreck');
  await press(8, 1500);
  await press(9);
  await page.click('.screen.on [data-do=quit]');
  await arrive(page, 'workshop');
  await page.keyboard.press('Escape');
  await arrive(page, 'base');
  await page.click('.screen.on [data-do=openBoard]');
  await arrive(page, 'board');
  await page.click('.screen.on .job[data-arg=hilltop]');
  await arrive(page, 'load');
  await settled(page);
  const put = mouseCrane(page);
  const { items } = await yard(page);
  const crate = items.map((it, i) => ({ ...it, i })).filter((it) => it.kind === 'crate' && it.x < -5).sort((a, b) => b.y - a.y || b.x - a.x)[0];
  await put(crate.i, -0.9);
  await press(2);
  await page.waitForFunction(() => window.__game.screen === 'drive', null, { timeout: 5000 }).catch(() => {});
  check('X shuts the hatch', (await yard(page)).screen === 'drive');
  let shotDown = false;
  await flyBy(page, async (s) => {
    if (!shotDown && s.x > 180) {
      shotDown = true;
      await page.evaluate(() => window.__game.sim.plane.harm(80));
    }
    await flyPad(s);
  }, [[250, '153-pad-plane-smoke'], [440, '154-pad-plane-strip']]);
  await page.waitForTimeout(1900);
  await shot(page, '155-pad-plane-emergency');
  const done = await yard(page);
  check('an emergency landing is part paid', done.screen === 'delivered' && done.result?.total > 0, JSON.stringify(done.result));
  await page.context().close();
}

// Graphics: every preset draws, the choice survives a reload, and auto backs off when slow.
if (wants('graphics')) {
  const page = await open('?debug', desktop);
  const settings = () => page.click('.screen.on [data-do=openSettings]');
  await settings();
  const picture = () => page.click('.screen.on [data-arg=picture]');
  await picture();
  const level = () => page.evaluate(() => window.__game.renderer.qualityName);
  const button = page.locator('.screen[data-for="settings"] [data-do=nextQuality]');
  for (const name of ['low', 'medium', 'high', 'ultra']) {
    await button.click();
    await page.waitForTimeout(100);
    check(`graphics set to ${name}`, (await level()) === name, await button.textContent());
    await shot(page, `90-${name}`);
  }
  await page.reload();
  await page.waitForFunction(() => window.__game);
  check('graphics choice is kept', (await level()) === 'ultra');
  await settings();
  await picture();
  await button.click();
  check('graphics back to auto', (await button.textContent()).includes('Auto'));
  await page.waitForFunction(() => window.__game.renderer.qualityName === 'low', null, { timeout: 60000 });
  check('auto drops to low on a slow machine', true, await button.textContent());
  await page.context().close();
}

/** The rest of the trip at once: the robot drives, then somebody has to brake for the bay. */
const robotHome = (page) => page.evaluate(() => {
  const { sim, autopilot } = window.__game;
  const { bay } = sim.route.delivery;
  for (let i = 0; i < 30000 && !sim.finished; i++) {
    const left = (bay.from + bay.to) / 2 - (sim.truck.reach.back + sim.truck.reach.front) / 2 - sim.truck.chassis.body.getPosition().x;
    const v = sim.truck.forwardSpeed;
    const want = left < 0 ? 0 : Math.min(11, Math.sqrt(4 * left));
    if (left > 60) sim.step(autopilot(sim, 11));
    else sim.step({ gas: v < want - 0.3 ? 0.6 : 0, brake: v > want + 0.3 && v > 0.2 ? 0.7 : 0, tilt: 0 });
  }
});

// Cargo with ideas: put the cat next to the fish on purpose, and see it warned about, acted on and written up.
if (wants('strange')) {
  const page = await openWith(fleetSave(12, 900, ['pickup']), desktop);
  await page.evaluate(() => window.__game.play('cat-lady'));
  await arrive(page, 'load');
  const put = mouseCrane(page);
  const seen = [];
  await page.exposeFunction('__note', (t) => seen.push(t));
  await page.evaluate(() => new MutationObserver(() => {
    for (const el of document.querySelectorAll('.mood.on b, .hint.on, .toasts p')) window.__note(el.textContent);
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }));
  await put(0, -2.1, '90-cat');
  await put(2, -0.7, '90-fish');
  check('the yard says what odd cargo does', seen.some((t) => t.includes('Goes looking for fish')), '');
  await page.keyboard.press('Enter');
  await arrive(page, 'drive');
  await page.waitForFunction(() => document.querySelector('.mood.on'), null, { timeout: 20000 }).catch(() => {});
  await shot(page, '91-spotted');
  // Slowly, so the cat dares to walk.
  for (let i = 0; i < 90 && !seen.some((t) => t.includes('reached the fishbowl')); i++) {
    const slow = await page.evaluate(() => window.__game.sim.truck.forwardSpeed < 2.5);
    await page.keyboard[slow ? 'down' : 'up']('d');
    await page.waitForTimeout(250);
  }
  await page.keyboard.up('d');
  await shot(page, '92-fishing');
  const said = (t) => seen.findIndex((s) => s.includes(t));
  check('the cat is announced before it gets there', said('Spotted the fish') >= 0 && said('Spotted the fish') < said('reached the fishbowl'), JSON.stringify([...new Set(seen)]).slice(0, 300));
  // The rest of the way, at the robot's pace.
  await robotHome(page);
  await arrive(page, 'delivered');
  await page.waitForTimeout(1600);
  await shot(page, '93-reply');
  const slip = await page.textContent('.slip');
  check('the client has something to say', slip.includes('\u201c'), slip.slice(0, 140));
  check('the payslip says what the cat did', slip.includes('The cat reached the fishbowl'));
  check('a first award is won', await page.evaluate(() => window.__game.company.awards.includes('first')) && slip.includes('Close enough +$50'));
  await page.context().close();
}

// The job of the day: on the board once, paid once, gone after a refresh.
if (wants('daily')) {
  for (const [name, options] of [['desktop', desktop], ['phone', { hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } }]]) {
    const page = await openWith(fleetSave(12, 900, ['pickup']), options);
    const press = (sel) => (options.hasTouch ? page.tap(`.screen.on ${sel} >> nth=0`) : page.click(`.screen.on ${sel} >> nth=0`));
    await press('[data-do=work]');
    await arrive(page, 'base');
    await press('[data-do=openBoard]');
    await arrive(page, 'board');
    await page.waitForTimeout(400);
    await shot(page, `94-${name}-board`);
    check('four different tickets, one of them for today', (await page.locator('.job').count()) === 4 && new Set(await page.locator('.job-title').allTextContents()).size === 4 && (await page.locator('.job.daily').count()) === 1);
    await press('.job.daily');
    await arrive(page, 'load');
    await page.waitForTimeout(500);
    await shot(page, `95-${name}-daily`);
    // Loading by hand is played elsewhere. Here one item is set down on the bed.
    await page.evaluate(() => { const { sim } = window.__game; const d = sim.truck.deck.body; const it = sim.cargo.at(-1); const at = d.getWorldPoint({ x: -1.2, y: it.def.size[1] / 2 + 0.05 }); it.body.setTransform({ x: at.x, y: at.y }, d.getAngle()); it.body.setAwake(true); });
    await page.waitForTimeout(1500);
    await (options.hasTouch ? page.tap('.depart') : page.click('.depart'));
    await arrive(page, 'drive');
    await page.waitForTimeout(1200);
    await shot(page, `96-${name}-daily-drive`);
    await robotHome(page);
    await arrive(page, 'delivered');
    await page.waitForTimeout(1600);
    await shot(page, `97-${name}-daily-paid`);
    check('today is paid', await page.evaluate(() => window.__game.company.daily.length === 10 && window.__game.company.dailies === 1));
    check('and cannot be paid twice', !(await page.isVisible('[data-id=sameLoad]')) && !(await page.isVisible('[data-id=newLoad]')));
    await page.reload();
    await page.waitForFunction(() => window.__game);
    check('the board is back to three after a refresh', await page.evaluate(() => window.__game.jobs().length === 3 && !window.__game.jobs().some((j) => j.day)));
    await page.context().close();
  }
}

// The whole game from the first screen with nothing but one kind of input: name, lesson, trip, replay, pay, shop, settings, next job.
const soloists = {
  async solokeys(page) {
    const tap = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(90); };
    const held = {};
    const hold = async (k, on) => {
      if (!!held[k] === on) return;
      held[k] = on;
      await (on ? page.keyboard.down(k) : page.keyboard.up(k));
    };
    return {
      words: 'Space', move: (d) => tap(`Arrow${d}`), accept: () => tap('Enter'), back: () => tap('Escape'), pause: () => tap('Escape'),
      push: async (x, y) => { await hold('d', x > 0); await hold('a', x < 0); await hold('w', y > 0); await hold('s', y < 0); },
      grab: () => tap('Space'), leave: () => tap('Enter'), horn: () => tap('h'), pedals: keys(page),
    };
  },
  async solopad(page) {
    await page.evaluate(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
      const pad = { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
      window.__pad = (i, value) => Object.assign(buttons[i], { pressed: value > 0.1, value });
      window.__stick = (x, y) => { pad.axes[0] = x; pad.axes[1] = y; };
      navigator.getGamepads = () => [pad];
    });
    const set = (i, v) => page.evaluate(([b, n]) => window.__pad(b, n), [i, v]);
    const tap = async (i) => { await set(i, 1); await page.waitForTimeout(150); await set(i, 0); await page.waitForTimeout(150); };
    const pedal = { gas: 7, brake: 6 };
    return {
      words: 'stick', move: (d) => tap({ Up: 12, Down: 13, Left: 14, Right: 15 }[d]), accept: () => tap(0), back: () => tap(1), pause: () => tap(9),
      push: (x, y) => page.evaluate(([a, b]) => window.__stick(a, b), [x, -y]), analog: true,
      grab: () => tap(0), leave: () => tap(2), horn: () => tap(3), pedals: [(k) => set(pedal[k], 1), (k) => set(pedal[k], 0)],
    };
  },
  async solotouch(page) {
    const cdp = await page.context().newCDPSession(page);
    const fingers = new Map();
    const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const press = async (k, on) => {
      const b = await page.locator(`[data-action=${k}]`).boundingBox().catch(() => null);
      if (on && !b) return;
      if (on) fingers.set(k, { x: b.x + b.width / 2, y: b.y + b.height / 2, id: k === 'gas' ? 1 : 2 });
      const lifted = fingers.get(k);
      if (!on) fingers.delete(k);
      // A start lists every finger that is down. An end lists the one that lifts.
      await send(on ? 'touchStart' : 'touchEnd', on ? [...fingers.values()] : [lifted].filter(Boolean));
    };
    return {
      words: 'Drag', tap: (sel) => page.tap(`${sel} >> nth=0`), pause: () => page.tap('.pause'), drag: await touchCrane(page).catch(() => null),
      grab: () => page.tap('[data-action=grab]'), leave: () => page.tap('.depart'), horn: () => page.tap('[data-action=horn]'), pedals: [(k) => press(k, true), (k) => press(k, false)],
    };
  },
};
for (const [name, build] of Object.entries(soloists)) {
  if (!wants(name)) continue;
  const touch = name === 'solotouch';
  const page = await open('?debug&quality=low&fast', touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : desktop);
  await hideDebug(page);
  const me = await build(page);
  /** Walks the highlight to a control and presses it, or just taps it. */
  const pick = async (sel, act = true) => {
    const full = `.screen.on ${sel}`;
    if (touch) return act ? me.tap(full) : undefined;
    for (let n = 0; n < 30; n++) {
      const to = await page.evaluate((q) => {
        const goal = document.querySelector(q);
        const now = document.activeElement;
        if (!goal) return 'missing';
        if (goal === now) return 'here';
        const a = now.getBoundingClientRect();
        const b = goal.getBoundingClientRect();
        const dx = b.left + b.width / 2 - a.left - a.width / 2;
        const dy = b.top + b.height / 2 - a.top - a.height / 2;
        const across = b.top < a.bottom && b.bottom > a.top;
        return across || Math.abs(dx) > Math.abs(dy) * 1.3 ? (dx > 0 ? 'Right' : 'Left') : dy > 0 ? 'Down' : 'Up';
      }, full);
      if (to === 'here') return act ? me.accept() : undefined;
      if (to === 'missing') throw new Error(`${sel} is not on this screen`);
      const before = await page.evaluateHandle(() => document.activeElement);
      await me.move(to);
      // Nothing that way: step sideways.
      if (await page.evaluate((b) => b === document.activeElement, before)) await me.move(to === 'Up' || to === 'Down' ? (n % 2 ? 'Left' : 'Right') : n % 2 ? 'Up' : 'Down');
    }
    throw new Error(`Could not reach ${sel}`);
  };
  const steer = async (label, target) => {
    if (touch) return me.drag(label, target);
    const end = Date.now() + 40000;
    while (Date.now() < end) {
      const s = await yard(page);
      const d = target(s);
      if (Math.hypot(d.x, d.y) < 0.13 && s.swing < 0.3) break;
      d.x -= s.lag.x;
      d.y -= s.lag.y;
      // A stick leans as far as it needs to. Keys are all or nothing, so dab at it when it's close.
      const c = (v) => (Math.abs(v) < 0.08 ? 0 : Math.sign(v) * (me.analog ? Math.min(0.28 + Math.abs(v) * 0.3, 1) : 1));
      await me.push(c(d.x), c(d.y));
      if (me.analog) { await page.waitForTimeout(40); continue; }
      await page.waitForTimeout(Math.hypot(d.x, d.y) < 0.8 ? 40 : 60);
      if (Math.hypot(d.x, d.y) < 0.8) { await me.push(0, 0); await page.waitForTimeout(130); }
    }
    await me.push(0, 0);
  };
  const load = async (index, x) => {
    const item = (await yard(page)).items[index];
    await steer('over', (s) => ({ x: item.x - s.hook.x, y: item.y + 1.4 - s.hook.y }));
    await steer('reach', (s) => ({ x: item.x - s.hook.x, y: item.y + 0.6 - s.hook.y }));
    await me.grab();
    await until(page, (s) => s.held === item.kind, 15000);
    await steer('up', (s) => ({ x: 0, y: 4.2 - s.items[index].y }));
    await steer('across', (s) => ({ x: x - s.items[index].x, y: 0 }));
    await steer('down', (s) => ({ x: 0, y: s.landing ? s.landing.y + 0.06 - s.items[index].y : 0 }));
    await me.grab();
    await until(page, (s) => s.held === null, 15000);
    await page.waitForTimeout(500);
  };
  const lesson = () => page.evaluate(() => [document.querySelector('.hint').textContent, document.querySelector('.marker').classList.contains('on')]);

  await pick('[data-do=work]');
  await arrive(page, 'name');
  await pick('[type=submit]');
  await arrive(page, 'load');
  await page.waitForTimeout(900);
  if (touch) me.drag = await touchCrane(page);
  const [words, arrow] = await lesson();
  check('the first delivery starts by itself and points at something', arrow && words.includes(me.words), words);
  await shot(page, `200-${name}-yard`);
  await load(4, -1.1);
  check('then asks for one more', (await lesson())[0].startsWith('One more'), (await lesson())[0]);
  await load(3, -2.05);
  check('and says when to go', (await lesson())[0].startsWith('Good enough'), (await lesson())[0]);
  await page.evaluate(() => {
    const { fx } = window.__game.sound;
    const was = fx.horn.bind(fx);
    window.__toots = 0;
    fx.horn = (v) => { window.__toots++; was(v); };
  });
  await me.leave();
  await arrive(page, 'drive');
  await me.horn();
  await page.waitForTimeout(200);
  check('the horn sounds', (await page.evaluate(() => window.__toots)) === 1);
  await shot(page, `201-${name}-drive`);
  await me.pause();
  await arrive(page, 'paused');
  await pick('[data-do=resume]');
  await arrive(page, 'drive');
  await driveKeys(page, ...me.pedals, [[300, `202-${name}-road`]]);
  await page.waitForTimeout(1900);
  await shot(page, `203-${name}-paid`);
  check('the first delivery is paid', await page.evaluate(() => window.__game.screen === 'delivered' && window.__game.sim.result.total > 50 && window.__game.company.taught));
  // There is always something to watch: if the trip was quiet, say so and carry on.
  if (await page.evaluate(() => window.__game.clip !== null)) {
    const before = await page.evaluate(() => window.__game.sim.truck.chassis.body.getPosition().x);
    await pick('[data-do=replay]');
    await arrive(page, 'replay');
    await page.waitForTimeout(700);
    await shot(page, `204-${name}-replay`);
    await pick('[data-do=back]');
    await arrive(page, 'delivered');
    check('the replay plays and puts the truck back', Math.abs((await page.evaluate(() => window.__game.sim.truck.chassis.body.getPosition().x)) - before) < 0.05);
    await page.waitForTimeout(800);
  } else check('a quiet trip offers no replay', !(await page.isVisible('.screen.on [data-do=replay]')));
  await pick('[data-do=quit]');
  await arrive(page, 'base');
  await pick('[data-do=openWorkshop]');
  await arrive(page, 'workshop');
  await pick('[data-do=testDrive]', false);
  if (touch) await me.tap('.screen.on .back');
  else await me.back();
  await arrive(page, 'base');
  await pick('[data-do=openSettings]');
  await arrive(page, 'settings');
  if (touch) {
    const b = await page.locator('[data-slider=music] .dial').boundingBox();
    await page.touchscreen.tap(b.x + b.width * 0.3, b.y + b.height / 2);
  } else {
    await pick('[data-slider=music]', false);
    for (let i = 0; i < 3; i++) await me.move('Left');
  }
  check('the music slider slides', (await page.evaluate(() => window.__game.settings.music)) === 3);
  for (const tab of ['picture', 'controls', 'keys', 'company']) {
    await pick(`[data-arg=${tab}]`);
    await page.waitForTimeout(200);
    await shot(page, `205-${name}-${tab}`);
  }
  await pick('.back');
  await arrive(page, 'base');
  await pick('[data-do=openBoard]');
  await arrive(page, 'board');
  await pick('.job');
  await arrive(page, 'load');
  check('the next job comes without a lesson', !(await page.isVisible('.skip')));
  await me.pause();
  await arrive(page, 'paused');
  await pick('[data-do=quit]');
  await arrive(page, 'base');
  await page.context().close();
}

// Settings that change how it plays: keys, latch, slow motion, text, motion.
if (wants('options')) {
  const page = await openWith(fleetSave(12, 900, ['pickup']), desktop);
  const click = (sel) => page.click(`.screen.on ${sel} >> nth=0`);
  const set = () => page.evaluate(() => window.__game.settings);
  await click('[data-do=openSettings]');
  await click('[data-arg=keys]');
  await click('[data-arg=gas]');
  await page.keyboard.press('Escape');
  check('Escape leaves a key alone', (await set()).keys.gas === 'KeyD' && (await state(page)).screen === 'settings');
  await click('[data-arg=gas]');
  await page.keyboard.press('a');
  check('two actions swap keys', (await set()).keys.gas === 'KeyA' && (await set()).keys.brake === 'KeyD');
  await click('[data-arg=controls]');
  await click('[data-arg=latch]');
  await click('[data-arg=picture]');
  await click('[data-arg=largeText]');
  await page.waitForTimeout(200);
  await shot(page, '210-large');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForFunction(() => window.__game);
  await hideDebug(page);
  check('settings outlive a refresh', (await set()).latch && (await set()).largeText && (await set()).keys.gas === 'KeyA');
  await page.evaluate(() => window.__game.play('house-move'));
  await arrive(page, 'load');
  await page.evaluate(() => {
    const { sim } = window.__game;
    const at = sim.truck.deck.body.getWorldPoint({ x: -1.1, y: 0.75 });
    sim.cargo[1].body.setTransform(at, 0);
  });
  await page.waitForTimeout(700);
  await page.keyboard.press('Enter');
  await arrive(page, 'drive');
  await page.waitForTimeout(300);
  check('hints use the new key', (await page.textContent('.hint')).includes('Hold A to drive'), await page.textContent('.hint'));
  await page.keyboard.press('a');
  await page.waitForTimeout(900);
  const gas = () => page.evaluate(() => window.__game.sim.truck.throttle);
  check('one press keeps the gas on', (await gas()) > 0.9, `${await gas()}`);
  await page.keyboard.down('d');
  await page.waitForTimeout(500);
  await page.keyboard.up('d');
  await page.waitForTimeout(500);
  check('braking lets go of it', (await gas()) < 0.1, `${await gas()}`);
  // Stand it on its tail and time should stretch, once.
  const tip = () => page.evaluate(() => {
    const { sim } = window.__game;
    const { body } = sim.truck.chassis;
    sim.stats.time = Math.max(sim.stats.time, 3);
    body.setTransform(body.getPosition(), 1.15);
    body.setAngularVelocity(0);
  });
  await tip();
  const slowest = async () => {
    let low = 1;
    for (let i = 0; i < 25; i++) { low = Math.min(low, await page.evaluate(() => window.__game.pace)); await page.waitForTimeout(40); }
    return low;
  };
  const first = await slowest();
  check('a wobble slows time down', first < 0.6, first.toFixed(2));
  await page.waitForTimeout(1200);
  await tip();
  const second = await slowest();
  check('but not twice running', second > 0.9, second.toFixed(2));
  await page.keyboard.press('Escape');
  await click('[data-do=openSettings]');
  await click('[data-arg=picture]');
  await click('[data-arg=calm]');
  const moves = await page.evaluate(() => getComputedStyle(document.querySelector('.card')).transitionDuration);
  check('less motion stops the sliding', Number.parseFloat(moves) < 0.01, moves);
  await page.keyboard.press('Escape');
  check('settings go back to the paused trip', (await state(page)).screen === 'paused');
  await page.context().close();
}

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good');
process.exit(problems.length ? 1 : 0);
