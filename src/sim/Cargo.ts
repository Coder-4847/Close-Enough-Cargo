import { Circle, Polygon, Vec2 } from 'planck';
import { BOXES, CARGO, type BoxId, type CargoDef, type CargoKind } from '../config/cargo';
import { STEP_DT, type Tuning } from '../config/tuning';
import { LAYER, type PhysicsWorld, type Pose, type TrackedBody } from '../physics/PhysicsWorld';
import { submerged, type Sea } from './Sea';
import type { Craft } from './Truck';

export interface CargoSpawn {
  readonly kind: CargoKind;
  readonly pose: Pose;
  readonly condition: number;
  readonly aboard: boolean;
  readonly box?: BoxId;
}

/** What an item is up to, for the label that floats over it. */
export interface Mood {
  readonly text: string;
  /** 0 to 1: how close it is to happening, or how long it will last. */
  readonly level: number;
  /** Something to act on, rather than something to know. */
  readonly warn: boolean;
}

/** How the item was packed. */
export interface Packing {
  /** Multiplies the weight of everything. */
  readonly weight?: number;
  readonly box?: BoxId;
}

function packed(kind: CargoKind, { weight = 1, box }: Packing): CargoDef {
  const def = { ...CARGO[kind], ...(box && BOXES[box].def) };
  return weight === 1 && !box ? CARGO[kind] : { ...def, mass: def.mass * weight };
}

/** How long a hit is treated as one hit, so a skidding impact isn't counted every step. */
const HIT_MEMORY = 0.25;

export class CargoItem {
  def: CargoDef;
  readonly tracked: TrackedBody;
  /** 0 to 100. */
  condition: number;
  /** Part of this trip's load. */
  aboard = false;
  lost = false;
  /** Height above the bed when the trip began. */
  restY = 0;
  /** Where the straps hold it, in truck space. Null once snapped or never strapped. */
  strap: { readonly x: number; readonly y: number; readonly angle: number } | null = null;
  hopped = false;
  /** Share of it under water. */
  wet = 0;
  mood: Mood | null = null;
  /** Which version of the model to draw. Empty is the usual one. */
  look = '';
  /** Picked up along the way, so nobody misses it if it falls off. */
  bonus = false;
  /** Waiting beside the road. */
  aside = false;
  /** Share of each hit that gets through. */
  shield = 1;
  private peak = 0;
  private hit = 0;
  private groundTime = 0;

  constructor(
    physics: PhysicsWorld,
    private readonly tuning: Tuning,
    readonly kind: CargoKind,
    pose: Pose,
    condition = 100,
    readonly packing: Packing = {},
  ) {
    this.def = packed(kind, packing);
    this.condition = condition;
    this.tracked = physics.addBody({
      type: 'dynamic',
      position: new Vec2(pose.x, pose.y),
      angle: pose.angle,
      bullet: true,
      angularDamping: this.def.shape.type === 'circle' ? 0.6 : 0.1,
    });
    this.build();
    this.body.setUserData(this);
  }

  get body() {
    return this.tracked.body;
  }

  private build(): void {
    const { shape } = this.def;
    const shapes =
      shape.type === 'circle'
        ? [new Circle(shape.radius)]
        : shape.parts.map((part) => new Polygon(part.map(([x, y]) => new Vec2(x, y))));
    for (const s of shapes) {
      this.body.createFixture({
        shape: s,
        density: 1,
        friction: this.def.friction * this.tuning.cargo.gripScale,
        restitution: this.def.bounce,
        filterCategoryBits: LAYER.cargo,
        filterMaskBits: 0xffff & ~LAYER.wheel,
      });
    }
    // Scale the shape's natural mass so inertia stays right for its outline.
    const data = { mass: 0, center: new Vec2(0, 0), I: 0 };
    this.body.getMassData(data);
    const k = this.def.mass / data.mass;
    this.body.setMassData({ mass: this.def.mass, center: data.center, I: data.I * k });
  }

  /** Changes shape, weight and worth on the spot. */
  become(def: CargoDef): void {
    for (let f = this.body.getFixtureList(); f; ) {
      const next = f.getNext();
      this.body.destroyFixture(f);
      f = next;
    }
    this.def = { ...def, mass: def.mass * (this.packing.weight ?? 1) };
    this.build();
    this.body.setAwake(true);
  }

