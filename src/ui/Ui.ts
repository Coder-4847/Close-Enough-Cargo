import type { Device, MenuCommand } from '../input/InputManager';
import { LOAD_LIMITS } from '../config/cargo';
import { loadZone, overloadMultiplier, type LoadZone, type Payslip } from '../sim/scoring';
import type { TripStats } from '../sim/Simulation';

export type Screen = 'menu' | 'load' | 'drive' | 'paused' | 'finished' | 'delivered';

export interface UiActions {
  /** Go to the yard and load up. */
  deliver(): void;
  testDrive(): void;
  depart(): void;
  reload(): void;
  resume(): void;
  restart(): void;
  quit(): void;
  toggleSound(): void;
  nextQuality(): void;
}

const PROMPTS: Record<Device, readonly (readonly [string, string])[]> = {
  keyboard: [
    ['D', 'Accelerate'],
    ['A', 'Brake, reverse'],
    ['W S', 'Tilt in the air'],
    ['Hold R', 'Restart'],
    ['Esc', 'Pause'],
  ],
  gamepad: [
    ['RT', 'Accelerate'],
    ['LT', 'Brake, reverse'],
    ['Left stick', 'Tilt in the air'],
    ['Hold View', 'Restart'],
    ['Menu', 'Pause'],
  ],
  touch: [
    ['Right pedal', 'Accelerate'],
    ['Left pedal', 'Brake, reverse'],
    ['Arrows', 'Tilt in the air'],
    ['Pause', 'Restart or quit'],
  ],
};

export function formatTime(seconds: number): string {
  // Round first, so 59.96 becomes 1:00.0 and never 0:60.0.
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}

const LOAD_PROMPTS: Record<Device, readonly (readonly [string, string])[]> = {
  keyboard: [
    ['Mouse', 'Move the crane'],
    ['Click', 'Grab, let go'],
    ['Q E', 'Turn'],
    ['Hold R', 'Start over'],
  ],
  gamepad: [
    ['Left stick', 'Move the crane'],
    ['A', 'Grab, let go'],
    ['LB RB', 'Turn'],
    ['Hold View', 'Start over'],
  ],
  touch: [
    ['Drag', 'Move the crane'],
    ['Grab', 'Grab, let go'],
    ['Arrows', 'Turn the cargo'],
  ],
};
const GRAB_KEY: Record<Device, string> = { keyboard: 'Click', gamepad: 'A', touch: 'Tap Grab' };
const DEPART_KEY: Record<Device, string> = { keyboard: 'Enter', gamepad: 'X', touch: '' };
const ZONE_NAME: Record<LoadZone, string> = { safe: 'Safe', overloaded: 'Overloaded', serious: 'Are you serious?' };

export const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

const STAR = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"/></svg>';
const TURN = (flip: boolean): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"${flip ? ' style="transform:scaleX(-1)"' : ''}><path d="M5 12a7 7 0 1 0 2.5-5.3M7.8 2.8v4.2h4.2"/></svg>`;

const CHEVRON = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

const zone = (kg: number): string => `flex:${kg}`;

