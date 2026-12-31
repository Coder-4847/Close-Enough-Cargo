import { Box, Polygon, Vec2 } from 'planck';
import { STEP_DT, type Tuning } from '../config/tuning';
import type { VehicleSpec } from '../config/vehicles';
import { LAYER, type PhysicsWorld, type Pose, type TrackedBody } from '../physics/PhysicsWorld';
import { submerged, type Sea } from './Sea';
import type { Axle, Craft, DriveInput } from './Truck';

const filter = { filterCategoryBits: LAYER.vehicle, filterMaskBits: 0xffff };
const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
type Point = readonly [number, number];

/** One upright slice of the hull, in boat space. */
interface Slice {
  readonly outline: readonly Point[];
  readonly x: number;
  readonly width: number;
  /** Beam here, as a share of the average. Narrow ends are what make a boat lean. */
  readonly tight: number;
  readonly hull: boolean;
}

/** A hull, an engine and a bilge full of whatever came over the side. */
export class Boat implements Craft {
  readonly chassis: TrackedBody;
  readonly deck: TrackedBody;
  readonly trailer = null;
  readonly axles: readonly Axle[] = [];
  readonly slices: readonly Slice[];
  braking = false;
  reversing = false;
  throttle = 0;
  footing = 1;
  readonly fold = 0;
  readonly jackknifed = false;
  /** Water aboard, in kg. */
  bilge = 0;
  /** Where that water has run to, in metres from the middle. */
  private slosh = 0;
  /** Water coming in through the bottom, kg/s. */
  leak = 0;
  /** Water that came over the sides this step, in kg/s, and where. */
  overside = 0;
  oversideX = 0;
  /** Square metres of hull below the surface. */
  wet = 1;
  /** Vertical speed of the bow through the surface, for spray. */
  slam = 0;
  /** 0 to 1: how well the propeller bites. */
  bite = 1;
  /** Hardest knock from rock or driftwood this step, m/s. */
  knock = 0;
  /** Where the ropes hold it, or null when under way. */
  private berth: number | null = null;

  constructor(
    physics: PhysicsWorld,
    private readonly tuning: Tuning,
    readonly spec: VehicleSpec,
    private readonly sea: Sea,
    x: number,
  ) {
    const { hull } = spec;
    if (!hull) throw new Error(`${spec.name} has no hull`);
    this.slices = this.cut();
    this.chassis = physics.addBody({ type: 'dynamic', position: new Vec2(x, sea.level + this.floatHeight()), bullet: true });
    this.deck = this.chassis;
    for (const part of [...spec.cab, ...spec.bed.deck]) this.solid(new Polygon(part.map(([px, py]) => new Vec2(px, py))));
    const { bed } = spec;
    const gate = bed.wall + tuning.chassis.tailgate;
    this.solid(new Box(0.06, gate / 2, new Vec2(bed.from + 0.06, gate / 2), 0));
    this.applyTuning();
  }

  private solid(shape: Polygon | Box): void {
    this.chassis.body.createFixture({ shape, friction: 0.45, restitution: 0.05, density: 1, ...filter });
  }

  /** Top of the sides above the deck. Upgrades raise it. */
  get gunwale(): number {
    return (this.spec.hull?.side ?? 0) + this.tuning.chassis.tailgate;
  }

