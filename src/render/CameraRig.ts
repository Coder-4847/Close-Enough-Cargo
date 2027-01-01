import { STEP_DT } from '../config/tuning';
import { VEHICLES } from '../config/vehicles';
import type { Simulation } from '../sim/Simulation';

interface CameraState {
  x: number;
  y: number;
  distance: number;
  dip: number;
  look: number;
}

/** How far above the truck the camera looks. */
export const LOOK_LIFT = 2.75;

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
  /** How much of the shaking gets through. 1 is the usual amount. */
  shake = 1;
  /** A hard knock rattles the camera for a moment. */
  private rattle = 0;
  private clock = 0;
  /** 0 just after leaving the yard, 1 once the camera has caught up. */
  private settled = 0;
  aspect = 16 / 9;
  /** For fingers and sticks. A mouse needs the view to hold still. */
  followHook = false;
  /** Window height in CSS pixels, to keep the yard clear of the HUD. */
  screenHeight = 720;

  /** Share of the half screen under a thumb at each side, so a plane isn't framed behind its own stick. */
  thumbs = 0;

  constructor(
    private readonly halfFov: number,
  ) {}

  /** Jump straight to the truck, for starts and restarts. */
  snap(sim: Simulation): void {
    const p = sim.truck.chassis.body.getPosition();
    this.dipVelocity = 0;
    this.rattle = 0;
    this.settled = 1;
    this.now = { x: p.x, y: p.y, distance: sim.tuning.camera.distance, dip: 0, look: 0 };
    if (sim.phase === 'loading') this.now = this.yardFrame(sim);
    this.before = { ...this.now };
  }

  land(impact: number, sim: Simulation): void {
    this.dipVelocity -= Math.min(impact, 16) * sim.tuning.camera.landingDip * 2.2 * this.shake;
    this.rattle = Math.max(this.rattle, Math.min(Math.max(impact - 6, 0) / 9, 1));
  }

  /** The whole yard and the crane rail, whatever the screen shape. */
  private yardFrame(sim: Simulation): CameraState {
    const { yard, pad, vehicle } = sim.route.delivery ?? { yard: { from: -17, to: -3 }, pad: 4.6, vehicle: 'pickup' as const };
    const tan = Math.tan(this.halfFov);
    // Boats get some sea in front of them.
    const right = sim.boat ? pad + 1.2 : pad - 0.6;
    const whole = right - yard.from + 1.6;
    // On small screens the big yards don't fit at a useful size, so the view follows the hook.
    const most = Math.max((this.screenHeight * this.aspect) / 27, 21);
    const width = this.followHook ? Math.min(whole, most) : whole;
    // Fit the ground above the weight panel and the crane rail below the top row.
    const below = Math.min(126 / this.screenHeight, 0.36);
    const above = Math.min(66 / this.screenHeight, 0.2);
    const tall = (VEHICLES[vehicle].crane.height + 1.3) / (1 - below - above);
    const distance = Math.max(width / (2 * tan * this.aspect), tall / (2 * tan));
    const visible = distance * 2 * tan;
    const middle = (yard.from + right) / 2 - 0.1;
    const spare = Math.max(whole - visible * this.aspect, 0) / 2;
    const hook = sim.crane?.target.x ?? middle;
    return {
      x: Math.min(Math.max(hook, middle - spare), middle + spare),
      y: sim.route.yardY + visible * (0.5 - below) - LOOK_LIFT,
      distance,
      dip: 0,
      look: 0,
    };
  }

  step(sim: Simulation): void {
    const t = sim.tuning.camera;
    this.before = { ...this.now };
    this.clock += STEP_DT;
    this.rattle *= 1 - STEP_DT * 5.5;
    if (sim.phase === 'loading') {
      this.settled = 0;
      const f = this.yardFrame(sim);
      const s = this.now;
      s.x = approach(s.x, f.x, 4);
      s.y = approach(s.y, f.y, 4);
      s.distance = approach(s.distance, f.distance, 4);
      s.look = approach(s.look, 0, 4);
      s.dip = approach(s.dip, 0, 4);
      return;
    }
    const body = sim.truck.chassis.body;
    const p = body.getPosition();
    const v = body.getLinearVelocity();
    const clearance = Math.max(p.y - sim.surfaceAt(p.x) - 1, 0);

    let lead = Math.min(Math.max(v.x * t.lookAhead, -t.lookAheadMax * 0.6), t.lookAheadMax);
    const { plane } = sim;
    const airborne = plane ? Math.min(clearance / 24, 1) : sim.airTime > 0.15 ? Math.min(clearance / 4, 1) : 0;
    const distance = t.distance + Math.abs(v.x) * t.speedZoom + airborne * t.airZoom;

    const s = this.now;
    if (plane && this.thumbs > 0) {
      const half = s.distance * Math.tan(this.halfFov) * this.aspect * Math.max(1, 1.55 / this.aspect);
      lead = Math.min(lead, Math.max(half * (1 - this.thumbs) + plane.spec.rear, -4));
    }
    s.look = approach(s.look, lead, 1.8);
    // Feeding velocity forward keeps the truck from drifting off-centre at speed.
    // Ease out of the yard framing instead of whipping across to the truck.
    this.settled = Math.min(this.settled + STEP_DT / 1.6, 1);
    s.x = approach(s.x + v.x * STEP_DT, p.x, 1.5 + (t.followX - 1.5) * this.settled);
    // In the air, watch the space between the truck and the ground below it.
    s.y = approach(s.y, p.y - (plane ? Math.min(clearance * 0.3 - 4.2, 4.2) : Math.min(clearance * 0.35, 3)), t.followY);
    s.distance = approach(s.distance, distance, distance > s.distance ? 2.2 : 1.3);

    this.dipVelocity += (-s.dip * 190 - this.dipVelocity * 17) * STEP_DT;
    s.dip += this.dipVelocity * STEP_DT;
  }

  view(alpha: number): CameraState {
    const mix = (a: number, b: number): number => a + (b - a) * alpha;
    return {
      x: mix(this.before.x + this.before.look, this.now.x + this.now.look) + Math.sin(this.clock * 71) * this.rattle * this.shake * 0.085,
      y: mix(this.before.y, this.now.y),
      distance: mix(this.before.distance, this.now.distance),
      dip: mix(this.before.dip, this.now.dip) + Math.sin(this.clock * 83 + 1) * this.rattle * this.shake * 0.1,
      look: this.now.look,
    };
  }
}
