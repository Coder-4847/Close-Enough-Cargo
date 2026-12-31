// Plays the built game in a real browser: node scripts/playtest.mjs [url] [outDir] [scenario,...]
// Scenarios: keyboard, route, phone, controller, debug. Run them as separate processes to save time.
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
const desktop = { viewport: { width: 1280, height: 720 } };

// Keyboard: menu, drive, tilt, pause, hold R.
if (wants('keyboard')) {
  const page = await open('?debug', desktop);
  await page.addStyleTag({ content: '.debug{display:none}' });
  await page.waitForTimeout(600);
  await shot(page, '01-menu');
  await page.keyboard.press('Enter');
  check('Enter starts the drive', (await state(page)).screen === 'drive');
  await page.keyboard.down('d');
  await page.waitForTimeout(1500);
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
  const page = await open('?autopilot', desktop);
  await page.keyboard.press('Enter');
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
  const page = await open('?debug', phone);
  await page.addStyleTag({ content: '.debug{display:none}' });
  await page.waitForTimeout(400);
  await shot(page, '30-phone-menu');
  await page.tap('[data-do=start]');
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
  const small = await page.$$eval('.pad,.icon', (els) => els.filter((e) => e.offsetWidth < 48 || e.offsetHeight < 48).length);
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
  const page = await open('?debug', desktop);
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
  await press(0);
  check('A starts the drive', (await state(page)).screen === 'drive');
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
  const page = await open('?debug', desktop);
  await page.keyboard.press('Enter');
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

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll good');
process.exit(problems.length ? 1 : 0);