const TEMPLATE = `
<div class="hud" data-for="load drive finished delivered">
  <div class="tickets">
    <div class="ticket route" data-in="drive finished delivered"><span class="label">Route</span><div class="track"><i></i><b></b></div><span class="value" data-id="percent">0%</span></div>
    <div class="ticket targets" data-in="load"><span class="label" data-id="job"></span><ol data-id="targets"></ol></div>
    <div class="ticket cargo" data-in="drive" data-trip>
      <span><span class="label">Condition</span> <span class="value" data-id="condition"></span></span>
      <span><span class="label">Items</span> <span class="value" data-id="items"></span></span>
      <span><span class="label">Pay</span> <span class="value" data-id="pay"></span></span>
    </div>
    <div class="gap"></div>
    <div class="ticket speed" data-in="drive finished delivered"><span class="value" data-id="speed">0</span><span class="label">km/h</span></div>
    <button class="depart" data-in="load" data-do="depart"><span>Drive off</span><kbd data-id="departKey"></kbd></button>
    <button class="icon pause" data-in="load drive" data-do="pause" aria-label="Pause">${CHEVRON('M8 5v14M16 5v14')}</button>
  </div>
  <div class="notes"><p class="hint" role="status"></p><div class="toasts" aria-live="polite"></div></div>
  <div class="tag" data-in="load"></div>
  <div class="scale" data-in="load">
    <div class="row"><span class="value" data-id="kg"></span><span class="zone" data-id="zone"></span><span class="value right" data-id="worth"></span></div>
    <div class="meter"><i style="${zone(LOAD_LIMITS.safe)}"></i><i class="over" style="${zone(LOAD_LIMITS.serious - LOAD_LIMITS.safe)}"></i><i class="serious" style="${zone(LOAD_LIMITS.max - LOAD_LIMITS.serious)}"></i><b></b></div>
    <div class="row balance"><span class="label">Tail</span><div class="beam"><i></i><b></b></div><span class="label">Nose</span><span class="label right" data-id="balance"></span></div>
  </div>
  <dl class="keys" data-in="load"></dl>
</div>
<div class="touch" data-for="drive">
  <div class="cluster left">
    <div class="pad small" data-action="noseUp" role="button" aria-label="Lift the nose">${CHEVRON('M5 15l7-7 7 7')}</div>
    <div class="pad small" data-action="noseDown" role="button" aria-label="Drop the nose">${CHEVRON('M5 9l7 7 7-7')}</div>
  </div>
  <div class="cluster right">
    <div class="pad pedal" data-action="brake" role="button">Brake</div>
    <div class="pad pedal gas" data-action="gas" role="button">Gas</div>
  </div>
</div>
<div class="touch" data-for="load">
  <div class="cluster left">
    <div class="pad small" data-action="turnLeft" role="button" aria-label="Turn left">${TURN(false)}</div>
    <div class="pad small" data-action="turnRight" role="button" aria-label="Turn right">${TURN(true)}</div>
  </div>
  <div class="cluster right">
    <div class="pad pedal" data-action="grab" role="button" data-id="grabLabel">Grab</div>
  </div>
</div>
<section class="screen" data-for="menu">
  <div class="card">
    <h1>Close Enough Cargo</h1>
    <p class="tagline">We deliver. Mostly.</p>
    <div class="menu">
      <button data-do="deliver" data-first>Make a delivery<small data-id="record"></small></button>
      <button data-do="testDrive">Test drive<small data-id="best"></small></button>
      <button data-do="toggleSound" data-sound></button>
      <button data-do="nextQuality" data-quality></button>
    </div>
    <dl class="prompts"></dl>
    <footer><span data-id="build"></span></footer>
  </div>
</section>
<section class="screen dim" data-for="paused">
  <div class="card narrow">
    <h2>Paused</h2>
    <div class="menu">
      <button data-do="resume" data-first>Resume</button>
      <button data-do="restart" data-id="restartLabel">Restart</button>
      <button data-do="reload" data-id="reloadLabel">Change the load</button>
      <button data-do="toggleSound" data-sound></button>
      <button data-do="nextQuality" data-quality></button>
      <button data-do="quit">Main menu</button>
    </div>
    <dl class="prompts"></dl>
  </div>
</section>
<section class="screen side" data-for="finished">
  <div class="card narrow">
    <h2>Route complete</h2>
    <p class="tagline" data-id="verdict"></p>
    <table><tbody>
      <tr><th>Time</th><td data-id="time"></td></tr>
      <tr><th>Best time</th><td data-id="bestTime"></td></tr>
      <tr><th>Top speed</th><td data-id="top"></td></tr>
      <tr><th>Longest air</th><td data-id="air"></td></tr>
    </tbody></table>
    <div class="menu">
      <button data-do="restart" data-first>Drive again</button>
      <button data-do="quit">Main menu</button>
    </div>
  </div>
</section>
<section class="screen side" data-for="delivered">
  <div class="card narrow slip">
    <h2 data-id="slipTitle"></h2>
    <p class="tagline" data-id="slipNote"></p>
    <div class="stars" role="img">${STAR.repeat(3)}</div>
    <table><tbody data-id="slip"></tbody></table>
    <div class="menu">
      <button data-do="reload" data-first>New load</button>
      <button data-do="restart">Same load again</button>
      <button data-do="quit">Main menu</button>
    </div>
  </div>
</section>
<div class="restart-ring" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19"/><circle class="fill" cx="24" cy="24" r="19" pathLength="1"/></svg><span>Restart</span></div>
<section class="rotate"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="21" y="10" width="22" height="40" rx="4"/><path d="M8 40a26 26 0 0 0 16 16M8 40l-2 8M8 40l8 3"/></svg><h2>Turn your phone sideways</h2><p>The road needs the room.</p></section>
`;

/** All menus and the HUD. Holds no game rules. */
export class Ui {
  private readonly root: HTMLElement;
  private screen: Screen = 'menu';
  private hintText = '';
  private current: Device = 'keyboard';

  private get toastBox(): HTMLElement {
    return this.root.querySelector('.toasts') as HTMLElement;
  }

