import { cleanName, newCompany, type Company } from '../company/company';
import { AWARD_IDS } from '../company/awards';
import { DRIVER_IDS } from '../company/crew';
import { PAINTS, TRINKETS } from '../company/style';
import { MAX_LEVEL, NO_UPGRADES, UPGRADE_IDS } from '../company/upgrades';
import { VEHICLE_IDS } from '../config/vehicles';
import { newSettings, readSettings, type Settings } from './settings';

export const SAVE_VERSION = 10;
const KEY = 'close-enough-cargo';
const BACKUP_KEY = `${KEY}.corrupt`;

export interface SaveData {
  version: number;
  settings: Settings;
  /** Best time in seconds, by route id. */
  bestTimes: Record<string, number>;
  /** Best result by delivery route id. */
  deliveries: Record<string, DeliveryRecord>;
  company: Company;
}

export interface DeliveryRecord {
  pay: number;
  stars: number;
}

export const newSave = (): SaveData => ({
  version: SAVE_VERSION, settings: newSettings(), bestTimes: {}, deliveries: {}, company: newCompany(),
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const OLD_STEPS = [0, 3, 8, 16, 28, 44, 60, 80];
const NEW_STEPS = [0, 3, 16, 44, 62, 80, 104, 130];
function rescale(stars: number): number {
  const i = OLD_STEPS.filter((s) => stars >= s).length - 1;
  const [from, to] = [OLD_STEPS[i] ?? 0, OLD_STEPS[i + 1]];
  const [base, top] = [NEW_STEPS[i] ?? 0, NEW_STEPS[i + 1]];
  return to === undefined || top === undefined ? base + stars - from : base + Math.floor(((stars - from) / (to - from)) * (top - base));
}

/** `migrations[n]` upgrades a version n save to n + 1. */
const migrations: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {
  // Phase 2 added deliveries.
  1: (old) => ({ ...old, deliveries: {} }),
  // Phase 3 added graphics quality, which starts on auto.
  2: (old) => old,
  // Phase 4 added the company. Earlier deliveries are paid in full.
  3: (old) => {
    const records = isRecord(old.deliveries) ? Object.values(old.deliveries).filter(isRecord) : [];
    const sum = (key: string): number => records.reduce((s, r) => s + (typeof r[key] === 'number' && Number.isFinite(r[key]) ? Math.max(r[key], 0) : 0), 0);
    return { ...old, company: { money: Math.round(sum('pay')), stars: Math.min(sum('stars'), 3), trips: records.length } };
  },
  // Phase 5 added more vehicles, each with its own parts. Everything bought so far was for the pickup.
  4: (old) => {
    if (!isRecord(old.company)) return old;
    const { upgrades, ...rest } = old.company;
    return { ...old, company: { ...rest, fleet: { pickup: upgrades }, vehicle: 'pickup' } };
  },
  // Phase 6 added boats, which join the fleet like any other vehicle.
  5: (old) => old,
  // Phase 7 added planes, the same way.
  6: (old) => old,
  // Phase 8 added drivers, awards, paint and the daily job. Everyone starts with none.
  7: (old) => old,
  // Phase 9 added more settings, and a first delivery that teaches. Anyone who has delivered before doesn't need it.
  8: (old) => (isRecord(old.company) ? { ...old, company: { ...old.company, taught: old.company.named === true } } : old),
  // Version 1.0 moved the stars each level needs. Everybody keeps their level, and their progress to the next.
  9: (old) => {
    const company = isRecord(old.company) ? old.company : {};
    const stars = typeof company.stars === 'number' ? company.stars : 0;
    return { ...old, company: { ...company, stars: rescale(stars) } };
  },
};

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
  if (isRecord(data.settings)) save.settings = readSettings(data.settings);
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
  if (isRecord(data.company)) readCompany(data.company, save.company);
  return save;
}

/** Takes each good value and leaves the default for the rest. */
function readCompany(from: Record<string, unknown>, to: Company): void {
  const whole = (v: unknown, max: number, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), max) : fallback;
  if (typeof from.name === 'string') to.name = cleanName(from.name);
  to.named = from.named === true;
  to.taught = from.taught === true;
  to.money = whole(from.money, 1e9, to.money);
  to.stars = whole(from.stars, 1e6, to.stars);
  to.reputation = whole(from.reputation, 100, to.reputation);
  to.trips = whole(from.trips, 1e6, to.trips);
  const fleet = isRecord(from.fleet) ? from.fleet : {};
  for (const v of VEHICLE_IDS) {
    const levels = fleet[v];
    if (v !== 'pickup' && !isRecord(levels)) continue;
    const parts = { ...NO_UPGRADES };
    for (const id of UPGRADE_IDS) parts[id] = whole(isRecord(levels) ? levels[id] : 0, MAX_LEVEL, 0);
    to.fleet[v] = parts;
  }
  to.vehicle = VEHICLE_IDS.find((v) => v === from.vehicle && to.fleet[v]) ?? 'pickup';
  const known = <T extends string>(v: unknown, all: readonly T[]): T[] => (Array.isArray(v) ? all.filter((id) => v.includes(id)) : []);
  to.crew = known(from.crew, DRIVER_IDS);
  to.paidAt = whole(from.paidAt, 1e14, 0);
  to.awards = known(from.awards, AWARD_IDS);
  to.wardrobe = known(from.wardrobe, [...PAINTS, ...TRINKETS].map((i) => i.id));
  // Wearing something means owning it.
  const wearing = <T extends string>(v: unknown, all: readonly { readonly id: T; readonly price: number }[], none: T): T =>
    all.find((i) => i.id === v && (i.price === 0 || to.wardrobe.includes(i.id)))?.id ?? none;
  to.paint = wearing(from.paint, PAINTS, 'factory');
  to.trinket = wearing(from.trinket, TRINKETS, 'none');
  to.daily = typeof from.daily === 'string' && /^\d{4}-\d\d-\d\d$/.test(from.daily) ? from.daily : '';
  to.dailies = whole(from.dailies, 1e6, 0);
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
