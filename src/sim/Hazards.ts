import { Circle, Polygon, Vec2, type Body } from 'planck';
import { STEP_DT } from '../config/tuning';
import { LAYER, type PhysicsWorld, type TrackedBody } from '../physics/PhysicsWorld';
import type { Route } from './Route';
import type { Craft } from './Truck';

export type HazardEvent = 'rocks' | 'bells' | 'train' | 'trainHit' | 'collapse' | 'jackknife' | 'crumble' | 'fallen' | 'bogged';

export interface Rock {
  readonly tracked: TrackedBody;
  readonly radius: number;
  /** Where the truck must be before it lets go. */
  readonly trigger: number;
  loose: boolean;
  /** Seconds spent being driven at. Rocks give up before trucks do. */
  worn: number;
  gone: boolean;
}

export interface Slab {
  readonly tracked: TrackedBody;
  readonly x: number;
  readonly width: number;
  /** Seconds since a wheel first touched it, or -1. */
  age: number;
  fallen: boolean;
}

export type CrossingState = 'open' | 'bells' | 'train';
export interface Crossing {
  readonly x: number;
  state: CrossingState;
  /** Seconds in this state. */
  clock: number;
  /** Set when the truck smashed through a lowered barrier. */
  broken: boolean;
}

/** Half the width of the train. */
export const TRAIN_HALF = 1.6;
export const CROSSING_TIME: Record<CrossingState, number> = { open: 6.5, bells: 3, train: 4.5 };
/** Seconds a slab holds once something rolls onto it. */
export const SLAB_HOLD = 2.6;
export const SLAB_DEPTH = 0.45;

const rockShape = (r: number, seed: number): Polygon =>
  new Polygon(
    Array.from({ length: 7 }, (_, i) => {
      const t = (i / 7) * Math.PI * 2 + seed;
      const k = r * (0.86 + 0.14 * Math.sin(seed * 7 + i * 2.4));
      return new Vec2(Math.cos(t) * k, Math.sin(t) * k);
    }),
  );

/** Everything on a road that moves by itself. */
export class Hazards {
  readonly rocks: Rock[] = [];
  readonly slabs: Slab[] = [];
  readonly crossings: Crossing[] = [];
  onEvent: ((e: HazardEvent, x: number) => void) | null = null;
  /** Is this stretch of road lying at the bottom of the valley? */
  gone(x: number): boolean {
    return this.slabs.some((s) => s.fallen && Math.abs(s.x - x) < s.width / 2);
  }

  private readonly trains: { crossing: Crossing; body: Body | null }[] = [];
  private folded = false;
  private fell = false;
  private bogged = 0;
  private wedged = 0;

  constructor(private readonly physics: PhysicsWorld, private readonly route: Route, private readonly truck: Craft) {
    for (const r of route.rocks) {
      const y = route.heightAt(r.x) + r.drop + r.radius;
      const tracked = physics.addBody({ type: r.drop > 0 ? 'static' : 'dynamic', position: new Vec2(r.x, y), angularDamping: 0.8, linearDamping: 0.1 });
      const mass = 60 * r.radius ** 2 * r.weight;
      const shape = rockShape(r.radius, r.x);
      tracked.body.createFixture({ shape, density: 1, friction: 0.8, restitution: 0.1, filterCategoryBits: LAYER.rock, filterMaskBits: 0xffff });
      const data = { mass: 0, center: new Vec2(0, 0), I: 0 };
      new Circle(r.radius).computeMass(data, 1);
      tracked.body.setMassData({ mass, center: new Vec2(0, 0), I: (data.I * mass) / data.mass });
      this.rocks.push({ tracked, radius: r.radius, trigger: r.x - r.warn, loose: r.drop === 0, worn: 0, gone: false });
    }
    for (const span of route.spans) {
      if (!span.slab) continue;
      const n = Math.round((span.to - span.from) / span.slab);
      const width = (span.to - span.from) / n;
      for (let i = 0; i < n; i++) {
        const x = span.from + (i + 0.5) * width;
        const angle = Math.atan2(route.heightAt(x + width / 2) - route.heightAt(x - width / 2), width);
        const tracked = physics.addBody({ type: 'static', position: new Vec2(x, route.heightAt(x)), angle });
        const w = width / 2 + 0.01;
        tracked.body.createFixture({
          shape: new Polygon([new Vec2(-w, -SLAB_DEPTH), new Vec2(w, -SLAB_DEPTH), new Vec2(w, 0), new Vec2(-w, 0)]),
          density: 700, friction: 0.7, filterCategoryBits: LAYER.ground,
        });
        this.slabs.push({ tracked, x, width, age: -1, fallen: false });
      }
    }
    for (const x of route.crossings) {
      const crossing: Crossing = { x, state: 'open', clock: Number.NaN, broken: false };
      this.crossings.push(crossing);
      this.trains.push({ crossing, body: null });
    }
  }

