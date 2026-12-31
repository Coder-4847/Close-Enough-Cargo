import { Box, Polygon, Vec2, type Fixture } from 'planck';
import { STEP_DT, type Tuning } from '../config/tuning';
import type { VehicleSpec, WingSpec } from '../config/vehicles';
import { LAYER, type PhysicsWorld, type TrackedBody } from '../physics/PhysicsWorld';
import type { Air } from './Air';
import { angleFor, liftAt } from './lift';
import { Truck, type DriveInput } from './Truck';

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
/** Hull left when the engines give up. */
export const ENGINE_OUT = 22;
/** Hull left when the rear door falls off. */
export const DOOR_OFF = 48;

/** A truck with wings. The wheels, springs and cargo work exactly as they do on the road. */
/** The hold's floor is all rollers. */
const FLOOR = 0.12;

export class Plane extends Truck {
  readonly wing: WingSpec;
  /** The throttle lever: it stays where you leave it. */
  lever = 0;
  /** 0 is wreckage, 100 is as delivered. */
  hull = 100;
  /** 0 to 1: ice on the wings. */
  ice = 0;
  /** Kilograms aboard, so the tail knows how much lift to ask for. */
  burden = 0;
  /** Metres the weight sits behind the wing. */
  tailHeavy = 0;
  /** Airspeed, m/s, and the wing's angle to the air. */
  airspeed = 0;
  attack = 0;
  /** 0 to 1: how far past letting go the wing is. */
  stall = 0;
  /** Wheel brakes on the ground, air brakes above it. */
  spoilers = 0;
  /** What the pilot is asking of the tail, -1 to 1. */
  stick = 0;
  /** Hardest knock on the airframe this step, m/s. */
  knock = 0;
  /** Far wing folded up, to fit between buildings. */
  tucked = true;
  /** Holds the brake at the very start and end. */
  parked = false;
  readonly doorFixture: Fixture;
  private roof: Fixture | null = null;
  private doorGone = false;
  private reverseFor = 0;

  constructor(physics: PhysicsWorld, tuning: Tuning, spec: VehicleSpec, x: number, groundY: number, private readonly air: Air | null, private readonly groundAt: (x: number) => number) {
    super(physics, tuning, spec, x, groundY);
    if (!spec.wing) throw new Error(`${spec.name} has no wings`);
    this.wing = spec.wing;
    this.doorFixture = this.panel(new Polygon(this.wing.door.map(([px, py]) => new Vec2(px, py))));
    this.chassis.body.setSleepingAllowed(false);
  }

  /** The nets stretch, so a load sways when the plane tilts, and comes back when it levels out. */
  protected override solid(on: TrackedBody, shape: Polygon | Box): void {
    on.body.createFixture({ shape, friction: FLOOR, restitution: 0.05, density: 1, filterCategoryBits: LAYER.vehicle, filterMaskBits: 0xffff });
  }

  private panel(shape: Polygon | Box): Fixture {
    return this.chassis.body.createFixture({ shape, friction: 0.3, restitution: 0.05, density: 0, filterCategoryBits: LAYER.vehicle, filterMaskBits: 0xffff });
  }

  /** Shuts the roof hatch, so whatever is in the hold stays there. */
  close(): void {
    if (this.roof) return;
    const { bed } = this.spec;
    this.roof = this.panel(new Box((bed.to - bed.from) / 2, 0.12, new Vec2((bed.from + bed.to) / 2, this.wing.roof + 0.12), 0));
    this.applyTuning();
  }

  get closed(): boolean {
    return this.roof !== null;
  }

  get doorOpen(): boolean {
    return this.doorGone;
  }

  get engineOut(): boolean {
    return this.hull <= ENGINE_OUT;
  }

  get wrecked(): boolean {
    return this.hull <= 0;
  }

  get altitude(): number {
    const p = this.chassis.body.getPosition();
    return Math.max(p.y + this.spec.droopY - this.spec.wheelRadius - this.groundAt(p.x), 0);
  }

  /** Slowest speed that still holds up what's aboard, m/s. */
  get stallSpeed(): number {
    const { lift, stallAt } = this.tuning.plane;
    return Math.sqrt((this.weight * this.tuning.world.gravity) / (lift * liftAt(stallAt) * this.icedLift));
  }

