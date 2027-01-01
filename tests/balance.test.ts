import { describe, expect, it } from 'vitest';
import { LEVELS, levelOf } from '../src/company/company';
import { CONTRACTS, vehicleFor } from '../src/company/contracts';
import { parseSave } from '../src/save/save';
import { career, earn, handling, PARTS, PLAYERS, trip, type Player } from './career';

const median = (l: number[]): number => l.sort((a, b) => a - b)[Math.floor(l.length / 2)]!;
const play = (p: Player) => Array.from({ length: 30 }, (_, i) => career(p, i + 1, 300));
const runs = Object.fromEntries(Object.entries(PLAYERS).map(([n, p]) => [n, play(p)])) as Record<keyof typeof PLAYERS, ReturnType<typeof play>>;
const when = (who: keyof typeof PLAYERS, v: 'flatbed' | 'coaster' | 'prop' | 'heavy'): number => median(runs[who].map((r) => r.bought[v] ?? 999));

describe('the pace of the whole game', () => {
  it('has a measurement for every contract', () => {
    // Run scripts/measure.sh if this fails.
    for (const c of CONTRACTS) for (const n of PARTS) expect(trip(c, n, 1), `${c.id} ${n}`).toBeDefined();
  });
  it('brings a truck at about 25 minutes, a boat at 60 and a plane at two hours', () => {
    expect(when('steady', 'flatbed')).toBeGreaterThan(18);
    expect(when('steady', 'flatbed')).toBeLessThan(32);
    expect(when('steady', 'coaster')).toBeGreaterThan(45);
    expect(when('steady', 'coaster')).toBeLessThan(70);
    expect(when('steady', 'prop')).toBeGreaterThan(100);
    expect(when('steady', 'prop')).toBeLessThan(135);
  });
  it('lets a beginner get there too, and stops a miser skipping half of it', () => {
    expect(when('beginner', 'prop')).toBeLessThan(220);
    expect(when('saver', 'prop')).toBeGreaterThan(90);
    expect(when('steady', 'heavy')).toBeLessThan(200);
  });
  it('never leaves anyone long without something new', () => {
    for (const who of ['steady', 'bold', 'beginner', 'tinkerer'] as const) expect(median(runs[who].map((r) => r.drought)), who).toBeLessThanOrEqual(5);
  });
  it('has no job that beats everything else of its kind', () => {
    const rate = (id: string): number => {
      const c = CONTRACTS.find((x) => x.id === id)!;
      const m = trip(c, 2, 1);
      return (earn(c, m, 60).total / (m.seconds + handling(c, m.loaded))) * 60;
    };
    for (const c of CONTRACTS) {
      const peers = CONTRACTS.filter((x) => x.level === c.level && vehicleFor(x) === vehicleFor(c));
      expect(rate(c.id) / median(peers.map((x) => rate(x.id))), c.id).toBeLessThan(2);
    }
    // And no steady player spends most of their life on one.
    for (const r of runs.saver) expect(Math.max(...r.jobs.values()) / r.trips).toBeLessThan(0.25);
  });
});

describe('a save from before 1.0', () => {
  it('keeps its level', () => {
    const before = [0, 3, 8, 16, 28, 44, 60, 80];
    for (let stars = 0; stars < 100; stars++) {
      const level = before.filter((s) => stars >= s).length;
      const save = parseSave(JSON.stringify({ version: 9, settings: {}, bestTimes: {}, deliveries: {}, company: { stars, named: true, fleet: { pickup: {} } } }))!;
      expect(levelOf(save.company.stars), `${stars}`).toBe(level);
    }
    expect(LEVELS).toHaveLength(before.length);
  });
});
