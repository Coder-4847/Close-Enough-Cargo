import { QUALITY_SETTINGS, type QualitySetting } from '../render/quality';

export const SAVE_VERSION = 3;
const KEY = 'close-enough-cargo';
const BACKUP_KEY = `${KEY}.corrupt`;

export interface SaveData {
  version: number;
  settings: { sound: boolean; quality: QualitySetting };
  /** Best time in seconds, by route id. */
  bestTimes: Record<string, number>;
  /** Best result by delivery route id. */
  deliveries: Record<string, DeliveryRecord>;
}

export interface DeliveryRecord {
  pay: number;
  stars: number;
}

export const newSave = (): SaveData => ({ version: SAVE_VERSION, settings: { sound: true, quality: 'auto' }, bestTimes: {}, deliveries: {} });

/** `migrations[n]` upgrades a version n save to n + 1. */
const migrations: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {
  // Phase 2 added deliveries.
  1: (old) => ({ ...old, deliveries: {} }),
  // Phase 3 added graphics quality, which starts on auto.
  2: (old) => old,
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads any JSON into a valid save. Returns null if it can't be trusted. */
export function parseSave(text: string): SaveData | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || typeof raw.version !== 'number') return null;
  // A save from a newer build must not be silently downgraded.
  if (raw.version > SAVE_VERSION) return null;
  for (let v = raw.version; v < SAVE_VERSION; v++) {
    const migrate = migrations[v];
    if (!migrate) return null;
    raw = { ...migrate(raw as Record<string, unknown>), version: v + 1 };
  }
  const data = raw as Record<string, unknown>;
  const save = newSave();
  if (isRecord(data.settings) && typeof data.settings.sound === 'boolean') {
    save.settings.sound = data.settings.sound;
  }
  if (isRecord(data.settings)) {
    const { quality } = data.settings;
    const known = QUALITY_SETTINGS.find((q) => q === quality);
    if (known) save.settings.quality = known;
  }
  if (isRecord(data.bestTimes)) {
    for (const [id, time] of Object.entries(data.bestTimes)) {
      if (typeof time === 'number' && Number.isFinite(time) && time > 0) save.bestTimes[id] = time;
    }
  }
  if (isRecord(data.deliveries)) {
    for (const [id, r] of Object.entries(data.deliveries)) {
      if (!isRecord(r) || typeof r.pay !== 'number' || typeof r.stars !== 'number') continue;
      if (!Number.isFinite(r.pay) || r.pay < 0 || !Number.isInteger(r.stars) || r.stars < 0 || r.stars > 3) continue;
      save.deliveries[id] = { pay: r.pay, stars: r.stars };
    }
  }
  return save;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Storage can be missing or blocked, so every access is guarded. */
export function loadSave(store: () => Store = () => window.localStorage): SaveData {
  try {
    const s = store();
    const text = s.getItem(KEY);
    if (text === null) return newSave();
    const save = parseSave(text);
    if (save) return save;
    s.setItem(BACKUP_KEY, text);
  } catch {
    // Private browsing: play on without saving.
  }
  return newSave();
}

export function writeSave(save: SaveData, store: () => Store = () => window.localStorage): boolean {
  try {
    store().setItem(KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}