  /** Metres off centre that the balance gauge shows. */
  get balance(): number {
    return this.tuning.plane.balance;
  }

  get stallAngle(): number {
    return this.tuning.plane.stallAt * (1 - 0.25 * this.ice);
  }

  private get weight(): number {
    return this.tuning.chassis.mass + this.axles.length * this.tuning.wheels.mass + this.burden;
  }

  private get icedLift(): number {
    return 1 - 0.42 * this.ice;
  }

  /** Takes a share off the airframe. Returns what was lost. */
  harm(percent: number): number {
    const lost = Math.min(percent / this.tuning.plane.tough, this.hull);
    this.hull -= lost;
    if (this.hull < DOOR_OFF && !this.doorGone) {
      this.doorGone = true;
      this.chassis.body.destroyFixture(this.doorFixture);
      this.applyTuning();
    }
    return lost;
  }

  /** Records the airframe itself touching the ground. */
  feel(impulse: number): void {
    this.knock = Math.max(this.knock, impulse / this.weight);
  }

  override drive(input: DriveInput): void {
    const t = this.tuning.plane;
    const { engine, brakes } = this.tuning;
    const gas = clamp(input.gas, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    this.knock = 0;

    const atBottom = this.lever <= 0;
    if (input.lever !== undefined && input.lever !== null) this.lever = clamp(input.lever, 0, 1);
    else this.lever = clamp(this.lever + (gas * 0.95 - brake * 1.25) * STEP_DT, 0, 1);
    if (this.parked) this.lever = 0;
    const slow = this.parked || (input.lever ?? 0) < 0 || (atBottom && brake > 0);
    this.braking = slow && this.groundedCount > 0;
    this.spoilers += clamp((slow ? 1 : 0) - this.spoilers, -STEP_DT * 3, STEP_DT * 3);
    const speed = this.forwardSpeed;
    // Taxiing backwards: hold the brake once stopped.
    this.reverseFor = this.braking && !this.parked && Math.abs(speed) < 0.6 ? this.reverseFor + STEP_DT : speed < -0.6 && this.braking ? this.reverseFor : 0;
    this.reversing = this.reverseFor > 0.6 && !this.engineOut;

    const want = this.engineOut ? 0 : this.reversing ? 0.4 : this.lever;
    const rate = STEP_DT / engine.throttleRise;
    this.throttle += clamp(want - this.throttle, -rate, rate);

    this.roll(brakes.maxTorque, brakes.frontBias, engine.coastTorque);
    this.springs();
    this.push();
    this.stick = clamp(input.tilt, -1, 1);
    this.fly(this.stick, t);
  }

  private roll(torque: number, frontBias: number, coast: number): void {
    const rears = this.axles.filter((a) => a.spec.role === 'rear').length;
    const holding = this.braking && !this.reversing;
    for (const { joint, spec } of this.axles) {
      joint.setMotorSpeed(0);
      joint.setMaxMotorTorque(holding ? torque * (spec.role === 'rear' ? (1 - frontBias) / rears : frontBias) : this.lever === 0 && Math.abs(this.forwardSpeed) < 0.3 && !this.reversing ? torque * 0.2 : coast / this.axles.length);
    }
  }

  private push(): void {
    const { body } = this.chassis;
    if (this.throttle < 0.005) return;
    const { thrust } = this.tuning.plane;
    // Engines cough as they're hurt.
    const health = this.hull > 70 ? 1 : 0.5 + (0.5 * this.hull) / 70;
    const force = Math.min(thrust, (this.tuning.engine.powerKw * 1000) / Math.max(this.airspeed, 1)) * this.throttle * health * (this.reversing ? -0.35 : 1);
    // Through the middle of the weight, or every touch of the lever would tip the nose.
    const f = body.getWorldVector(new Vec2(force, 0));
    body.applyForce(f, body.getWorldCenter(), true);
  }

  private fly(stick: number, t: Tuning['plane']): void {
    const { body } = this.chassis;
    const { gravity } = this.tuning.world;
    const p = body.getWorldPoint(new Vec2(this.wing.at[0], this.wing.at[1]));
    const v = body.getLinearVelocity();
    const wind = this.air?.windAt(p.x, p.y) ?? { x: 0, y: 0 };
    const rx = v.x - wind.x;
    const ry = v.y - wind.y;
    const fast = Math.hypot(rx, ry);
    this.airspeed = fast;
    const angle = body.getAngle();
    const spin = body.getAngularVelocity();
    const along = rx * Math.cos(angle) + ry * Math.sin(angle);
    const across = -rx * Math.sin(angle) + ry * Math.cos(angle);
    // Below walking pace there's no meaningful angle to the air.
    this.attack = along > 1 ? Math.atan2(-across, along) : 0;
    const q = t.lift * fast * fast;
    const frost = this.air?.frostAt(p.x, p.y) ?? 0;
    this.ice = clamp(this.ice + (frost > 0 ? frost * 0.17 : -0.14) * STEP_DT, 0, 1);

    const high = this.altitude;
    const letGo = this.stallAngle;
    const past = clamp((Math.abs(this.attack) - letGo) / 0.16, 0, 1);
    this.stall += (past - this.stall) * 0.12;
    const linear = liftAt(clamp(this.attack, -letGo, letGo));
    const cushion = t.cushion > 0 ? 1 + 0.16 * clamp(1 - high / t.cushion, 0, 1) : 1;
    const thin = this.air ? 1 - 0.55 * clamp((p.y - this.air.info.ceiling) / 14, 0, 1) : 1;
    const lift = along > 1 ? linear * (1 - 0.55 * past) * this.icedLift * cushion * thin : 0;
    const dragShare = t.drag * (1 + 0.8 * this.ice + (0.5 * (100 - this.hull)) / 100) + 0.05 * lift * lift + 0.35 * past + t.airbrake * this.spoilers + (this.doorGone ? 0.012 : 0);
    if (fast > 0.5) {
      const nx = -ry / fast;
      const ny = rx / fast;
      // With the brakes on and the wheels down, the wing is told to stop flying.
      const kept = this.braking ? 0.25 : 1;
      body.applyForce(new Vec2((nx * lift * kept - (rx / fast) * dragShare) * q, (ny * lift * kept - (ry / fast) * dragShare) * q), p, false);
    }

    // The tail. It has a say in proportion to the air going over it.
    const { inertia } = this.tuning.chassis;
    const say = Math.min((fast / t.tailSpeed) ** 2, 1.25);
    const needed = (this.weight * gravity * (1 / Math.max(Math.cos(angle), 0.6))) / Math.max(q, 1);
    // Hands off, it asks for just enough angle to hold its height.
    const level = clamp(angleFor(needed / Math.max(this.icedLift * thin, 0.4)), -0.12, letGo * 0.62);
    const grounded = this.groundedCount > 0;
    const settle = grounded ? 0 : clamp((-v.y / Math.max(fast, 8)) * 0.9, -0.14, 0.14) * (1 - Math.abs(stick));
    const bent = ((100 - this.hull) / 100) * 0.07 * Math.sin(this.airTimer * 0.9);
    this.airTimer += STEP_DT;
    const ask = stick >= 0 ? stick * (grounded ? Math.min(t.climb, 0.24) : t.climb) : stick * t.dive;
    // At full stick the nose stops short of a stall while there's speed to spare, and not when there isn't.
    const target = ask + level * (stick < 0 ? 1 + stick : 1) + settle + bent;
    const held = clamp((lift * q) / (this.weight * gravity), 0, 1.3) * (grounded ? 0 : 1) * (0.35 + 0.65 * Math.min(say, 1));
    body.applyTorque(clamp(this.tailHeavy / t.balance, -1.4, 1.4) * t.lopsided * t.steady * inertia * held, false);
    const torque = ((target - angle) * t.steady - spin * t.damping) * say - spin * 0.35;
    body.applyTorque(torque * inertia, false);
    // Once the wing lets go, the nose goes looking for speed.
    if (this.stall > 0.02) body.applyTorque(-Math.sign(this.attack) * this.stall * inertia * 1.5 * say, false);
  }
  private airTimer = 0;
}
