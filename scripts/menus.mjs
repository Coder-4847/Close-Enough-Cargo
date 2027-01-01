/**
 * Opens every menu, and buys every vehicle and every level of every part through the workshop itself.
 * Then hides the tab mid-drive, and takes the graphics away. `node scripts/menus.mjs [url] [outDir]`
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url = 'http://localhost:4173/', out = 'menus'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/context/i.test(m.text()) && errors.push(m.text()));
let bad = 0;
const check = (what, ok, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what} ${note}`); if (!ok) bad++; };
const at = (s) => page.waitForFunction((x) => window.__game.screen === x, s, { timeout: 20000 });
const click = (s) => page.click(`.screen.on ${s}`);
await page.goto(`${url}?debug&quality=low&fast`);
await page.waitForFunction(() => window.__game);
await page.addStyleTag({ content: '.debug{display:none}' });
await page.evaluate(() => Object.assign(window.__game.company, { named: true, taught: true, stars: 150, money: 1e7, trips: 5 }));
await page.keyboard.press('Enter');
await at('base');
await click('[data-do=openWorkshop]');
await at('workshop');
const vehicles = await page.$$eval('.screen.on [data-do=chooseVehicle]', (l) => l.map((e) => e.dataset.arg));
check('the workshop has eight vehicles', vehicles.length === 8, vehicles.join());
for (const v of vehicles) {
  await click(`[data-do=chooseVehicle][data-arg=${v}]`);
  await page.waitForFunction((x) => window.__game.sim.vehicle === x, v, { timeout: 20000 });
  await page.waitForTimeout(250);
  if (await page.$('.screen.on [data-do=buyVehicle]')) await click('[data-do=buyVehicle]');
  // Straight clicks in the page: two hundred and forty of them by mouse would take all day.
  const odd = await page.evaluate(() => {
    const on = (s) => document.querySelector(`.screen.on ${s}`);
    const wrong = [];
    for (const id of [...document.querySelectorAll('.screen.on [data-do=chooseLine]')].map((e) => e.dataset.arg)) {
      on(`[data-do=chooseLine][data-arg=${id}]`).click();
      for (let n = 1; n <= 5; n++) {
        const button = on('[data-do=buy]');
        if (!button) { wrong.push(`${id} ${n} has no button`); break; }
        button.click();
        if (/NaN|undefined|Infinity/.test(on('').innerText ?? '')) wrong.push(`${id} ${n} says something odd`);
      }
    }
    return wrong;
  });
  const fitted = await page.evaluate((x) => Object.values(window.__game.company.fleet[x] ?? {}).join(''), v);
  await page.waitForTimeout(350);
  check(`${v}: every part, all five levels`, fitted === '555555' && odd.length === 0, `${fitted} ${odd.join('; ')}`);
  await page.screenshot({ path: `${out}/full-${v}.png` });
}
await page.keyboard.press('Escape');
await at('base');
for (const [button, screen] of [['openBoard', 'board'], ['openMap', 'map'], ['openCompany', 'company'], ['openSettings', 'settings']]) {
  await click(`[data-do=${button}]`);
  await at(screen);
  // Every tab on it, by its place in the row, because each click redraws the row.
  const tabs = await page.$$eval('.screen.on .tab', (l) => l.length);
  for (let i = 0; i < tabs; i++) await page.evaluate((n) => document.querySelectorAll('.screen.on .tab')[n].click(), i);
  const text = await page.evaluate(() => document.querySelector('.screen.on').innerText);
  check(`${screen} opens, with ${tabs} tabs`, text.length > 30 && !/NaN|undefined/.test(text));
  await page.keyboard.press('Escape');
  await at('base');
}
await page.evaluate(() => window.__game.play('house-move'));
await at('load');
await page.evaluate(() => { const { sim } = window.__game; sim.cargo[9].body.setTransform(sim.truck.deck.body.getWorldPoint({ x: -1, y: 0.8 }), 0); for (let i = 0; i < 120; i++) sim.step({ gas: 0, brake: 0, tilt: 0 }); });
await page.keyboard.press('Enter');
await at('drive');
await page.keyboard.down('d');
await page.waitForTimeout(900);
const hide = (on) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, on);
await hide(true);
await page.waitForTimeout(300);
const away = await page.evaluate(() => [window.__game.screen, window.__game.sound.state]);
check('hiding the tab pauses and goes quiet', away[0] === 'paused' && away[1] !== 'running', away.join());
await hide(false);
await page.waitForTimeout(300);
const back = await page.evaluate(() => [window.__game.screen, window.__game.sound.state]);
check('coming back stays paused, with sound', back[0] === 'paused' && back[1] === 'running', back.join());
await page.keyboard.up('d');
await page.keyboard.press('Escape');
await at('drive');
await page.evaluate(() => { window.__lose = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
await page.waitForSelector('body > .hint');
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/lost.png` });
const box = await page.$eval('body > .hint', (e) => e.getBoundingClientRect().toJSON());
check('the lost graphics message is on screen', box.left > 0 && box.right < 1280 && box.top > 0, `${box.left.toFixed(0)} to ${box.right.toFixed(0)}`);
await page.evaluate(() => window.__lose.restoreContext());
await page.waitForFunction(() => !document.querySelector('body > .hint'), null, { timeout: 15000 });
check('and goes when they return', true);
check('no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await b.close();
console.log(bad ? `\n${bad} problem(s)` : '\nAll good');
process.exit(bad ? 1 : 0);
