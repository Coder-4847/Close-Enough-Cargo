import type { CraneInput } from '../sim/Crane';
import { DEFAULT_KEYS, KEY_ACTIONS, type KeyAction, type Keys } from '../save/settings';
import type { DriveInput } from '../sim/Truck';

export type Device = 'keyboard' | 'gamepad' | 'touch';
export type Action = KeyAction;
export type Mode = 'menu' | 'load' | 'drive';
export type MenuCommand = 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'pause' | 'depart';

/** These work whatever the other keys are set to. */
const ALWAYS: Partial<Record<Action, string>> = { gas: 'ArrowRight', brake: 'ArrowLeft', noseUp: 'ArrowUp', noseDown: 'ArrowDown' };

const MENU_KEYS: Record<string, MenuCommand> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'accept',
  NumpadEnter: 'accept',
  Space: 'accept',
  Escape: 'pause',
};

/** Standard-mapping gamepad button numbers. */
const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 } as const;
const DEAD_ZONE = 0.18;
/** Physics steps before a held turn button repeats, and between repeats. */
const TURN_DELAY = 42;
const TURN_REPEAT = 20;

/** The bottom of the throttle lever's slot is the brake. */
export const LEVER_BRAKE = 0.2;

const deadZone = (v: number): number =>
  Math.abs(v) < DEAD_ZONE ? 0 : (v - Math.sign(v) * DEAD_ZONE) / (1 - DEAD_ZONE);

/** Merges keyboard, controller and touch into one driving state. */
export class InputManager {
  device: Device;
  onDevice: ((d: Device) => void) | null = null;
  onMenu: ((c: MenuCommand) => void) | null = null;
  onHorn: (() => void) | null = null;
  /** Any key, tap or button at all. */
  onTouched: (() => void) | null = null;
  /** Which key does what. */
  bindings: Keys = { ...DEFAULT_KEYS };
  /** One press of the accelerator keeps it down. */
  latch = false;
  private latched = false;
  private triggerDown = false;
  /** While set, the next key goes here instead of to the game. Null means never mind. */
  capture: ((code: string | null) => void) | null = null;
  /** What the same keys and buttons mean right now. */
  mode: Mode = 'menu';
  /** Turns a screen position into game metres. Set by the game. */
  toWorld: (x: number, y: number) => { x: number; y: number } = () => ({ x: 0, y: 0 });

  private mouse: { x: number; y: number } | null = null;
  private drag: { id: number; x: number; y: number } | null = null;
  private nudge = { x: 0, y: 0 };
  private grabPending = false;
  private turnPending = 0;
  private turnHeld = 0;
  /** Physics steps the crane keys have been down. */
  private keyFor = 0;

  private readonly keys = new Set<string>();
  private readonly touch = new Map<number, Action>();
  /** Fingers on a lever or a stick, by pointer. */
  private readonly slides = new Map<number, HTMLElement>();
  /** Where a finger is holding the throttle, 0 to 1, or -1 on the brake. */
  private lever: number | null = null;
  private pitch = 0;
  private padHeld = new Set<string>();
  private padIndex = -1;

