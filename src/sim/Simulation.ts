import { CARGO, YARD, type YardItem } from '../config/cargo';
import { STEP_DT, type Tuning } from '../config/tuning';
import { VEHICLES, type VehicleId } from '../config/vehicles';
import { LAYER, PhysicsWorld } from '../physics/PhysicsWorld';
import { Boat } from './Boat';
import { Plane } from './Plane';
import { Skies } from './Skies';
import { CargoItem, type CargoSpawn } from './Cargo';
import { Hazards } from './Hazards';
import { Oddities } from './Oddities';
import { Crane, NO_CRANE, type CraneInput } from './Crane';
import type { Route } from './Route';
import { cargoPay, NO_BRAKES, payslip, type Deal, type Payslip, type StyleId } from './scoring';
import type { Sea } from './Sea';
import { NO_INPUT, Truck, type Craft, type DriveInput, type TruckPose } from './Truck';
import { Waters } from './Waters';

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
  /** The sea's clock, so a restart meets the same waves. */
  readonly clock?: number;
  readonly bilge?: number;
}

/** The contract, as far as physics and pay care. */
export interface Job extends Deal {
  readonly yard: readonly YardItem[];
  readonly stars: readonly [number, number, number];
}

export type Phase = 'loading' | 'driving';

/** Metres from the crane at which a plane has room for its wings. */
const TUCK = 21;

/** Seconds of holding the brake that turn a stop in a field into an emergency landing. */
export const EMERGENCY_HOLD = 1.2;

/** One attempt at a route. Restarting means making a new one, so nothing can leak between runs. */
export class Simulation {
  readonly physics: PhysicsWorld;
  readonly truck: Craft;
  /** Set on the water. */
  readonly boat: Boat | null = null;
  readonly waters: Waters | null = null;
  /** Set for anything with wings. */
  readonly plane: Plane | null = null;
  readonly skies: Skies | null = null;
  /** Been properly off the ground on this trip. */
  flown = false;
  /** Times it overshot and went round again. */
  rounds = 0;
  /** Seconds the brake has been held down after coming to rest in the wrong place. */
  givingUp = 0;
  /** The last touchdown, m/s. */
  touchdown = 0;
  readonly hazards: Hazards;
  readonly stats: TripStats = { time: 0, topSpeed: 0, longestAir: 0 };
  airTime = 0;
  finished = false;
  /** Seconds spent upside down and stuck. */
  flippedFor = 0;
  /** Cargo doing something of its own accord. Set it any time: the cargo only wakes up at departure. */
  onOdd: Oddities['onEvent'] = null;
  onLanding: ((e: LandingEvent) => void) | null = null;
  onLost: ((item: CargoItem) => void) | null = null;
  /** Called with the percent of condition lost in one hit. */
  onDamage: ((item: CargoItem, percent: number) => void) | null = null;
  /** One thing bumped into another, with the change of speed in m/s. */
  onKnock: ((item: CargoItem, speed: number) => void) | null = null;
  onStyle: ((id: StyleId) => void) | null = null;
  onSnap: ((item: CargoItem) => void) | null = null;
  phase: Phase = 'driving';
  readonly cargo: CargoItem[] = [];
  readonly crane: Crane | null = null;
  /** Bears, cats and so on. Set once the trip begins. */
  odd: Oddities | null = null;
  readonly styles: Partial<Record<StyleId, number>> = {};
  /** Set once the truck has stopped in the bay. */
  result: Payslip | null = null;
  /** How the boat sits, with the bobbing smoothed out. 0 and 1 are where one end of the deck reaches the water. */
  private trim = 0.5;
  private parkedAt: number | null = null;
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
    this.physics.addWall(route.endX - 8, route.heightAt(route.endX - 8), route.air ? 90 : 40);
    if (route.air) this.skies = new Skies(route);
    if (route.sea) {
      this.waters = new Waters(this.physics, route, tuning.world.gravity);
      if (departure?.clock) this.waters.sea.time = departure.clock;
      this.boat = new Boat(this.physics, tuning, spec, this.waters.sea, route.spawnX);
      this.truck = this.boat;
    } else if (spec.wing) {
      this.plane = new Plane(this.physics, tuning, spec, route.spawnX, route.heightAt(route.spawnX), this.skies?.air ?? null, (x) => route.heightAt(x));
      this.truck = this.plane;
    } else this.truck = new Truck(this.physics, tuning, spec, route.spawnX, route.heightAt(route.spawnX));
    this.hazards = new Hazards(this.physics, route, this.truck);
    this.hazards.stiffness = tuning.suspension.stiffness;
    this.physics.world.on('post-solve', (contact, impulse) => {
      const total = impulse.normalImpulses.reduce((a, b) => a + b, 0);
      const fixtures = [contact.getFixtureA(), contact.getFixtureB()] as const;
      fixtures.forEach((f, i) => {
        const item = f.getBody().getUserData();
        if (item instanceof CargoItem) item.feel(total);
        const other = fixtures[1 - i];
        if (this.boat && f.getBody() === this.boat.chassis.body && other && other.getFilterCategoryBits() & (LAYER.ground | LAYER.rock)) this.boat.feel(total);
        if (this.plane && f.getBody() === this.plane.chassis.body && other && other.getFilterCategoryBits() & LAYER.ground) this.plane.feel(total);
      });
    });
    if (!route.delivery) return;

