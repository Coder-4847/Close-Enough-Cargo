import { Box, Circle, Polygon, Vec2, WheelJoint } from 'planck';
import { PICKUP, STEP_DT, type Tuning } from '../config/tuning';
import { LAYER, type PhysicsWorld, type Pose, type TrackedBody } from '../physics/PhysicsWorld';

export interface DriveInput {
  /** 0 to 1. */
  gas: number;
  /** 0 to 1. Reverses once the truck has stopped. */
  brake: number;
  /** -1 to 1. Positive lifts the nose. */
  tilt: number;
}

export const NO_INPUT: Readonly<DriveInput> = { gas: 0, brake: 0, tilt: 0 };

/** Chassis, rear wheel, front wheel. */
export type TruckPose = readonly Pose[];

export interface Axle {
  readonly tracked: TrackedBody;
  readonly joint: WheelJoint;
  readonly localX: number;
  grounded: boolean;
  /** Metres of spring compression from full droop. */
  compression: number;
  /** Tyre surface speed minus road speed, m/s. */
  slip: number;
}

const vehicleFilter = { filterCategoryBits: LAYER.vehicle, filterMaskBits: 0xffff };
const wheelFilter = { filterCategoryBits: LAYER.wheel, filterMaskBits: 0xffff & ~LAYER.cargo };

