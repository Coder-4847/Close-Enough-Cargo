import { Box, Circle, Polygon, RevoluteJoint, Vec2, WheelJoint } from 'planck';
import { STEP_DT, type Tuning } from '../config/tuning';
import type { AxleSpec, VehicleSpec } from '../config/vehicles';
import { LAYER, type PhysicsWorld, type Pose, type TrackedBody } from '../physics/PhysicsWorld';

export interface DriveInput {
  /** 0 to 1. */
  gas: number;
  /** 0 to 1. Reverses once the truck has stopped. */
  brake: number;
  /** -1 to 1. Positive lifts the nose. */
  tilt: number;
  /** Where a finger holds the throttle lever, 0 to 1. Below zero is the brake at the bottom. Planes only. */
  lever?: number | null;
}

export const NO_INPUT: Readonly<DriveInput> = { gas: 0, brake: 0, tilt: 0 };

/** Cab, then every wheel, then the trailer. */
export type TruckPose = readonly Pose[];

export interface Axle {
  readonly tracked: TrackedBody;
  readonly joint: WheelJoint;
  readonly spec: AxleSpec;
  /** The body it hangs from. */
  readonly parent: TrackedBody;
  readonly localX: number;
  grounded: boolean;
  /** Metres of spring compression from full droop. */
  compression: number;
  /** Tyre surface speed minus road speed, m/s. */
  slip: number;
}

/** What the rest of the game needs from anything you can drive. */
export interface Craft {
  readonly spec: VehicleSpec;
  readonly chassis: TrackedBody;
  readonly trailer: TrackedBody | null;
  /** Whatever the cargo sits on. */
  readonly deck: TrackedBody;
  readonly axles: readonly Axle[];
  readonly braking: boolean;
  readonly reversing: boolean;
  readonly throttle: number;
  footing: number;
  readonly fold: number;
  readonly jackknifed: boolean;
  readonly reach: { readonly back: number; readonly front: number };
  readonly forwardSpeed: number;
  /** Wheels on the road, or 1 for a hull in the water. */
  readonly groundedCount: number;
  applyTuning(): void;
  place(pose: TruckPose): void;
  savePose(): TruckPose;
  drive(input: DriveInput, frontShare?: number, slope?: number): void;
  sense(): void;
}

const vehicleFilter = { filterCategoryBits: LAYER.vehicle, filterMaskBits: 0xffff };
const wheelFilter = { filterCategoryBits: LAYER.wheel, filterMaskBits: 0xffff & ~LAYER.cargo };
/** Fold between cab and trailer beyond which the lorry counts as jackknifed, in radians. */
const JACKKNIFE = 0.24;

/** Any of the road vehicles: a cab on wheels, and maybe a trailer behind it. */
export class Truck implements Craft {
  readonly chassis: TrackedBody;
  readonly trailer: TrackedBody | null = null;
  /** Whatever the cargo sits on: the trailer if there is one. */
  readonly deck: TrackedBody;
  readonly axles: readonly Axle[];
  readonly rear: Axle;
  readonly front: Axle;
  private readonly hitch: RevoluteJoint | null = null;
  braking = false;
  reversing = false;
  private stoppedFor = 0;
  /** Smoothed throttle, 0 to 1. */
  throttle = 0;
  /** Smoothed force of the trailer shoving the cab along, in newtons. */
  shove = 0;
  /** Share of the usual push the coupling stands before it folds. Less on ice. */
  footing = 1;
  /** How close the coupling is to folding, 0 to 1. */
  private strain = 0;

