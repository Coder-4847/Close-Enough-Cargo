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
