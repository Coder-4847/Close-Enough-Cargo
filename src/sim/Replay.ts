import { STEP_DT } from '../config/tuning';
import type { Simulation } from './Simulation';

/** Physics steps between two frames, and seconds kept either side of the moment. */
const EVERY = 4;
const BEFORE = 2.2;
const AFTER = 1.5;
const FRAME = EVERY * STEP_DT;
const KEEP = Math.ceil((BEFORE + AFTER + 0.3) / FRAME);
/** x, y, angle, and the speed of each. */
const SIZE = 6;

interface Frame {
  readonly time: number;
  readonly bodies: Float64Array;
  /** Grounded, slip and squash for each axle. */
  readonly axles: Float64Array;
  readonly lost: readonly boolean[];
  readonly sea: number;
}

export interface Clip {
  readonly title: string;
  readonly score: number;
  /** 0 to 1, for the bang. */
  readonly power: number;
  /** Seconds from the start of the clip to the moment itself. */
  readonly at: number;
  readonly frames: readonly Frame[];
}

function capture(sim: Simulation, time: number): Frame {
  const list = sim.physics.bodies;
  const bodies = new Float64Array(list.length * SIZE);
  list.forEach(({ body }, i) => {
    const p = body.getPosition();
    const v = body.getLinearVelocity();
    bodies.set([p.x, p.y, body.getAngle(), v.x, v.y, body.getAngularVelocity()], i * SIZE);
  });
  const axles = new Float64Array(sim.truck.axles.length * 3);
  sim.truck.axles.forEach((a, i) => axles.set([a.grounded ? 1 : 0, a.slip, a.compression], i * 3));
  return { time, bodies, axles, lost: sim.cargo.map((c) => c.lost), sea: sim.sea?.time ?? 0 };
}

/** Puts everything at a point between two frames. */
function pose(sim: Simulation, a: Frame, b: Frame, k: number): void {
  const mix = (from: Float64Array, to: Float64Array, i: number): number => {
    const v = from[i] as number;
    return v + ((to[i] ?? v) - v) * k;
  };
  sim.physics.bodies.forEach((t, i) => {
    const o = i * SIZE;
    if (o >= a.bodies.length) return;
    const at = (n: number): number => mix(a.bodies, b.bodies, o + n);
    t.place(at(0), at(1), at(2));
    if (!t.body.isStatic()) {
      t.body.setLinearVelocity({ x: at(3), y: at(4) });
      t.body.setAngularVelocity(at(5));
    }
  });
  sim.truck.axles.forEach((axle, i) => {
    axle.grounded = a.axles[i * 3] === 1;
    axle.slip = mix(a.axles, b.axles, i * 3 + 1);
    axle.compression = mix(a.axles, b.axles, i * 3 + 2);
  });
  sim.cargo.forEach((c, i) => {
    const lost = a.lost[i];
    if (lost !== undefined) c.lost = lost;
  });
  if (sim.sea) sim.sea.time = a.sea + (b.sea - a.sea) * k;
}

/** Remembers the last few seconds, and keeps the best moment of the trip. */
export class Recorder {
  private frames: Frame[] = [];
  private time = 0;
  private steps = 0;
  private pending: { title: string; score: number; power: number; time: number } | null = null;
  private best: Clip | null = null;

  /** Call after every physics step. */
  record(sim: Simulation): void {
    this.time += STEP_DT;
    if (this.steps++ % EVERY !== 0) return;
    this.frames.push(capture(sim, this.time));
    if (this.frames.length > KEEP) this.frames.shift();
    if (this.pending && this.time - this.pending.time >= AFTER) this.settle();
  }

  /** Something worth seeing again. Only the best of the trip is kept. */
  mark(title: string, score: number, power: number): void {
    if (score <= (this.best?.score ?? 0) || score <= (this.pending?.score ?? 0)) return;
    this.pending = { title, score, power, time: this.time };
  }

  /** Everything jumped somewhere else, so what came before no longer joins up. */
  cut(): void {
    this.settle();
    this.frames = [];
  }

  private settle(): void {
    this.best = this.clip;
    this.pending = null;
  }

  /** The best so far, counting one that is still running. */
  get clip(): Clip | null {
    const { pending } = this;
    if (!pending) return this.best;
    const frames = this.frames.filter((f) => f.time >= pending.time - BEFORE && f.time <= pending.time + AFTER);
    const first = frames[0];
    if (!first || frames.length < 20) return this.best;
    return { title: pending.title, score: pending.score, power: pending.power, at: pending.time - first.time, frames };
  }

}

/** Shows a clip by moving the real bodies, then puts them back exactly as they were. */
export class Playback {
  /** Seconds into the clip. */
  time = 0;
  private readonly now: Frame;
  private readonly awake: readonly boolean[];

  constructor(private readonly sim: Simulation, readonly clip: Clip) {
    this.now = capture(sim, 0);
    this.awake = sim.physics.bodies.map((t) => t.body.isAwake());
    this.show();
    for (const t of sim.physics.bodies) t.capture();
  }

  get length(): number {
    return ((this.clip.frames.at(-1) as Frame).time - (this.clip.frames[0] as Frame).time);
  }

  /** Slows right down for the moment itself. */
  get pace(): number {
    const off = this.time - this.clip.at;
    return off < -0.45 ? 0.9 : off < 0.4 ? 0.34 : 0.75;
  }

  get done(): boolean {
    return this.time >= this.length;
  }

  step(): void {
    this.time = Math.min(this.time + STEP_DT, this.length);
    this.show();
  }

  private show(): void {
    const { frames } = this.clip;
    const t = (frames[0] as Frame).time + this.time;
    let i = Math.min(Math.floor(this.time / FRAME), frames.length - 1);
    while (i > 0 && (frames[i] as Frame).time > t) i--;
    const a = frames[i] as Frame;
    const b = frames[i + 1] ?? a;
    pose(this.sim, a, b, b === a ? 0 : Math.min(Math.max((t - a.time) / (b.time - a.time), 0), 1));
  }

  restore(): void {
    pose(this.sim, this.now, this.now, 0);
    this.sim.physics.bodies.forEach((t, i) => {
      t.capture();
      if (!t.body.isStatic()) t.body.setAwake(this.awake[i] ?? true);
    });
  }
}
