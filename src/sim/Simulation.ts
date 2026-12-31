import { CARGO, YARD, type YardItem } from '../config/cargo';
import { STEP_DT, type Tuning } from '../config/tuning';
import { VEHICLES, type VehicleId } from '../config/vehicles';
import { LAYER, PhysicsWorld } from '../physics/PhysicsWorld';
import { CargoItem, type CargoSpawn } from './Cargo';
import { Hazards } from './Hazards';
import { Crane, NO_CRANE, type CraneInput } from './Crane';
import type { Route } from './Route';
import { cargoPay, payslip, type Deal, type Payslip, type StyleId } from './scoring';
import { NO_INPUT, Truck, type DriveInput, type TruckPose } from './Truck';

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

/** Everything needed to start the same trip again with the same load. */
export interface Departure {
  readonly truck: TruckPose;
  readonly cargo: readonly CargoSpawn[];
}

/** The contract, as far as physics and pay care. */
export interface Job extends Deal {
  readonly yard: readonly YardItem[];
  readonly stars: readonly [number, number, number];
}

export type Phase = 'loading' | 'driving';

/** One attempt at a route. Restarting means making a new one, so nothing can leak between runs. */
export class Simulation {
  readonly physics: PhysicsWorld;
  readonly truck: Truck;
  readonly hazards: Hazards;
  readonly stats: TripStats = { time: 0, topSpeed: 0, longestAir: 0 };
  airTime = 0;
  finished = false;
  /** Seconds spent upside down and stuck. */
  flippedFor = 0;
  onLanding: ((e: LandingEvent) => void) | null = null;
  onLost: ((item: CargoItem) => void) | null = null;
  /** Called with the percent of condition lost in one hit. */
  onDamage: ((item: CargoItem, percent: number) => void) | null = null;
  onStyle: ((id: StyleId) => void) | null = null;
  onSnap: ((item: CargoItem) => void) | null = null;
  phase: Phase = 'driving';
  readonly cargo: CargoItem[] = [];
  readonly crane: Crane | null = null;
  readonly styles: Partial<Record<StyleId, number>> = {};
  /** Set once the truck has stopped in the bay. */
  result: Payslip | null = null;
  private started = false;
  private braked = false;
  private stoppedInBay = 0;
  private damageTaken = 0;
  private landingCheck: { wait: number; damage: number } | null = null;

  constructor(
    readonly route: Route,
    readonly tuning: Tuning,
    departure: Departure | null = null,
    readonly job: Job | null = null,
    readonly vehicle: VehicleId = route.delivery?.vehicle ?? 'pickup',
  ) {
    const spec = VEHICLES[vehicle];
    this.physics = new PhysicsWorld(tuning.world.gravity);
    const base = tuning.world.groundFriction * (route.delivery?.surface.friction ?? 1);
    for (const g of route.surfaces(base)) this.physics.addGround(g.points, g.friction, g.before, g.after);
    this.physics.addRoofs(route);
    this.physics.addWall(route.startX + 8, route.heightAt(route.startX + 8), 40);
    this.physics.addWall(route.endX - 8, route.heightAt(route.endX - 8), 40);
    this.truck = new Truck(this.physics, tuning, spec, route.spawnX, route.heightAt(route.spawnX));
    this.hazards = new Hazards(this.physics, route, this.truck);
    this.hazards.stiffness = tuning.suspension.stiffness;
    if (!route.delivery) return;

    const floor = route.heightAt(route.spawnX);
    if (departure) {
      this.truck.place(departure.truck);
      for (const c of departure.cargo) {
        const item = new CargoItem(this.physics, tuning, c.kind, c.pose, c.condition);
        item.aboard = c.aboard;
        this.cargo.push(item);
      }
      this.beginTrip();
    } else {
      this.phase = 'loading';
      const tops: number[] = [];
      (this.job?.yard ?? YARD).forEach((y, i) => {
        const h = CARGO[y.kind].size[1];
        const base = y.on === undefined ? floor : (tops[y.on] ?? floor);
        tops[i] = base + h;
        const pose = { x: (route.delivery?.yard.from ?? 0) + y.x, y: base + h / 2 + 0.005, angle: 0 };
        this.cargo.push(new CargoItem(this.physics, tuning, y.kind, pose));
      });
      this.crane = new Crane(
        this.physics,
        tuning,
        this.cargo,
        { from: route.delivery.yard.from, to: spec.bed.to + 3.25, y: floor + spec.crane.height, floor },
        spec.bed.from - 1.6,
        spec.crane.strength,
      );
    }
    this.physics.world.on('post-solve', (contact, impulse) => {
      const total = impulse.normalImpulses.reduce((a, b) => a + b, 0);
      for (const f of [contact.getFixtureA(), contact.getFixtureB()]) {
        const item = f.getBody().getUserData();
        if (item instanceof CargoItem) item.feel(total);
      }
    });
  }

