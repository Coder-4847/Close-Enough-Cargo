/**
 * Plays a short session in a real Firefox or WebKit (Safari's engine) through WebDriver.
 * `node scripts/browsers.mjs firefox|webkit <driver path> <browser path> [url] [outDir]`, with a display (Xvfb will do).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const [kind, driver, binary, url = 'http://localhost:4173/', out = 'browsers'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = kind === 'firefox' ? 4444 : 4445;
const child = spawn(driver, kind === 'firefox' ? ['--port', port] : [`--port=${port}`], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (what, ok, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${kind}: ${what} ${note}`); if (!ok) bad++; };
const call = async (method, path, body) => {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const { value } = await r.json();
  if (value?.error) throw new Error(`${path}: ${value.error} ${value.message}`);
  return value;
};
await sleep(1200);
const always = kind === 'firefox'
  ? { browserName: 'firefox', 'moz:firefoxOptions': { binary, args: ['--width=1280', '--height=800'], prefs: { 'webgl.force-enabled': true } } }
  : { 'webkitgtk:browserOptions': { binary, args: ['--automation'] } };
let s;
try {
  const session = await call('POST', '/session', { capabilities: { alwaysMatch: always } });
  s = `/session/${session.sessionId}`;
  console.log(kind, session.capabilities.browserVersion);
  const run = (fn, ...args) => call('POST', `${s}/execute/sync`, { script: `return (${fn}).apply(null, arguments)`, args });
  const until = async (fn, what, ms = 40000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await run(fn)) return;
    throw new Error(`Waited too long for ${what}`);
  };
  const keys = { Enter: '\uE007', Escape: '\uE00C' };
  const key = (type, k) => ({ type, value: keys[k] ?? k });
  const act = (actions) => call('POST', `${s}/actions`, { actions: [{ type: 'key', id: 'keys', actions }] });
  const press = async (k) => { await act([key('keyDown', k), { type: 'pause', duration: 80 }, key('keyUp', k)]); await sleep(250); };
  const shot = async (name) => writeFileSync(`${out}/${kind}-${name}.png`, Buffer.from(await call('GET', `${s}/screenshot`), 'base64'));
  const at = (name) => until(`() => window.__game && window.__game.screen === '${name}'`, name);
  const load = async () => {
    await call('POST', `${s}/url`, { url: `${url}?debug&quality=low&fast` });
    await until('() => !!window.__game', 'the game', 60000);
    await run("() => { window.__errors = []; addEventListener('error', (e) => __errors.push(e.message)); const c = document.createElement('style'); c.textContent = '.debug{display:none}'; document.head.append(c); }");
  };
  await load();
  await sleep(1500);
  await shot('1-menu');
  check('starts', (await run('() => window.__game.screen')) === 'menu');
  await press('Enter');
  await at('name');
  await press('Enter');
  await at('load');
  await sleep(1500);
  await shot('2-yard');
  check('sound is unlocked by a key', (await run("() => window.__game.sound.state")) === 'running', await run('() => String(window.__game.sound.state)'));
  // A crate on the truck, without the crane.
  await run('() => { const { sim } = window.__game; sim.cargo[4].body.setTransform(sim.truck.deck.body.getWorldPoint({ x: -1.1, y: 0.75 }), 0); }');
  // On a slow machine it takes a while to settle.
  for (let i = 0; i < 12 && (await run('() => window.__game.screen')) !== 'drive'; i++) {
    await sleep(1200);
    await press('Enter');
  }
  await at('drive');
  await act([key('keyDown', 'd')]);
  const where = () => run('() => window.__game.sim.truck.chassis.body.getPosition().x');
  for (let i = 0; i < 20 && (await where()) < 8; i++) await sleep(500);
  const far = await where();
  await act([key('keyUp', 'd')]);
  check('drives by keyboard', far > 8, `${far.toFixed(0)} m`);
  await shot('3-drive');
  await press('Escape');
  await at('paused');
  await press('Escape');
  await at('drive');
  for (const [job, name] of [['classic', '4-desert'], ['gallery', '5-snow'], ['ringmaster', '6-storm'], ['hut', '7-peaks']]) {
    await run('(j) => window.__game.play(j)', job);
    await sleep(700);
    await at('load');
    await sleep(1800);
    await shot(name);
  }
  check('draws every region without an error', (await run('() => window.__errors.length')) === 0, (await run('() => window.__errors.join()')) || '');
  const gl = await run("() => { const g = document.querySelector('canvas').getContext('webgl2'); return g.getError(); }");
  check('leaves no graphics error', gl === 0, `${gl}`);
  await load();
  check('remembers the company after a reload', await run('() => window.__game.company.named'));
} catch (e) {
  check('finishes', false, e.message);
} finally {
  if (s) await call('DELETE', s).catch(() => {});
  child.kill();
}
console.log(bad ? `\n${bad} problem(s)` : '\nAll good');
process.exit(bad ? 1 : 0);
