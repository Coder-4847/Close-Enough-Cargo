import { describe, expect, it } from 'vitest';
import { createTuning, PICKUP, STEP_HZ } from '../src/config/tuning';
import { FixedStepper } from '../src/physics/FixedStepper';
import { autopilot } from '../src/sim/autopilot';
import { createProvingGround } from '../src/sim/Route';
import { Simulation } from '../src/sim/Simulation';
import type { DriveInput } from '../src/sim/Truck';

const route = createProvingGround();
const make = (): Simulation => new Simulation(route, createTuning());
const input = (gas = 0, brake = 0, tilt = 0): DriveInput => ({ gas, brake, tilt });
const run = (s: Simulation, seconds: number, i: DriveInput, each?: () => void): void => {
  for (let n = 0; n < seconds * STEP_HZ; n++) {
    s.step(i);
    each?.();
  }
};
const pitch = (s: Simulation): number => (s.truck.chassis.body.getAngle() * 180) / Math.PI;

describe('pickup weight', () => {
  it('sits still when parked', () => {
    const s = make();
    run(s, 2, input());
    const p = s.truck.chassis.body.getPosition().clone();
    let fastest = 0;
    run(s, 10, input(), () => (fastest = Math.max(fastest, s.truck.chassis.body.getLinearVelocity().length())));
    expect(fastest).toBeLessThan(0.01);
    expect(s.truck.chassis.body.getPosition().x).toBeCloseTo(p.x, 2);
  });

  it('squats under power and dives under braking', () => {
    const s = make();
    run(s, 1, input());
    const rest = pitch(s);
    run(s, 1, input(1));
    expect(pitch(s) - rest).toBeGreaterThan(1.2);
    run(s, 0.6, input(0, 1));
    expect(pitch(s) - rest).toBeLessThan(-1.2);
  });

  it('accelerates and brakes more slowly with a heavier body', () => {
    const heavy = createTuning();
    heavy.chassis.mass += 700;
    const a = make();
    const b = new Simulation(route, heavy);
    run(a, 2, input(1));
    run(b, 2, input(1));
    expect(b.truck.forwardSpeed).toBeLessThan(a.truck.forwardSpeed * 0.8);
  });

  it('brakes to a stop, then reverses', () => {
    const s = make();
    run(s, 1, input(1));
    run(s, 2.2, input(0, 1));
    expect(s.truck.forwardSpeed).toBeLessThan(-2);
  });

  it('holds itself on a steep hill with no input', () => {
    const s = make();
    const hill = route.features.find((f) => f.name === 'The climb')!.x + 40;
    while (s.truck.chassis.body.getPosition().x < hill) s.step(autopilot(s, 12));
    run(s, 5, input());
    const x = s.truck.chassis.body.getPosition().x;
    run(s, 3, input());
    expect(route.angleAt(x, 3)).toBeGreaterThan(0.35);
    expect(Math.abs(s.truck.chassis.body.getPosition().x - x)).toBeLessThan(0.05);
  });

  it('tilts both ways in the air', () => {
    const spin = (tilt: number): number => {
      const s = make();
      while (s.airTime < 0.1) s.step(autopilot(s, 24));
      run(s, 0.3, input(0, 0, tilt));
      return s.truck.chassis.body.getAngularVelocity();
    };
    expect(spin(1)).toBeGreaterThan(0.8);
    expect(spin(-1)).toBeLessThan(-0.8);
  });
});

describe('route', () => {
  it('can be finished carefully and quickly, but not by holding the gas', () => {
    for (const cruise of [13, 17, 25]) {
      const s = make();
      for (let n = 0; n < 120 * STEP_HZ && !s.finished; n++) s.step(autopilot(s, cruise));
      expect(s.finished, `cruise ${cruise}`).toBe(true);
    }
    const s = make();
    for (let n = 0; n < 60 * STEP_HZ && !s.finished && s.flippedFor < 1; n++) s.step(input(1));
    expect(s.finished).toBe(false);
  });
});

describe('fixed timestep', () => {
  it('gives identical results at 30, 60 and 144 fps', () => {
    const drive = (fps: number): number[] => {
      const s = make();
      const stepper = new FixedStepper(1 / STEP_HZ);
      let steps = 0;
      while (steps < 20 * STEP_HZ) {
        stepper.advance(1 / fps, () => {
          if (steps++ < 20 * STEP_HZ) s.step(autopilot(s));
        });
      }
      const b = s.truck.chassis.body;
      return [b.getPosition().x, b.getPosition().y, b.getAngle()];
    };
    const at60 = drive(60);
    expect(drive(30)).toEqual(at60);
    expect(drive(144)).toEqual(at60);
  });

  it('runs the right number of steps and survives a long stall', () => {
    const stepper = new FixedStepper(1 / 120);
    let n = 0;
    for (let i = 0; i < 144; i++) stepper.advance(1 / 144, () => n++);
    expect(n).toBeGreaterThanOrEqual(119);
    expect(n).toBeLessThanOrEqual(120);
    n = 0;
    stepper.advance(30, () => n++);
    expect(n).toBeLessThanOrEqual(13);
  });
});

describe('five-minute drive', () => {
  it('never shakes, sinks or falls through the ground', () => {
    let steps = 0;
    let finishes = 0;
    let deepest = 0;
    let worstJitter = 0;
    let lap = 0;
    const speeds = [13, 17, 21, 25, 40];
    while (steps < 300 * STEP_HZ) {
      const s = make();
      const cruise = speeds[lap++ % speeds.length] ?? 17;
      let settled = 0;
      let lastSpin = 0;
      let flips = 0;
      while (!s.finished && s.flippedFor < 1 && steps < 300 * STEP_HZ) {
        s.step(autopilot(s, cruise));
        steps++;
        const body = s.truck.chassis.body;
        for (const axle of s.truck.axles) {
          const p = axle.tracked.body.getPosition();
          deepest = Math.max(deepest, route.heightAt(p.x) + PICKUP.wheelRadius * 0.8 - p.y);
        }
        expect(Number.isFinite(body.getPosition().x)).toBe(true);
        // Shake = spin direction reversing step after step while the wheels are planted.
        settled = s.truck.groundedCount === 2 ? settled + 1 : 0;
        const spin = body.getAngularVelocity();
        flips = settled > 60 && spin * lastSpin < 0 && Math.abs(spin - lastSpin) > 0.02 ? flips + 1 : flips * 0.95;
        worstJitter = Math.max(worstJitter, flips);
        lastSpin = spin;
      }
      if (s.finished) finishes++;
    }
    expect(finishes).toBeGreaterThanOrEqual(5);
    // On steep faces the point directly above the tyre's centre reads as slightly inside.
    expect(deepest).toBeLessThan(0.1);
    expect(worstJitter).toBeLessThan(3);
  }, 60_000);
});
