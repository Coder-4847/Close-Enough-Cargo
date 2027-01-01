/**
 * Goes round all 24 routes twice in one sitting and watches for leaks, then takes the graphics
 * context away and gives it back. `node scripts/soak.mjs [url] [outDir]`
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('/')('playwright');
const url = process.argv[2] ?? 'http://localhost:4173/';
const out = process.argv[3] ?? 'soak';
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (what, ok, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what} ${note}`); if (!ok) bad++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${url}?debug&quality=low&fast`);
await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
await page.addStyleTag({ content: '.debug{display:none}' });
// One job for every route.
const jobs = ['melons', 'mill-cafe', 'quarry', 'saloon', 'stunt', 'igloo', 'sawmill', 'classic', 'founder', 'boxes', 'repairs', 'gallery', 'beach-bar', 'sandcastle', 'more-wood', 'ringmaster', 'boxes-again', 'rig', 'hilltop', 'goose', 'hut', 'icecream', 'motors', 'dam'];
const routes = new Set();
const measure = () => page.evaluate(() => { globalThis.gc?.(); return { ...window.__game.renderer.held, heap: Math.round(performance.memory.usedJSHeapSize / 1e5) / 10, nodes: document.querySelectorAll('*').length }; });
const rounds = [];
for (let round = 0; round < 3; round++) {
  for (const id of jobs) {
    await page.evaluate((j) => { window.__before = window.__game.sim; window.__game.play(j); }, id);
    await page.waitForFunction(() => window.__game.screen === 'load' && window.__game.sim !== window.__before, null, { timeout: 30000 });
    routes.add(await page.evaluate(() => window.__game.sim.route.name ?? window.__game.sim.route.id));
    await page.waitForTimeout(350);
  }
  rounds.push(await measure());
  console.log(JSON.stringify(rounds.at(-1)));
}
check('every route was visited', routes.size === 24, `${routes.size}`);
const [, a, b] = rounds;
for (const k of ['geometries', 'textures', 'programs', 'nodes']) check(`${k} stop growing`, b[k] <= a[k] * 1.03 + 2, `${a[k]} then ${b[k]}`);
check('memory stops growing', b.heap < a.heap * 1.12 + 3, `${a.heap} then ${b.heap} MB`);

// The graphics driver goes away and comes back, as it does on phones.
await page.evaluate(() => window.__game.play('quarry'));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/1-before.png` });
await page.evaluate(() => { const c = document.querySelector('canvas'); window.__lose = (c.getContext('webgl2')).getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
await page.waitForTimeout(600);
check('losing the graphics pauses and says so', await page.evaluate(() => window.__game.screen === 'paused' && !!document.querySelector('body > .hint')));
await page.screenshot({ path: `${out}/2-lost.png` });
await page.evaluate(() => window.__lose.restoreContext());
await page.waitForTimeout(3000);
check('getting them back clears the message', await page.evaluate(() => !document.querySelector('body > .hint') && !window.__game.renderer.lost));
await page.keyboard.press('Escape');
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/3-back.png` });

// Any shape of window.
for (const [w, h] of [[500, 300], [2200, 700], [900, 900], [1280, 720]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
  const box = await page.evaluate(() => { const c = document.querySelector('canvas'); return [c.clientWidth, c.clientHeight, c.width / c.height]; });
  check(`fits ${w}x${h}`, box[0] === w && box[1] === h && Math.abs(box[2] - w / h) < 0.05);
}
check('no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(bad ? `\n${bad} problem(s)` : '\nAll good');
process.exit(bad ? 1 : 0);
