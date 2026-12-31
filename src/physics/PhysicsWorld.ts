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
export const LAYER = { ground: 0x1, vehicle: 0x2, wheel: 0x4, cargo: 0x8, spilled: 0x10 } as const;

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

  addGround(points: readonly { x: number; y: number }[], friction: number): Body {
    const body = this.world.createBody();
    body.createFixture({
      shape: new Chain(points.map((p) => new Vec2(p.x, p.y))),
      friction,
      filterCategoryBits: LAYER.ground,
    });
    return body;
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
