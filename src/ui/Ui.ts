import type { Device, MenuCommand } from '../input/InputManager';
import type { Company, Outcome } from '../company/company';
import { LEVELS, nextLevel, NAME_IDEAS } from '../company/company';
import type { Contract, RouteId } from '../company/contracts';
import type { Stat, UpgradeId } from '../company/upgrades';
import type { VehicleId } from '../config/vehicles';
import { LOAD_LIMITS } from '../config/cargo';
import type { DeliveryRecord } from '../save/save';
import { DEFAULT_KEYS, keyName, type Keys, type Slider } from '../save/settings';
import type { Route } from '../sim/Route';
import { clauseText, EMERGENCY_SHARE, loadZone, MODIFIERS, overloadMultiplier, seriousFor, type Clause, type LoadZone, type ModifierId, type Payslip } from '../sim/scoring';
import type { TripStats } from '../sim/Simulation';
import { baseNotes, chart, COMPANY_TEMPLATE, fleetTabs, jobCards, money, partCard, regionOf, regionTabs, roadCard, saleCard, upgradeLines } from './companyScreens';
import { deskPage, deskTabs, type Desk } from './officeScreens';
import { settingsPage, settingsTabs, sliderWord, type SettingsView } from './settingsScreen';
import { line as CHEVRON, STAR } from './icons';

export { money };
export type Screen = 'menu' | 'base' | 'board' | 'workshop' | 'map' | 'settings' | 'name' | 'company' | 'load' | 'drive' | 'paused' | 'finished' | 'delivered' | 'replay';

export interface UiActions {
  /** Open the gates, naming the company first if it's new. */
  work(): void;
  openBoard(): void;
  openWorkshop(vehicle?: string): void;
  openMap(): void;
  openName(): void;
  openCompany(): void;
  openDesk(id: string): void;
  hire(id: string): void;
  wearPaint(id: string): void;
  wearTrinket(id: string): void;
  openSettings(): void;
  /** Out of whatever is open. */
  back(): void;
  take(id: string): void;
  chooseVehicle(id: string): void;
  chooseRegion(id: string): void;
  buyVehicle(): void;
  chooseLine(id: string): void;
  chooseRoad(id: string): void;
  buy(): void;
  saveName(name: string): void;
  eraseCompany(): void;
  testDrive(): void;
  depart(): void;
  reload(): void;
  resume(): void;
  restart(): void;
  quit(): void;
  nextQuality(): void;
  openSettingsTab(id: string): void;
  toggle(id: string): void;
  rebind(action: string): void;
  resetKeys(): void;
  /** Moves a slider to a new value, 0 to 10. */
  slide(id: Slider, value: number): void;
  skipLesson(): void;
  replay(): void;
}

const PROMPTS: Record<Device, readonly (readonly [string, string])[]> = {
  keyboard: [
    ['{gas}', 'Accelerate'],
    ['{brake}', 'Brake, reverse'],
    ['{noseUp} {noseDown}', 'Tilt in the air'],
    ['{horn}', 'Horn'],
    ['Hold {restart}', 'Restart'],
    ['Esc', 'Pause'],
  ],
  gamepad: [
    ['RT', 'Accelerate'],
    ['LT', 'Brake, reverse'],
    ['Left stick', 'Tilt in the air'],
    ['Y', 'Horn'],
    ['Hold View', 'Restart'],
    ['Menu', 'Pause'],
  ],
  touch: [
    ['Gas', 'Accelerate'],
    ['Brake', 'Slow down, reverse'],
    ['Arrows', 'Tilt in the air'],
    ['Pause', 'Restart or quit'],
  ],
};

const FLY_PROMPTS: Record<Device, readonly (readonly [string, string])[]> = {
  keyboard: [
    ['{gas}', 'More throttle'],
    ['{brake}', 'Less, then brake'],
    ['{noseUp} {noseDown}', 'Nose up, down'],
    ['{horn}', 'Horn'],
    ['Hold {restart}', 'Restart'],
    ['Esc', 'Pause'],
  ],
  gamepad: [
    ['RT', 'More throttle'],
    ['LT', 'Less, then brake'],
    ['Left stick', 'Nose up, down'],
    ['Y', 'Horn'],
    ['Hold View', 'Restart'],
    ['Menu', 'Pause'],
  ],
  touch: [
    ['Right lever', 'Throttle, brake'],
    ['Left stick', 'Nose up, down'],
    ['Pause', 'Restart or quit'],
  ],
};

