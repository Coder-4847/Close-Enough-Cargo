import { describe, expect, it } from 'vitest';
import { revs } from '../src/audio/Engine';
import { phrase, scaleNote, THEMES, type ThemeId } from '../src/audio/Music';
import { FIRST_JOB, toJob } from '../src/company/contracts';
import { createTuning } from '../src/config/tuning';
import { dangerOf, Drama } from '../src/sim/Drama';
import { Playback, Recorder } from '../src/sim/Replay';
import { createDeliveryRoutes } from '../src/sim/routes';
import { Simulation } from '../src/sim/Simulation';
import { driveTrip } from './robot';

const mill = createDeliveryRoutes().find((r) => r.id === 'mill-lane')!;
/** The first delivery with its two heaviest pieces aboard, under way. */
function trip(): Simulation {
  const sim = new Simulation(mill, createTuning(), null, toJob(FIRST_JOB, 40), 'pickup');
  sim.cargo.slice(0, 2).forEach((c, i) => {
    const at = sim.truck.deck.body.getWorldPoint({ x: -0.9 + i * -1.1, y: c.def.size[1] / 2 + 0.05 });
    c.body.setTransform(at, 0);
  });
  for (let i = 0; i < 120; i++) sim.step({ gas: 0, brake: 0, tilt: 0 });
  expect(sim.depart()).not.toBeNull();
  return sim;
}

describe('first delivery', () => {
  it('can be finished with two things aboard, for at least a star', () => {
    const sim = trip();
    driveTrip(sim, mill.delivery!.cruise);
    expect([sim.result?.total ?? 0, sim.job!.stars[0]], JSON.stringify(sim.result)).toSatisfy(([a, b]: number[]) => a! >= b!);
  }, 30000);
});

describe('slow motion', () => {
  it('is rare: never twice in a row, and only a few times a trip', () => {
    const d = new Drama();
    const times = Array.from({ length: 300 }, (_, i) => i).filter((t) => d.allow(t));
    expect(times).toEqual([0, 12, 24]);
  });

  it('notices a truck standing on its tail, and the music hears about it', () => {
    const sim = trip();
    for (let i = 0; i < 240; i++) sim.step({ gas: 0.4, brake: 0, tilt: 0 });
    const calm = dangerOf(sim);
    expect(new Drama().watch(sim)).toBeNull();
    const { body } = sim.truck.chassis;
    body.setTransform(body.getPosition(), 1.15);
    body.setAngularVelocity(0);
    sim.airTime = 0;
    expect(new Drama().watch(sim)).toBe('tip');
    expect(dangerOf(sim)).toBeGreaterThan(calm + 0.5);
  });
});

describe('replay', () => {
  it('shows the best moment and leaves the trip exactly as it was', () => {
    const sim = trip();
    const twin = trip();
    const recorder = new Recorder();
    const drive = { gas: 1, brake: 0, tilt: 0 };
    for (let i = 0; i < 900; i++) {
      sim.step(drive);
      twin.step(drive);
      recorder.record(sim);
      if (i === 500) recorder.mark('Small', 10, 0.5);
      if (i === 600) recorder.mark('Big', 20, 0.5);
      if (i === 640) recorder.mark('Smaller', 12, 0.5);
    }
    const clip = recorder.clip!;
    expect(clip.title).toBe('Big');
    const where = (): number[] => sim.physics.bodies.flatMap((t) => [t.body.getPosition().x, t.body.getPosition().y, Math.cos(t.body.getAngle()), Math.sin(t.body.getAngle())]);
    const before = where();
    const play = new Playback(sim, clip);
    expect(sim.truck.chassis.body.getPosition().x).toBeLessThan(before[0]! - 3);
    let n = 0;
    while (!play.done && n++ < 2000) play.step();
    expect(play.done).toBe(true);
    play.restore();
    where().forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 9));
    for (let i = 0; i < 240; i++) {
      sim.step(drive);
      twin.step(drive);
    }
    // Contacts are found afresh, so not bit for bit.
    expect(Math.abs(sim.truck.chassis.body.getPosition().x - twin.truck.chassis.body.getPosition().x)).toBeLessThan(0.6);
  }, 20000);

  it('has nothing to show after a quiet trip', () => {
    expect(new Recorder().clip).toBeNull();
  });
});

describe('sound', () => {
  it('changes up through the gears without hunting', () => {
    const gears = [6, 11, 17, 28];
    let gear = 0;
    let changes = 0;
    for (let v = 0; v < 26; v += 0.05) {
      const r = revs(gears, v + Math.sin(v * 40) * 0.3, 1, gear);
      if (r.gear !== gear) changes++;
      gear = r.gear;
      expect(r.revs).toBeGreaterThanOrEqual(0);
      expect(r.revs).toBeLessThanOrEqual(1);
    }
    expect([gear, changes]).toEqual([3, 3]);
  });

  it('writes every region a tune that stays in its key and inside the bar', () => {
    for (const id of Object.keys(THEMES) as ThemeId[]) {
      const t = THEMES[id];
      const notes = Array.from({ length: 32 }, (_, bar) => phrase(t, bar)).flat();
      expect(notes.length, id).toBeGreaterThan(40);
      expect(new Set(notes.map((n) => n[1])).size, id).toBeGreaterThan(3);
      for (const [at, step, length] of notes) {
        expect(at + length).toBeLessThanOrEqual(16);
        expect(t.root + 12 + scaleNote(t.minor, step)).toBeLessThan(96);
      }
    }
  });
});
