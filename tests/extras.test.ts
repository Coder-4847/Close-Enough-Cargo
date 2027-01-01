import { describe, expect, it } from 'vitest';
import { AWARDS, grant, type Trip } from '../src/company/awards';
import { LEVELS, newCompany } from '../src/company/company';
import { board, CONTRACTS, dailyJob, DAILY_RATE, dice, offers, reply, starTargets, tariffFor, toJob, today, twist, twistsFor, vehicleFor } from '../src/company/contracts';
import { collect, DRIVERS, hire, hireState, MAX_HOURS, owed } from '../src/company/crew';
import { PAINTS, styleState, TRINKETS, wear } from '../src/company/style';
import { CARGO } from '../src/config/cargo';
import { isPlane, VEHICLE_IDS, VEHICLES } from '../src/config/vehicles';
import { newSave, parseSave } from '../src/save/save';
import { MODIFIER_IDS, overloadMultiplier, payslip } from '../src/sim/scoring';

const HOUR = 3600000;
const rich = (stars = 130) => ({ ...newCompany(), money: 1e6, stars });
const quiet: Trip = { vehicle: 'pickup', total: 100, stars: 1, kg: 100, kept: [{ kind: 'crate', condition: 90, popped: false, bonus: false }], sent: 2, longestAir: 0, seconds: 40, emergency: false, modifier: null, daily: false, hugs: 0 };

describe('drivers', () => {
  it('pay by the hour, up to eight', () => {
    const c = rich();
    expect(hire(c, 'dot', HOUR)).toBe(true);
    expect(owed(c, HOUR * 3).pay).toBe(24);
    expect(owed(c, HOUR * 100)).toEqual({ hours: MAX_HOURS, pay: 96 });
    const before = c.money;
    expect(collect(c, HOUR * 100).pay).toBe(96);
    expect(c.money).toBe(before + 96);
    expect(collect(c, HOUR * 100).pay).toBe(0);
  });

  it('earn nothing from a clock set back, or from before they were hired', () => {
    const c = rich();
    hire(c, 'dot', HOUR * 50);
    expect(owed(c, HOUR).pay).toBe(0);
    collect(c, HOUR);
    expect(owed(c, HOUR * 2).pay).toBe(12);
    hire(c, 'gus', HOUR * 9);
    expect(owed(c, HOUR * 9).pay).toBe(0);
  });

  it('are hired once, at the right level, with real money', () => {
    const c = { ...newCompany(), money: 100 };
    expect(hireState(c, 'dot')).toBe('locked');
    c.stars = 3;
    expect(hireState(c, 'dot')).toBe('short');
    c.money = 150;
    expect(hire(c, 'dot', 1)).toBe(true);
    expect(c.money).toBe(0);
    expect(hire(c, 'dot', 1)).toBe(false);
  });

  it('never compete with driving yourself', () => {
    LEVELS.forEach((_, i) => {
      const level = i + 1;
      const night = DRIVERS.filter((d) => d.level <= level).reduce((n, d) => n + d.wage, 0) * MAX_HOURS;
      const jobs = CONTRACTS.filter((c) => c.level <= level).map((c) => starTargets(c)[2]);
      // Eight hours of everybody is worth less than two good trips.
      expect(night, `level ${level}`).toBeLessThan(Math.max(...jobs) * 2);
    });
  });
});

