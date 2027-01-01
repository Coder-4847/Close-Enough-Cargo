/** Takes the README pictures, the social preview and the icon sizes from a running build. `node scripts/pictures.mjs [url]` */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:4173/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const svg = readFileSync('public/icons/icon.svg', 'utf8');
for (const n of [180, 192, 512]) {
  const p = await b.newPage({ viewport: { width: n, height: n } });
  await p.setContent(`<style>body{margin:0}svg{display:block;width:${n}px}</style>${svg}`);
  await p.screenshot({ path: `public/icons/icon-${n}.png` });
  await p.close();
}
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(`${url}?debug&quality=high&fast`);
await p.waitForFunction(() => window.__game);
await p.addStyleTag({ content: '.debug{display:none}' });
await p.waitForTimeout(800);
/** Plays a job by robot for some seconds, then draws it once at full size. */
const shot = async (path, job, seconds, setup = '') => {
  await p.evaluate((j) => { window.__game.renderer.scale = 0.35; window.__game.renderer.resize(); if (j) window.__game.play(j); }, job);
  await p.waitForTimeout(900);
  await p.evaluate((setup) => {
    const { sim } = window.__game;
    new Function('sim', setup)(sim);
    for (let i = 0; i < 200; i++) sim.step({ gas: 0, brake: 0, tilt: 0 });
  }, setup);
  if (seconds) {
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => window.__game.screen === 'drive');
  }
  await p.evaluate((seconds) => {
    const g = window.__game;
    const { sim } = g;
    for (let i = 0; i < seconds * 120; i++) { sim.step(g.autopilot(sim)); if (i % 2) g.renderer.step(sim); }
    // Time for hatches to shut, which is drawn rather than simulated.
    for (let i = 0; i < 25; i++) g.renderer.render(sim, 1, 0.1);
    g.renderer.cut(sim, false);
    g.renderer.scale = 1;
    g.renderer.resize();
  }, seconds);
  await p.waitForFunction(() => getComputedStyle(document.querySelector('.veil')).opacity === '0');
  await p.waitForTimeout(900);
  await p.screenshot({ path, type: 'jpeg', quality: 84 });
};
/** A heap: everything up to this heavy, in rows, until it is this high. */
const pile = (most, high) => `const d = sim.truck.deck, b = sim.truck.spec.bed; let x = b.to - 0.2, y = 0.1, top = 0; for (const c of [...sim.cargo].filter((c) => c.def.mass <= ${most}).sort((a, z) => z.def.mass - a.def.mass)) { const [w, h] = c.def.size; if (x - w < b.from) { x = b.to - 0.3; y += top; top = 0; if (y > ${high}) break; } c.body.setTransform(d.body.getWorldPoint({ x: x - w / 2, y: y + h / 2 }), 0); x -= w + 0.06; top = Math.max(top, h + 0.05); }`;
if (process.argv[3] !== 'social') {
  await p.evaluate(() => { window.__game.renderer.scale = 1; window.__game.renderer.resize(); });
  await p.waitForTimeout(3500);
  await p.screenshot({ path: 'docs/title.jpg', type: 'jpeg', quality: 84 });
  await shot('docs/load.jpg', 'house-move', 0);
  await shot('docs/drive.jpg', 'gallery', 9, pile(9999, 3));
  await shot('docs/sail.jpg', 'ringmaster', 12, pile(9999, 3));
  await shot('docs/fly.jpg', 'hut', 15, pile(90, 0.5));
}
await shot('public/social.jpg', 'house-move', 5, pile(100, 1.6));
await p.addStyleTag({ content: '#ui{display:none}.sign{position:fixed;left:48px;top:48px;padding:30px 38px 26px;background:#f4ecda;border-radius:4px;outline:1px solid #cfc2a6;outline-offset:-9px;color:#2a2622;box-shadow:0 18px 50px rgb(42 38 34/.3)}.sign b{display:block;font:800 78px/.94 Inter,Arial,sans-serif;text-transform:uppercase}.sign i{display:block;margin-top:14px;font:500 27px Inter,Arial,sans-serif;color:#6b6156}' });
await p.evaluate(() => { const d = document.createElement('div'); d.className = 'sign'; d.innerHTML = '<b>Close<br>Enough<br>Cargo</b><i>We deliver. Mostly.</i>'; document.body.append(d); window.__game.renderer.cut(window.__game.sim, true); window.__game.renderer.menuShift = 0.24; window.__game.renderer.settleShift(); });
await p.waitForTimeout(900);
await p.screenshot({ path: 'public/social.jpg', type: 'jpeg', quality: 86 });
await b.close();
