import { STEP_DT, type Tuning } from '../config/tuning';
import type { Simulation } from '../sim/Simulation';

interface CameraState {
  x: number;
  y: number;
  distance: number;
  dip: number;
  look: number;
}

const approach = (from: number, to: number, rate: number): number =>
  from + (to - from) * (1 - Math.exp(-rate * STEP_DT));

/**
 * Runs on the physics clock, so the camera behaves the same at any frame rate.
 * Rendering blends between the last two states, like the truck itself.
 */
export class CameraRig {
  private now: CameraState = { x: 0, y: 0, distance: 25, dip: 0, look: 0 };
  private before: CameraState = { ...this.now };
  private dipVelocity = 0;

  constructor(private readonly tuning: Tuning) {}

  /** Jump straight to the truck, for starts and restarts. */
  snap(sim: Simulation): void {
    const p = sim.truck.chassis.body.getPosition();
    this.dipVelocity = 0;
    this.now = { x: p.x, y: p.y, distance: this.tuning.camera.distance, dip: 0, look: 0 };
    this.before = { ...this.now };
  }

  land(impact: number): void {
    this.dipVelocity -= Math.min(impact, 16) * this.tuning.camera.landingDip * 2.2;
  }

  step(sim: Simulation): void {
    const t = this.tuning.camera;
    this.before = { ...this.now };
    const body = sim.truck.chassis.body;
    const p = body.getPosition();
    const v = body.getLinearVelocity();
    const clearance = Math.max(p.y - sim.route.heightAt(p.x) - 1, 0);

    const lead = Math.min(Math.max(v.x * t.lookAhead, -t.lookAheadMax * 0.6), t.lookAheadMax);
    const airborne = sim.airTime > 0.15 ? Math.min(clearance / 4, 1) : 0;
    const distance = t.distance + Math.abs(v.x) * t.speedZoom + airborne * t.airZoom;

    const s = this.now;
    s.look = approach(s.look, lead, 1.8);
    // Feeding velocity forward keeps the truck from drifting off-centre at speed.
    s.x = approach(s.x + v.x * STEP_DT, p.x, t.followX);
    // In the air, watch the space between the truck and the ground below it.
    s.y = approach(s.y, p.y - Math.min(clearance * 0.35, 3), t.followY);
    s.distance = approach(s.distance, distance, distance > s.distance ? 2.2 : 1.3);

    this.dipVelocity += (-s.dip * 190 - this.dipVelocity * 17) * STEP_DT;
    s.dip += this.dipVelocity * STEP_DT;
  }

  view(alpha: number): CameraState {
    const mix = (a: number, b: number): number => a + (b - a) * alpha;
    return {
      x: mix(this.before.x + this.before.look, this.now.x + this.now.look),
      y: mix(this.before.y, this.now.y),
      distance: mix(this.before.distance, this.now.distance),
      dip: mix(this.before.dip, this.now.dip),
      look: this.now.look,
    };
  }
}
