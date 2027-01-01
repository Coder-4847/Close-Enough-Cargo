import { QUALITY_SETTINGS, type QualitySetting } from '../render/quality';

/** Actions that can be moved to another key. */
export const KEY_ACTIONS = ['gas', 'brake', 'noseUp', 'noseDown', 'grab', 'turnLeft', 'turnRight', 'horn', 'restart'] as const;
export type KeyAction = (typeof KEY_ACTIONS)[number];
export type Keys = Record<KeyAction, string>;
export const DEFAULT_KEYS: Readonly<Keys> = {
  gas: 'KeyD', brake: 'KeyA', noseUp: 'KeyW', noseDown: 'KeyS', grab: 'Space', turnLeft: 'KeyQ', turnRight: 'KeyE', horn: 'KeyH', restart: 'KeyR',
};

/** Everything that slides from 0 to 10. */
export const SLIDERS = ['music', 'effects', 'engine', 'shake', 'pads'] as const;
export type Slider = (typeof SLIDERS)[number];

export interface Settings extends Record<Slider, number> {
  sound: boolean;
  quality: QualitySetting;
  /** Less movement: no slow motion, no screen shake, no sliding menus. */
  calm: boolean;
  largeText: boolean;
  /** One press keeps the gas on. Braking or another press lets go. */
  latch: boolean;
  keys: Keys;
}

const prefersCalm = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const newSettings = (): Settings => ({
  sound: true, quality: 'auto', music: 6, effects: 8, engine: 6, shake: 7, pads: 5, calm: prefersCalm(), largeText: false, latch: false, keys: { ...DEFAULT_KEYS },
});

/** Keys the menus and the browser can't do without. */
const TAKEN = /^(Escape|Enter|Tab|F\d+|Arrow.*|Meta.*|Alt.*|Control.*|CapsLock|ContextMenu|PrintScreen)$/;
export const canBind = (code: string): boolean => code !== '' && code !== 'Unidentified' && !TAKEN.test(code);

/** Moves an action to a key. Whatever was there takes the old one, so nothing is ever left without. */
export function bind(keys: Keys, action: KeyAction, code: string): boolean {
  if (!canBind(code)) return false;
  const other = KEY_ACTIONS.find((a) => a !== action && keys[a] === code);
  if (other) keys[other] = keys[action];
  keys[action] = code;
  return true;
}

const NAMES: Record<string, string> = {
  Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
};
export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');

/** Takes each good value and leaves the default for the rest. */
export function readSettings(from: Record<string, unknown>): Settings {
  const s = newSettings();
  for (const k of ['sound', 'calm', 'largeText', 'latch'] as const) if (typeof from[k] === 'boolean') s[k] = from[k];
  s.quality = QUALITY_SETTINGS.find((q) => q === from.quality) ?? s.quality;
  for (const k of SLIDERS) {
    const v = from[k];
    if (typeof v === 'number' && Number.isFinite(v)) s[k] = Math.min(Math.max(Math.round(v), 0), 10);
  }
  const keys = typeof from.keys === 'object' && from.keys !== null ? (from.keys as Record<string, unknown>) : {};
  const wanted = { ...s.keys };
  for (const a of KEY_ACTIONS) {
    const code = keys[a];
    if (typeof code === 'string' && code.length < 20 && canBind(code)) wanted[a] = code;
  }
  // Two actions on one key can't both work.
  if (new Set(Object.values(wanted)).size === KEY_ACTIONS.length) s.keys = wanted;
  return s;
}