  /** Items on the truck right now, not counting one still on the hook. */
  get load(): CargoItem[] {
    return this.phase === 'loading'
      ? this.cargo.filter((c) => c !== this.crane?.held && c.isOn(this.truck) && !c.touching(LAYER.ground))
      : this.cargo.filter((c) => c.aboard && !c.lost);
  }

  /** Share of the weight on the front wheels, or on the coupling if there's a trailer. Wheelies near zero. */
  get frontShare(): number {
    const { trailer } = this.truck.spec;
    const { chassis } = this.tuning;
    let total = trailer ? trailer.mass : chassis.mass;
    let moment = total * (trailer ? trailer.com[0] : chassis.comX);
    for (const item of this.load) {
      total += item.def.mass;
      moment += item.def.mass * item.localTo(this.truck).x;
    }
    const wheels = this.truck.axles.filter((a) => a.spec.role === (trailer ? 'trailer' : 'rear'));
    const back = wheels.reduce((n, a) => n + a.localX, 0) / wheels.length;
    const front = trailer ? trailer.kingpin[0] : this.truck.front.localX;
    return (moment / total - back) / (front - back);
  }

  /** Top of the load above the road, in metres. */
  get loadHeight(): number {
    const { body } = this.truck.deck;
    let top = this.truck.chassis.body.getPosition().y + 1.15;
    for (const item of this.load) {
      const p = item.body.getPosition();
      const [w, h] = item.def.size;
      const a = item.body.getAngle();
      top = Math.max(top, p.y + (Math.abs(Math.cos(a)) * h + Math.abs(Math.sin(a)) * w) / 2);
    }
    return top - this.route.heightAt(body.getPosition().x);
  }

  payNow(): number {
    const { base, multiplier } = cargoPay(this.load.map((c) => ({ ...c.def, condition: c.condition })), this.job?.rate, this.job?.tariff);
    return Math.round(base * multiplier);
  }

  /** Leaves the yard with whatever is on the truck. Returns null if that isn't allowed yet. */
  depart(): Departure | null {
    if (this.phase !== 'loading' || this.crane?.held) return null;
    const load = new Set(this.load);
    if (load.size === 0) return null;
    for (const item of this.cargo) item.aboard = load.has(item);
    this.beginTrip();
    return {
      truck: this.truck.savePose(),
      cargo: this.cargo.map((c) => ({ kind: c.kind, pose: c.tracked.pose(1), condition: c.condition, aboard: c.aboard })),
    };
  }

  private beginTrip(): void {
    this.phase = 'driving';
    for (const item of this.cargo) {
      if (!item.aboard) {
        item.spill();
        continue;
      }
      const { x, y } = item.localTo(this.truck);
      item.restY = y;
      if (this.tuning.cargo.strapPull > 0) item.strap = { x, y, angle: item.body.getAngle() - this.truck.deck.body.getAngle() };
    }
  }

  private style(id: StyleId): void {
    this.styles[id] = (this.styles[id] ?? 0) + 1;
    this.onStyle?.(id);
  }

  applyTuning(): void {
    this.physics.setGravity(this.tuning.world.gravity);
    this.truck.applyTuning();
  }

