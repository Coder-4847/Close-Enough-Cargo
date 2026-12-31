import type { DriveInput } from '../sim/Truck';

export type Device = 'keyboard' | 'gamepad' | 'touch';
export type Action = 'gas' | 'brake' | 'noseUp' | 'noseDown' | 'restart';
export type MenuCommand = 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'pause';

/** Kept as data so keys can be remapped later. */
export const KEY_BINDINGS: Record<Action, readonly string[]> = {
  gas: ['KeyD', 'ArrowRight'],
  brake: ['KeyA', 'ArrowLeft'],
  noseUp: ['KeyW', 'ArrowUp'],
  noseDown: ['KeyS', 'ArrowDown'],
  restart: ['KeyR'],
};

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
  Space: 'accept',
  Escape: 'pause',
};

/** Standard-mapping gamepad button numbers. */
const PAD = { a: 0, b: 1, lt: 6, rt: 7, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 } as const;
const DEAD_ZONE = 0.18;

const deadZone = (v: number): number =>
  Math.abs(v) < DEAD_ZONE ? 0 : (v - Math.sign(v) * DEAD_ZONE) / (1 - DEAD_ZONE);

/** Merges keyboard, controller and touch into one driving state. */
export class InputManager {
  device: Device;
  onDevice: ((d: Device) => void) | null = null;
  onMenu: ((c: MenuCommand) => void) | null = null;
  /** The game says when arrows should drive instead of moving through a menu. */
  driving = false;

  private readonly keys = new Set<string>();
  private readonly touch = new Map<number, Action>();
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
  }

  private keyDown(e: KeyboardEvent): void {
    // Leave browser shortcuts and the debug sliders alone.
    if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
    this.setDevice('keyboard');
    const command = MENU_KEYS[e.code];
    if (command) {
      e.preventDefault();
      if (!e.repeat && (!this.driving || command === 'pause')) this.onMenu?.(command);
    }
    this.keys.add(e.code);
  }

  private setDevice(d: Device): void {
    if (d === this.device) return;
    this.device = d;
    this.onDevice?.(d);
  }

  /** Turns an element into a held control. Sliding between pedals works too. */
  bindTouch(root: HTMLElement): void {
    const track = (e: PointerEvent): void => {
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-action]');
      if (hit && root.contains(hit)) this.touch.set(e.pointerId, hit.dataset.action as Action);
      else this.touch.delete(e.pointerId);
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

  private paintTouch(root: HTMLElement): void {
    const active = new Set(this.touch.values());
    root.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      el.classList.toggle('held', active.has(el.dataset.action as Action));
    });
  }

  release(): void {
    this.keys.clear();
    this.touch.clear();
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
      if (!this.driving) {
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
    for (const c of held) if (!previous.has(c)) this.onMenu?.(c as MenuCommand);
  }

  private held(action: Action): boolean {
    if (KEY_BINDINGS[action].some((k) => this.keys.has(k))) return true;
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
    return {
      gas: Math.max(this.held('gas') ? 1 : 0, trigger(PAD.rt)),
      brake: Math.max(this.held('brake') ? 1 : 0, trigger(PAD.lt)),
      tilt: keys !== 0 ? keys : stick,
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