  constructor(
    protected readonly physics: PhysicsWorld,
    protected readonly tuning: Tuning,
    readonly spec: VehicleSpec,
    x: number,
    groundY: number,
  ) {
    // Spawn at ride height so the truck doesn't drop onto its springs.
    const y = groundY + spec.wheelRadius - this.droop - this.staticSag(spec.axles[0] as AxleSpec);
    this.chassis = physics.addBody({ type: 'dynamic', position: new Vec2(x, y), bullet: true });
    this.outline(this.chassis, spec.cab);
    if (spec.trailer) {
      const { hitch, kingpin } = spec.trailer;
      this.trailer = physics.addBody({ type: 'dynamic', position: new Vec2(x + hitch[0] - kingpin[0], y + hitch[1] - kingpin[1]), bullet: true });
      const joint = physics.world.createJoint(
        new RevoluteJoint({
          bodyA: this.trailer.body, bodyB: this.chassis.body,
          localAnchorA: new Vec2(...kingpin), localAnchorB: new Vec2(...hitch),
          collideConnected: false, enableLimit: true, lowerAngle: -0.75, upperAngle: 0.75,
          // A greasy plate: enough drag to calm it down, not enough to hold it straight.
          enableMotor: true, motorSpeed: 0, maxMotorTorque: 5000,
        }),
      );
      if (!joint) throw new Error('Could not couple the trailer');
      this.hitch = joint;
    }
    this.deck = this.trailer ?? this.chassis;
    this.outline(this.deck, spec.bed.deck);
    const gate = spec.bed.wall + tuning.chassis.tailgate;
    this.solid(this.deck, new Box(0.05, gate / 2, new Vec2(spec.bed.from + 0.05, gate / 2), 0));
    this.axles = spec.axles.map((a) => this.buildAxle(a));
    this.rear = this.axles[0] as Axle;
    this.front = this.axles.find((a) => a.spec.role === 'front') as Axle;
    this.applyTuning();
  }

  /** Wheel height with the springs fully extended. */
  private get droop(): number {
    return this.spec.droopY - this.tuning.suspension.lift;
  }

  private massOf(a: AxleSpec): number {
    return a.on === 'trailer' ? (this.spec.trailer?.mass ?? 0) : this.tuning.chassis.mass;
  }

  private staticSag(a: AxleSpec): number {
    const { world, suspension } = this.tuning;
    return Math.min((this.massOf(a) * world.gravity * a.carries) / suspension.stiffness, suspension.travel);
  }

  protected solid(on: TrackedBody, shape: Polygon | Box): void {
    on.body.createFixture({ shape, friction: 0.45, restitution: 0.08, density: 1, ...vehicleFilter });
  }

  private outline(on: TrackedBody, parts: VehicleSpec['cab']): void {
    for (const part of parts) this.solid(on, new Polygon(part.map(([px, py]) => new Vec2(px, py))));
  }

  private buildAxle(spec: AxleSpec): Axle {
    const parent = spec.on === 'trailer' && this.trailer ? this.trailer : this.chassis;
    const at = parent.body.getPosition();
    const sag = this.staticSag(spec);
    const tracked = this.physics.addBody({
      type: 'dynamic',
      position: new Vec2(at.x + spec.x, at.y + this.droop + sag),
      bullet: true,
    });
    tracked.body.createFixture({
      shape: new Circle(this.spec.wheelRadius),
      density: 1,
      restitution: 0,
      ...wheelFilter,
    });
    const joint = this.physics.world.createJoint(
      new WheelJoint({
        bodyA: parent.body,
        bodyB: tracked.body,
        localAnchorA: new Vec2(spec.x, this.droop),
        localAnchorB: new Vec2(0, 0),
        localAxisA: new Vec2(0, 1),
        enableMotor: true,
        motorSpeed: 0,
        maxMotorTorque: 0,
        frequencyHz: 2,
        dampingRatio: 0.5,
      }),
    );
    if (!joint) throw new Error('Could not create the wheel joint');
    return { tracked, joint, spec, parent, localX: spec.x, grounded: true, compression: sag, slip: 0 };
  }

