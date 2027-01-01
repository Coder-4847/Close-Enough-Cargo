import { describe, expect, it } from 'vitest';
import { newCompany } from '../src/company/company';
import { NO_UPGRADES } from '../src/company/upgrades';
import { loadSave, newSave, parseSave, SAVE_VERSION, writeSave } from '../src/save/save';
import { bind, canBind, DEFAULT_KEYS, keyName, newSettings } from '../src/save/settings';
import { formatTime } from '../src/ui/Ui';

function memory(initial?: string): { map: Map<string, string>; get: () => Pick<Storage, 'getItem' | 'setItem'> } {
  const map = new Map<string, string>(initial === undefined ? [] : [['close-enough-cargo', initial]]);
  return { map, get: () => ({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) }) };
}

describe('save', () => {
  it('round-trips', () => {
    const m = memory();
    const save = newSave();
    save.settings.sound = false;
    save.bestTimes['proving-ground'] = 41.25;
    expect(writeSave(save, m.get)).toBe(true);
    expect(loadSave(m.get)).toEqual(save);
  });

  it('recovers from a corrupted save and keeps a copy', () => {
    const m = memory('{"version":1,"sett');
    expect(loadSave(m.get)).toEqual(newSave());
    expect(m.map.get('close-enough-cargo.corrupt')).toBe('{"version":1,"sett');
  });

  it('drops bad values and refuses newer versions', () => {
    expect(parseSave('{"version":1,"bestTimes":{"a":-1,"b":"x","c":9}}')?.bestTimes).toEqual({ c: 9 });
    expect(parseSave(JSON.stringify({ version: SAVE_VERSION + 1 }))).toBeNull();
  });

  it('upgrades a Phase 1 save without losing anything', () => {
    const old = '{"version":1,"settings":{"sound":false},"bestTimes":{"proving-ground":44.5}}';
    expect(parseSave(old)).toEqual({
      version: SAVE_VERSION, settings: { ...newSettings(), sound: false }, bestTimes: { 'proving-ground': 44.5 }, deliveries: {}, company: newCompany(),
    });
  });

  it('upgrades a Phase 4 save: parts already bought stay on the pickup', () => {
    const old = { version: 4, settings: { sound: false, quality: 'high' }, bestTimes: {}, deliveries: { 'mill-lane': { pay: 900, stars: 3 } }, company: { name: 'Bump & Sons', named: true, money: 1234, stars: 17, reputation: 66, trips: 9, upgrades: { engine: 3, suspension: 0, grip: 2, brakes: 5, capacity: 1, straps: 4 } } };
    const save = parseSave(JSON.stringify(old))!;
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.company).toMatchObject({ name: 'Bump & Sons', named: true, money: 1234, stars: 45, reputation: 66, trips: 9, fleet: { pickup: old.company.upgrades }, vehicle: 'pickup' });
    expect(save.deliveries).toEqual(old.deliveries);
  });

  it('keeps every vehicle, and drops ones it has never heard of', () => {
    const save = newSave();
    save.company.fleet.flatbed = { ...save.company.fleet.pickup, straps: 2 };
    save.company.vehicle = 'flatbed';
    expect(parseSave(JSON.stringify(save))).toEqual(save);
    const odd = JSON.parse(JSON.stringify(save));
    odd.company.fleet = { pickup: null, submarine: { engine: 5 }, artic: 'yes' };
    odd.company.vehicle = 'submarine';
    expect(parseSave(JSON.stringify(odd))!.company).toMatchObject({ fleet: { pickup: { engine: 0 } }, vehicle: 'pickup' });
  });

  it('upgrades a Phase 2 save and ignores unknown graphics settings', () => {
    const old = '{"version":2,"settings":{"sound":false},"bestTimes":{"a":9},"deliveries":{"mill-lane":{"pay":634,"stars":2}}}';
    expect(parseSave(old)).toEqual({
      version: SAVE_VERSION, settings: { ...newSettings(), sound: false }, bestTimes: { a: 9 }, deliveries: { 'mill-lane': { pay: 634, stars: 2 } },
      // Past work is paid for.
      company: { ...newCompany(), money: 634, stars: 2, trips: 1 },
    });
    expect(parseSave('{"version":3,"settings":{"quality":"ultra"}}')?.settings.quality).toBe('ultra');
    expect(parseSave('{"version":3,"settings":{"quality":"silly"}}')?.settings.quality).toBe('auto');
  });

  it('keeps good delivery records and drops broken ones', () => {
    const text = '{"version":2,"deliveries":{"a":{"pay":500,"stars":2},"b":{"pay":"x","stars":1},"c":{"pay":5,"stars":9}}}';
    expect(parseSave(text)?.deliveries).toEqual({ a: { pay: 500, stars: 2 } });
  });

  it('keeps the company, and repairs a tampered one', () => {
    const m = memory();
    const save = newSave();
    Object.assign(save.company, { name: 'Oops Logistics', named: true, money: 1234, stars: 9, reputation: 61, trips: 5 });
    save.company.fleet.pickup.engine = 3;
    writeSave(save, m.get);
    expect(loadSave(m.get)).toEqual(save);
    const bad = parseSave('{"version":4,"company":{"name":"   ","money":-5,"stars":"x","reputation":900,"upgrades":{"engine":99,"brakes":2}}}')!.company;
    expect(bad).toMatchObject({ name: 'Close Enough Cargo', money: 0, stars: 0, reputation: 100 });
    expect(bad.fleet.pickup).toMatchObject({ engine: 5, brakes: 2, straps: 0 });
  });

  it('brings a save from before the planes along', () => {
    const old = { ...newSave(), version: 6 };
    Object.assign(old.company, { name: 'Bump & Sons', named: true, money: 900, stars: 61, trips: 40, vehicle: 'coaster' });
    old.company.fleet = { pickup: { ...NO_UPGRADES, engine: 3 }, coaster: { ...NO_UPGRADES } };
    const save = parseSave(JSON.stringify(old))!;
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.company).toMatchObject({ name: 'Bump & Sons', money: 900, stars: 105, vehicle: 'coaster' });
    expect(save.company.fleet.pickup?.engine).toBe(3);
    expect(save.company.fleet.prop).toBeUndefined();
  });

  it('works when storage is blocked', () => {
    const blocked = (): never => {
      throw new Error('denied');
    };
    expect(loadSave(blocked)).toEqual(newSave());
    expect(writeSave(newSave(), blocked)).toBe(false);
  });
});

