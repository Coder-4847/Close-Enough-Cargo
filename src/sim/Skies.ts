import { STEP_DT } from '../config/tuning';
import { Air, type TrafficKind } from './Air';
import type { Plane } from './Plane';
import type { Route } from './Route';

export type AirEvent = 'birds' | 'plane' | 'birdHit' | 'planeHit' | 'miss' | 'stall' | 'ice' | 'door' | 'engine' | 'wrecked' | 'thunder' | 'around' | 'scrape' | 'hard' | 'high';

/** Seconds of warning, and how fast each comes the other way, m/s. */
export const WARNING: Record<TrafficKind, number> = { birds: 3.6, plane: 4 };
export const COMING: Record<TrafficKind, number> = { birds: 7, plane: 24 };
/** Percent off the airframe. */
const HARM = { bird: 8, plane: 52 } as const;
/** Half the height you have to clear, in metres. */
export const BULK: Record<TrafficKind, number> = { birds: 1.7, plane: 1.5 };
/** A flock, in metres from its leader. */
export const FLOCK: readonly (readonly [number, number])[] = [[0, 0], [1.7, 0.65], [1.8, -0.6], [3.5, 1.2], [3.6, -1.1], [5.3, 1.6], [5.2, 0.2]];
const LENGTH = 6.4;

export interface Traffic {
  readonly kind: TrafficKind;
  /** Where the plane has to be for it to set off. */
  readonly meet: number;
  readonly offset: number;
  x: number;
  y: number;
  state: 'waiting' | 'coming' | 'gone';
  /** Birds still flying in formation. */
  readonly flying: boolean[];
  /** Seconds since you hit it, or -1. */
  hit: number;
  /** Closest it came, in metres. Below zero once it has been counted as a miss. */
  nearest: number;
}

/** The sky with everything in it that isn't yours. */
export class Skies {
  readonly air: Air;
  readonly traffic: Traffic[];
  onEvent: ((e: AirEvent, x: number, y: number) => void) | null = null;
  private wasStalled = false;
  private wasIced = false;
  private wasHigh = false;
  private bolt = 0;
  private scraped = 0;
  private said = new Set<AirEvent>();

  constructor(private readonly route: Route) {
    if (!route.air) throw new Error(`${route.name} stays on the ground`);
    this.air = new Air(route.air, (x) => route.heightAt(x));
    this.traffic = route.air.traffic.map((t) => ({ kind: t.kind, meet: t.x, offset: t.offset, x: 0, y: 0, state: 'waiting', flying: FLOCK.map(() => true), hit: -1, nearest: 99 }));
  }

  private say(e: AirEvent, plane: Plane, once = false): void {
    if (once && this.said.has(e)) return;
    this.said.add(e);
    const p = plane.chassis.body.getPosition();
    this.onEvent?.(e, p.x, p.y);
  }

  /** Seconds until it reaches the nose at the present speeds. */
  eta(t: Traffic, plane: Plane): number {
    const p = plane.chassis.body.getPosition();
    const closing = Math.max(plane.chassis.body.getLinearVelocity().x, 0) + COMING[t.kind];
    return (t.x - p.x - plane.spec.nose) / closing;
  }

  /** After a go-around, anything not yet met is met later. */
  clear(): void {
    for (const t of this.traffic) if (t.state === 'coming') t.state = 'gone';
  }