  /** Ends of the whole vehicle on the road. */
  private get ends(): { back: number; front: number } {
    const { truck } = this;
    const x = truck.chassis.body.getPosition().x;
    const tail = truck.deck.body.getWorldPoint(new Vec2(truck.spec.bed.from, 0)).x;
    return { back: Math.min(tail, x + truck.spec.rear), front: x + truck.spec.nose };
  }

  /** Extra drag from soft ground. Call before the physics step. */
  drag(): void {
    let stuck = false;
    for (const axle of this.truck.axles) {
      if (!axle.grounded) continue;
      const body = axle.tracked.body;
      const zone = this.route.zoneAt(body.getPosition().x);
      if (zone?.kind !== 'mud') continue;
      const v = axle.parent.body.getLinearVelocity();
      const speed = Math.hypot(v.x, v.y);
      if (speed < 0.05) continue;
      // Mud takes a bite out of the weight on each wheel, more the faster it's stirred.
      const load = axle.joint.getSpringFrequencyHz() ? axle.compression * this.stiffness : 0;
      const pull = Math.min(load * (0.15 + 0.016 * speed), load * 0.36) * Math.min(speed / 0.8, 1);
      axle.parent.body.applyForce(new Vec2((-v.x / speed) * pull, (-v.y / speed) * pull), body.getWorldCenter(), false);
      if (speed < 1.2 && axle.slip > 2) stuck = true;
    }
    this.bogged = stuck ? this.bogged + STEP_DT : 0;
    if (this.bogged > 1.2 && this.bogged < 1.2 + STEP_DT * 1.5) this.onEvent?.('bogged', this.ends.front);
  }

  /** Wheels spinning in mud and going nowhere. */
  get stuck(): boolean {
    return this.bogged > 1.2;
  }

  stiffness = 40000;

  /** Call after the physics step, while driving. */
  step(finished: boolean): void {
    const { back, front } = this.ends;
    for (const rock of this.rocks) {
      if (rock.gone) continue;
      if (rock.loose && this.pressed(rock.tracked.body)) {
        rock.worn += STEP_DT;
        if (rock.worn > 0.55) {
          rock.gone = true;
          const at = rock.tracked.body.getPosition();
          rock.tracked.body.setActive(false);
          this.onEvent?.('crumble', at.x);
          continue;
        }
      }
      if (rock.loose || front < rock.trigger) continue;
      rock.loose = true;
      const { body } = rock.tracked;
      body.setDynamic();
      const mass = 60 * rock.radius ** 2 * 4;
      body.setMassData({ mass, center: new Vec2(0, 0), I: 0.45 * mass * rock.radius ** 2 });
      body.setLinearVelocity(new Vec2(-1.5, -1));
      body.setAngularVelocity(2);
      this.onEvent?.('rocks', body.getPosition().x);
    }
    for (const slab of this.slabs) {
      if (slab.fallen) continue;
      if (slab.age < 0) {
        const touched = this.truck.axles.some((a) => a.grounded && Math.abs(a.tracked.body.getPosition().x - slab.x) < slab.width / 2);
        if (touched) slab.age = 0;
        continue;
      }
      slab.age += STEP_DT;
      if (slab.age < SLAB_HOLD || finished) continue;
      slab.fallen = true;
      const { body } = slab.tracked;
      body.setDynamic();
      body.setAngularVelocity(((slab.x * 7.3) % 1) * 0.8 - 0.4);
      this.onEvent?.('collapse', slab.x);
    }
    for (const t of this.trains) this.stepTrain(t, back, front);
    if (this.truck.jackknifed !== this.folded) {
      this.folded = !this.folded;
      if (this.folded) this.onEvent?.('jackknife', front);
    }
    // Wedged between the edges counts too: nothing that heavy drives out of a hole.
    const p = this.truck.chassis.body.getPosition().x;
    const hole = this.route.spans.some((s) => p > s.from - 2 && p < s.to + 1 && (!s.slab || this.slabs.some((b) => b.fallen && Math.abs(b.x - p) < 4)));
    this.wedged = hole && Math.abs(this.truck.forwardSpeed) < 0.5 && this.truck.groundedCount < this.truck.axles.length ? this.wedged + STEP_DT : 0;
    if (!this.fell && this.fallen) {
      this.fell = true;
      this.onEvent?.('fallen', front);
    }
  }