  constructor() {
    this.device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.release());
    window.addEventListener(
      'pointerdown',
      (e) => this.setDevice(e.pointerType === 'touch' ? 'touch' : 'keyboard'),
      true,
    );
    this.bindCrane();
  }

  private bindCrane(): void {
    window.addEventListener('pointermove', (e) => {
      if (this.mode !== 'load') return;
      if (e.pointerType !== 'touch') {
        this.setDevice('keyboard');
        this.mouse = { x: e.clientX, y: e.clientY };
      } else if (this.drag?.id === e.pointerId) {
        const a = this.toWorld(this.drag.x, this.drag.y);
        const b = this.toWorld(e.clientX, e.clientY);
        // A little faster than the finger, so the whole yard is one swipe wide.
        this.nudge.x += (b.x - a.x) * 1.35;
        this.nudge.y += (b.y - a.y) * 1.35;
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    });
    window.addEventListener('pointerdown', (e) => {
      // Buttons handle themselves. Only the scene itself works the crane.
      if (this.mode !== 'load' || !(e.target instanceof HTMLCanvasElement)) return;
      if (e.pointerType === 'touch') this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      else if (e.button === 0) {
        this.mouse = { x: e.clientX, y: e.clientY };
        this.press('grab');
      }
    });
    const end = (e: PointerEvent): void => {
      if (this.drag?.id === e.pointerId) this.drag = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'load' || !(e.target instanceof HTMLCanvasElement)) return;
        e.preventDefault();
        const now = performance.now();
        // Trackpads send dozens of tiny wheel events for one swipe.
        if (Math.abs(e.deltaY) < 4 || now - this.wheelAt < 130) return;
        this.wheelAt = now;
        this.turnPending += e.deltaY > 0 ? -1 : 1;
      },
      { passive: false },
    );
  }

  private wheelAt = 0;

  /** One-shot actions, remembered until the next physics step picks them up. */
  private press(action: Action): void {
    if (action === 'horn' && this.mode !== 'menu') this.onHorn?.();
    if (action === 'gas' && this.mode === 'drive') this.latched = this.latch && !this.latched;
    if (this.mode !== 'load') return;
    if (action === 'grab') this.grabPending = true;
    else if (action === 'turnLeft') this.turnPending++;
    else if (action === 'turnRight') this.turnPending--;
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.release();
  }

  /** Call once per physics step while loading. */
  crane(): CraneInput {
    const pad = this.pad();
    const axis = (plus: Action, minus: Action): number => (this.held(plus) ? 1 : 0) - (this.held(minus) ? 1 : 0);
    const keyX = axis('gas', 'brake');
    const keyY = axis('noseUp', 'noseDown');
    // A tap nudges. Holding builds up to full speed in half a second.
    this.keyFor = keyX || keyY ? this.keyFor + 1 : 0;
    const ease = Math.min(0.2 + (this.keyFor / 60) ** 2 * 0.8, 1);
    const moveX = keyX * ease || deadZone(pad?.axes[0] ?? 0);
    const moveY = keyY * ease || -deadZone(pad?.axes[1] ?? 0);
    // Keys and sticks take over from the mouse until it moves again.
    if (moveX !== 0 || moveY !== 0 || this.device !== 'keyboard') this.mouse = null;

    const turn =
      axis('turnLeft', 'turnRight') || (pad?.buttons[PAD.lb]?.pressed ? 1 : 0) - (pad?.buttons[PAD.rb]?.pressed ? 1 : 0);
    this.turnHeld = turn === 0 ? 0 : this.turnHeld + 1;
    const repeats = this.turnHeld > TURN_DELAY && (this.turnHeld - TURN_DELAY) % TURN_REPEAT === 0;

    const input: CraneInput = {
      aim: this.mouse ? this.toWorld(this.mouse.x, this.mouse.y) : null,
      moveX,
      moveY,
      nudgeX: this.nudge.x,
      nudgeY: this.nudge.y,
      grab: this.grabPending,
      rotate: this.turnPending + (repeats ? turn : 0),
    };
    this.grabPending = false;
    this.turnPending = 0;
    this.nudge = { x: 0, y: 0 };
    return input;
  }

  private keyDown(e: KeyboardEvent): void {
    // Leave browser shortcuts and the debug sliders alone.
    if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
    this.setDevice('keyboard');
    if (this.capture) {
      e.preventDefault();
      if (!e.repeat) this.capture(e.code === 'Escape' ? null : e.code);
      return;
    }
    const command = MENU_KEYS[e.code];
    if (command || (this.mode !== 'menu' && KEY_ACTIONS.some((a) => this.bound(a, e.code)))) {
      e.preventDefault();
      if (!e.repeat) {
        if (command && (this.mode === 'menu' || command === 'pause')) this.onMenu?.(command);
        else if (this.mode === 'load' && command === 'accept' && e.code.endsWith('Enter')) this.onMenu?.('depart');
      }
    }
    if (!e.repeat) {
      for (const a of ['grab', 'turnLeft', 'turnRight', 'horn', 'gas'] as const) {
        if (this.bound(a, e.code)) this.press(a);
      }
    }
    this.keys.add(e.code);
  }

  private bound(action: Action, code: string): boolean {
    return this.bindings[action] === code || ALWAYS[action] === code;
  }

  private setDevice(d: Device): void {
    if (d === this.device) return;
    this.device = d;
    this.onDevice?.(d);
  }

  /** Turns an element into a held control. Sliding between pedals works too. */
  bindTouch(root: HTMLElement): void {
    const track = (e: PointerEvent): void => {
      const before = this.touch.get(e.pointerId);
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-action]');
      if (hit && root.contains(hit)) this.touch.set(e.pointerId, hit.dataset.action as Action);
      else this.touch.delete(e.pointerId);
      const now = this.touch.get(e.pointerId);
      if (now && now !== before) this.press(now);
      this.paintTouch(root);
    };
    const end = (e: PointerEvent): void => {
      this.touch.delete(e.pointerId);
      this.paintTouch(root);
    };
    root.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.target instanceof Element && e.target.hasPointerCapture(e.pointerId)) {
        e.target.releasePointerCapture(e.pointerId);
      }
      track(e);
    });
    window.addEventListener('pointermove', (e) => {
      if (this.touch.has(e.pointerId)) track(e);
    });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** A lever that stays put, or a stick that springs back. Dragging works from anywhere on it. */
  bindSlides(root: HTMLElement): void {
    const track = (e: PointerEvent, el: HTMLElement): void => {
      const r = el.getBoundingClientRect();
      const up = Math.min(Math.max((r.bottom - e.clientY) / r.height, 0), 1);
      if (el.dataset.slide === 'throttle') this.lever = up < LEVER_BRAKE ? -1 : Math.min((up - LEVER_BRAKE) / (0.94 - LEVER_BRAKE), 1);
      else {
        const v = Math.min(Math.max((up - 0.5) / 0.38, -1), 1);
        this.pitch = Math.abs(v) < 0.08 ? 0 : v;
        el.style.setProperty('--at', this.pitch.toFixed(3));
      }
    };
    root.querySelectorAll<HTMLElement>('[data-slide]').forEach((el) =>
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.slides.set(e.pointerId, el);
        el.classList.add('held');
        track(e, el);
      }),
    );
    window.addEventListener('pointermove', (e) => {
      const el = this.slides.get(e.pointerId);
      if (el) track(e, el);
    });
    const end = (e: PointerEvent): void => {
      const el = this.slides.get(e.pointerId);
      if (el) this.letGo(e.pointerId, el);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  private letGo(id: number, el: HTMLElement): void {
    this.slides.delete(id);
    el.classList.remove('held');
    if (el.dataset.slide === 'throttle') this.lever = null;
    else {
      this.pitch = 0;
      el.style.setProperty('--at', '0');
    }
  }

  private paintTouch(root: HTMLElement): void {
    const active = new Set(this.touch.values());
    root.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      el.classList.toggle('held', active.has(el.dataset.action as Action));
    });
  }

  release(): void {
    this.keys.clear();
    this.touch.clear();
    for (const [id, el] of this.slides) this.letGo(id, el);
    this.mouse = null;
    this.drag = null;
    this.nudge = { x: 0, y: 0 };
    this.grabPending = false;
    this.turnPending = 0;
    this.latched = false;
    document.querySelectorAll('[data-action].held').forEach((el) => el.classList.remove('held'));
  }

  private pad(): Gamepad | null {
    const pads = navigator.getGamepads?.() ?? [];
    let best: Gamepad | null = null;
    for (const p of pads) {
      if (!p?.connected) continue;
      const active = p.buttons.some((b) => b.pressed) || p.axes.slice(0, 2).some((a) => Math.abs(a) > 0.5);
      if (active) {
        this.padIndex = p.index;
        this.setDevice('gamepad');
        this.onTouched?.();
      }
      if (!best || p.index === this.padIndex) best = p;
    }
    return best;
  }

  /** Call once per rendered frame. Sends controller menu commands. */
  poll(): void {
    const pad = this.pad();
    const held = new Set<string>();
    if (pad) {
      const [x = 0, y = 0] = pad.axes;
      const down = (i: number): boolean => pad.buttons[i]?.pressed ?? false;
      if (down(PAD.menu)) held.add('pause');
      if (down(PAD.y) && this.mode !== 'menu') held.add('do:horn');
      if (this.mode === 'load') {
        if (down(PAD.x)) held.add('depart');
        for (const [i, a] of [[PAD.a, 'grab'], [PAD.lb, 'turnLeft'], [PAD.rb, 'turnRight']] as const) {
          if (down(i)) held.add(`do:${a}`);
        }
      } else if (this.mode === 'menu') {
        if (down(PAD.a)) held.add('accept');
        if (down(PAD.b)) held.add('back');
        if (down(PAD.up) || y < -0.6) held.add('up');
        if (down(PAD.down) || y > 0.6) held.add('down');
        if (down(PAD.left) || x < -0.6) held.add('left');
        if (down(PAD.right) || x > 0.6) held.add('right');
      }
    }
    const previous = this.padHeld;
    this.padHeld = held;
    // Remember A across a screen change, so starting a job doesn't also fire the crane.
    if (pad?.buttons[PAD.a]?.pressed) held.add('do:grab').add('accept');
    for (const c of held) {
      if (previous.has(c)) continue;
      if (this.capture) {
        this.capture(null);
        return;
      }
      if (c.startsWith('do:')) this.press(c.slice(3) as Action);
      else if (c !== 'accept' || this.mode === 'menu') this.onMenu?.(c as MenuCommand);
    }
  }

  private held(action: Action): boolean {
    if (this.keys.has(this.bindings[action]) || this.keys.has(ALWAYS[action] ?? '')) return true;
    for (const a of this.touch.values()) if (a === action) return true;
    return false;
  }

  drive(): DriveInput {
    const pad = this.pad();
    const trigger = (i: number): number => pad?.buttons[i]?.value ?? 0;
    // Left or up lifts the nose, right or down drops it. The stronger axis wins.
    const x = deadZone(pad?.axes[0] ?? 0);
    const y = deadZone(pad?.axes[1] ?? 0);
    const stick = -(Math.abs(x) > Math.abs(y) ? x : y);
    const keys = (this.held('noseUp') ? 1 : 0) - (this.held('noseDown') ? 1 : 0);
    const pulled = trigger(PAD.rt) > 0.3;
    if (pulled && !this.triggerDown) this.press('gas');
    this.triggerDown = pulled;
    const brake = Math.max(this.held('brake') ? 1 : 0, trigger(PAD.lt));
    if (brake > 0.1 || !this.latch) this.latched = false;
    return {
      gas: this.latch ? (this.latched ? 1 : 0) : Math.max(this.held('gas') ? 1 : 0, trigger(PAD.rt)),
      brake,
      tilt: keys !== 0 ? keys : this.pitch !== 0 ? this.pitch : stick,
      lever: this.lever,
    };
  }

  get restartHeld(): boolean {
    return this.held('restart') || (this.pad()?.buttons[PAD.view]?.pressed ?? false);
  }

  rumble(strength: number, ms: number): void {
    if (this.device !== 'gamepad') return;
    void this.pad()
      ?.vibrationActuator?.playEffect('dual-rumble', {
        duration: ms,
        strongMagnitude: Math.min(strength, 1),
        weakMagnitude: Math.min(strength * 0.6, 1),
      })
      .catch(() => undefined);
  }
}
