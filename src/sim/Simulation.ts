import { STEP_DT, type Tuning } from '../config/tuning';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Route } from './Route';
import { NO_INPUT, Truck, type DriveInput } from './Truck';

export interface LandingEvent {
  /** Speed into the ground, m/s. */
  readonly impact: number;
  readonly airTime: number;
  readonly x: number;
  readonly y: number;
}

export interface TripStats {
  time: number;
  topSpeed: number;
  longestAir: number;
}

/** One attempt at a route. Restarting means making a new one, so nothing can leak between runs. */
export class Simulation {
  readonly physics: PhysicsWorld;
  readonly truck: Truck;
  readonly stats: TripStats = { time: 0, topSpeed: 0, longestAir: 0 };
  airTime = 0;
  finished = false;
  /** Seconds spent upside down and stuck. */
  flippedFor = 0;
  onLanding: ((e: LandingEvent) => void) | null = null;
  private started = false;

  constructor(
    readonly route: Route,
    readonly tuning: Tuning,
  ) {
    this.physics = new PhysicsWorld(tuning.world.gravity);
    this.physics.addGround(route.points(), tuning.world.groundFriction);
    this.physics.addWall(route.startX + 8, route.heightAt(route.startX + 8), 40);
    this.physics.addWall(route.endX - 8, route.heightAt(route.endX - 8), 40);
    this.truck = new Truck(this.physics, tuning, route.spawnX, route.heightAt(route.spawnX));
  }

  applyTuning(): void {
    this.physics.setGravity(this.tuning.world.gravity);
    this.truck.applyTuning();
  }

  step(input: DriveInput): void {
    const { truck, stats } = this;
    // Past the line the truck parks itself.
    truck.drive(this.finished ? { ...NO_INPUT, brake: truck.forwardSpeed > 0.6 ? 0.7 : 0 } : input);
    const before = truck.chassis.body.getLinearVelocity().clone();
    this.physics.step();
    truck.sense();

    const pos = truck.chassis.body.getPosition();
    const speed = truck.chassis.body.getLinearVelocity().length();

    if (truck.groundedCount === 0) {
      this.airTime += STEP_DT;
    } else {
      if (this.airTime > 0.18) {
        const slope = this.route.angleAt(pos.x, 2);
        const impact = before.x * Math.sin(slope) - before.y * Math.cos(slope);
        this.onLanding?.({ impact: Math.max(impact, 0), airTime: this.airTime, x: pos.x, y: pos.y });
      }
      this.airTime = 0;
    }

    const upsideDown = Math.cos(truck.chassis.body.getAngle()) < 0.1;
    this.flippedFor = upsideDown && speed < 1.5 ? this.flippedFor + STEP_DT : 0;

    if (this.finished) return;
    // The clock starts with the first press, not while the player reads the screen.
    if (input.gas > 0 || input.brake > 0) this.started = true;
    if (this.started) stats.time += STEP_DT;
    stats.topSpeed = Math.max(stats.topSpeed, speed);
    // Lying on the roof isn't flying.
    if (!upsideDown) stats.longestAir = Math.max(stats.longestAir, this.airTime);
    if (pos.x >= this.route.finishX) this.finished = true;
  }

  get progress(): number {
    return this.finished ? 1 : this.route.progress(this.truck.chassis.body.getPosition().x);
  }
}