/** What kind of thing is being driven, for the words and dials that go with it. */
export type Craft = 'truck' | 'boat' | 'plane';
const CRAFT: Record<Craft, { readonly again: string; readonly depart: string; readonly ends: readonly [string, string]; readonly empty: string }> = {
  truck: { again: 'Drive again', depart: 'Drive off', ends: ['Tail', 'Nose'], empty: 'Empty the truck' },
  boat: { again: 'Sail again', depart: 'Cast off', ends: ['Stern', 'Bow'], empty: 'Empty the boat' },
  plane: { again: 'Fly again', depart: 'Shut the hatch', ends: ['Tail', 'Nose'], empty: 'Empty the plane' },
};

export function formatTime(seconds: number): string {
  // Round first, so 59.96 becomes 1:00.0 and never 0:60.0.
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}

const LOAD_PROMPTS: Record<Device, readonly (readonly [string, string])[]> = {
  keyboard: [
    ['Mouse', 'Or {noseUp} {brake} {noseDown} {gas}'],
    ['Click', 'Or {grab}: grab, let go'],
    ['{turnLeft} {turnRight}', 'Turn'],
    ['Hold {restart}', 'Start over'],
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

const TURN = (flip: boolean): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"${flip ? ' style="transform:scaleX(-1)"' : ''}><path d="M5 12a7 7 0 1 0 2.5-5.3M7.8 2.8v4.2h4.2"/></svg>`;

const TEMPLATE = `
<div class="hud" data-for="load drive finished delivered">
  <div class="tickets">
    <div class="ticket route" data-in="drive finished delivered"><span class="label">Route</span><div class="track"><i></i><b></b></div><span class="value" data-id="percent">0%</span></div>
    <div class="ticket targets" data-in="load"><span class="label" data-id="job"></span><ol data-id="targets"></ol></div>
    <div class="ticket cargo" data-in="drive" data-trip>
      <span><span class="label">Condition</span> <span class="value" data-id="condition"></span></span>
      <span><span class="label">Items</span> <span class="value" data-id="items"></span></span>
      <span><span class="label">Pay</span> <span class="value" data-id="pay"></span></span>
      <span class="water" data-id="hullBox" hidden><span class="label">Plane</span> <span class="value" data-id="hull"></span></span>
      <span class="water high" data-id="iceBox" hidden><span class="label">Ice</span> <span class="value" data-id="ice"></span></span>
      <span class="water" data-id="waterBox" hidden><span class="label">Water</span> <span class="value" data-id="water"></span></span>
      <span class="water" data-id="rushBox" hidden><span class="label">Due in</span> <span class="value" data-id="rush"></span></span>
    </div>
    <div class="gap"></div>
    <div class="ticket speed height" data-in="drive" data-id="heightBox"><span class="value" data-id="height">0</span><span class="label">m up</span></div>
    <div class="ticket speed" data-in="drive finished delivered"><span class="value" data-id="speed">0</span><span class="label">km/h</span></div>
    <button class="skip" data-in="load" data-do="skipLesson">Skip the lesson</button>
    <button class="depart" data-in="load" data-do="depart" data-id="departButton"><span data-id="departLabel">Drive off</span><kbd data-id="departKey"></kbd></button>
    <button class="icon pause" data-in="load drive" data-do="pause" aria-label="Pause">${CHEVRON('M8 5v14M16 5v14')}</button>
  </div>
  <div class="moods" data-in="load drive" aria-hidden="true">${'<div class="mood"><b></b><i></i></div>'.repeat(5)}</div>
  <div class="tag" data-in="load"></div>
  <div class="marker" data-in="load drive" aria-hidden="true">${CHEVRON('M5 9l7 7 7-7')}</div>
  <div class="warning" data-in="drive" role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="birds" d="M2 10c3-3 6-2 10 3 4-5 7-6 10-3-4 0-7 3-10 8-3-5-6-8-10-8z"/><path class="plane" d="M2 12.500l6-1.500 5-7h2.200l-2 7H20l2-2.500h1.500L22.200 13l1.300 4.500H22L20 15h-6.800l2 7H13l-5-7-6-1z"/></svg><b></b></div>
  <div class="scale" data-in="load">
    <div class="row"><span class="value" data-id="kg"></span><span class="zone" data-id="zone"></span><span class="value right" data-id="worth"></span></div>
    <div class="meter"><i></i><i class="over"></i><i class="serious"></i><b></b></div>
    <div class="row balance"><span class="label" data-id="tailLabel">Tail</span><div class="beam"><i></i><b></b></div><span class="label" data-id="noseLabel">Nose</span><span class="label right" data-id="balance"></span></div>
  </div>
  <dl class="keys" data-in="load"></dl>
</div>
<div class="notes"><p class="hint" role="status"></p><div class="toasts" aria-live="polite"></div></div>
<div class="gauge" data-for="drive"><span class="label">Throttle</span><i></i><b></b></div>
<div class="touch" data-for="drive"><div class="pad horn" data-action="horn" role="button" aria-label="Horn">${CHEVRON('M3 10v4h3l9 5V5L6 10zM18.500 9.500a4 4 0 0 1 0 5M8 14.500l1 5')}</div></div>
<div class="touch flight" data-for="drive">
  <div class="cluster left"><div class="slide stick" data-slide="pitch" role="slider" aria-label="Nose up or down" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="0">${CHEVRON('M5 15l7-7 7 7')}<b></b>${CHEVRON('M5 9l7 7 7-7')}</div></div>
  <div class="cluster right"><div class="slide lever" data-slide="throttle" role="slider" aria-label="Throttle" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><span>Throttle</span><i></i><b></b><em>Brake</em></div></div>
</div>
<div class="touch ground" data-for="drive">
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
      <button data-do="work" data-first><span data-id="workLabel"></span><small data-id="record"></small></button>
      <button data-do="testDrive">Test drive<small data-id="best"></small></button>
      <button data-do="openSettings">Settings</button>
    </div>
    <ol class="pitch"><li>Load what you dare</li><li>Get it there</li><li>Get paid for what's left</li></ol>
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
      <button data-do="replay">Watch the replay</button>
      <button data-do="openSettings">Settings</button>
      <button data-do="skipLesson" data-id="skipLabel">Skip the lesson</button>
      <button data-do="quit" data-id="quitLabel"></button>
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
      <button data-do="restart" data-first data-id="againLabel">Drive again</button>
      <button data-do="replay">Watch the replay<small data-clip></small></button>
      <button data-do="quit">Back</button>
    </div>
  </div>
</section>
<section class="screen side" data-for="delivered">
  <div class="card narrow slip">
    <div class="slip-head">
      <h2 data-id="slipTitle"></h2>
      <p class="tagline" data-id="slipNote"></p>
      <div class="stars" role="img">${STAR.repeat(3)}</div>
    </div>
    <table><tbody data-id="slip"></tbody></table>
    <div class="slip-foot">
      <ul class="tidings" data-id="news"></ul>
      <div class="growth"><span data-id="growthTitle"></span><div class="bar"><i data-id="growthBar"></i></div><p class="fine" data-id="growthNote"></p></div>
      <div class="menu">
        <button data-do="quit" data-first>Back to base</button>
        <button data-do="restart" data-id="sameLoad">Same load again</button>
        <button data-do="reload" data-id="newLoad">New load</button>
        <button data-do="replay">Watch the replay<small data-clip></small></button>
      </div>
    </div>
  </div>
</section>
<section class="screen replay" data-for="replay">
  <div class="reel"><b>Replay</b><span data-clip></span><div class="bar"><i data-id="reelBar"></i></div></div>
  <button class="back" data-do="back" data-first>Enough of that</button>
</section>
${COMPANY_TEMPLATE}
<div class="veil" aria-hidden="true"><b></b><span></span></div>
<div class="restart-ring" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19"/><circle class="fill" cx="24" cy="24" r="19" pathLength="1"/></svg><span>Restart</span></div>
<section class="rotate"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="21" y="10" width="22" height="40" rx="4"/><path d="M8 40a26 26 0 0 0 16 16M8 40l-2 8M8 40l8 3"/></svg><h2>Turn your phone sideways</h2><p>The road needs the room.</p></section>
`;

/** All menus and the HUD. Holds no game rules. */
export class Ui {
  private readonly root: HTMLElement;
  private screen: Screen = 'menu';
  private hintText = '';
  private craft: Craft = 'truck';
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
      if (!button) return;
      // A finger still working the brake must not land on the payslip that has just come up.
      if (this.screen === 'delivered' && performance.now() - this.shownAt < 700) return;
      const { do: name, arg = '' } = button.dataset;
      this.onPress?.(button.getAttribute('aria-disabled') === 'true');
      if (name === 'nameIdea') return this.suggestName();
      (this.actions[name as keyof typeof this.actions] as (arg: string) => void)(arg);
    });
    root.querySelector('form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.actions.saveName(this.nameBox.value);
    });
    // While typing, the game's own keys are off, so the box handles leaving by itself.
    this.nameBox.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') this.actions.back();
      else if (e.code === 'ArrowDown') this.menu('down');
      else return;
      e.preventDefault();
    });
    // Sliders: press or drag anywhere along them.
    root.addEventListener('pointerdown', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-slider]');
      if (!el || e.button !== 0) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      const dial = el.querySelector('.dial') as HTMLElement;
      const move = (at: PointerEvent): void => {
        const r = dial.getBoundingClientRect();
        this.slide(el, Math.round(((at.clientX - r.left) / r.width) * 10));
      };
      const end = (): void => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', end);
        el.removeEventListener('pointercancel', end);
      };
      move(e);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    });
    // Only a mouse that really moves takes the highlight, not one resting where a button turns up.
    root.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || (!e.movementX && !e.movementY)) return;
      (e.target as Element).closest<HTMLElement>('.menu button, .dock button, .job, .hand, .swatch')?.focus({ preventScroll: true });
    });
  }

  /** A button was pressed. True if it wouldn't do anything. */
  onPress: ((dead: boolean) => void) | null = null;
  /** The highlight moved. */
  onMove: (() => void) | null = null;

  private slide(el: HTMLElement, to: number): void {
    const v = Math.min(Math.max(to, 0), 10);
    if (v === Number(el.getAttribute('aria-valuenow'))) return;
    const id = el.dataset.slider as Slider;
    el.setAttribute('aria-valuenow', String(v));
    el.setAttribute('aria-valuetext', sliderWord(id, v));
    el.style.setProperty('--v', String(v / 10));
    (el.lastElementChild as HTMLElement).textContent = sliderWord(id, v);
    this.actions.slide(id, v);
  }

  /** What the keys are called now, for every prompt that mentions one. */
  keys: Keys = { ...DEFAULT_KEYS };
  words(text: string): string {
    return text.replace(/\{(\w+)\}/g, (_, a: string) => keyName(this.keys[a as keyof Keys] ?? ''));
  }

  private get nameBox(): HTMLInputElement {
    return this.root.querySelector('[data-id="nameInput"]') as HTMLInputElement;
  }

  private idea = 0;
  private suggestName(): void {
    this.idea = (this.idea + 1) % NAME_IDEAS.length;
    this.nameBox.value = NAME_IDEAS[this.idea] ?? '';
  }

  get touchRoots(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('.touch')];
  }

  private text(id: string, value: string): void {
    const el = this.root.querySelector(`[data-id="${id}"]`);
    if (el && el.textContent !== value) el.textContent = value;
  }

  private shownAt = 0;
  show(screen: Screen): void {
    if (screen !== this.screen) this.shownAt = performance.now();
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
    this.root.querySelector<HTMLElement>(`.screen[data-for="${screen}"] :is([data-first], .tab.chosen)`)?.focus({ preventScroll: true });
    if (screen === 'name' && this.current === 'keyboard') this.nameBox.select();
  }

  private refocus(selector: string): void {
    this.root.querySelector<HTMLElement>(`.screen[data-for="${this.screen}"] ${selector}`)?.focus({ preventScroll: true });
  }

  /** Moves the focus to the nearest control in that direction, wherever it sits on screen. */
  menu(command: MenuCommand): void {
    const list = [...this.root.querySelectorAll<HTMLElement>(`.screen[data-for="${this.screen}"] :is(button, input, li[tabindex], [role='slider']):not([hidden], .none)`)];
    if (list.length === 0) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const now = list[at];
    if (command === 'accept') return (now ?? list[0])?.click();
    if (command !== 'up' && command !== 'down' && command !== 'left' && command !== 'right') return;
    if (!now) return list[0]?.focus();
    if (now.dataset.slider && (command === 'left' || command === 'right')) return this.slide(now, Number(now.getAttribute('aria-valuenow')) + (command === 'left' ? -1 : 1));
    const a = now.getBoundingClientRect();
    const flat = command === 'left' || command === 'right';
    const sign = command === 'down' || command === 'right' ? 1 : -1;
    let best: HTMLElement | undefined;
    let bestScore = Infinity;
    for (const el of list) {
      if (el === now) continue;
      const b = el.getBoundingClientRect();
      const ahead = flat ? (sign > 0 ? b.left - a.right : a.left - b.right) : sign > 0 ? b.top - a.bottom : a.top - b.bottom;
      if (ahead < -8) continue;
      const aside = flat ? Math.max(b.top - a.bottom, a.top - b.bottom, 0) : Math.max(b.left - a.right, a.left - b.right, 0);
      const centre = flat ? Math.abs(b.top + b.height / 2 - a.top - a.height / 2) : Math.abs(b.left + b.width / 2 - a.left - a.width / 2);
      const score = Math.max(ahead, 0) + aside * 3 + centre * 0.1;
      if (score < bestScore) [best, bestScore] = [el, score];
    }
    // Off the end of a list, go round to the other side.
    if (!best && !flat) best = list[(at + sign + list.length) % list.length];
    best?.focus();
    if (best) this.onMove?.();
    best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
      list.map(([key, what]) => `<div><dt>${this.words(key)}</dt><dd>${this.words(what)}</dd></div>`).join('');
    const list = html((loading ? LOAD_PROMPTS : this.craft === 'plane' ? FLY_PROMPTS : PROMPTS)[this.current].map(([key, what]) => [key, this.craft === 'boat' && what === 'Tilt in the air' ? 'Lift, dip the bow' : what] as const));
    this.root.querySelectorAll('.prompts').forEach((el) => (el.innerHTML = list));
    const keys = this.root.querySelector('.keys');
    if (keys) keys.innerHTML = html(LOAD_PROMPTS[this.current]);
  }

  /** Sets up the parts of the HUD that differ between a delivery and a test drive. */
  trip(delivery: boolean, loading: boolean, craft: Craft = 'truck'): void {
    this.craft = craft;
    const words = CRAFT[craft];
    this.text('againLabel', words.again);
    this.text('departLabel', words.depart);
    this.text('tailLabel', words.ends[0]);
    this.text('noseLabel', words.ends[1]);
    (this.root.querySelector('.scale') as HTMLElement).classList.toggle('level', craft !== 'truck');
    (this.root.querySelector('[data-id="waterBox"]') as HTMLElement).hidden = craft !== 'boat';
    (this.root.querySelector('[data-id="hullBox"]') as HTMLElement).hidden = craft !== 'plane';
    (this.root.querySelector('[data-id="iceBox"]') as HTMLElement).hidden = true;
    document.body.dataset.craft = craft;
    document.body.dataset.trip = delivery ? 'delivery' : 'test';
    const button = (id: string): HTMLElement => this.root.querySelector(`[data-id="${id}"]`) as HTMLElement;
    button('reloadLabel').hidden = !delivery || loading;
    button('quitLabel').textContent = delivery ? 'Back to base' : 'Back';
    button('restartLabel').textContent = !delivery ? 'Restart' : loading ? words.empty : 'Restart with this load';
    this.prompts(loading);
  }

  job(name: string, stars: readonly number[]): void {
    this.text('job', name);
    const list = this.root.querySelector('[data-id="targets"]');
    if (list) list.innerHTML = stars.map((s, i) => `<li aria-label="${i + 1} stars for ${money(s)}">${STAR.repeat(i + 1)}${money(s)}</li>`).join('');
  }

  private rated = 0;
  /** `rated` is what the truck is built to carry, which rises with upgrades. */
  scale(kg: number, worth: number, frontShare: number, ready: boolean, rated: number, tariff: number, trailer: boolean, gross = kg, floats = false): void {
    const full = Math.max(LOAD_LIMITS.max, rated * 2.2);
    if (rated !== this.rated) {
      this.rated = rated;
      const parts = [rated, seriousFor(rated) - rated, full - seriousFor(rated)];
      this.root.querySelectorAll<HTMLElement>('.meter i').forEach((el, i) => (el.style.flex = String(parts[i])));
    }
    const zoneNow = loadZone(kg, rated);
    const m = overloadMultiplier(gross, tariff);
    this.text('kg', `${kg < 0 ? '−' : ''}${Math.abs(kg).toLocaleString('en-GB')} kg`);
    this.text('zone', floats ? 'Light enough to float off' : m > 1 ? `${ZONE_NAME[zoneNow]}, pays ×${m.toFixed(2)}` : ZONE_NAME[zoneNow]);
    this.text('worth', money(worth));
    const box = this.root.querySelector('.scale') as HTMLElement;
    box.dataset.zone = floats ? 'serious' : zoneNow;
    box.style.setProperty('--kg', String(Math.min(Math.max(kg / full, 0), 1)));
    if (this.craft !== 'truck') {
      // 0.5 is level. The ends are where the deck goes under, or the plane stops listening.
      const off = Math.abs(frontShare - 0.5);
      const back = frontShare < 0.5;
      const end = CRAFT[this.craft].ends[back ? 0 : 1];
      const worst = this.craft === 'boat' ? `${end} going under` : back ? 'Will rear up' : 'Will dive';
      const [some, lots] = this.craft === 'boat' ? [0.17, 0.34] : [0.2, 0.38];
      box.style.setProperty('--front', String(Math.min(Math.max(frontShare, 0.02), 0.98)));
      this.text('balance', off < some ? (this.craft === 'boat' ? 'Level' : 'Balanced') : off < lots ? `${end} heavy` : worst);
      box.classList.toggle('tail', off >= some);
      this.root.querySelector('.depart')?.classList.toggle('ready', ready);
      return;
    }
    box.style.setProperty('--front', String(Math.min(Math.max(frontShare / 0.56, 0), 0.97)));
    this.text('balance', frontShare > 0.32 ? 'Balanced' : frontShare > 0.27 ? 'Tail heavy' : trailer ? 'Wheels will spin' : 'Wheelie risk');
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

  /** Little labels over cargo that is up to something. */
  moods(list: readonly { readonly text: string; readonly level: number; readonly warn: boolean; readonly x: number; readonly y: number }[]): void {
    this.root.querySelectorAll<HTMLElement>('.mood').forEach((el, i) => {
      const m = list[i];
      el.classList.toggle('on', m !== undefined);
      if (!m) return;
      el.classList.toggle('warn', m.warn);
      const b = el.children[0] as HTMLElement;
      if (b.textContent !== m.text) b.textContent = m.text;
      (el.children[1] as HTMLElement).style.transform = `scaleX(${Math.min(Math.max(m.level, 0), 1).toFixed(3)})`;
      const x = Math.min(Math.max(m.x, 70), window.innerWidth - 70);
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(m.y, 100))}px) translate(-50%, -100%)`;
    });
  }

  /** Seconds left on a rush job, or null when nobody is counting. */
  rush(left: number | null): void {
    (this.root.querySelector('[data-id="rushBox"]') as HTMLElement).hidden = left === null;
    if (left === null) return;
    this.text('rush', left > 0 ? `${Math.ceil(left)} s` : 'Late');
    this.root.querySelector('[data-id="rushBox"]')?.classList.toggle('high', left < 10);
  }

  /** What else came of the trip: odd cargo, then awards. */
  news(story: readonly string[], awards: readonly string[], again: boolean): void {
    const list = this.root.querySelector('[data-id="news"]') as HTMLElement;
    list.replaceChildren(
      ...awards.map((text) => {
        const li = document.createElement('li');
        li.innerHTML = STAR;
        li.append(text);
        return li;
      }),
      ...story.map((text) => {
        const li = document.createElement('li');
        li.className = 'fine';
        li.textContent = text;
        return li;
      }),
    );
    for (const id of ['sameLoad', 'newLoad']) (this.root.querySelector(`[data-id="${id}"]`) as HTMLElement).hidden = !again;
  }

  cargo(condition: number, left: number, total: number, pay: number, extra = 0): void {
    this.text('condition', left ? `${Math.round(condition)}%` : '-');
    this.text('items', extra ? `${left}/${total} +${extra}` : `${left}/${total}`);
    this.text('pay', money(pay));
  }

  /** Share of the way to sinking. */
  water(share: number): void {
    this.text('water', `${Math.round(share * 100)}%`);
    this.root.querySelector('.water')?.classList.toggle('high', share > 0.3);
  }

  /** The dials only a plane has. `slow` is how close the wing is to letting go, 0 to 1. */
  flight(height: number, lever: number, hull: number, ice: number, slow: number): void {
    this.text('height', String(Math.round(height)));
    this.text('hull', `${Math.ceil(hull)}%`);
    this.root.querySelector('[data-id="hullBox"]')?.classList.toggle('high', hull < 60);
    (this.root.querySelector('[data-id="iceBox"]') as HTMLElement).hidden = ice < 0.05;
    this.text('ice', `${Math.round(ice * 100)}%`);
    document.body.style.setProperty('--lever', lever.toFixed(3));
    this.root.querySelector('[data-id="speed"]')?.parentElement?.classList.toggle('stall', slow > 0.5);
  }

  /** Points at something coming the other way. `y` is where on the screen it is, and `x` too once it's in view. */
  warn(kind: 'birds' | 'plane' | null, x = 0, y = 0, seconds = 0): void {
    const el = this.root.querySelector('.warning') as HTMLElement;
    el.classList.toggle('on', kind !== null);
    if (!kind) return;
    el.dataset.kind = kind;
    const text = seconds.toFixed(1);
    const b = el.querySelector('b') as HTMLElement;
    if (b.textContent !== text) b.textContent = text;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-100%, -50%)`;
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

  payslip(p: Payslip, arrived: number, sent: number, condition: number, record: boolean, clause: Clause | null, modifier: ModifierId | null, words: string): void {
    this.text('slipTitle', p.emergency ? 'Emergency landing' : p.cargo === 0 ? 'Well, you arrived' : 'Delivered');
    const lost = sent - arrived;
    const note =
      p.emergency
        ? 'Wrong place, right way up. Part of the pay.'
        : p.cargo === 0
        ? 'The customer had hoped for cargo.'
        : lost === 0
          ? condition > 97
            ? 'All there, and barely a scratch.'
            : 'All there. Mostly the right shape.'
          : `${arrived} of ${sent} items. Close enough.`;
    this.text('slipNote', (words ? `${lost > 0 && p.cargo > 0 && !p.emergency ? `${arrived} of ${sent} items. ` : ''}“${words}”` : note) + (record && p.total > 0 && !p.emergency ? ' Your best yet.' : ''));
    const stars = this.root.querySelector('.stars') as HTMLElement;
    stars.setAttribute('aria-label', `${p.stars} of 3 stars`);
    stars.querySelectorAll('.star').forEach((el, i) => el.classList.toggle('won', i < p.stars));
    const rows: [string, string, string?][] = [p.emergency ? [`Cargo at ${Math.round(condition)}%`, money(p.cargo), `${Math.round(EMERGENCY_SHARE * 100)}% paid, as it's in a field`] : [`Cargo at ${Math.round(condition)}%`, money(p.cargo)]];
    if (p.overload > 0) rows.push([`Heavy load ×${p.multiplier.toFixed(2)}`, `+${money(p.overload)}`]);
    if (p.time > 0) rows.push(['Early arrival', `+${money(p.time)}`]);
    if (p.style > 0) rows.push(['Style', `+${money(p.style)}`, p.styles.join(', ')]);
    if (clause && !p.emergency) rows.push(p.clause > 0 ? ['Extra earned', `+${money(p.clause)}`, clauseText(clause)] : ['Extra missed', '-', clauseText(clause)]);
    if (modifier && !p.emergency) rows.push(p.modifier > 0 ? [MODIFIERS[modifier].name, `+${money(p.modifier)}`] : [`${MODIFIERS[modifier].name}, late`, '-']);
    if (p.reputation > 0) rows.push(['Good name', `+${money(p.reputation)}`]);
    rows.push(['Total', money(p.total)]);
    const body = this.root.querySelector('[data-id="slip"]') as HTMLElement;
    body.innerHTML = rows
      .map(([a, b, c], i) => `<tr style="--i:${i}"><th>${a}${c ? `<small>${c}</small>` : ''}</th><td>${b}</td></tr>`)
      .join('');
  }

  settings(v: SettingsView, focus: string | null): void {
    const page = this.root.querySelector('[data-id="settingsPage"]') as HTMLElement;
    const at = page.scrollTop;
    const now = document.activeElement as HTMLElement | null;
    const { slider, arg, do: what } = now?.dataset ?? {};
    if (!focus && now && page.contains(now)) focus = slider ? `[data-slider="${slider}"]` : arg ? `[data-do="${what}"][data-arg="${arg}"]` : `[data-do="${what}"]`;
    this.fill('settingsTabs', settingsTabs(v));
    this.fill('settingsPage', settingsPage(v));
    page.scrollTop = at;
    this.centre('settingsTabs');
    if (focus) this.refocus(focus);
  }

  /** The first delivery has a way out, and fewer numbers. */
  lesson(on: boolean): void {
    document.body.classList.toggle('lesson', on);
    this.root.querySelectorAll<HTMLElement>('[data-do="skipLesson"]').forEach((b) => b.classList.toggle('none', !on));
    (this.root.querySelector('[data-id="reloadLabel"]') as HTMLElement).classList.toggle('none', on);
  }

  /** An arrow over whatever the lesson is about. */
  marker(at: { readonly x: number; readonly y: number } | null): void {
    const el = this.root.querySelector('.marker') as HTMLElement;
    el.classList.toggle('on', at !== null);
    if (at) el.style.transform = `translate(${Math.round(Math.min(Math.max(at.x, 40), window.innerWidth - 40))}px, ${Math.round(Math.max(at.y, 90))}px) translate(-50%, -100%)`;
  }

  /** Offers the best moment of the trip, if there was one. */
  clip(title: string | null): void {
    this.root.querySelectorAll<HTMLElement>('[data-do="replay"]').forEach((b) => (b.hidden = title === null));
    this.root.querySelectorAll('[data-clip]').forEach((el) => (el.textContent = title ?? ''));
  }

  reel(share: number): void {
    this.bar('reelBar', share);
  }

  /** What the delivery did for the company. */
  growth(c: Company, o: Outcome): void {
    const up = o.levelAfter > o.levelBefore;
    const next = nextLevel(c.stars);
    const level = LEVELS[o.levelAfter - 1];
    this.text('growthTitle', up ? `Level ${o.levelAfter}: ${level?.title ?? ''}` : `Level ${o.levelAfter}`);
    const rep = o.reputation === 0 ? '' : `Reputation ${o.reputation > 0 ? 'up' : 'down'} ${Math.abs(o.reputation)}. `;
    const rest = next.need === null ? '' : `${next.need - next.have} ${next.need - next.have === 1 ? 'star' : 'stars'} to level ${o.levelAfter + 1}.`;
    this.text('growthNote', up ? `New at the base: ${(level?.base ?? '').replace(/^A/, 'a')}.` : rep + rest);
    const box = this.root.querySelector('.growth') as HTMLElement;
    box.classList.toggle('up', up);
    this.bar('growthBar', next.share);
  }

  private bar(id: string, share: number): void {
    (this.root.querySelector(`[data-id="${id}"]`) as HTMLElement).style.transform = `scaleX(${share.toFixed(3)})`;
  }

  private shown = 0;
  private counting = 0;
  /** Rolls the money readout to its new value. */
  private cash(to: number, roll: boolean): void {
    cancelAnimationFrame(this.counting);
    const from = this.shown;
    this.shown = to;
    if (!roll || from === to) return this.text('money', money(to));
    const start = performance.now();
    const tick = (now: number): void => {
      const t = Math.min((now - start) / 450, 1);
      this.text('money', money(from + (to - from) * (1 - (1 - t) ** 3)));
      if (t < 1) this.counting = requestAnimationFrame(tick);
    };
    tick(start);
  }

  base(c: Company, jobs: number, cheapest: number | null, roll = true): void {
    for (const [id, value] of Object.entries(baseNotes(c, jobs, cheapest))) this.text(id, value);
    this.bar('levelBar', nextLevel(c.stars).share);
    this.cash(c.money, roll);
    this.root.querySelector('[data-do="openWorkshop"]')?.classList.toggle('news', cheapest !== null && c.money >= cheapest);
  }

  private fill(id: string, html: string): void {
    const el = this.root.querySelector(`[data-id="${id}"]`);
    if (el) el.innerHTML = html;
  }

  /** Slides a strip of tabs until the chosen one is in the middle. */
  private centre(id: string): void {
    const strip = this.root.querySelector<HTMLElement>(`[data-id="${id}"]`);
    const tab = strip?.querySelector<HTMLElement>('.chosen');
    if (strip && tab) strip.scrollLeft = tab.offsetLeft - strip.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }

  board(jobs: readonly Contract[], routes: readonly Route[], sent: (c: Contract) => VehicleId): void {
    this.fill('jobs', jobCards(jobs, routes, sent));
  }

  /** `focus` says where the highlight goes after the redraw. */
  workshop(c: Company, v: VehicleId, id: UpgradeId, now: readonly Stat[], next: readonly Stat[] | null, focus: 'line' | 'buy' | 'tab' | null): void {
    this.fill('fleet', fleetTabs(c, v));
    this.centre('fleet');
    this.fill('lines', upgradeLines(c, id, v));
    this.fill('part', c.fleet[v] ? partCard(c, id, v, now, next) : saleCard(c, v));
    this.cash(c.money, true);
    if (focus) this.refocus(focus === 'buy' ? '.part button' : focus === 'tab' ? '.tab.chosen' : '.line.chosen');
  }

  map(c: Company, id: RouteId, route: Route, record: DeliveryRecord | undefined, jobs: readonly Contract[], focus: 'pin' | 'tab' | null): void {
    this.fill('regions', regionTabs(c, regionOf(id)));
    this.centre('regions');
    this.fill('chart', chart(c, id, jobs));
    this.fill('road', roadCard(c, id, route, record, jobs));
    if (focus) this.refocus(focus === 'tab' ? '.tab.chosen' : '.pin.chosen');
  }

  office(c: Company, desk: Desk, focus: string | null): void {
    this.fill('desks', deskTabs(c, desk));
    this.fill('desk', deskPage(c, desk));
    this.cash(c.money, true);
    if (focus) this.refocus(focus);
  }

  naming(name: string): void {
    this.nameBox.value = name;
  }

  /** A title card that hides the work of building another road. */
  veil(title: string, note: string, work: () => void): void {
    const el = this.root.querySelector('.veil') as HTMLElement;
    (el.children[0] as HTMLElement).textContent = title;
    (el.children[1] as HTMLElement).textContent = note;
    el.classList.add('on');
    // Two frames, so the card is on screen before the browser gets busy.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        work();
        window.setTimeout(() => el.classList.remove('on'), 350);
      }),
    );
  }

  records(seconds: number | undefined, c: Company): void {
    this.text('best', seconds === undefined ? '' : `Best time ${formatTime(seconds)}`);
    this.text('workLabel', !c.named ? 'Start a company' : c.taught ? 'Open the gates' : 'First delivery');
    this.text('record', c.named ? `${c.name}, ${money(c.money)}` : '');
  }

  hud(progress: number, speed: number): void {
    const track = this.root.querySelector<HTMLElement>('.track');
    track?.style.setProperty('--p', progress.toFixed(4));
    this.text('percent', `${Math.floor(progress * 100)}%`);
    this.text('speed', String(Math.round(Math.abs(speed) * 3.6)));
  }

  hint(raw: string): void {
    const text = this.words(raw);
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