  /** Kilograms it holds up. Burst balloons hold up less. */
  get lift(): number {
    return this.lost ? 0 : ((this.def.lift ?? 0) * this.condition) / 100;
  }

  /** What it weighs on the truck, after anything helpful it does. */
  get felt(): number {
    return this.def.mass - this.lift;
  }

  /** Which bodies it can touch. */
  collide(on: boolean): void {
    for (let f = this.body.getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: 0, categoryBits: on ? LAYER.cargo : LAYER.spilled, maskBits: on ? 0xffff & ~LAYER.wheel : 0 });
  }

  /** Distance from the middle to the furthest corner. */
  get reach(): number {
    return Math.hypot(this.def.size[0], this.def.size[1]) / 2;
  }

  /** Records the hardest hit of this step. `impulse` is in N·s. */
  feel(impulse: number): void {
    this.hit = Math.max(this.hit, impulse / this.def.mass);
  }

  /** How much harder than lately it was hit in the last step, in m/s. */
  knock = 0;

  /** Turns hits into damage and returns the percent lost this step. */
  settle(scale: number): number {
    const over = (dv: number): number => Math.max(dv - this.def.toughness, 0);
    let lost = 0;
    this.knock = Math.max(this.hit - this.peak, 0);
    if (this.hit > this.peak) {
      lost = (over(this.hit) - over(this.peak)) * this.def.fragility * scale * this.shield;
      this.peak = this.hit;
    } else {
      this.peak = Math.max(this.peak - (STEP_DT / HIT_MEMORY) * Math.max(this.peak, 1), 0);
    }
    this.hit = 0;
    lost = Math.min(lost, this.condition);
    this.condition -= lost;
    return lost;
  }

  /** Middle of the item, seen from the bed. */
  localTo(truck: Craft): { x: number; y: number } {
    return truck.deck.body.getLocalPoint(this.body.getWorldCenter());
  }

  /** Height of its highest corner above the bed floor. */
  topOn(truck: Craft): number {
    const { y } = truck.deck.body.getLocalPoint(this.body.getPosition());
    const a = this.body.getAngle() - truck.deck.body.getAngle();
    const { shape } = this.def;
    if (shape.type === 'circle') return y + shape.radius;
    return y + Math.max(...shape.parts.flatMap((part) => part.map(([px, py]) => px * Math.sin(a) + py * Math.cos(a))));
  }

  /** True when the item is somewhere on top of the truck, bonnet and roof included. */
  isOn(truck: Craft): boolean {
    const p = this.localTo(truck);
    const { bed, nose, trailer } = truck.spec;
    return p.x > bed.from - 0.35 && p.x < (trailer ? bed.to + 1.2 : nose + 0.2) && p.y > 0 && p.y < 7;
  }

  /** Kilograms of water it pushes aside when fully under. More than its own weight, and it floats. */
  get displaces(): number {
    return this.area * this.def.depth * this.def.tight * 1000;
  }

  get floats(): boolean {
    return this.displaces > this.def.mass;
  }

  private get area(): number {
    const { shape } = this.def;
    if (shape.type === 'circle') return Math.PI * shape.radius ** 2;
    return shape.parts.reduce((s, part) => s + submerged(part, 0, 99, 0).area, 0);
  }

  /** Buoyancy and drag. `dry` is the top of the boat's sides where it sits, if it's aboard. */
  swim(sea: Sea, dry: number | null, gravity: number): void {
    const p = this.body.getPosition();
    const y0 = sea.heightAt(p.x);
    this.wet = 0;
    if ((dry !== null && y0 < dry) || p.y - this.reach > y0) return;
    const { shape } = this.def;
    const outline: (readonly [number, number])[][] = shape.type === 'circle'
      ? [Array.from({ length: 10 }, (_, i) => [Math.cos(i * 0.628) * shape.radius, Math.sin(i * 0.628) * shape.radius] as const)]
      : shape.parts.map((part) => [...part]);
    const slope = sea.slopeAt(p.x);
    const whole = this.area;
    const flow = sea.flowAt(p.x, p.y);
    for (const part of outline) {
      const under = submerged(part.map(([x, y]) => {
        const w = this.body.getWorldPoint(new Vec2(x, y));
        return [w.x, w.y] as const;
      }), p.x, y0, slope);
      if (under.area <= 0) continue;
      const share = under.area / whole;
      this.wet += share;
      const lift = this.displaces * share * gravity;
      const at = new Vec2(under.x, under.y);
      const v = this.body.getLinearVelocityFromWorldPoint(at);
      const drag = this.def.mass * share * 2.4;
      this.body.applyForce(new Vec2(-slope * lift * 0.6 - (v.x - flow.x) * drag, lift - (v.y - flow.y) * drag), at, true);
    }
    this.body.applyTorque(-this.body.getAngularVelocity() * this.body.getInertia() * this.wet * 1.6, false);
  }

  touching(category: number): boolean {
    for (let e = this.body.getContactList(); e; e = e.next) {
      if (!e.contact.isTouching()) continue;
      const other = e.contact.getFixtureA().getBody() === this.body ? e.contact.getFixtureB() : e.contact.getFixtureA();
      if (other.getFilterCategoryBits() & category) return true;
    }
    return false;
  }

  /** Off the truck for good. It tumbles to the roadside, so it can never wedge under the wheels. */
  spill(): void {
    for (let f = this.body.getFixtureList(); f; f = f.getNext()) {
      f.setFilterData({ groupIndex: 0, categoryBits: LAYER.spilled, maskBits: LAYER.ground | LAYER.spilled });
    }
  }

  /**
   * Straps pull an item back to where it was loaded, but only so hard. Shift too far and
   * they snap, which returns true. The truck feels the same pull in return.
   */
  holdDown(truck: Craft, pull: number, give: number, slack: number): boolean {
    if (!this.strap || pull <= 0) return false;
    const p = this.localTo(truck);
    if (Math.hypot(this.strap.x - p.x, this.strap.y - p.y) > give) {
      this.strap = null;
      return true;
    }
    this.pullTo(truck, this.strap, pull, slack);
    return false;
  }

  /** Draws the item towards a spot on the truck, which feels the same pull in return. */
  pullTo(truck: Craft, spot: { readonly x: number; readonly y: number; readonly angle: number }, pull: number, slack: number): void {
    const chassis = truck.deck.body;
    const p = this.localTo(truck);
    const dx = spot.x - p.x;
    const dy = spot.y - p.y;
    const at = this.body.getWorldCenter();
    const slide = chassis.getLocalVector(Vec2.sub(this.body.getLinearVelocity(), chassis.getLinearVelocityFromWorldPoint(at)));
    let ax = (dx * pull) / slack - slide.x * 5;
    let ay = (dy * pull) / slack - slide.y * 5;
    const size = Math.hypot(ax, ay);
    if (size > pull) {
      ax *= pull / size;
      ay *= pull / size;
    }
    const f = chassis.getWorldVector(new Vec2(ax * this.def.mass, ay * this.def.mass));
    this.body.applyForce(f, at, false);
    chassis.applyForce(Vec2.neg(f), at, false);
    const turn = chassis.getAngle() + spot.angle - this.body.getAngle();
    const spin = this.body.getAngularVelocity() - chassis.getAngularVelocity();
    const limit = pull * 1.2;
    const twist = Math.min(Math.max(turn * pull * 9 - spin * 5, -limit), limit) * this.body.getInertia();
    this.body.applyTorque(twist, false);
    chassis.applyTorque(-twist, false);
  }

  /** Returns true on the step the item is lost. */
  checkLost(truck: Craft): boolean {
    if (!this.aboard || this.lost) return false;
    this.groundTime = this.touching(LAYER.ground) || (this.wet > 0.15 && !this.isOn(truck)) ? this.groundTime + STEP_DT : 0;
    const p = this.localTo(truck);
    const { bed } = truck.spec;
    if (this.groundTime < 0.12 && Math.hypot(p.x - (bed.from + bed.to) / 2, p.y) < 7.5 + (bed.to - bed.from) / 2) return false;
    this.lost = true;
    this.strap = null;
    this.spill();
    return true;
  }
}
