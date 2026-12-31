import { Circle, Polygon, Vec2 } from 'planck';
import { STEP_DT } from '../config/tuning';
import { LAYER, type PhysicsWorld, type TrackedBody } from '../physics/PhysicsWorld';
import type { Boat } from './Boat';
import type { Route } from './Route';
import { Sea, submerged, type DriftKind } from './Sea';

export type SeaEvent = 'holed' | 'swamped' | 'capsized' | 'sunk' | 'whirl' | 'thunder' | 'thump' | 'aground';

interface DriftDef {
  readonly outline: readonly (readonly [number, number])[];
  readonly radius: number;
  readonly mass: number;
  /** Share of its size that floats. */
  readonly tight: number;
}
const box = (w: number, h: number): DriftDef['outline'] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
export const DRIFT: Record<DriftKind, DriftDef> = {
  timber: { outline: box(3.4, 0.5), radius: 0, mass: 380, tight: 0.5 },
  keg: { outline: Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785) * 0.42, Math.sin(i * 0.785) * 0.42] as const), radius: 0.42, mass: 95, tight: 0.42 },
  box: { outline: box(1.1, 1), radius: 0, mass: 150, tight: 0.33 },
};

export interface Drifter {
  readonly kind: DriftKind;
  readonly tracked: TrackedBody;
  /** Seconds spent being shoved along. After a while it slips past the hull. */
  shoved: number;
  aside: boolean;
}

/** Closing speed a hull shrugs off, in m/s, and how much each one beyond that lets in, in kg/s. */
const TOUGH = 1.25;
const GASH = 110;

/** The sea with everything in it that isn't cargo. */
export class Waters {
  readonly sea: Sea;
  readonly drifters: Drifter[] = [];
  onEvent: ((e: SeaEvent, x: number) => void) | null = null;
  private said = new Set<SeaEvent>();
  private bolt = -1;
  private inWhirl = false;
  private stuckFor = 0;
  private knockWait = 0;

  constructor(physics: PhysicsWorld, private readonly route: Route, private readonly gravity: number) {
    if (!route.sea) throw new Error(`${route.name} is dry`);
    this.sea = new Sea(route.sea);
    for (const d of route.sea.drift) {
      const def = DRIFT[d.kind];
      const tracked = physics.addBody({ type: 'dynamic', position: new Vec2(d.x, this.sea.heightAt(d.x)), angularDamping: 0.6 });
      tracked.body.createFixture({
        shape: def.radius ? new Circle(def.radius) : new Polygon(def.outline.map(([x, y]) => new Vec2(x, y))),
        density: 1, friction: 0.3, restitution: 0.1, filterCategoryBits: LAYER.rock, filterMaskBits: 0xffff,
      });
      const data = { mass: 0, center: new Vec2(0, 0), I: 0 };
      tracked.body.getMassData(data);
      tracked.body.setMassData({ mass: def.mass, center: new Vec2(0, 0), I: (data.I * def.mass) / data.mass });
      this.drifters.push({ kind: d.kind, tracked, shoved: 0, aside: false });
    }
  }

  /** Before the physics step. */
  float(): void {
    const { sea, gravity } = this;
    for (const d of this.drifters) {
      const { body } = d.tracked;
      const def = DRIFT[d.kind];
      const p = body.getPosition();
      const slope = sea.slopeAt(p.x);
      const under = submerged(def.outline.map(([x, y]) => {
        const w = body.getWorldPoint(new Vec2(x, y));
        return [w.x, w.y] as const;
      }), p.x, sea.heightAt(p.x), slope);
      if (under.area <= 0) continue;
      const whole = submerged(def.outline, 0, 99, 0).area;
      const share = under.area / whole;
      const flow = sea.flowAt(p.x, p.y);
      const at = new Vec2(under.x, under.y);
      const v = body.getLinearVelocityFromWorldPoint(at);
      const drag = def.mass * share * 2;
      const lift = (def.mass / def.tight) * share * gravity;
      body.applyForce(new Vec2(-slope * lift * 0.5 - (v.x - flow.x) * drag, lift - (v.y - flow.y) * drag), at, true);
      body.applyTorque(-body.getAngularVelocity() * body.getInertia() * share * 1.5, false);
    }
  }

  private say(e: SeaEvent, x: number): void {
    if (this.said.has(e)) return;
    this.said.add(e);
    this.onEvent?.(e, x);
  }

  /** After the physics step, under way. */
  step(boat: Boat, finished: boolean): void {
    const { sea } = this;
    const { body } = boat.chassis;
    const p = body.getPosition();
    this.knockWait -= STEP_DT;
    if (boat.knock > 0.5 && this.knockWait <= 0) {
      this.knockWait = 0.5;
      this.onEvent?.('thump', p.x);
    }
    if (!finished && boat.knock > TOUGH) {
      boat.leak = Math.min(boat.leak + (boat.knock - TOUGH) * GASH * (boat.capacity / 4300), boat.capacity * 0.09);
      this.say('holed', p.x);
    }
    for (const d of this.drifters) {
      if (d.aside) continue;
      if (!this.touches(d, boat)) {
        d.shoved = Math.max(d.shoved - STEP_DT * 0.3, 0);
        continue;
      }
      d.shoved += STEP_DT;
      if (d.shoved < 0.7) continue;
      d.aside = true;
      for (let f = d.tracked.body.getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: 0, categoryBits: LAYER.spilled, maskBits: LAYER.ground });
    }
    if (boat.swamped > 0.3) this.say('swamped', p.x);
    if (boat.sunk) this.say('sunk', p.x);
    if (Math.cos(body.getAngle()) < 0) this.say('capsized', p.x);
    const near = sea.info.whirls.some((w) => Math.abs(p.x - w.x) < w.radius * 1.4 && sea.awake(w) > 0.5);
    if (near && !this.inWhirl) this.onEvent?.('whirl', p.x);
    this.inWhirl = near;
    const since = sea.sinceBolt;
    if (sea.squallAt(p.x) > 0.3 && since >= 0.9 && this.bolt < 0.9) this.onEvent?.('thunder', p.x);
    this.bolt = since;
    this.stuckFor = this.aground(boat) && Math.abs(boat.forwardSpeed) < 0.4 && boat.throttle > 0.3 ? this.stuckFor + STEP_DT : 0;
  }

  private touches(d: Drifter, boat: Boat): boolean {
    for (let e = d.tracked.body.getContactList(); e; e = e.next) if (e.contact.isTouching() && e.other === boat.chassis.body) return true;
    return false;
  }

  private aground(boat: Boat): boolean {
    for (let e = boat.chassis.body.getContactList(); e; e = e.next) {
      if (e.contact.isTouching() && e.other?.isStatic()) return true;
    }
    return false;
  }

  /** Sitting on the bottom with the engine running. */
  get stranded(): boolean {
    return this.stuckFor > 0.7;
  }

  /** Water over the bottom at this spot. */
  depthAt(x: number): number {
    return this.sea.heightAt(x) - this.route.heightAt(x);
  }
}
