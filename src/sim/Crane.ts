import { Polygon, Circle, RopeJoint, testOverlap, Transform, Vec2, AABB, type Shape } from 'planck';
import { STEP_DT, type Tuning } from '../config/tuning';
import { LAYER, type PhysicsWorld, type Pose, type TrackedBody } from '../physics/PhysicsWorld';
import type { CargoItem } from './Cargo';

export interface CraneInput {
  /** Absolute target for the hook, from a mouse. */
  aim: { x: number; y: number } | null;
  /** Steady movement, -1 to 1, from keys or a stick. */
  moveX: number;
  moveY: number;
  /** Relative movement in metres, from dragging a finger. */
  nudgeX: number;
  nudgeY: number;
  grab: boolean;
  /** Eighth-turns this step. Positive is anticlockwise. */
  rotate: number;
}

export const NO_CRANE: Readonly<CraneInput> = {
  aim: null, moveX: 0, moveY: 0, nudgeX: 0, nudgeY: 0, grab: false, rotate: 0,
};

const TURN = Math.PI / 4;
const MIN_CABLE = 0.9;
const SLING = 0.28;

/** Overhead crane: a trolley on a rail, a cable, and a hook or whatever is hanging from it. */
export class Crane {
  readonly trolley: TrackedBody;
  readonly hook: TrackedBody;
  held: CargoItem | null = null;
  /** The item that a grab would pick up. */
  candidate: CargoItem | null = null;
  /** Where the held item would come to rest, or null. */
  landing: Pose | null = null;
  private joint: RopeJoint;
  private cable: number;
  private speed = 0;
  /** Where the operator wants the hook. */
  readonly target: { x: number; y: number };
  private aimOffset = { x: 0, y: 0 };
  private turnTo = 0;
  private landingAge = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly tuning: Tuning,
    private readonly cargo: readonly CargoItem[],
    readonly rail: { readonly from: number; readonly to: number; readonly y: number; readonly floor: number; /** Where the quay ends and the water starts. */ readonly edge?: number },
    startX: number,
    private readonly strength = 500,
  ) {
    this.cable = 3;
    this.trolley = physics.addBody({ type: 'kinematic', position: new Vec2(startX, rail.y) });
    this.hook = physics.addBody({
      type: 'dynamic',
      position: new Vec2(startX, rail.y - this.cable),
      fixedRotation: true,
      linearDamping: 0.4,
    });
    this.hook.body.createFixture({ shape: new Circle(0.15), density: 300, filterMaskBits: 0 });
    this.target = { x: startX, y: rail.y - this.cable };
    this.joint = this.hang(this.hook, this.cable);
  }

  private hang(load: TrackedBody, length: number): RopeJoint {
    const joint = this.physics.world.createJoint(
      new RopeJoint({
        bodyA: this.trolley.body,
        bodyB: load.body,
        localAnchorA: new Vec2(0, 0),
        localAnchorB: load.body.getLocalCenter(),
        maxLength: length,
        collideConnected: false,
      }),
    );
    if (!joint) throw new Error('Could not create the cable');
    return joint;
  }

  /** Cable between the hook and the middle of the held item. */
  private get sling(): number {
    return this.held ? this.held.reach + SLING : 0;
  }

  /** Where to draw the hook. */
  hookPose(alpha: number): { x: number; y: number } {
    if (!this.held) return this.hook.pose(alpha);
    const top = this.trolley.pose(alpha);
    const p = this.held.tracked.pose(alpha);
    const d = Math.hypot(top.x - p.x, top.y - p.y) || 1;
    const k = Math.min(this.sling / d, 1);
    return { x: p.x + (top.x - p.x) * k, y: p.y + (top.y - p.y) * k };
  }

  step(input: CraneInput): void {
    const t = this.tuning.crane;
    const { rail, target } = this;
    if (input.aim) {
      target.x = input.aim.x + this.aimOffset.x;
      target.y = input.aim.y + this.aimOffset.y;
    } else {
      target.x += input.moveX * t.trolleySpeed * 0.8 * STEP_DT + input.nudgeX;
      target.y += input.moveY * t.hoistSpeed * 0.75 * STEP_DT + input.nudgeY;
    }
    target.x = clamp(target.x, rail.from, rail.to);
    // Over the water it can fish out whatever still floats.
    target.y = clamp(target.y, rail.floor + (target.x > (rail.edge ?? Infinity) ? -1.5 : 0.1), rail.y - MIN_CABLE);

    // Heavy loads make the crane lazier.
    const strain = 1 / (1 + (this.held?.def.mass ?? 0) / this.strength);
    const x = this.trolley.body.getPosition().x;
    const want = clamp((target.x - x) * 4.5, -t.trolleySpeed, t.trolleySpeed) * strain;
    this.speed += clamp(want - this.speed, -t.trolleyAccel * STEP_DT, t.trolleyAccel * STEP_DT);
    this.trolley.body.setLinearVelocity(new Vec2(this.speed, 0));

    const load = this.held?.tracked ?? this.hook;
    const p = load.body.getWorldCenter();
    const actual = Math.hypot(p.x - x, p.y - rail.y);
    const wantCable = rail.y - target.y;
    let rate = clamp((wantCable - this.cable) * 9, -t.hoistSpeed, t.hoistSpeed) * strain;
    if (this.held && rate > 0) {
      const gap = this.landing ? this.held.body.getPosition().y - this.landing.y : 0;
      rate = Math.min(rate, t.softLanding + Math.max(gap - 0.3, 0) * 4);
    }
    // Never pay out much slack: lifting must respond at once.
    this.cable = clamp(this.cable + rate * STEP_DT, MIN_CABLE, Math.max(actual - this.sling + 0.12, MIN_CABLE));
    this.joint.setMaxLength(this.cable + this.sling);
    load.body.setAwake(true);

    // Swing damping, relative to the trolley.
    const mass = load.body.getMass();
    const v = load.body.getLinearVelocity();
    load.body.applyForce(new Vec2((this.speed - v.x) * mass * t.swingDamping * (this.held ? 1 : 2), 0), p, true);

    if (this.held) {
      this.turnTo += input.rotate * TURN;
      const { body } = this.held;
      const error = this.turnTo - body.getAngle();
      const torque = clamp(error * 90 - body.getAngularVelocity() * 17, -70, 70);
      body.applyTorque(torque * body.getInertia(), true);
    }

    this.candidate = this.held ? null : this.nearest();
    if (input.grab) {
      if (this.held) this.release();
      else if (this.candidate) this.grab(this.candidate, input.aim !== null);
    }
    this.landingAge++;
    if (!this.held) this.landing = null;
    else if (this.landingAge % 4 === 0 || !this.landing) this.landing = this.predictLanding(this.held);
  }

  private nearest(): CargoItem | null {
    const h = this.hook.body.getPosition();
    let best: CargoItem | null = null;
    let bestDistance = this.tuning.crane.grabRange;
    for (const item of this.cargo) {
      const q = item.body.getLocalPoint(h);
      const [w, hgt] = item.def.size;
      const d = Math.hypot(Math.max(Math.abs(q.x) - w / 2, 0), Math.max(Math.abs(q.y) - hgt / 2, 0));
      // Inside several outlines at once, the closest middle wins.
      const score = d + Math.hypot(q.x, q.y) * 0.01;
      if (score < bestDistance) {
        best = item;
        bestDistance = score;
      }
    }
    return best;
  }

  private grab(item: CargoItem, aimed: boolean): void {
    const hookAt = this.hook.body.getPosition();
    const before = { x: hookAt.x, y: hookAt.y };
    this.physics.world.destroyJoint(this.joint);
    this.hook.body.setActive(false);
    this.held = item;
    this.candidate = null;
    this.turnTo = Math.round(item.body.getAngle() / TURN) * TURN;
    const x = this.trolley.body.getPosition().x;
    const c = item.body.getWorldCenter();
    const distance = Math.hypot(c.x - x, c.y - this.rail.y);
    this.joint = this.hang(item.tracked, distance);
    this.cable = Math.max(distance - this.sling, MIN_CABLE);
    // The hook hops up to its place above the item. Keep the mouse feeling attached to it,
    // with a small lift so the player sees that the grab worked.
    const y = c.y + this.sling + 0.3;
    if (aimed) this.aimOffset = { x: 0, y: this.aimOffset.y + y - before.y };
    this.target.y = y;
    this.landing = null;
  }

  release(): void {
    const item = this.held;
    if (!item) return;
    const at = this.hookPose(1);
    const v = item.body.getLinearVelocity();
    this.physics.world.destroyJoint(this.joint);
    // A gentle let-go: most of the swing and drop speed is taken out.
    item.body.setLinearVelocity(new Vec2(v.x * 0.35, Math.max(v.y, -1) * 0.35));
    item.body.setAngularVelocity(item.body.getAngularVelocity() * 0.3);
    this.held = null;
    this.landing = null;
    this.hook.body.setActive(true);
    this.hook.body.setTransform(new Vec2(at.x, at.y), 0);
    this.hook.body.setLinearVelocity(new Vec2(v.x * 0.35, 0));
    this.hook.capture();
    this.target.y = Math.min(at.y + 0.25, this.rail.y - MIN_CABLE);
    this.aimOffset = { x: 0, y: 0 };
    this.joint = this.hang(this.hook, this.cable);
  }

  /** Slides the held outline straight down until it would touch something. */
  private predictLanding(item: CargoItem): Pose | null {
    const { body } = item;
    const p = body.getPosition();
    const angle = this.turnTo;
    const shapes: Shape[] = [];
    for (let f = body.getFixtureList(); f; f = f.getNext()) shapes.push(f.getShape());
    const others: { shape: Shape; xf: Transform; child: number }[] = [];
    const r = item.reach;
    this.physics.world.queryAABB(new AABB(new Vec2(p.x - r, this.rail.floor - 2.5), new Vec2(p.x + r, p.y + r)), (f) => {
      const b = f.getBody();
      if (b === body || b === this.hook.body || f.getFilterCategoryBits() & LAYER.wheel) return true;
      const s = f.getShape();
      if (s instanceof Polygon || s instanceof Circle) others.push({ shape: s, xf: b.getTransform(), child: 0 });
      return true;
    });
    const touches = (x: number, y: number): boolean => {
      const xf = new Transform(new Vec2(x, y), angle);
      return others.some((o) => shapes.some((s) => testOverlap(s, 0, o.shape, o.child, xf, o.xf)));
    };
    // A hairline fit snags on the way down, so only promise a gap with a little room to spare.
    const room = touches(p.x - 0.03, p.y) || touches(p.x + 0.03, p.y) ? 0 : 0.03;
    const hits = (y: number): boolean => touches(p.x - room, y) || (room > 0 && touches(p.x + room, y));
    // The yard is flat, so the ground is just a height.
    let bottom = Infinity;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (item.def.shape.type === 'circle') bottom = -item.def.shape.radius;
    else for (const part of item.def.shape.parts) for (const [x, y] of part) bottom = Math.min(bottom, x * sin + y * cos);
    const over = p.x > (this.rail.edge ?? Infinity);
    const floor = this.rail.floor - bottom - (over ? 2 : 0);
    if (hits(p.y)) return null;
    let high = p.y;
    while (high > floor) {
      const low = Math.max(high - 0.08, floor);
      if (hits(low)) {
        let a = low;
        let b = high;
        for (let i = 0; i < 4; i++) {
          const mid = (a + b) / 2;
          if (hits(mid)) a = mid;
          else b = mid;
        }
        return { x: p.x, y: b, angle };
      }
      high = low;
    }
    // Nothing below but water. That isn't a landing.
    return over ? null : { x: p.x, y: floor, angle };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}