  private cut(): Slice[] {
    const { keel, sheer } = this.spec.hull!;
    const at = (line: readonly Point[], x: number): number => {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1] as Point;
        const b = line[i] as Point;
        if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
      }
      return line.at(-1)?.[1] ?? 0;
    };
    const from = keel[0]![0];
    const to = keel.at(-1)![0];
    const mid = (from + to) / 2;
    const n = Math.round((to - from) / 0.9);
    const w = (to - from) / n;
    const out: Slice[] = [];
    for (let i = 0; i < n; i++) {
      const a = from + i * w;
      const b = a + w;
      out.push({ x: a + w / 2, width: w, hull: true, tight: 1.22 - 0.8 * ((a + w / 2 - mid) / (mid - from)) ** 2, outline: [[a, at(keel, a)], [b, at(keel, b)], [b, this.gunwale + at(sheer, b)], [a, this.gunwale + at(sheer, a)]] });
    }
    for (const part of this.spec.cab.slice(this.spec.hull!.parts)) {
      const xs = part.map((p) => p[0]);
      out.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, width: Math.max(...xs) - Math.min(...xs), hull: false, tight: 0.25, outline: part });
    }
    return out;
  }

  /** Height of the deck above still water, with nothing aboard. */
  private floatHeight(): number {
    const { mass } = this.tuning.chassis;
    let lo = -1;
    let hi = 4;
    for (let i = 0; i < 24; i++) {
      const y = (lo + hi) / 2;
      const area = this.slices.reduce((s, c) => s + submerged(c.outline, 0, -y, 0).area * c.tight, 0);
      if (area * this.tuning.boat.lift > mass) lo = y;
      else hi = y;
    }
    return (lo + hi) / 2;
  }

  applyTuning(): void {
    const { mass, inertia, comX, comY } = this.tuning.chassis;
    this.chassis.body.setMassData({ mass, center: new Vec2(comX, comY), I: inertia + mass * (comX * comX + comY * comY) });
    this.chassis.body.setSleepingAllowed(false);
    this.chassis.body.setAwake(true);
  }

  get reach(): { readonly back: number; readonly front: number } {
    return { back: this.spec.rear, front: this.spec.nose };
  }

  get forwardSpeed(): number {
    const v = this.chassis.body.getLinearVelocity();
    const a = this.chassis.body.getAngle();
    return v.x * Math.cos(a) + v.y * Math.sin(a);
  }

  /** 1 while any of the hull is in the water. */
  get groundedCount(): number {
    return this.wet > 0.05 ? 1 : 0;
  }

  /** Most water it can hold before it goes down. */
  get capacity(): number {
    return this.spec.hull!.holds;
  }

  /** 0 dry, 1 full. */
  get swamped(): number {
    return Math.min(this.bilge / this.capacity, 1);
  }

  get sunk(): boolean {
    return this.swamped > 0.97;
  }

  moor(x: number | null): void {
    this.berth = x;
  }

  place(pose: readonly Pose[]): void {
    const p = pose[0];
    if (!p) return;
    this.chassis.body.setTransform(new Vec2(p.x, p.y), p.angle);
    this.chassis.capture();
  }

  savePose(): readonly Pose[] {
    return [this.chassis.pose(1)];
  }

  /** Records a blow from rock or timber. */
  feel(impulse: number): void {
    this.knock = Math.max(this.knock, impulse / this.tuning.chassis.mass);
  }

  drive(input: DriveInput): void {
    const t = this.tuning.boat;
    const { gravity } = this.tuning.world;
    const { body } = this.chassis;
    const { sea } = this;
    const gas = clamp(input.gas, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    this.reversing = brake > 0 && gas === 0;
    this.braking = this.reversing && this.forwardSpeed > 0.5;
    const push = this.reversing ? brake : gas;
    const rate = STEP_DT / this.tuning.engine.throttleRise;
    this.throttle += clamp(push - this.throttle, -rate * 2, rate);

    this.knock = 0;
    const along = body.getWorldVector(new Vec2(1, 0));
    const up = body.getWorldVector(new Vec2(0, 1));
    this.wet = 0;
    this.overside = 0;
    let bow = 0;
    for (const s of this.slices) {
      const outline = s.outline.map(([x, y]): Point => {
        const p = body.getWorldPoint(new Vec2(x, y));
        return [p.x, p.y];
      });
      const cx = body.getWorldPoint(new Vec2(s.x, 0)).x;
      const y0 = sea.heightAt(cx);
      const slope = sea.slopeAt(cx, 1.2);
      const under = submerged(outline, cx, y0, slope);
      if (under.area <= 0) continue;
      const area = under.area * s.tight;
      this.wet += area;
      const at = new Vec2(under.x, under.y);
      // Water pushes at right angles to its surface, so a boat slides down the face of a wave.
      const lift = area * t.lift * gravity;
      const lean = 1 / Math.hypot(1, slope);
      const f = new Vec2(-slope * lean * lift * t.surf, lift);
      // Drag against the water, which is moving too.
      const v = body.getLinearVelocityFromWorldPoint(at);
      const flow = sea.flowAt(at.x, at.y);
      const rx = v.x - flow.x;
      const ry = v.y - flow.y;
      const forth = rx * along.x + ry * along.y;
      const heave = rx * up.x + ry * up.y;
      const wetMass = area * t.lift;
      const dAlong = -wetMass * forth * (t.drag * Math.abs(forth) + 0.05);
      const dHeave = -wetMass * heave * (t.heave + 0.35 * Math.abs(heave));
      f.x += along.x * dAlong + up.x * dHeave;
      f.y += along.y * dAlong + up.y * dHeave;
      body.applyForce(f, at, false);
      if (s.x > this.spec.nose - 2.4 && s.hull) bow = Math.max(bow, -heave * Math.min(under.area, 1));
    }
    this.slam = bow;
    this.flood();
    this.run(push, along);

    // Leaning does most in the air, and a little with the whole hull in the water.
    if (input.tilt !== 0) {
      const spin = body.getAngularVelocity();
      const room = clamp(1 - (spin * Math.sign(input.tilt)) / 1.6, 0, 1);
      body.applyTorque(input.tilt * t.trim * (this.groundedCount ? 1 : 0.65) * this.tuning.chassis.inertia * room, false);
    }
    const p = body.getWorldCenter();
    const wind = sea.windAt(p.x);
    if (wind > 0) body.applyForce(new Vec2(-wind * this.tuning.chassis.mass, 0), body.getWorldPoint(new Vec2(this.spec.hull!.windage, 1)), false);
    if (this.berth !== null) {
      const m = body.getMass() + this.bilge;
      const v = body.getLinearVelocity();
      body.applyForce(new Vec2(clamp((this.berth - body.getPosition().x) * 5 - v.x * 3, -4, 4) * m, 0), p, false);
    }
  }

  private run(push: number, along: Vec2): void {
    const t = this.tuning.boat;
    const { body } = this.chassis;
    const { screw } = this.spec.hull!;
    const at = body.getWorldPoint(new Vec2(screw[0], screw[1]));
    // A propeller in the air only makes noise. A better one bites before it's fully under.
    const depth = this.sea.heightAt(at.x) - at.y;
    const bite = clamp((depth + t.grab) / 0.45, 0, 1);
    this.bite += (bite - this.bite) * 0.12;
    if (push <= 0 || this.throttle < 0.01 || this.sunk) return;
    const way = this.reversing ? -t.astern : 1;
    const speed = Math.max(Math.abs(this.forwardSpeed), 1);
    const force = Math.min(t.thrust, (this.tuning.engine.powerKw * 1000) / speed) * way * this.throttle * this.bite;
    body.applyForce(new Vec2(along.x * force, along.y * force), at, true);
  }

  /** Water over the sides and through the bottom, the pump, and where it all sloshes to. */
  private flood(): void {
    const t = this.tuning.boat;
    const { body } = this.chassis;
    const { sea } = this;
    let where = 0;
    for (const s of this.slices) {
      if (!s.hull) continue;
      const top = body.getWorldPoint(new Vec2(s.x, (s.outline[2]![1] + s.outline[3]![1]) / 2));
      const over = sea.heightAt(top.x) - top.y;
      if (over <= 0) continue;
      const rate = Math.min(over, 0.7) ** 1.5 * s.width * 1100 * this.spec.hull!.gulp;
      this.overside += rate;
      where += rate * s.x;
    }
    if (this.overside > 0) this.oversideX = where / this.overside;
    // Rolled right over: it fills in seconds.
    if (Math.cos(body.getAngle()) < 0) this.overside += this.capacity * 0.35;
    this.leak *= 1 - 0.06 * STEP_DT;
    if (this.leak < 4) this.leak = 0;
    this.bilge = clamp(this.bilge + (this.overside + this.leak - t.pump) * STEP_DT, 0, this.capacity);
    if (this.bilge <= 0) return;
    const half = (this.spec.nose - this.spec.rear) / 2;
    const want = clamp(-Math.tan(clamp(body.getAngle(), -1.2, 1.2)) * half * 2.6, -half * 0.8, half * 0.8);
    this.slosh += (want - this.slosh) * STEP_DT * 1.6;
    const middle = (this.spec.nose + this.spec.rear) / 2;
    const at = body.getWorldPoint(new Vec2(middle + this.slosh, -0.5));
    body.applyForce(new Vec2(0, -this.bilge * this.tuning.world.gravity), at, false);
  }

  /** Everything a boat feels is worked out in `drive`. */
  sense(): void {}
}