  constructor(
    root: HTMLElement,
    private readonly actions: UiActions & { pause(): void },
    build: string,
  ) {
    this.root = root;
    root.innerHTML = TEMPLATE;
    this.text('build', build);
    root.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLElement>('[data-do]');
      if (button) this.actions[button.dataset.do as keyof typeof this.actions]();
    });
    root.addEventListener('pointerover', (e) => {
      (e.target as Element).closest<HTMLElement>('.menu button')?.focus();
    });
  }

  get touchRoots(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('.touch')];
  }

  private text(id: string, value: string): void {
    const el = this.root.querySelector(`[data-id="${id}"]`);
    if (el && el.textContent !== value) el.textContent = value;
  }

  show(screen: Screen): void {
    this.screen = screen;
    document.body.dataset.screen = screen;
    this.root.querySelectorAll<HTMLElement>('[data-for]').forEach((el) => {
      const on = (el.dataset.for ?? '').split(' ').includes(screen);
      el.classList.toggle('on', on);
      // Hidden menus must not be reachable by Tab or a screen reader.
      el.inert = !on;
    });
    this.root.querySelectorAll<HTMLElement>('[data-in]').forEach((el) => {
      el.hidden = !(el.dataset.in ?? '').split(' ').includes(screen);
    });
    if (screen !== 'paused') this.toastBox.replaceChildren();
    (document.activeElement as HTMLElement | null)?.blur();
    this.root.querySelector<HTMLElement>(`.screen[data-for="${screen}"] [data-first]`)?.focus();
  }

  menu(command: MenuCommand): void {
    const buttons = [...this.root.querySelectorAll<HTMLElement>(`.screen[data-for="${this.screen}"] .menu button:not([hidden])`)];
    if (buttons.length === 0) return;
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    if (command === 'accept') (buttons[at] ?? buttons[0])?.click();
    else if (command === 'up' || command === 'left') buttons[(Math.max(at, 0) - 1 + buttons.length) % buttons.length]?.focus();
    else if (command === 'down' || command === 'right') buttons[(at + 1) % buttons.length]?.focus();
  }

  device(d: Device): void {
    document.body.dataset.device = d;
    this.current = d;
    this.prompts(this.loading);
    this.text('departKey', DEPART_KEY[d]);
  }

  private loading = false;

  /** Shows the controls for the job in hand. */
  prompts(loading: boolean): void {
    this.loading = loading;
    const html = (list: readonly (readonly [string, string])[]): string =>
      list.map(([key, what]) => `<div><dt>${key}</dt><dd>${what}</dd></div>`).join('');
    const list = html((loading ? LOAD_PROMPTS : PROMPTS)[this.current]);
    this.root.querySelectorAll('.prompts').forEach((el) => (el.innerHTML = list));
    const keys = this.root.querySelector('.keys');
    if (keys) keys.innerHTML = html(LOAD_PROMPTS[this.current]);
  }

  /** Sets up the parts of the HUD that differ between a delivery and a test drive. */
  trip(delivery: boolean, loading: boolean): void {
    document.body.dataset.trip = delivery ? 'delivery' : 'test';
    const button = (id: string): HTMLElement => this.root.querySelector(`[data-id="${id}"]`) as HTMLElement;
    button('reloadLabel').hidden = !delivery || loading;
    button('restartLabel').textContent = !delivery ? 'Restart' : loading ? 'Empty the truck' : 'Restart with this load';
    this.prompts(loading);
  }

  job(name: string, stars: readonly number[]): void {
    this.text('job', name);
    const list = this.root.querySelector('[data-id="targets"]');
    if (list) list.innerHTML = stars.map((s, i) => `<li aria-label="${i + 1} stars for ${money(s)}">${STAR.repeat(i + 1)}${money(s)}</li>`).join('');
  }

  scale(kg: number, worth: number, frontShare: number, ready: boolean): void {
    const zoneNow = loadZone(kg);
    const m = overloadMultiplier(kg);
    this.text('kg', `${kg} kg`);
    this.text('zone', m > 1 ? `${ZONE_NAME[zoneNow]} ×${m.toFixed(2)}` : ZONE_NAME[zoneNow]);
    this.text('worth', money(worth));
    const box = this.root.querySelector('.scale') as HTMLElement;
    box.dataset.zone = zoneNow;
    box.style.setProperty('--kg', String(Math.min(kg / LOAD_LIMITS.max, 1)));
    box.style.setProperty('--front', String(Math.min(Math.max(frontShare / 0.56, 0), 1)));
    this.text('balance', frontShare > 0.32 ? 'Balanced' : frontShare > 0.27 ? 'Tail heavy' : 'Wheelie risk');
    box.classList.toggle('tail', frontShare <= 0.32);
    this.root.querySelector('.depart')?.classList.toggle('ready', ready);
  }

  /** A small label that follows the hook. */
  tag(state: 'grab' | 'drop' | null, x: number, y: number): void {
    const el = this.root.querySelector('.tag') as HTMLElement;
    el.classList.toggle('on', state !== null);
    this.text('grabLabel', state === 'drop' ? 'Let go' : 'Grab');
    if (!state) return;
    const key = state === 'drop' && this.current === 'touch' ? 'Tap Let go' : GRAB_KEY[this.current];
    const text = this.current === 'touch' ? key : `${key} to ${state === 'drop' ? 'let go' : 'grab'}`;
    if (el.textContent !== text) el.textContent = text;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(22px, -50%)`;
  }

  cargo(condition: number, left: number, total: number, pay: number): void {
    this.text('condition', left ? `${Math.round(condition)}%` : '-');
    this.text('items', `${left}/${total}`);
    this.text('pay', money(pay));
  }

  toast(text: string, bad = false): void {
    const el = document.createElement('p');
    el.textContent = text;
    el.className = bad ? 'bad' : '';
    this.toastBox.append(el);
    while (this.toastBox.childElementCount > 3) this.toastBox.firstElementChild?.remove();
    window.setTimeout(() => el.classList.add('gone'), 1900);
    window.setTimeout(() => el.remove(), 2200);
  }

  payslip(p: Payslip, arrived: number, sent: number, condition: number, record: boolean): void {
    this.text('slipTitle', p.cargo === 0 ? 'Well, you arrived' : 'Delivered');
    const lost = sent - arrived;
    const note =
      p.cargo === 0
        ? 'The customer had hoped for cargo.'
        : lost === 0
          ? condition > 97
            ? 'All there, and barely a scratch.'
            : 'All there. Mostly the right shape.'
          : `${arrived} of ${sent} items. Close enough.`;
    this.text('slipNote', record && p.total > 0 ? `${note} Your best yet.` : note);
    const stars = this.root.querySelector('.stars') as HTMLElement;
    stars.setAttribute('aria-label', `${p.stars} of 3 stars`);
    stars.querySelectorAll('.star').forEach((el, i) => el.classList.toggle('won', i < p.stars));
    const rows: [string, string, string?][] = [[`Cargo at ${Math.round(condition)}%`, money(p.cargo)]];
    if (p.overload > 0) rows.push([`Overload ×${p.multiplier.toFixed(2)}`, `+${money(p.overload)}`]);
    if (p.time > 0) rows.push(['Early arrival', `+${money(p.time)}`]);
    if (p.style > 0) rows.push(['Style', `+${money(p.style)}`, p.styles.join(', ')]);
    rows.push(['Total', money(p.total)]);
    const body = this.root.querySelector('[data-id="slip"]') as HTMLElement;
    body.innerHTML = rows
      .map(([a, b, c], i) => `<tr style="--i:${i}"><th>${a}${c ? `<small>${c}</small>` : ''}</th><td>${b}</td></tr>`)
      .join('');
  }

  sound(on: boolean): void {
    this.root.querySelectorAll('[data-sound]').forEach((b) => (b.textContent = on ? 'Sound: on' : 'Sound: off'));
  }

  quality(setting: string, actual: string): void {
    const name = (q: string): string => q.charAt(0).toUpperCase() + q.slice(1);
    const text = setting === 'auto' ? `Auto (${name(actual)})` : name(setting);
    this.root.querySelectorAll('[data-quality]').forEach((b) => (b.textContent = `Graphics: ${text}`));
  }

  records(seconds: number | undefined, delivery: { pay: number; stars: number } | undefined): void {
    this.text('best', seconds === undefined ? '' : `Best time ${formatTime(seconds)}`);
    this.text('record', delivery ? `Best pay ${money(delivery.pay)}, ${delivery.stars} of 3 stars` : '');
  }

  hud(progress: number, speed: number): void {
    const track = this.root.querySelector<HTMLElement>('.track');
    track?.style.setProperty('--p', progress.toFixed(4));
    this.text('percent', `${Math.floor(progress * 100)}%`);
    this.text('speed', String(Math.round(Math.abs(speed) * 3.6)));
  }

  hint(text: string): void {
    if (text === this.hintText) return;
    this.hintText = text;
    const el = this.root.querySelector('.hint');
    // Keep the old words in place while the hint fades out.
    if (el && text) el.textContent = text;
    el?.classList.toggle('on', text !== '');
  }

  restartHold(amount: number): void {
    const ring = this.root.querySelector<HTMLElement>('.restart-ring');
    ring?.classList.toggle('on', amount > 0);
    ring?.style.setProperty('--hold', amount.toFixed(3));
  }

  results(stats: TripStats, best: number, isRecord: boolean): void {
    this.text('verdict', isRecord ? 'New best time.' : 'Arrived in one piece.');
    this.text('time', formatTime(stats.time));
    this.text('bestTime', formatTime(best));
    this.text('top', `${Math.round(stats.topSpeed * 3.6)} km/h`);
    this.text('air', `${stats.longestAir.toFixed(1)} s`);
  }
}