  private pressed(body: Body): boolean {
    for (let e = body.getContactList(); e; e = e.next) {
      if (!e.contact.isTouching() || !e.other) continue;
      const f = e.other.getFixtureList();
      if (f && f.getFilterCategoryBits() & (LAYER.vehicle | LAYER.wheel)) return true;
    }
    return false;
  }

  /** The cab has dropped into a gap. */
  get fallen(): boolean {
    const p = this.truck.chassis.body.getPosition();
    return this.wedged > 1.5 || p.y < this.route.heightAt(p.x) - 1.6;
  }

  private stepTrain(t: { crossing: Crossing; body: Body | null }, back: number, front: number): void {
    const c = t.crossing;
    const left = c.x - TRAIN_HALF;
    const right = c.x + TRAIN_HALF;
    // Nothing happens until someone is near enough to see it, so the first train is never missed.
    if (Number.isNaN(c.clock)) {
      if (front < c.x - 62) return;
      c.clock = CROSSING_TIME.open - 1.2;
    }
    c.clock += STEP_DT;
    if (c.state !== 'open' && !c.broken && front > c.x - 4.2 && front < c.x + 1 && this.truck.forwardSpeed > 0.5) c.broken = true;
    if (c.clock >= CROSSING_TIME[c.state]) {
      c.clock = 0;
      c.state = c.state === 'open' ? 'bells' : c.state === 'bells' ? 'train' : 'open';
      if (c.state === 'bells' && back < c.x) this.onEvent?.('bells', c.x);
      if (c.state === 'train') {
        if (back < c.x) this.onEvent?.('train', c.x);
        if (back < right && front > left) this.wallop(c.x);
      }
      if (c.state === 'open') c.broken = false;
    }
    const solid = c.state === 'train' && !(back < right && front > left);
    if (solid && !t.body) {
      t.body = this.physics.world.createBody({ type: 'static', position: new Vec2(c.x, this.route.heightAt(c.x) + 2) });
      t.body.createFixture({ shape: new Polygon([new Vec2(-TRAIN_HALF, -2), new Vec2(TRAIN_HALF, -2), new Vec2(TRAIN_HALF, 2.4), new Vec2(-TRAIN_HALF, 2.4)]), friction: 0.2, restitution: 0.15, filterCategoryBits: LAYER.ground });
    } else if (c.state !== 'train' && t.body) {
      this.physics.world.destroyBody(t.body);
      t.body = null;
    }
  }

  /** Caught on the tracks. The train wins, but it lets you live. */
  private wallop(x: number): void {
    const middle = this.truck.chassis.body.getPosition().x;
    const away = middle < x ? -1 : 1;
    for (const b of [this.truck.chassis.body, this.truck.trailer?.body, ...this.truck.axles.map((a) => a.tracked.body)]) {
      if (!b) continue;
      b.setLinearVelocity(new Vec2(away * 7, 5));
      b.setAwake(true);
    }
    this.truck.chassis.body.setAngularVelocity(-away * 0.7);
    this.onEvent?.('trainHit', x);
  }
}