    const floor = route.yardY;
    if (departure) {
      this.truck.place(departure.truck);
      if (this.boat) this.boat.bilge = departure.bilge ?? 0;
      for (const c of departure.cargo) {
        const item = new CargoItem(this.physics, tuning, c.kind, c.pose, c.condition, { weight: this.weigh, ...(c.box && { box: c.box }) });
        item.aboard = c.aboard;
        this.cargo.push(item);
      }
      this.beginTrip();
    } else {
      this.phase = 'loading';
      this.boat?.moor(route.spawnX);
      if (this.plane) this.plane.parked = true;
      const tops: number[] = [];
      (this.job?.yard ?? YARD).forEach((y, i) => {
        const h = CARGO[y.kind].size[1];
        const base = y.on === undefined ? floor : (tops[y.on] ?? floor);
        tops[i] = base + h;
        const pose = { x: (route.delivery?.yard.from ?? 0) + y.x, y: base + h / 2 + 0.005, angle: 0 };
        this.cargo.push(new CargoItem(this.physics, tuning, y.kind, pose, 100, { weight: this.weigh, ...(y.box && { box: y.box }) }));
      });
      this.crane = new Crane(
        this.physics,
        tuning,
        this.cargo,
        { from: route.delivery.yard.from, to: spec.bed.to + 3.25, y: floor + spec.crane.height, floor, ...(route.sea && { edge: route.sea.quay[0] }) },
        spec.bed.from - 1.6,
        spec.crane.strength,
      );
    }
  }

  private get weigh(): number {
    return this.job?.modifier === 'double' ? 2 : 1;
  }

  get sea(): Sea | null {
    return this.waters?.sea ?? null;
  }

  /** Whatever the vehicle travels on: the road, or the water as it is right now. */
  surfaceAt(x: number): number {
    return this.sea ? this.sea.heightAt(x) : this.route.heightAt(x);
  }

  slopeAt(x: number, span: number): number {
    return this.sea ? Math.atan(this.sea.slopeAt(x, span)) : this.route.angleAt(x, span);
  }

  /** Items on the truck right now, not counting one still on the hook. */
  get load(): CargoItem[] {
    return this.phase === 'loading'
      ? this.cargo.filter((c) => c !== this.crane?.held && c.isOn(this.truck) && !c.touching(LAYER.ground))
      : this.cargo.filter((c) => c.aboard && !c.lost);
  }

  /** Why the hatch won't shut, or null when it will. */
  get blocked(): 'tall' | 'outside' | null {
    const { plane } = this;
    if (!plane) return null;
    const { bed } = plane.spec;
    for (const item of this.load) {
      const { x } = item.localTo(plane);
      if (x < bed.from || x > bed.to) return 'outside';
      if (item.topOn(plane) > plane.wing.roof + 0.02) return 'tall';
    }
    return null;
  }

  /** Where the weight sits compared with the wing, in metres. Positive is towards the tail. */
  get tailHeavy(): number {
    const { plane } = this;
    if (!plane) return 0;
    const { mass, comX } = this.tuning.chassis;
    let total = mass;
    let moment = mass * comX;
    for (const item of this.load) {
      total += item.felt;
      moment += item.felt * item.localTo(plane).x;
    }
    return plane.wing.at[0] - moment / total;
  }

  /** Share of the weight on the front wheels, or for a boat how far forward the weight is: 0.5 is level. or on the coupling if there's a trailer. Wheelies near zero. */
  get frontShare(): number {
    if (this.boat) return this.trim;
    if (this.plane) return 0.5 - this.tailHeavy / this.tuning.plane.balance / 2;
    const { trailer } = this.truck.spec;
    const { chassis } = this.tuning;
    let total = trailer ? trailer.mass : chassis.mass;
    let moment = total * (trailer ? trailer.com[0] : chassis.comX);
    for (const item of this.load) {
      total += item.felt;
      moment += item.felt * item.localTo(this.truck).x;
    }
    const wheels = this.truck.axles.filter((a) => a.spec.role === (trailer ? 'trailer' : 'rear'));
    const back = wheels.reduce((n, a) => n + a.localX, 0) / wheels.length;
    const front = trailer ? trailer.kingpin[0] : (this.truck.axles.find((a) => a.spec.role === 'front')?.localX ?? 0);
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
    return top - this.surfaceAt(body.getPosition().x);
  }

  payNow(): number {
    const { base, multiplier } = cargoPay(this.load.map((c) => ({ ...c.def, condition: c.condition })), this.job?.rate, this.job?.tariff);
    return Math.round(base * multiplier);
  }

  /** Leaves the yard with whatever is on the truck. Returns null if that isn't allowed yet. */
  depart(): Departure | null {
    if (this.phase !== 'loading' || this.crane?.held) return null;
    const load = new Set(this.load);
    if (load.size === 0 || this.blocked) return null;
    for (const item of this.cargo) item.aboard = load.has(item);
    this.beginTrip();
    return {
      truck: this.truck.savePose(),
      ...(this.boat && this.sea && { clock: this.sea.time, bilge: this.boat.bilge }),
      cargo: this.cargo.map((c) => ({ kind: c.kind, pose: c.tracked.pose(1), condition: c.condition, aboard: c.aboard, ...(c.packing.box && { box: c.packing.box }) })),
    };
  }

  private beginTrip(): void {
    this.phase = 'driving';
    this.boat?.moor(null);
    if (this.plane) {
      this.plane.close();
      this.plane.parked = false;
    }
    for (const item of this.cargo) {
      if (!item.aboard) {
        item.spill();
        continue;
      }
      const { x, y } = item.localTo(this.truck);
      item.restY = y;
      if (this.tuning.cargo.strapPull > 0) item.strap = { x, y, angle: item.body.getAngle() - this.truck.deck.body.getAngle() };
    }
    this.odd = new Oddities(this.physics, this.tuning, this.route, this.truck, this.cargo);
    this.odd.onEvent = (...event) => this.onOdd?.(...event);
    this.odd.harm = (item, percent) => {
      const lost = Math.min(percent, item.condition);
      item.condition -= lost;
      this.damageTaken += lost;
      if (lost > 0) this.onDamage?.(item, lost);
    };
  }

  /** What the pedals really do. Without brakes there's only the engine to hold it back. */
  private pedals(input: DriveInput): DriveInput {
    if (this.job?.modifier !== 'nobrakes' || input.brake === 0 || this.truck.forwardSpeed < 0.6) return input;
    return { ...input, brake: input.brake * NO_BRAKES };
  }

  private style(id: StyleId): void {
    this.styles[id] = (this.styles[id] ?? 0) + 1;
    this.onStyle?.(id);
  }

  applyTuning(): void {
    this.physics.setGravity(this.tuning.world.gravity);
    this.truck.applyTuning();
  }

  /** Everything afloat, except the boat itself. */
  private afloat(): void {
    const { waters, boat } = this;
    if (!waters || !boat) return;
    waters.sea.step();
    const { rear, nose } = boat.spec;
    const lean = Math.min(Math.max(0.5 - (boat.chassis.body.getAngle() * (nose - rear)) / 2.8, 0), 1);
    this.trim += (lean - this.trim) * STEP_DT * 1.4;
    waters.float();
    for (const item of this.cargo) {
      const on = item.isOn(this.truck) && !item.lost;
      const at = on ? item.localTo(this.truck).x : 0;
      item.swim(waters.sea, on ? boat.chassis.body.getWorldPoint({ x: at, y: boat.gunwale }).y : null, this.tuning.world.gravity);
    }
  }

  step(input: DriveInput, craneInput: CraneInput = NO_CRANE): void {
    const { truck, stats } = this;
    if (this.phase === 'loading') {
      this.afloat();
      truck.drive(NO_INPUT);
      this.crane?.step(craneInput);
      this.physics.step();
      truck.sense();
      this.settleCargo();
      return;
    }
    truck.footing = this.route.zoneAt(truck.chassis.body.getPosition().x, 'ice') ? 0.62 : 1;
    this.afloat();
    if (this.finished && this.boat && this.stats.time > 0) this.boat.moor(this.parkedAt ??= truck.chassis.body.getPosition().x);
    if (this.plane) {
      this.plane.burden = this.load.reduce((n, c) => n + (c.isOn(this.truck) ? c.def.mass : 0), 0);
      this.plane.tailHeavy = this.tailHeavy;
      if (this.finished) this.plane.parked = true;
      this.catchNet(this.plane);
      // Out once clear of the base, and away again when parked in the bay.
      this.plane.tucked = this.route.delivery !== null && (truck.chassis.body.getPosition().x < TUCK || (this.finished && this.inBay));
    }
    // Past the line the truck parks itself.
    truck.drive(this.finished ? { ...NO_INPUT, brake: truck.forwardSpeed > 0.6 && !this.boat ? 0.7 : 0 } : this.pedals(input), this.cargo.length ? this.frontShare : 1, this.slopeAt(truck.chassis.body.getPosition().x, 3));
    const { strapPull, strapGive, strapSlack } = this.tuning.cargo;
    for (const item of this.cargo) if (item.holdDown(truck, strapPull, strapGive, strapSlack)) this.onSnap?.(item);
    this.odd?.step(this.finished);
    this.hazards.drag();
    const before = truck.chassis.body.getLinearVelocity().clone();
    this.physics.step();
    truck.sense();
    this.hazards.step(this.finished);
    if (this.boat) this.waters?.step(this.boat, this.finished);
    if (this.plane) this.skies?.step(this.plane, this.finished);
    this.settleCargo();

    const pos = truck.chassis.body.getPosition();
    const speed = truck.chassis.body.getLinearVelocity().length();

    if (truck.groundedCount === 0) {
      this.airTime += STEP_DT;
    } else {
      if (this.airTime > 0.18) {
        const slope = this.slopeAt(pos.x, 2);
        const impact = before.x * Math.sin(slope) - before.y * Math.cos(slope);
        if (this.plane) this.touchDown(this.plane, Math.max(impact, 0), pos.x);
        else if (this.route.delivery && !this.finished) this.scoreLanding(slope);
        this.onLanding?.({ impact: Math.max(impact, 0), airTime: this.airTime, x: pos.x, y: pos.y });
      }
      this.airTime = 0;
    }

    const upsideDown = Math.cos(truck.chassis.body.getAngle()) < 0.1;
    this.flippedFor = upsideDown && speed < 1.5 ? this.flippedFor + STEP_DT : 0;

    if (this.finished) return;
    // The clock starts with the first press, not while the player reads the screen.
    if (input.gas > 0 || input.brake > 0 || (input.lever ?? 0) > 0) this.started = true;
    if (this.started) stats.time += STEP_DT;
    stats.topSpeed = Math.max(stats.topSpeed, speed);
    // Lying on the roof isn't flying.
    if (!upsideDown) stats.longestAir = Math.max(stats.longestAir, this.airTime);
    if (this.plane) this.stepFlight(this.plane, input, pos.x, speed);
    if (!this.route.delivery) {
      // A plane has to come down and stop. Anything else only has to get there.
      if (this.plane ? pos.x > (this.route.air?.strip.from ?? 0) && speed < 1 && truck.groundedCount > 0 : pos.x >= this.route.finishX) this.finished = true;
      return;
    }
    if (this.finished) return;
    this.stepDelivery(input, pos.x, speed);
  }

  /** The net at the end of the last runway. */
  private catchNet(plane: Plane): void {
    const { air } = this.route;
    if (!air) return;
    const { body } = plane.chassis;
    const v = body.getLinearVelocity().x;
    const into = body.getPosition().x + plane.spec.nose - air.strip.to;
    if (into < 0 || v <= 0 || plane.altitude > 4) return;
    body.applyForce({ x: -Math.min(6 + into * 5 + v * 1.6, 40) * (this.tuning.chassis.mass + plane.burden), y: 0 }, body.getWorldCenter(), true);
  }

  private touchDown(plane: Plane, impact: number, x: number): void {
    if (this.finished || this.airTime < 0.8) return;
    this.touchdown = impact;
    const { air } = this.route;
    const home = air && x > air.strip.from - 5;
    if (impact > this.tuning.plane.gear) {
      plane.harm((impact - this.tuning.plane.gear) * 11);
      this.skies?.onEvent?.('hard', x, plane.chassis.body.getPosition().y);
    } else if (home && impact < 1.7 && this.flown && !this.styles.smooth) this.style('smooth');
  }

  private stepFlight(plane: Plane, input: DriveInput, x: number, speed: number): void {
    const { air, delivery } = this.route;
    if (!air) return;
    if (this.airTime > 1.5) this.flown = true;
    // Overshot with air under the wheels: round again for another try.
    if (x > air.strip.to + 4 && plane.altitude > 2.5 && !plane.engineOut) this.goAround(plane, air.strip.from);
    if (!delivery) return;
    const resting = this.flown && speed < 0.6 && plane.groundedCount > 0 && Math.cos(plane.chassis.body.getAngle()) > 0.5 && !plane.wrecked;
    const wrong = resting && !this.inBay && !(x > air.strip.from && !plane.engineOut);
    this.givingUp = wrong && (plane.engineOut || input.brake > 0 || (input.lever ?? 0) < 0) ? this.givingUp + STEP_DT : 0;
    if (this.givingUp < EMERGENCY_HOLD) return;
    this.finished = true;
    this.result = this.settleUp(true);
  }

  /** Lifts the plane and everything in it back to the start of the approach. */
  private goAround(plane: Plane, strip: number): void {
    const { body } = plane.chassis;
    const p = body.getPosition();
    const x = strip - 300;
    let ground = -Infinity;
    for (let at = x - 40; at < strip + 10; at += 4) ground = Math.max(ground, this.route.heightAt(at));
    const dx = x - p.x;
    const dy = ground + 20 - p.y;
    const speed = Math.max(plane.stallSpeed * 1.6, 20);
    const v = body.getLinearVelocity();
    const shift = { x: speed - v.x, y: -v.y };
    for (const t of [plane.chassis, ...plane.axles.map((a) => a.tracked), ...this.cargo.filter((c) => c.aboard && !c.lost).map((c) => c.tracked)]) {
      const q = t.body.getPosition();
      const w = t.body.getLinearVelocity();
      t.body.setTransform({ x: q.x + dx, y: q.y + dy }, t.body.getAngle());
      t.body.setLinearVelocity({ x: w.x + shift.x, y: w.y + shift.y });
      t.capture();
    }
    this.rounds++;
    this.skies?.clear();
    this.skies?.onEvent?.('around', x, ground + 20);
  }

  private settleCargo(): void {
    for (const item of this.cargo) {
      const lost = this.finished ? 0 : item.settle(this.tuning.cargo.damageScale);
      if (item.knock > 0.7) this.onKnock?.(item, item.knock);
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
    // Everything in a hold gets thrown about. Nobody's impressed.
    for (const item of this.plane ? [] : this.cargo) {
      if (!item.aboard || item.lost) continue;
      const hop = item.localTo(this.truck).y - item.restY;
      if (hop > 0.55) item.hopped = true;
      else if (item.hopped && hop < 0.2 && item.touching(LAYER.vehicle | LAYER.cargo) && item.isOn(this.truck)) {
        item.hopped = false;
        this.style('near');
      }
    }

    // A boat bobs, so only its way through the water counts.
    this.stoppedInBay = inBay && (this.boat ? Math.abs(this.truck.forwardSpeed) : speed) < (this.boat ? 0.6 : 0.4) ? this.stoppedInBay + STEP_DT : 0;
    if (this.stoppedInBay < 0.5) return;
    this.finished = true;
    const load = this.load.filter((c) => c.isOn(this.truck));
    if (!this.braked && !this.plane && this.job?.modifier !== 'nobrakes') this.styles.brakes = 1;
    if (load.length >= 2 && load.filter((c) => !c.bonus).length === this.sent) this.styles.intact = 1;
    this.result = this.settleUp();
  }

  /** How many items set off. */
  get sent(): number {
    return this.cargo.filter((c) => c.aboard && !c.bonus).length;
  }

  private settleUp(emergency = false): Payslip {
    const { delivery } = this.route;
    return payslip(
      this.load.filter((c) => c.isOn(this.truck)).map((c) => ({ ...c.def, condition: c.condition })),
      this.stats.time,
      delivery?.par ?? 0,
      this.job?.stars ?? delivery?.stars ?? [0, 0, 0],
      this.styles,
      this.job ?? undefined,
      emergency,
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
