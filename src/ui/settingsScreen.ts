import { DEFAULT_KEYS, KEY_ACTIONS, keyName, type KeyAction, type Settings, type Slider } from '../save/settings';
import { tab } from './companyScreens';

export type SettingsTab = 'sound' | 'picture' | 'controls' | 'keys' | 'company';
export const SETTINGS_TABS: readonly SettingsTab[] = ['sound', 'picture', 'controls', 'keys', 'company'];

export type Toggle = 'sound' | 'calm' | 'largeText' | 'latch';
export const TOGGLES: readonly Toggle[] = ['sound', 'calm', 'largeText', 'latch'];

export const ACTION_NAME: Record<KeyAction, string> = {
  gas: 'Accelerate', brake: 'Brake, reverse', noseUp: 'Nose or hook up', noseDown: 'Nose or hook down', grab: 'Grab, let go',
  turnLeft: 'Turn cargo left', turnRight: 'Turn cargo right', horn: 'Horn', restart: 'Restart (hold)',
};

export interface SettingsView {
  readonly settings: Settings;
  readonly tab: SettingsTab;
  readonly quality: string;
  /** The action waiting for a key. */
  readonly waiting: KeyAction | null;
  /** Asked to erase once already. */
  readonly sure: boolean;
  /** False in the middle of a trip, when there is no starting again. */
  readonly canErase: boolean;
}

const row = (what: string, arg: string, name: string, note: string, value: string): string =>
  `<button class="hand" data-do="${what}" data-arg="${arg}"><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span><span class="deal"><b>${value}</b></span></button>`;

const toggle = (s: Settings, id: Toggle, name: string, note: string, words: readonly [string, string] = ['Off', 'On']): string => row('toggle', id, name, note, words[s[id] ? 1 : 0]);

export const sliderWord = (id: Slider, v: number): string => (v === 0 && id !== 'pads' ? 'Off' : id === 'pads' ? `${80 + v * 4}%` : String(v));

const slider = (s: Settings, id: Slider, name: string): string =>
  `<div class="hand slider" role="slider" tabindex="0" data-slider="${id}" aria-label="${name}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${s[id]}" aria-valuetext="${sliderWord(id, s[id])}" style="--v:${s[id] / 10}"><b>${name}</b><span class="dial"><i></i></span><b class="deal">${sliderWord(id, s[id])}</b></div>`;

export function settingsTabs(v: SettingsView): string {
  const names: Record<SettingsTab, string> = { sound: 'Sound', picture: 'Picture', controls: 'Controls', keys: 'Keys', company: 'Start again' };
  return SETTINGS_TABS.filter((t) => t !== 'company' || v.canErase).map((t) => tab('openSettingsTab', t, names[t], '', t === v.tab, false)).join('');
}

export function settingsPage(v: SettingsView): string {
  const { settings: s } = v;
  switch (v.tab) {
    case 'sound':
      return toggle(s, 'sound', 'Sound', '') + slider(s, 'music', 'Music') + slider(s, 'effects', 'Effects') + slider(s, 'engine', 'Engine and tyres');
    case 'picture':
      return row('nextQuality', '', 'Graphics', 'Auto picks what runs smoothly', v.quality) + toggle(s, 'largeText', 'Larger text', '') + toggle(s, 'calm', 'Less motion', 'No slow motion, shake or sliding') + slider(s, 'shake', 'Screen shake');
    case 'controls':
      return toggle(s, 'latch', 'Accelerator', 'Press once: brake, or press again, to let go', ['Hold', 'Press once']) + slider(s, 'pads', 'Size of touch buttons');
    case 'keys':
      return `<div class="bindings">${KEY_ACTIONS.map((a) => {
        const waiting = v.waiting === a;
        return `<button class="hand${waiting ? ' waiting' : ''}" data-do="rebind" data-arg="${a}"><b>${ACTION_NAME[a]}</b><kbd class="deal">${waiting ? 'Press a key' : keyName(s.keys[a])}</kbd></button>`;
      }).join('')}</div>${KEY_ACTIONS.some((a) => s.keys[a] !== DEFAULT_KEYS[a]) ? '<button class="hand" data-do="resetKeys"><b>Put the keys back</b></button>' : ''}<p class="fine">Arrow keys always drive too. Esc always pauses.</p>`;
    default:
      return `<p class="fine">Erases the money, vehicles, awards and best deliveries. Settings stay.</p>${row('eraseCompany', '', v.sure ? 'Really erase everything?' : 'Start a new company', '', v.sure ? 'Erase' : '')}`;
  }
}