  step(plane: Plane, finished: boolean): void {
    this.air.step();
    const { body } = plane.chassis;
    const p = body.getPosition();
    const v = body.getLinearVelocity();
    const { info } = this.air;
    for (const t of this.traffic) {
      if (t.hit >= 0) t.hit += STEP_DT;
      if (t.state === 'gone') continue;
      const nose = p.x + plane.spec.nose;
      if (t.state === 'waiting') {
        const closing = Math.max(v.x, 8) + COMING[t.kind];
        const ahead = closing * WARNING[t.kind];
        if (nose < t.meet - Math.max(v.x, 8) * WARNING[t.kind]) continue;
        if (plane.groundedCount > 0 || plane.altitude < 7 || finished) continue;
        t.state = 'coming';
        t.x = nose + ahead;
        // Somewhere you'd run into it, but always with room to go over or under.
        let ground = -Infinity;
        for (let x = p.x; x < t.x; x += 6) ground = Math.max(ground, this.route.heightAt(x));
        t.y = Math.min(Math.max(p.y + t.offset, ground + 15), info.ceiling - 10);
        this.onEvent?.(t.kind, t.x, t.y);
        continue;
      }
      t.x -= COMING[t.kind] * STEP_DT;
      if (t.hit >= 0 && t.kind === 'plane') t.y -= Math.min(t.hit, 2) * 5 * STEP_DT;
      this.meet(t, plane);
      if (t.x < p.x + plane.spec.rear - 45) {
        t.state = 'gone';
        continue;
      }
    }

    if (plane.stall > 0.35 && !this.wasStalled && plane.groundedCount === 0) this.say('stall', plane);
    this.wasStalled = plane.stall > (this.wasStalled ? 0.1 : 0.35) && plane.groundedCount === 0;
    if (plane.ice > 0.3 && !this.wasIced) this.say('ice', plane);
    this.wasIced = plane.ice > (this.wasIced ? 0.08 : 0.3);
    const high = p.y > info.ceiling;
    if (high && !this.wasHigh) this.say('high', plane);
    this.wasHigh = high;
    const since = this.air.sinceBolt;
    if (since >= 0.7 && this.bolt < 0.7 && this.air.stormAt(p.x) > 0.3) this.say('thunder', plane);
    this.bolt = since;

    this.scraped = Math.max(this.scraped - STEP_DT, 0);
    if (!finished && plane.knock > 1.1 && this.scraped === 0) {
      this.scraped = 0.12;
      plane.harm((plane.knock - 1.1) * 15 + 2);
      this.say('scrape', plane);
    }
    if (plane.doorOpen) this.say('door', plane, true);
    if (plane.engineOut) this.say('engine', plane, true);
    if (plane.wrecked) this.say('wrecked', plane, true);
  }

  /** Closest the fuselage comes to a point. */
  private gap(plane: Plane, x: number, y: number): number {
    const l = plane.chassis.body.getLocalPoint({ x, y });
    const { rear, nose, wing } = plane.spec;
    const tall = (wing?.roof ?? 2) + 0.3;
    // The tail tapers up behind the hold.
    const low = l.x < plane.spec.bed.from ? (wing?.tail.y ?? 0) : -0.5;
    const dx = Math.max(rear - l.x, 0, l.x - nose);
    const dy = Math.max(low - l.y, 0, l.y - tall);
    return Math.hypot(dx, dy);
  }

  private meet(t: Traffic, plane: Plane): void {
    if (t.kind === 'birds') {
      FLOCK.forEach(([dx, dy], i) => {
        if (!t.flying[i]) return;
        const gap = this.gap(plane, t.x + dx, t.y + dy);
        t.nearest = Math.min(t.nearest, gap);
        if (gap > 0.3) return;
        t.flying[i] = false;
        t.hit = Math.max(t.hit, 0);
        plane.harm(HARM.bird);
        this.onEvent?.('birdHit', t.x + dx, t.y + dy);
      });
      return;
    }
    const gap = Math.min(...[0, 0.33, 0.66, 1].map((k) => this.gap(plane, t.x + k * LENGTH, t.y)));
    const before = t.nearest;
    t.nearest = Math.min(t.nearest, gap);
    if (t.hit < 0 && gap < 1) {
      t.hit = 0;
      plane.harm(HARM.plane);
      const { body } = plane.chassis;
      const v = body.getLinearVelocity();
      body.setLinearVelocity({ x: v.x * 0.72, y: v.y + (body.getPosition().y > t.y ? 3 : -3) });
      body.setAngularVelocity(body.getAngularVelocity() + (body.getPosition().y > t.y ? 0.5 : -0.5));
      this.onEvent?.('planeHit', t.x, t.y);
    } else if (t.hit < 0 && before >= 0 && before < 6 && gap > before && t.x < plane.chassis.body.getPosition().x + plane.spec.rear) {
      t.nearest = -1;
      this.onEvent?.('miss', t.x, t.y);
    }
  }
}