  /** Pushes tuning into the live bodies. Safe to call while driving. */
  applyTuning(): void {
    const { chassis, wheels, suspension } = this.tuning;
    const setMass = (on: TrackedBody, mass: number, x: number, y: number, inertia: number): void => {
      // Planck wants inertia about the body origin, not the centre of mass.
      on.body.setMassData({ mass, center: new Vec2(x, y), I: inertia + mass * (x * x + y * y) });
      // A parked truck may be asleep and would ignore the change.
      on.body.setAwake(true);
    };
    setMass(this.chassis, chassis.mass, chassis.comX, chassis.comY, chassis.inertia);
    const { trailer } = this.spec;
    if (this.trailer && trailer) setMass(this.trailer, trailer.mass, trailer.com[0], trailer.com[1], trailer.inertia);
    for (const axle of this.axles) {
      const r = this.spec.wheelRadius;
      axle.tracked.body.setMassData({
        mass: wheels.mass,
        center: new Vec2(0, 0),
        I: 0.6 * wheels.mass * r * r,
      });
      for (let f = axle.tracked.body.getFixtureList(); f; f = f.getNext()) {
        // Planck mixes friction as sqrt(a × b). Squaring makes `grip` the real coefficient.
        f.setFriction(wheels.grip * wheels.grip);
      }
      // Planck's spring is set by frequency, so convert from a real spring rate.
      const onTrailer = axle.spec.on === 'trailer' && trailer;
      const mass = onTrailer ? trailer.mass : chassis.mass;
      const inertia = onTrailer ? trailer.inertia : chassis.inertia;
      const lever = axle.localX - (onTrailer ? trailer.com[0] : chassis.comX);
      const effective = 1 / (1 / mass + 1 / wheels.mass + (lever * lever) / inertia);
      const omega = Math.sqrt(suspension.stiffness / effective);
      axle.joint.setSpringFrequencyHz(omega / (2 * Math.PI));
      axle.joint.setSpringDampingRatio(suspension.damping / (2 * effective * omega));
    }
  }

  /** Angle between cab and trailer. Positive when the coupling has risen. */
  get fold(): number {
    return this.trailer ? this.trailer.body.getAngle() - this.chassis.body.getAngle() : 0;
  }

  get jackknifed(): boolean {
    return Math.abs(this.fold) > JACKKNIFE;
  }

  private get bodies(): TrackedBody[] {
    return [this.chassis, ...this.axles.map((a) => a.tracked), ...(this.trailer ? [this.trailer] : [])];
  }

  /** The furthest points behind and ahead of the cab's origin, on level ground. */
  get reach(): { readonly back: number; readonly front: number } {
    const { spec } = this;
    return { back: Math.min(spec.rear, spec.bed.from), front: spec.nose };
  }

  /** Speed along the truck's own nose direction, m/s. */
  get forwardSpeed(): number {
    const v = this.chassis.body.getLinearVelocity();
    const a = this.chassis.body.getAngle();
    return v.x * Math.cos(a) + v.y * Math.sin(a);
  }

  get groundedCount(): number {
    return this.axles.reduce((n, a) => n + (a.grounded ? 1 : 0), 0);
  }

  /** Restores a saved resting pose, so a loaded truck starts on compressed springs. */
  place(pose: TruckPose): void {
    this.bodies.forEach((t, i) => {
      const p = pose[i];
      if (!p) return;
      t.body.setTransform(new Vec2(p.x, p.y), p.angle);
      t.capture();
    });
  }

  savePose(): TruckPose {
    return this.bodies.map((t) => t.pose(1));
  }