  step(input: DriveInput, craneInput: CraneInput = NO_CRANE): void {
    const { truck, stats } = this;
    if (this.phase === 'loading') {
      truck.drive(NO_INPUT);
      this.crane?.step(craneInput);
      this.physics.step();
      truck.sense();
      this.settleCargo();
      return;
    }
    truck.footing = this.route.zoneAt(truck.chassis.body.getPosition().x, 'ice') ? 0.62 : 1;
    // Past the line the truck parks itself.
    truck.drive(this.finished ? { ...NO_INPUT, brake: truck.forwardSpeed > 0.6 ? 0.7 : 0 } : input, this.cargo.length ? this.frontShare : 1, this.route.angleAt(truck.chassis.body.getPosition().x, 3));
    const { strapPull, strapGive } = this.tuning.cargo;
    for (const item of this.cargo) if (item.holdDown(truck, strapPull, strapGive)) this.onSnap?.(item);
    this.hazards.drag();
    const before = truck.chassis.body.getLinearVelocity().clone();
    this.physics.step();
    truck.sense();
    this.hazards.step(this.finished);
    this.settleCargo();

    const pos = truck.chassis.body.getPosition();
    const speed = truck.chassis.body.getLinearVelocity().length();

    if (truck.groundedCount === 0) {
      this.airTime += STEP_DT;
    } else {
      if (this.airTime > 0.18) {
        const slope = this.route.angleAt(pos.x, 2);
        const impact = before.x * Math.sin(slope) - before.y * Math.cos(slope);
        if (this.route.delivery && !this.finished) this.scoreLanding(slope);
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
    if (!this.route.delivery) {
      if (pos.x >= this.route.finishX) this.finished = true;
      return;
    }
    this.stepDelivery(input, pos.x, speed);
  }

  private settleCargo(): void {
    for (const item of this.cargo) {
      const lost = this.finished ? 0 : item.settle(this.tuning.cargo.damageScale);
      if (lost > 0) {
        if (item.aboard) this.damageTaken += lost;
        this.onDamage?.(item, lost);
      }
      if (this.phase === 'driving' && !this.finished && item.checkLost(this.truck)) this.onLost?.(item);
    }
  }

  private scoreLanding(slope: number): void {
    if (this.airTime >= 0.9) this.style('air');
    const error = Math.abs(Math.sin(this.truck.chassis.body.getAngle() - slope));
    if (this.airTime >= 0.45 && error < 0.2) this.landingCheck = { wait: 0.6, damage: this.damageTaken };
  }

  private stepDelivery(input: DriveInput, x: number, speed: number): void {
    const { delivery } = this.route;
    if (!delivery) return;
    const inBay = this.inBay;
    if (input.brake > 0 && x < delivery.bay.from) this.braked = true;

    // A landing is clean if nothing gets hurt straight afterwards.
    if (this.landingCheck) {
      this.landingCheck.wait -= STEP_DT;
      if (this.landingCheck.wait <= 0) {
        if (this.damageTaken - this.landingCheck.damage < 0.5) this.style('clean');
        this.landingCheck = null;
      }
    }
    for (const item of this.cargo) {
      if (!item.aboard || item.lost) continue;
      const hop = item.localTo(this.truck).y - item.restY;
      if (hop > 0.55) item.hopped = true;
      else if (item.hopped && hop < 0.2 && item.touching(LAYER.vehicle | LAYER.cargo) && item.isOn(this.truck)) {
        item.hopped = false;
        this.style('near');
      }
    }

    this.stoppedInBay = inBay && speed < 0.4 ? this.stoppedInBay + STEP_DT : 0;
    if (this.stoppedInBay < 0.5) return;
    this.finished = true;
    const load = this.load.filter((c) => c.isOn(this.truck));
    if (!this.braked) this.styles.brakes = 1;
    if (load.length >= 2 && load.length === this.cargo.filter((c) => c.aboard).length) this.styles.intact = 1;
    this.result = payslip(
      load.map((c) => ({ ...c.def, condition: c.condition })),
      this.stats.time,
      delivery.par,
      this.job?.stars ?? delivery.stars,
      this.styles,
      this.job ?? undefined,
    );
  }

  get inBay(): boolean {
    const bay = this.route.delivery?.bay;
    const x = this.truck.chassis.body.getPosition().x;
    const { back, front } = this.truck.reach;
    return bay !== undefined && x + back > bay.from - 0.5 && x + front < bay.to + 0.5;
  }

  get progress(): number {
    return this.finished ? 1 : this.route.progress(this.truck.chassis.body.getPosition().x);
  }
}
