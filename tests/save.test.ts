import { describe, expect, it } from 'vitest';
import { loadSave, newSave, parseSave, SAVE_VERSION, writeSave } from '../src/save/save';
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
      version: SAVE_VERSION, settings: { sound: false, quality: 'auto' }, bestTimes: { 'proving-ground': 44.5 }, deliveries: {},
    });
  });

  it('upgrades a Phase 2 save and ignores unknown graphics settings', () => {
    const old = '{"version":2,"settings":{"sound":false},"bestTimes":{"a":9},"deliveries":{"mill-lane":{"pay":634,"stars":2}}}';
    expect(parseSave(old)).toEqual({
      version: SAVE_VERSION, settings: { sound: false, quality: 'auto' }, bestTimes: { a: 9 }, deliveries: { 'mill-lane': { pay: 634, stars: 2 } },
    });
    expect(parseSave('{"version":3,"settings":{"quality":"ultra"}}')?.settings.quality).toBe('ultra');
    expect(parseSave('{"version":3,"settings":{"quality":"silly"}}')?.settings.quality).toBe('auto');
  });

  it('keeps good delivery records and drops broken ones', () => {
    const text = '{"version":2,"deliveries":{"a":{"pay":500,"stars":2},"b":{"pay":"x","stars":1},"c":{"pay":5,"stars":9}}}';
    expect(parseSave(text)?.deliveries).toEqual({ a: { pay: 500, stars: 2 } });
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