export class Truck {
  readonly chassis: TrackedBody;
  readonly rear: Axle;
  readonly front: Axle;
  readonly axles: readonly [Axle, Axle];
  braking = false;
  reversing = false;
  private stoppedFor = 0;
  /** Smoothed throttle, 0 to 1. */
  throttle = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly tuning: Tuning,
    x: number,
    groundY: number,
  ) {
    // Spawn at ride height so the truck doesn't drop onto its springs.
    const y = groundY + PICKUP.wheelRadius - this.droop - this.staticSag();
    this.chassis = physics.addBody({ type: 'dynamic', position: new Vec2(x, y), bullet: true });
    this.buildColliders();
    this.rear = this.buildAxle(PICKUP.rearAxleX, x, y);
    this.front = this.buildAxle(PICKUP.frontAxleX, x, y);
    this.axles = [this.rear, this.front];
    this.applyTuning();
  }

  /** Wheel height with the springs fully extended. */
  private get droop(): number {
    return PICKUP.droopY - this.tuning.suspension.lift;
  }

  private staticSag(): number {
    const { chassis, world, suspension } = this.tuning;
    return Math.min((chassis.mass * world.gravity) / 2 / suspension.stiffness, suspension.travel);
  }

  private buildColliders(): void {
    const p = PICKUP;
    const body = this.chassis.body;
    const add = (shape: Polygon | Box, friction = 0.45): void => {
      body.createFixture({ shape, friction, restitution: 0.08, density: 1, ...vehicleFilter });
    };
    // Frame, with both ends cut away so ramps don't snag the bumpers.
    add(
      new Polygon([
        new Vec2(p.rear, -0.12),
        new Vec2(p.rear + 0.3, p.frameBottom),
        new Vec2(p.nose - 0.35, p.frameBottom),
        new Vec2(p.nose, -0.1),
        new Vec2(p.nose, p.bedFloor),
        new Vec2(p.rear, p.bedFloor),
      ]),
    );
    const gate = p.bedWall + this.tuning.chassis.tailgate;
    add(new Box(0.05, gate / 2, new Vec2(p.rear + 0.05, gate / 2), 0));
    add(
      new Polygon([
        new Vec2(p.cabRear, p.bedFloor),
        new Vec2(p.cabFront, p.bedFloor),
        new Vec2(p.cabFront, p.hoodRear),
        new Vec2(p.cabFront - 0.42, p.roof),
        new Vec2(p.cabRear, p.roof),
      ]),
    );
    add(
      new Polygon([
        new Vec2(p.cabFront, p.bedFloor),
        new Vec2(p.nose, p.bedFloor),
        new Vec2(p.nose - 0.06, p.hoodFront),
        new Vec2(p.cabFront, p.hoodRear),
      ]),
    );
  }

  private buildAxle(localX: number, x: number, y: number): Axle {
    const sag = this.staticSag();
    const tracked = this.physics.addBody({
      type: 'dynamic',
      position: new Vec2(x + localX, y + this.droop + sag),
      bullet: true,
    });
    tracked.body.createFixture({
      shape: new Circle(PICKUP.wheelRadius),
      density: 1,
      restitution: 0,
      ...wheelFilter,
    });
    const joint = this.physics.world.createJoint(
      new WheelJoint({
        bodyA: this.chassis.body,
        bodyB: tracked.body,
        localAnchorA: new Vec2(localX, this.droop),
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
    return { tracked, joint, localX, grounded: true, compression: sag, slip: 0 };
  }

  /** Pushes tuning into the live bodies. Safe to call while driving. */
  applyTuning(): void {
    const { chassis, wheels, suspension } = this.tuning;
    const com = new Vec2(chassis.comX, chassis.comY);
    // Planck wants inertia about the body origin, not the centre of mass.
    this.chassis.body.setMassData({
      mass: chassis.mass,
      center: com,
      I: chassis.inertia + chassis.mass * (com.x * com.x + com.y * com.y),
    });
    // A parked truck may be asleep and would ignore the change.
    this.chassis.body.setAwake(true);
    for (const axle of this.axles) {
      const r = PICKUP.wheelRadius;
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
      const lever = axle.localX - chassis.comX;
      const effective = 1 / (1 / chassis.mass + 1 / wheels.mass + (lever * lever) / chassis.inertia);
      const omega = Math.sqrt(suspension.stiffness / effective);
      axle.joint.setSpringFrequencyHz(omega / (2 * Math.PI));
      axle.joint.setSpringDampingRatio(suspension.damping / (2 * effective * omega));
    }
  }

  /** Speed along the truck's own nose direction, m/s. */
  get forwardSpeed(): number {
    const v = this.chassis.body.getLinearVelocity();
    const a = this.chassis.body.getAngle();
    return v.x * Math.cos(a) + v.y * Math.sin(a);
  }

  get groundedCount(): number {
    return (this.rear.grounded ? 1 : 0) + (this.front.grounded ? 1 : 0);
  }

  /** Restores a saved resting pose, so a loaded truck starts on compressed springs. */
  place(pose: TruckPose): void {
    [this.chassis, this.rear.tracked, this.front.tracked].forEach((t, i) => {
      const p = pose[i];
      if (!p) return;
      t.body.setTransform(new Vec2(p.x, p.y), p.angle);
      t.capture();
    });
  }

  savePose(): TruckPose {
    return [this.chassis, this.rear.tracked, this.front.tracked].map((t) => t.pose(1));
  }

  /**
   * Call once before each physics step.
   * `frontShare` is the share of weight on the front wheels, `slope` the ground angle.
   */
  drive(input: DriveInput, frontShare = 1, slope = 0): void {
    const { engine, brakes, suspension, chassis } = this.tuning;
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

    for (const axle of this.axles) {
      const isRear = axle === this.rear;
      const { joint } = axle;
      if (this.braking || parked) {
        const bias = isRear ? 1 - brakes.frontBias : brakes.frontBias;
        joint.setMotorSpeed(0);
        joint.setMaxMotorTorque(brakes.maxTorque * bias * (parked ? 1 : brake));
      } else if (push > 0) {
        const bias = isRear ? engine.rearBias : 1 - engine.rearBias;
        const spin = Math.abs(joint.getJointSpeed());
        const byPower = (engine.powerKw * 1000) / Math.max(spin, 0.1);
        joint.setMotorSpeed((-direction * top) / PICKUP.wheelRadius);
        joint.setMaxMotorTorque(Math.min(engine.maxTorque * (this.reversing ? engine.reverseTorque : 1), byPower) * bias * this.throttle);
      } else {
        joint.setMotorSpeed(0);
        joint.setMaxMotorTorque(engine.coastTorque / 2);
      }

      // Overload leaves: they only touch once the truck sags below its empty height.
      const loaded = joint.getJointTranslation() - this.staticSag();
      if (isRear && suspension.rearHelper > 0 && loaded > 0) {
        const axis = body.getWorldVector(new Vec2(0, 1));
        const at = axle.tracked.body.getWorldCenter();
        body.applyForce(Vec2.mul(axis, suspension.rearHelper * loaded), at, false);
        axle.tracked.body.applyForce(Vec2.mul(axis, -suspension.rearHelper * loaded), at, false);
      }

      // Bump stop: a progressive spring that only exists near full compression.
      const over = joint.getJointTranslation() - suspension.travel;
      if (over > 0) {
        const wheel = axle.tracked.body;
        const axis = body.getWorldVector(new Vec2(0, 1));
        const at = wheel.getWorldCenter();
        const rel = Vec2.sub(wheel.getLinearVelocity(), body.getLinearVelocityFromWorldPoint(at));
        const closing = Vec2.dot(rel, axis);
        const force = Math.max(
          0,
          suspension.bumpStiffness * over * (1 + over * 6) + suspension.bumpDamping * closing,
        );
        body.applyForce(Vec2.mul(axis, force), at, false);
        wheel.applyForce(Vec2.mul(axis, -force), at, false);
      }
    }

    if (push > 0 && !this.reversing && this.rear.grounded) {
      const light = Math.max(chassis.wheelieBelow - frontShare, 0);
      // Fades out by about 20 degrees, so it lifts the nose but never flips the truck by itself.
      const room = Math.min(Math.max(1 - (body.getAngle() - slope) / 0.36, 0), 1);
      if (light > 0) body.applyTorque(light * chassis.wheelie * this.throttle * room, false);
    }

    this.applyAirControl(input.tilt, gas - brake);

    const v = body.getLinearVelocity();
    const drag = chassis.drag * v.length();
    if (drag > 0.01) body.applyForce(new Vec2(-v.x * drag, -v.y * drag), body.getWorldCenter(), false);
  }

  private applyAirControl(tilt: number, pedals: number): void {
    const { air, chassis } = this.tuning;
    const authority = [1, air.oneWheelFactor, 0][this.groundedCount] ?? 0;
    if (authority === 0) return;
    const body = this.chassis.body;
    const spin = body.getAngularVelocity();
    if (tilt !== 0) {
      // Fade out as spin approaches the limit, but always allow full counter-steer.
      const room = Math.min(Math.max(1 - (spin * Math.sign(tilt)) / air.maxSpin, 0), 1);
      body.applyTorque(tilt * air.tiltAccel * chassis.inertia * authority * room, true);
    } else if (this.groundedCount === 0) {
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
      axle.slip = -wheel.getAngularVelocity() * PICKUP.wheelRadius - this.forwardSpeed;
    }
  }
}

function clamp01(v: number): number {
  return Math.min(Math.max(v, 0), 1);
}