describe('twisted jobs', () => {
  it('have contracts with ids of their own', () => {
    expect(new Set(CONTRACTS.map((c) => c.id)).size).toBe(CONTRACTS.length);
  });

  it('start at level 2, one to a board, then two from level 5', () => {
    for (let trips = 0; trips < 12; trips++) {
      expect(board(1, trips).every((c) => !c.modifier)).toBe(true);
      expect(board(3, trips, ['pickup', 'flatbed']).filter((c) => c.modifier).length).toBeLessThanOrEqual(1);
      expect(board(6, trips, ['pickup', 'flatbed', 'artic']).filter((c) => c.modifier).length).toBeLessThanOrEqual(2);
      expect(board(6, trips, ['pickup']).map((c) => c.id)).toEqual(offers(6, trips, ['pickup']).map((c) => c.id));
    }
  });

  it('only turn up where they make sense, and always leave three stars in reach', () => {
    for (const c of CONTRACTS) {
      const twists = twistsFor(c);
      expect(twists.length).toBeGreaterThan(0);
      if (isPlane(vehicleFor(c))) expect(twists).not.toContain('nobrakes');
      for (const m of twists) {
        const job = twist(c, m, 'x');
        const worth = toJob(job, 40);
        expect(worth.stars[0]).toBeGreaterThan(0);
        expect(worth.modifier).toBe(m);
      }
    }
  });

  it('pay a bonus, but a rush job only on time', () => {
    const items = [{ pay: 100, mass: 100, condition: 100 }];
    const deal = { rate: 1, clause: null, reputation: 0, limit: 50 };
    for (const m of MODIFIER_IDS) expect(payslip(items, 40, 40, [1, 2, 3], {}, { ...deal, modifier: m }).modifier).toBeGreaterThan(0);
    expect(payslip(items, 51, 40, [1, 2, 3], {}, { ...deal, modifier: 'rush' }).modifier).toBe(0);
    expect(payslip(items, 51, 40, [1, 2, 3], {}, { ...deal, modifier: 'fog' }).modifier).toBe(20);
  });
});

describe('double weight', () => {
  it('never asks for more than fits', () => {
    for (const c of CONTRACTS.filter((k) => twistsFor(k).includes('double'))) {
      const d = twist(c, 'double', 'x');
      const cap = tariffFor(vehicleFor(c)) * 1.77;
      const goods = [...c.cargo].map((k) => CARGO[k]).sort((a, b) => b.pay / b.mass - a.pay / a.mass);
      let kg = 0;
      let pay = 0;
      for (const g of goods) if (kg + g.mass * 2 <= cap) { kg += g.mass * 2; pay += g.pay; }
      const best = pay * c.rate * overloadMultiplier(kg, tariffFor(vehicleFor(c))) * 1.25;
      expect(best, `${c.id}: ${starTargets(d)[2]} asked, ${best.toFixed(0)} possible`).toBeGreaterThan(starTargets(d)[2]);
    }
  });
});

describe('the daily job', () => {
  it('depends on the date and nothing else', () => {
    const a = dailyJob('2026-03-04', 5, ['pickup', 'flatbed'])!;
    expect(a).toEqual(dailyJob('2026-03-04', 5, ['pickup', 'flatbed']));
    const days = Array.from({ length: 28 }, (_, i) => dailyJob(`2026-02-${String(i + 1).padStart(2, '0')}`, 5, ['pickup', 'flatbed'])!);
    expect(new Set(days.map((d) => `${d.title}${d.route}${d.modifier}`)).size).toBeGreaterThan(14);
    for (const d of days) {
      expect(d.modifier).toBeDefined();
      expect(['pickup', 'flatbed']).toContain(vehicleFor(d));
      const base = CONTRACTS.find((c) => c.route === d.route && c.clause === d.clause)!;
      // Named after its guest, so it never looks like a ticket already on the board.
      expect(CONTRACTS.map((c) => c.title)).not.toContain(d.title);
      expect(d.rate).toBeCloseTo(base.rate * DAILY_RATE);
    }
  });
  it('waits for level 2', () => expect(dailyJob('2026-03-04', 1)).toBeNull());
  it('uses the local calendar', () => expect(today(new Date(2026, 0, 9, 23, 59))).toBe('2026-01-09'));
  it('rolls fair dice', () => {
    const n = Array.from({ length: 4000 }, (_, i) => dice(`roll ${i}`));
    expect(Math.min(...n)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...n)).toBeLessThan(1);
    for (let k = 0; k < 10; k++) expect(n.filter((v) => Math.floor(v * 10) === k).length).toBeGreaterThan(320);
  });
  it('has something to say about every result', () => {
    for (const c of CONTRACTS) for (const s of [0, 1, 2, 3]) expect(reply(c, s, 4).length).toBeGreaterThan(5);
  });
});