describe('formatTime', () => {
  it('never shows sixty seconds', () => {
    expect(formatTime(59.96)).toBe('1:00.0');
    expect(formatTime(75.34)).toBe('1:15.3');
  });
});

describe('settings', () => {
  it('keeps good values and repairs the rest', () => {
    const save = newSave();
    const raw = JSON.parse(JSON.stringify(save));
    Object.assign(raw.settings, { music: 99, effects: 'loud', engine: 2.4, latch: true, calm: 'yes', keys: { gas: 'KeyP', horn: 'KeyP' } });
    const { settings } = parseSave(JSON.stringify(raw))!;
    expect(settings).toMatchObject({ music: 10, effects: 8, engine: 2, latch: true, calm: false });
    expect(settings.keys).toEqual(DEFAULT_KEYS);
  });

  it('swaps keys instead of leaving an action without one', () => {
    const keys = { ...DEFAULT_KEYS };
    expect(bind(keys, 'gas', 'KeyA')).toBe(true);
    expect(keys).toMatchObject({ gas: 'KeyA', brake: 'KeyD' });
    expect(bind(keys, 'gas', 'Escape')).toBe(false);
    expect(bind(keys, 'horn', 'F5')).toBe(false);
    expect(keys.gas).toBe('KeyA');
    expect(canBind('ShiftLeft')).toBe(true);
    expect([keyName('KeyH'), keyName('Digit4'), keyName('ShiftLeft')]).toEqual(['H', '4', 'Left Shift']);
  });

  it('does not teach a company that was already running', () => {
    const old = (named: boolean): string => JSON.stringify({ version: 8, settings: { sound: true, quality: 'high' }, bestTimes: {}, deliveries: {}, company: { ...newCompany(), named, taught: undefined } });
    expect(parseSave(old(true))!.company.taught).toBe(true);
    expect(parseSave(old(false))!.company.taught).toBe(false);
  });
});