  /**
   * Call once before each physics step.
   * `frontShare` is the share of weight on the front wheels, `slope` the ground angle.
   */
  drive(input: DriveInput, frontShare = 1, slope = 0): void {
    const { engine, brakes, chassis } = this.tuning;
    const body = this.chassis.body;
    const speed = this.forwardSpeed;
    const gas = clamp01(input.gas);
    const brake = clamp01(input.brake);
    if (gas > 0 || brake > 0 || input.tilt !== 0) body.setAwake(true);

    const wantsReverse = brake > 0 && gas === 0;
    this.stoppedFor = wantsReverse && speed < 0.5 ? this.stoppedFor + STEP_DT : 0;
    // Already rolling backwards counts as reversing, so the pedal never fights the hill.
    this.reversing =
      wantsReverse && (this.reversing ? speed < 1.2 : this.stoppedFor > brakes.reverseDelay || speed < -0.8);
    this.braking = brake > 0 && !this.reversing;
    const push = this.reversing ? brake : gas;
    const rate = STEP_DT / engine.throttleRise;
    this.throttle += Math.min(Math.max(push - this.throttle, -rate * 2), rate);

    const parked = push === 0 && Math.abs(speed) < 0.35;
    const direction = this.reversing ? -1 : 1;
    const top = this.reversing ? engine.reverseTopSpeed : engine.topSpeed;

    const count = { rear: 0, front: 0, trailer: 0 };
    for (const a of this.axles) count[a.spec.role]++;
    const trailerBrakes = this.spec.trailer?.brakes ?? 0;
    for (const axle of this.axles) {
      const { joint, spec } = axle;
      const share = 1 / count[spec.role];
      const isRear = spec.role === 'rear';
      if (this.braking || parked) {
        const bias = share * (spec.role === 'trailer' ? trailerBrakes : (1 - trailerBrakes) * (isRear ? 1 - brakes.frontBias : brakes.frontBias));
        joint.setMotorSpeed(0);
        joint.setMaxMotorTorque(brakes.maxTorque * bias * (parked ? 1 : brake));
      } else if (push > 0) {
        const bias = share * (spec.role === 'trailer' ? 0 : isRear ? engine.rearBias : 1 - engine.rearBias);
        const spin = Math.abs(joint.getJointSpeed());
        const byPower = (engine.powerKw * 1000) / Math.max(spin, 0.1);
        joint.setMotorSpeed((-direction * top) / this.spec.wheelRadius);
        joint.setMaxMotorTorque(Math.min(engine.maxTorque * (this.reversing ? engine.reverseTorque : 1), byPower) * bias * this.throttle);
      } else {
        joint.setMotorSpeed(0);
        joint.setMaxMotorTorque(engine.coastTorque / this.axles.length);
      }
    }
    this.springs();

    if (push > 0 && !this.reversing && this.rear.grounded) {
      const light = Math.max(chassis.wheelieBelow - frontShare, 0);
      // Fades out by about 20 degrees, so it lifts the nose but never flips the truck by itself.
      const room = Math.min(Math.max(1 - (body.getAngle() - slope) / 0.36, 0), 1);
      if (light > 0) body.applyTorque(light * chassis.wheelie * this.throttle * room, false);
    }

    this.applyAirControl(input.tilt, gas - brake);
    this.applyShove();

    const v = body.getLinearVelocity();
    const drag = chassis.drag * v.length();
    if (drag > 0.01) body.applyForce(new Vec2(-v.x * drag, -v.y * drag), body.getWorldCenter(), false);
  }