describe('awards', () => {
  it('are given once, with the prize', () => {
    const c = newCompany();
    expect(grant(c, quiet).map((a) => a.id)).toEqual(['first']);
    expect(c.money).toBe(50);
    expect(grant(c, quiet)).toEqual([]);
  });
  it('can all be won', () => {
    const c = rich();
    c.reputation = 90;
    c.dailies = 5;
    c.crew = ['dot', 'gus', 'marisol'];
    c.fleet = Object.fromEntries(VEHICLE_IDS.map((v) => [v, { engine: 5, suspension: 5, grip: 5, brakes: 5, capacity: 5, straps: 5 }])) as typeof c.fleet;
    const item = (kind: Trip['kept'][number]['kind'], more = {}) => ({ kind, condition: 100, popped: false, bonus: false, ...more });
    const trips: Trip[] = [
      { ...quiet, stars: 3, kg: 800, longestAir: 2.2, hugs: 1, sent: 5, modifier: 'nobrakes', kept: [item('bear'), item('popcorn', { popped: true }), item('piano'), item('balloons'), item('balloons'), item('cat'), item('fishbowl'), item('cake'), ...Array.from({ length: 3 }, () => item('scrap', { bonus: true }))] },
      { ...quiet, sent: 6 },
      { ...quiet, modifier: 'fog', sent: 2, kept: [item('crate'), item('crate')] },
      { ...quiet, vehicle: 'coaster' },
      { ...quiet, vehicle: 'prop' },
      { ...quiet, vehicle: 'prop', emergency: true },
    ];
    for (const t of trips) grant(c, t);
    expect([...c.awards].sort()).toEqual(AWARDS.map((a) => a.id).sort());
  });
});

describe('paint and ornaments', () => {
  it('are bought once and then worn for free', () => {
    const c = { ...newCompany(), money: 300 };
    expect(wear(c, 'paint', 'custard')).toBe(true);
    expect(c).toMatchObject({ money: 100, paint: 'custard' });
    expect(wear(c, 'paint', 'factory')).toBe(true);
    expect(wear(c, 'paint', 'custard')).toBe(true);
    expect(c.money).toBe(100);
    expect(wear(c, 'trinket', 'duck')).toBe(false);
    expect(c.trinket).toBe('none');
  });
  it('sometimes need awards first', () => {
    const c = rich();
    const gold = PAINTS.find((p) => p.id === 'gold')!;
    expect(styleState(c, gold)).toBe('locked');
    c.awards = AWARDS.slice(0, 10).map((a) => a.id);
    expect(styleState(c, gold)).toBe('ready');
  });
  it('have ids that never clash', () => {
    const ids = [...PAINTS, ...TRINKETS].map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the Phase 8 save', () => {
  it('opens a Phase 7 save with everything still there', () => {
    const { crew, paidAt, awards, paint, trinket, wardrobe, daily, dailies, ...company } = { ...newCompany(), money: 777, stars: 61, vehicle: 'prop' as const, fleet: { pickup: newCompany().fleet.pickup, prop: newCompany().fleet.pickup } };
    const save = parseSave(JSON.stringify({ ...newSave(), version: 7, company }))!;
    expect(save.company).toEqual({ ...company, stars: 105, crew, paidAt, awards, paint, trinket, wardrobe, daily, dailies });
  });
  it('throws out nonsense and keeps the rest', () => {
    const save = newSave();
    Object.assign(save.company, { crew: ['dot', 'nobody'], awards: ['first', 7], wardrobe: ['duck'], trinket: 'duck', paint: 'plum', daily: 'yesterday', dailies: -4, paidAt: 'x' });
    expect(parseSave(JSON.stringify(save))!.company).toMatchObject({ crew: ['dot'], awards: ['first'], wardrobe: ['duck'], trinket: 'duck', paint: 'factory', daily: '', dailies: 0, paidAt: 0 });
  });
  it('knows every vehicle still', () => expect(Object.keys(VEHICLES)).toEqual(VEHICLE_IDS));
});
