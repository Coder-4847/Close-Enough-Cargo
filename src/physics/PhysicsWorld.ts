import { Body, BodyDef, Chain, Settings, Vec2, World } from 'planck';
import { STEP_DT } from '../config/tuning';

export interface Pose {
  x: number;
  y: number;
  angle: number;
}

/** A body plus its previous pose, so rendering can blend between physics steps. */
export class TrackedBody {
  private px = 0;
  private py = 0;
  private pa = 0;

  constructor(readonly body: Body) {
    this.capture();
  }

  capture(): void {
    const p = this.body.getPosition();
    this.px = p.x;
    this.py = p.y;
    this.pa = this.body.getAngle();
  }

  /** Puts it somewhere else by hand, still blending from where it was. */
  place(x: number, y: number, angle: number): void {
    this.capture();
    this.body.setTransform({ x, y }, angle);
    // Planck winds the angle back to within one turn. Blend the short way round.
    const now = this.body.getAngle();
    this.pa = now + Math.atan2(Math.sin(this.pa - now), Math.cos(this.pa - now));
  }

  pose(alpha: number): Pose {
    const p = this.body.getPosition();
    return {
      x: this.px + (p.x - this.px) * alpha,
      y: this.py + (p.y - this.py) * alpha,
      angle: this.pa + (this.body.getAngle() - this.pa) * alpha,
    };
  }
}

/** Collision groups. Cargo in the bed ignores wheels, which poke through the floor on hard bumps. */
export const LAYER = { ground: 0x1, vehicle: 0x2, wheel: 0x4, cargo: 0x8, spilled: 0x10, rock: 0x20 } as const;

type Point = { readonly x: number; readonly y: number };
/** Drops points that sit on the line between their neighbours. */
export function straighten<P extends Point>(points: readonly P[]): P[] {
  const out: P[] = [];
  points.forEach((p, i) => {
    const a = out.at(-1);
    const b = points[i + 1];
    if (a && b && Math.abs((p.y - a.y) * (b.x - p.x) - (b.y - p.y) * (p.x - a.x)) < 1e-7) return;
    out.push(p);
  });
  return out;
}

/** Thin wrapper over Planck. Knows nothing about rendering. */
export class PhysicsWorld {
  readonly world: World;
  private readonly tracked: TrackedBody[] = [];

  constructor(gravity: number) {
    // Planck's default ignores bounces below 1 m/s, which suits heavy vehicles.
    Settings.velocityThreshold = 1;
    this.world = new World({ gravity: new Vec2(0, -gravity), allowSleep: true });
  }

  setGravity(gravity: number): void {
    this.world.setGravity(new Vec2(0, -gravity));
  }

  addBody(def: BodyDef): TrackedBody {
    const t = new TrackedBody(this.world.createBody(def));
    this.tracked.push(t);
    return t;
  }

  /** Everything that can be drawn in motion, in the order it was added. */
  get bodies(): readonly TrackedBody[] {
    return this.tracked;
  }

  /** One stretch of ground. `before` and `after` are its neighbours, so wheels roll over the joins. */
  addGround(points: readonly { x: number; y: number }[], friction: number, before?: { x: number; y: number }, after?: { x: number; y: number }): Body {
    // Straight stretches become one long edge. A girder lying on fifty short ones brings the solver to its knees.
    points = straighten(points);
    const body = this.world.createBody();
    const shape = new Chain(points.map((p) => new Vec2(p.x, p.y)));
    if (before) shape.setPrevVertex(new Vec2(before.x, before.y));
    if (after) shape.setNextVertex(new Vec2(after.x, after.y));
    body.createFixture({ shape, friction, filterCategoryBits: LAYER.ground });
    return body;
  }

  /** The rock above low tunnels. */
  addRoofs(route: { readonly zones: readonly { kind: string; from: number; to: number; clearance: number }[]; heightAt(x: number): number }): void {
    for (const z of route.zones) {
      if (z.kind !== 'tunnel') continue;
      const points: Vec2[] = [new Vec2(z.from - 0.1, route.heightAt(z.from) + z.clearance + 9)];
      const n = Math.ceil((z.to - z.from) / 2);
      for (let i = 0; i <= n; i++) {
        const x = z.from + (i / n) * (z.to - z.from);
        points.push(new Vec2(x, route.heightAt(x) + z.clearance));
      }
      points.push(new Vec2(z.to + 0.1, route.heightAt(z.to) + z.clearance + 9));
      this.world.createBody().createFixture({ shape: new Chain(points), friction: 0.5, filterCategoryBits: LAYER.ground });
    }
  }

  addWall(x: number, y: number, height: number): void {
    this.world.createBody().createFixture({
      shape: new Chain([new Vec2(x, y - 2), new Vec2(x, y + height)]),
      friction: 0,
      filterCategoryBits: LAYER.ground,
    });
  }

  step(): void {
    for (const t of this.tracked) t.capture();
    this.world.step(STEP_DT, 8, 4);
  }
}