  /** Overload leaves and bump stops, on top of Planck's own springs. */
  protected springs(): void {
    const { suspension } = this.tuning;
    for (const axle of this.axles) {
      const { joint, spec } = axle;
      // Overload leaves: they only touch once the truck sags below its empty height.
      const frame = axle.parent.body;
      const loaded = joint.getJointTranslation() - this.staticSag(spec);
      if (spec.role !== 'front' && suspension.rearHelper > 0 && loaded > 0) {
        const axis = frame.getWorldVector(new Vec2(0, 1));
        const at = axle.tracked.body.getWorldCenter();
        frame.applyForce(Vec2.mul(axis, suspension.rearHelper * loaded), at, false);
        axle.tracked.body.applyForce(Vec2.mul(axis, -suspension.rearHelper * loaded), at, false);
      }

      // Bump stop: a progressive spring that only exists near full compression.
      const over = joint.getJointTranslation() - suspension.travel;
      if (over > 0) {
        const wheel = axle.tracked.body;
        const axis = frame.getWorldVector(new Vec2(0, 1));
        const at = wheel.getWorldCenter();
        const rel = Vec2.sub(wheel.getLinearVelocity(), frame.getLinearVelocityFromWorldPoint(at));
        const closing = Vec2.dot(rel, axis);
        const force = Math.max(
          0,
          suspension.bumpStiffness * over * (1 + over * 6) + suspension.bumpDamping * closing,
        );
        frame.applyForce(Vec2.mul(axis, force), at, false);
        wheel.applyForce(Vec2.mul(axis, -force), at, false);
      }
    }
  }

  /**
   * A trailer that outweighs the cab's grip pushes it. Shove hard enough and the coupling
   * rises, the drive wheels go light and the whole thing folds. Pulling straightens it.
   */
  private applyShove(): void {
    if (!this.hitch || !this.trailer) return;
    const cab = this.chassis.body;
    const along = cab.getWorldVector(new Vec2(1, 0));
    const force = Vec2.dot(this.hitch.getReactionForce(1 / STEP_DT), along);
    this.shove += (force - this.shove) * 0.06;
    const { shoveLimit, shoveLift } = this.tuning.trailer;
    // It takes a moment of shoving to start a fold, and a moment of pulling to stop one.
    const over = this.shove / (shoveLimit * this.footing) - 1;
    const rate = over > 0 && this.forwardSpeed > 3 ? 1.2 + Math.min(over, 1.5) * 4 : this.throttle > 0.2 ? -3 : -0.7;
    this.strain = Math.min(Math.max(this.strain + rate * STEP_DT, 0), 1);
    const give = Math.max(this.strain - 0.3, 0) / 0.7;
    if (give === 0) return;
    // Fades as it folds, so it ends up bent rather than launched.
    const room = Math.min(Math.max(1 - Math.abs(this.fold) / 0.72, 0), 1);
    const lift = give * shoveLift * 1000 * room;
    const at = this.hitch.getAnchorB();
    cab.applyForce(new Vec2(0, lift * 0.6), at, false);
    this.trailer.body.applyForce(new Vec2(0, lift * 0.4), at, false);
  }

  private applyAirControl(tilt: number, pedals: number): void {
    const { air, chassis } = this.tuning;
    const onCab = this.axles.filter((a) => a.spec.on === 'cab' && a.grounded).length;
    const authority = [1, air.oneWheelFactor, 0][onCab] ?? 0;
    if (authority === 0) return;
    const body = this.chassis.body;
    const spin = body.getAngularVelocity();
    if (tilt !== 0) {
      // Fade out as spin approaches the limit, but always allow full counter-steer.
      const room = Math.min(Math.max(1 - (spin * Math.sign(tilt)) / air.maxSpin, 0), 1);
      body.applyTorque(tilt * air.tiltAccel * chassis.inertia * authority * room, true);
    } else if (onCab === 0) {
      const pitch = Math.abs(spin) < air.maxSpin ? pedals * air.pedalPitch : 0;
      body.applyTorque((pitch - spin * air.settle) * chassis.inertia, false);
    }
  }

  /** Call once after each physics step. */
  sense(): void {
    for (const axle of this.axles) {
      const wheel = axle.tracked.body;
      axle.grounded = false;
      for (let e = wheel.getContactList(); e; e = e.next) {
        if (e.contact.isTouching()) axle.grounded = true;
      }
      axle.compression = axle.joint.getJointTranslation();
      axle.slip = -wheel.getAngularVelocity() * this.spec.wheelRadius - this.forwardSpeed;
    }
  }
}

function clamp01(v: number): number {
  return Math.min(Math.max(v, 0), 1);
}
