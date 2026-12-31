import type { Device, MenuCommand } from '../input/InputManager';
import type { TripStats } from '../sim/Simulation';

export type Screen = 'menu' | 'drive' | 'paused' | 'finished';

export interface UiActions {
  start(): void;
  resume(): void;
  restart(): void;
  quit(): void;
  toggleSound(): void;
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

const CHEVRON = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

const TEMPLATE = `
<div class="hud" data-for="drive finished">
  <div class="ticket route"><span class="label">Route</span><div class="track"><i></i><b></b></div><span class="value" data-id="percent">0%</span></div>
  <div class="ticket speed"><span class="value" data-id="speed">0</span><span class="label">km/h</span></div>
  <button class="icon pause" data-do="pause" aria-label="Pause">${CHEVRON('M8 5v14M16 5v14')}</button>
  <p class="hint" role="status"></p>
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
<section class="screen" data-for="menu">
  <div class="card">
    <h1>Close Enough Cargo</h1>
    <p class="tagline">We deliver. Mostly.</p>
    <div class="menu">
      <button data-do="start" data-first>Drive</button>
      <button data-do="toggleSound" data-sound></button>
    </div>
    <dl class="prompts"></dl>
    <footer><span data-id="best"></span><span data-id="build"></span></footer>
  </div>
</section>
<section class="screen dim" data-for="paused">
  <div class="card narrow">
    <h2>Paused</h2>
    <div class="menu">
      <button data-do="resume" data-first>Resume</button>
      <button data-do="restart">Restart</button>
      <button data-do="toggleSound" data-sound></button>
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
<div class="restart-ring" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19"/><circle class="fill" cx="24" cy="24" r="19" pathLength="1"/></svg><span>Restart</span></div>
<section class="rotate"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="21" y="10" width="22" height="40" rx="4"/><path d="M8 40a26 26 0 0 0 16 16M8 40l-2 8M8 40l8 3"/></svg><h2>Turn your phone sideways</h2><p>The road needs the room.</p></section>
`;

/** All menus and the HUD. Holds no game rules. */
export class Ui {
  private readonly root: HTMLElement;
  private screen: Screen = 'menu';
  private hintText = '';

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

  get touchRoot(): HTMLElement {
    return this.root.querySelector('.touch') as HTMLElement;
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
    (document.activeElement as HTMLElement | null)?.blur();
    this.root.querySelector<HTMLElement>(`.screen[data-for="${screen}"] [data-first]`)?.focus();
  }

  menu(command: MenuCommand): void {
    const buttons = [...this.root.querySelectorAll<HTMLElement>(`.screen[data-for="${this.screen}"] .menu button`)];
    if (buttons.length === 0) return;
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    if (command === 'accept') (buttons[at] ?? buttons[0])?.click();
    else if (command === 'up' || command === 'left') buttons[(Math.max(at, 0) - 1 + buttons.length) % buttons.length]?.focus();
    else if (command === 'down' || command === 'right') buttons[(at + 1) % buttons.length]?.focus();
  }

  device(d: Device): void {
    document.body.dataset.device = d;
    const html = PROMPTS[d].map(([key, what]) => `<div><dt>${key}</dt><dd>${what}</dd></div>`).join('');
    this.root.querySelectorAll('.prompts').forEach((el) => (el.innerHTML = html));
  }

  sound(on: boolean): void {
    this.root.querySelectorAll('[data-sound]').forEach((b) => (b.textContent = on ? 'Sound: on' : 'Sound: off'));
  }

  best(seconds: number | undefined): void {
    this.text('best', seconds === undefined ? '' : `Best time ${formatTime(seconds)}`);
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
