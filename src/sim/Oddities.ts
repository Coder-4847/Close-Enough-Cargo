import { popping, type CargoKind } from '../config/cargo';
import { STEP_DT, type Tuning } from '../config/tuning';
import { LAYER, type PhysicsWorld } from '../physics/PhysicsWorld';
import { CargoItem } from './Cargo';
import type { Route } from './Route';
import type { VehicleSpec } from '../config/vehicles';
import type { Craft } from './Truck';

/** Every number that decides when odd cargo acts. Seconds, metres and m/s. */
export const ODD = {
  /** Every warning stays up at least this long before anything happens. */
  notice: 1.5,
  /** Waves rock where roads rattle, so shaking counts for less at sea. */
  afloat: 0.45,
  /** One bump, however hard, counts as this many g at most. */
  bump: 2.5,
  bear: {
    /** Shaking gentler than this doesn't disturb it, in g. */
    light: 0.5,
    /** Share of the way to waking per second, for each g beyond that. */
    stir: 0.9,
    settle: 0.03, awake: 11, reach: 1.7,
    /** Grip on the truck and on whatever it's hugging, in m/s². */
    hug: 40,
    /** Percent a second that a hug costs something ordinary. */
    squeeze: 0.7,
  },
  popcorn: { reach: 1.3, engine: 0.1, cool: 0.012, air: { valley: 0, desert: 0.011, frost: -0.02, coral: 0.006, storm: 0, cloud: 0, peaks: -0.02 }, warm: 0.4, soon: 0.75, swell: 1.1 },
  balloons: { fades: [2, 8], strain: 2.4, knot: 24, height: 2.6 },
  cat: { stare: 2.6, rest: 1, hop: 0.5, stride: 0.75, climb: 1.1, scare: 1.6, crouch: 4, paw: 1.6, bat: 2.2, spare: 25 },
  magnet: { reach: 2.7, pull: 17, clamp: 7, hears: 17, grabs: 2.8, tooFast: 10.5, flight: 0.65 },
  cake: { light: 0.35, wobble: 1.2, tilt: 0.24, lean: 1.3, settle: 0.1, slide: 13 },
  /** How much gets through to things resting on something soft. */
  soft: 0.35,
} as const;

export type OddEvent = 'wake' | 'sleep' | 'popped' | 'burst' | 'cat' | 'paw' | 'nap' | 'scared' | 'rattle' | 'grab' | 'missed' | 'slide';

/** Where scrap waits, as shares of the way. */
const SCRAP_AT = [0.2, 0.4, 0.6, 0.78] as const;

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

/** What one odd item remembers. */
interface State {
  /** How stirred, hot or wobbly it is, 0 to 1. */
  level: number;
  /** Seconds left of, or spent in, whatever it's doing. */
  clock: number;
  doing: string;
  spot: Spot | null;
  target: CargoItem | null;
  held: Spot | null;
  from: Spot | null;
  /** Velocity a step ago, and the shaking worked out from it, in g beyond standing still. */
  vx: number;
  vy: number;
  shake: number;
  /** Seconds the last warning has been up. */
  warned: number;
}

const idle = (): State => ({ level: 0, clock: 0, doing: '', spot: null, target: null, held: null, from: null, vx: 0, vy: 0, shake: 0, warned: 0 });
const clamp = (v: number, a = 0, b = 1): number => Math.min(Math.max(v, a), b);

/**
 * Cargo that reacts. Everything here is worked out from where things are and how the trip
 * is going, never from chance, and every reaction builds up in plain sight before it happens.
 */
export class Oddities {
  onEvent: ((e: OddEvent, item: CargoItem, other: CargoItem | null) => void) | null = null;
  /** Takes condition off an item, and tells whoever keeps count. */
  harm: (item: CargoItem, percent: number) => void = () => undefined;
  /** Metal lying beside the road. Grabbed pieces join the cargo. */
  readonly scrap: CargoItem[] = [];
  /** Things worth mentioning on the payslip, oldest first. */
  readonly story: string[] = [];
  private readonly states = new Map<CargoItem, State>();
  private readonly flying = new Map<CargoItem, State>();
  private airborne = 0;
  private time = 0;

  constructor(
    physics: PhysicsWorld,
    private readonly tuning: Tuning,
    private readonly route: Route,
    private readonly truck: Craft,
    private readonly cargo: CargoItem[],
  ) {
    for (const item of cargo) if (item.aboard) this.states.set(item, idle());
    if (!cargo.some((c) => c.aboard && c.kind === 'magnet') || route.sea || route.air || !route.delivery) return;
    for (const share of SCRAP_AT) {
      let x = route.finishX * share;
      // Solid, level-ish ground only.
      while (route.spans.some((s) => x > s.from - 4 && x < s.to + 4) || route.zones.some((z) => z.kind === 'tunnel' && x > z.from - 3 && x < z.to + 3)) x += 5;
      const item = new CargoItem(physics, tuning, 'scrap', { x, y: route.heightAt(x) + 0.24, angle: route.angleAt(x, 1) });
      item.aside = true;
      item.spill();
      this.scrap.push(item);
    }
  }

  private tell(e: OddEvent, item: CargoItem, other: CargoItem | null, story?: string): void {
    if (story && this.story.at(-1) !== story) this.story.push(story);
    this.onEvent?.(e, item, other);
  }

  private get aboard(): CargoItem[] {
    return this.cargo.filter((c) => c.aboard && !c.lost);
  }

  private spotOf(item: CargoItem): Spot {
    return { ...item.localTo(this.truck), angle: item.body.getAngle() - this.truck.deck.body.getAngle() };
  }

  /** Half its width as it lies now. */
  private half(item: CargoItem): number {
    const a = item.body.getAngle() - this.truck.deck.body.getAngle();
    const [w, h] = item.def.size;
    return (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
  }

  private bottom(item: CargoItem): number {
    const a = item.body.getAngle() - this.truck.deck.body.getAngle();
    const [w, h] = item.def.size;
    return item.localTo(this.truck).y - (Math.abs(Math.cos(a)) * h + Math.abs(Math.sin(a)) * w) / 2;
  }

  /** Metres of air between two items. */
  private apart(a: CargoItem, b: CargoItem): number {
    const p = a.localTo(this.truck);
    const q = b.localTo(this.truck);
    const dy = Math.max(this.bottom(a) - b.topOn(this.truck), this.bottom(b) - a.topOn(this.truck), 0);
    return Math.hypot(Math.max(Math.abs(p.x - q.x) - this.half(a) - this.half(b), 0), dy);
  }

  /** Whatever it rests on, or leans against. */
  private touching(item: CargoItem): CargoItem[] {
    const out: CargoItem[] = [];
    for (let e = item.body.getContactList(); e; e = e.next) {
      const other = e.other?.getUserData();
      if (e.contact.isTouching() && other instanceof CargoItem && !out.includes(other)) out.push(other);
    }
    return out;
  }

  private static soft(item: CargoItem): boolean {
    return item.kind === 'sofa' || item.look === 'popped';
  }

  private below(item: CargoItem): CargoItem | null {
    const { y } = item.localTo(this.truck);
    return this.touching(item).find((o) => o.localTo(this.truck).y < y - 0.1) ?? null;
  }

  /** Call once before each physics step. When it's `over`, everyone calms down. */
  step(over: boolean): void {
    this.time += STEP_DT;
    const { aboard } = this;
    for (const item of aboard) item.shield = this.touching(item).some((o) => o.look === 'popped') ? ODD.soft : 1;
    this.float(aboard);
    for (const item of aboard) {
      const s = this.states.get(item);
      if (!s) continue;
      this.feel(item, s);
      if (over) item.mood = null;
      if (item.kind === 'magnet') this.magnet(item, aboard);
      if (over) continue;
      if (item.kind === 'bear') this.bear(item, s, aboard);
      if (item.kind === 'popcorn') this.popcorn(item, s);
      if (item.kind === 'cat') this.cat(item, s, aboard);
      if (item.kind === 'cake') this.cake(item, s);
    }
    for (const c of this.cargo) if (c.lost) c.mood = null;
    if (this.scrap.length) this.passing(aboard, over);
  }

  /** What a glass of water on the item would make of the ride. */
  private feel(item: CargoItem, s: State): void {
    const v = item.body.getLinearVelocity();
    const g = this.tuning.world.gravity;
    const ax = (v.x - s.vx) / STEP_DT / g;
    const ay = (v.y - s.vy) / STEP_DT / g + 1;
    s.vx = v.x;
    s.vy = v.y;
    if (this.time < 0.5 || s.doing === 'hop') return;
    s.shake += (Math.max(Math.hypot(ax, ay) - 1, 0) - s.shake) * 0.12;
  }

  /** Builds towards 1, but never gets there before the warning has had time to be read. */
  private build(s: State, change: number, warnAt: number): boolean {
    s.level = clamp(s.level + change * STEP_DT, 0, s.warned < ODD.notice ? 0.97 : 1);
    s.warned = s.level > warnAt ? s.warned + STEP_DT : 0;
    return s.level >= 1;
  }

  private rough(s: State, light: number): number {
    return Math.min(Math.max(s.shake * (this.route.sea ? ODD.afloat : 1) - light, 0), ODD.bump);
  }

  // Sleeping bear: a living strap, if you can stand the hugging.
  private bear(item: CargoItem, s: State, aboard: readonly CargoItem[]): void {
    const t = ODD.bear;
    if (s.doing !== 'awake') {
      const under = this.below(item);
      const comfy = under && Oddities.soft(under) ? 0.5 : 1;
      const awake = this.build(s, this.rough(s, t.light) * t.stir * comfy - t.settle, 0.65);
      item.look = '';
      item.mood = s.level < 0.3 ? null : { text: s.level > 0.65 ? 'About to wake' : 'Stirring', level: s.level, warn: s.level > 0.65 };
      if (!awake) return;
      s.doing = 'awake';
      s.clock = t.awake;
      s.spot = this.spotOf(item);
      s.target = aboard.filter((o) => o !== item && o.kind !== 'cat' && this.apart(item, o) < t.reach).sort((a, b) => this.apart(item, a) - this.apart(item, b))[0] ?? null;
      s.held = s.target && this.spotOf(s.target);
      item.look = 'awake';
      const name = s.target?.def.name.toLowerCase();
      this.tell('wake', item, s.target, name ? `The bear woke up and hugged the ${name}.` : 'The bear woke up and found nobody to hug.');
    }
    s.clock -= STEP_DT;
    const { target } = s;
    if (s.spot) item.pullTo(this.truck, s.spot, t.hug, 0.3);
    if (target && !target.lost && s.held) {
      target.pullTo(this.truck, s.held, t.hug, 0.3);
      this.harm(target, t.squeeze * clamp(target.def.fragility / 7, 0.2, 2) * STEP_DT);
    }
    item.mood = { text: target && !target.lost ? 'Hugging' : 'Wants a hug', level: s.clock / t.awake, warn: false };
    if (s.clock > 0) return;
    s.doing = '';
    s.level = 0.1;
    s.warned = 0;
    s.target = s.spot = s.held = null;
    item.look = '';
    this.tell('sleep', item, null);
  }

  /** Where the engine is, along the deck. */
  private get warmEnd(): number {
    return this.truck.spec.bed.to;
  }

  private popcorn(item: CargoItem, s: State): void {
    const t = ODD.popcorn;
    if (s.doing === 'done') return;
    if (s.doing === 'swelling') {
      const before = s.clock;
      s.clock = Math.min(s.clock + STEP_DT / t.swell, 1);
      // Growing in small bites gives its neighbours time to move over.
      if (Math.floor(before * 30) !== Math.floor(s.clock * 30)) item.become({ ...popping(s.clock), mass: item.def.mass });
      if (s.clock < 1) return;
      item.become({ ...popping(1), mass: item.def.mass });
      s.doing = 'done';
      item.mood = null;
      return;
    }
    const near = clamp(1 - Math.max(this.warmEnd - item.localTo(this.truck).x - this.half(item), 0) / t.reach);
    const air = t.air[this.route.delivery?.biome ?? 'valley'];
    const heat = near * (0.25 + this.truck.throttle) * t.engine + air;
    const ready = this.build(s, heat > 0.001 ? heat : Math.min(air, 0) - t.cool, t.soon);
    item.mood = s.level < t.warm ? null : { text: s.level > t.soon ? 'About to pop' : 'Getting hot', level: s.level, warn: s.level > t.soon };
    if (!ready) return;
    s.doing = 'swelling';
    s.clock = 0;
    item.strap = null;
    item.look = 'popped';
    item.mood = null;
    this.tell('popped', item, null, 'The popcorn popped. It is worth more, and there is more of it.');
  }

  /** Kilograms of truck and cargo that the balloons aren't holding up. */
  get heft(): number {
    return emptyMass(this.tuning, this.truck.spec) + this.aboard.reduce((n, c) => n + c.felt, 0);
  }

  private float(aboard: readonly CargoItem[]): void {
    const bunches = aboard.filter((c) => c.lift > 0);
    if (!bunches.length) return;
    const deck = this.truck.deck.body;
    const p = deck.getPosition();
    const ground = this.route.sea || this.route.air ? p.y : this.route.heightAt(p.x);
    const [from, to] = ODD.balloons.fades;
    // Helium has less to say the higher it gets, so nothing drifts off for good.
    const share = clamp(1 - (p.y - ground - from) / (to - from)) * clamp(this.time / 1.2);
    for (const c of bunches) {
      const s = this.states.get(c);
      if (!c.isOn(this.truck) || !s) continue;
      // They pull from above, which also keeps the truck the right way up.
      // Tied on where they were put.
      s.spot ??= this.spotOf(c);
      c.pullTo(this.truck, s.spot, ODD.balloons.knot, 0.2);
      deck.applyForce({ x: 0, y: c.lift * this.tuning.world.gravity * share }, deck.getWorldPoint({ x: c.localTo(this.truck).x * 0.8, y: ODD.balloons.height }), true);
    }
    const { heft } = this;
    const light = heft < FLOATS;
    this.airborne = light && !this.truck.groundedCount && !this.route.air && !this.route.sea ? this.airborne + STEP_DT : 0;
    // The bunch furthest from the middle goes first, which also levels the truck.
    const mid = (this.truck.spec.bed.from + this.truck.spec.bed.to) / 2;
    const weakest = bunches.reduce((a, b) => (Math.abs(b.localTo(this.truck).x - mid) > Math.abs(a.localTo(this.truck).x - mid) ? b : a));
    for (const c of bunches) {
      if (c.kind !== 'balloons') continue;
      c.mood = this.airborne > 0.4 && c === weakest ? { text: 'About to burst', level: this.airborne / ODD.balloons.strain, warn: true }
        : light ? { text: 'Barely touching the road', level: 1, warn: false } : null;
    }
    if (this.airborne < ODD.balloons.strain) return;
    this.airborne = 0;
    this.harm(weakest, weakest.condition);
    if (weakest.kind === 'balloons') weakest.mood = null;
    this.tell('burst', weakest, null, 'Too many balloons. One bunch burst so you could come down.');
  }

  // Cat: always heading for the fish, one hop at a time.
  private cat(item: CargoItem, s: State, aboard: readonly CargoItem[]): void {
    const t = ODD.cat;
    if (s.doing === 'hop') return this.hop(item, s);
    if (!s.spot && item.touching(LAYER.cargo | LAYER.vehicle)) s.spot = this.spotOf(item);
    if (s.spot) {
      // Claws. Lets go only if whatever it's sitting on has left.
      item.pullTo(this.truck, { ...s.spot, angle: 0 }, 22, 0.3);
      if (!item.touching(LAYER.cargo | LAYER.vehicle)) s.level += STEP_DT;
      else s.level = 0;
      if (s.level > 0.35) s.spot = null;
    }
    const fish = aboard.filter((c) => c.kind === 'fishbowl' && c.condition > 0).sort((a, b) => this.apart(item, a) - this.apart(item, b))[0];
    const bed = this.below(item);
    if (bed && Oddities.soft(bed)) {
      if (s.doing !== 'nap') this.tell('nap', item, bed, `The cat fell asleep on the ${bed.def.name.toLowerCase()}.`);
      s.doing = 'nap';
      item.look = 'nap';
      item.mood = { text: 'Asleep', level: 1, warn: false };
      return;
    }
    if (s.shake * (this.route.sea ? ODD.afloat : 1) > t.scare && s.doing !== 'crouch' && fish) {
      s.doing = 'crouch';
      s.clock = t.crouch;
      this.tell('scared', item, null);
    }
    item.look = s.doing === 'crouch' ? 'nap' : '';
    if (s.doing === 'crouch') {
      s.clock -= STEP_DT;
      item.mood = { text: 'Hiding', level: s.clock / t.crouch, warn: false };
      if (s.clock > 0) return;
      s.doing = '';
      s.clock = 0;
    }
    if (!fish || !s.spot) {
      item.mood = null;
      s.clock = 0;
      return;
    }
    s.target = fish;
    const here = item.localTo(this.truck);
    const there = fish.localTo(this.truck);
    const dir = Math.sign(there.x - here.x) || 1;
    s.clock += STEP_DT;
    if (this.apart(item, fish) < 0.24) {
      const wait = clamp(s.clock / t.paw);
      if (s.doing !== 'paw') {
        s.doing = 'paw';
        s.clock = 0;
        this.tell('paw', item, fish, 'The cat reached the fishbowl.');
      }
      item.look = 'paw';
      item.mood = { text: 'Fishing', level: wait, warn: true };
      // It wants to play with the fish, not eat it.
      if (s.clock > t.paw && fish.condition > t.spare) this.harm(fish, t.bat * STEP_DT);
      return;
    }
    const gap = Math.abs(there.x - here.x) - this.half(item) - this.half(fish) - 0.1;
    const x = here.x + dir * clamp(gap, 0.05, t.stride);
    const feet = this.bottom(item);
    let floor = 0;
    for (const o of aboard) {
      if (o === item || o === fish) continue;
      if (Math.abs(o.localTo(this.truck).x - x) < this.half(o) + this.half(item) * 0.7) floor = Math.max(floor, o.topOn(this.truck));
    }
    const { bed: deck } = this.truck.spec;
    const out = x < deck.from + 0.2 || x > deck.to + 0.3;
    if (floor - feet > t.climb || out) {
      item.mood = { text: 'Can\'t get past', level: 0, warn: false };
      s.clock = 0;
      s.doing = '';
      return;
    }
    const wait = s.doing === 'stalk' ? t.rest : t.stare;
    item.mood = { text: s.doing === 'stalk' ? 'After the fish' : 'Spotted the fish', level: clamp(s.clock / wait), warn: true };
    if (s.clock < wait) return;
    if (s.doing !== 'stalk') this.tell('cat', item, fish);
    s.doing = 'hop';
    s.clock = 0;
    s.from = this.spotOf(item);
    s.spot = { x, y: floor + item.def.size[1] / 2 + 0.03, angle: 0 };
    item.collide(false);
  }

  /** Follows an arc drawn on the truck, so bumps on the way don't matter. */
  private hop(item: CargoItem, s: State): void {
    if (!s.from || !s.spot) return;
    s.clock += STEP_DT / ODD.cat.hop;
    const k = clamp(s.clock);
    const deck = this.truck.deck.body;
    const high = Math.max(s.spot.y - s.from.y, 0) + 0.3;
    const at = deck.getWorldPoint({ x: s.from.x + (s.spot.x - s.from.x) * k, y: s.from.y + (s.spot.y - s.from.y) * k + Math.sin(k * Math.PI) * high * 0.6 });
    const p = item.body.getPosition();
    item.body.setLinearVelocity({ x: (at.x - p.x) / STEP_DT, y: (at.y - p.y) / STEP_DT });
    item.body.setAngularVelocity((deck.getAngle() - item.body.getAngle()) * 12);
    if (k < 1) return;
    item.collide(true);
    item.body.setLinearVelocity(deck.getLinearVelocityFromWorldPoint(at));
    s.doing = 'stalk';
    s.clock = s.level = s.shake = 0;
    ({ x: s.vx, y: s.vy } = item.body.getLinearVelocity());
  }

  // Magnet: pulls metal together, and itself onto the deck.
  private magnet(item: CargoItem, aboard: readonly CargoItem[]): void {
    const t = ODD.magnet;
    const { deck } = this.truck;
    const down = deck.body.getWorldVector({ x: 0, y: -1 });
    const mass = item.def.mass * t.clamp;
    if (item.isOn(this.truck)) {
      item.body.applyForce({ x: down.x * mass, y: down.y * mass }, item.body.getWorldCenter(), true);
      deck.body.applyForce({ x: -down.x * mass, y: -down.y * mass }, item.body.getWorldCenter(), true);
    }
    let held = 0;
    const at = item.body.getWorldCenter();
    for (const o of aboard) {
      if (o === item || !o.def.metal || this.flying.has(o)) continue;
      const gap = this.apart(item, o);
      if (gap > t.reach) continue;
      if (gap < 0.12) held++;
      const c = o.body.getWorldCenter();
      const dx = at.x - c.x;
      const dy = at.y - c.y;
      const far = Math.hypot(dx, dy) || 1;
      // Big things only feel so much of it.
      const f = (Math.min(o.def.mass, 420) * t.pull * (1 - gap / t.reach) ** 1.5) / far;
      const g = o.body.getWorldPoint({ x: 0, y: 0 });
      o.body.applyForce({ x: dx * f, y: dy * f }, g, true);
      item.body.applyForce({ x: -dx * f, y: -dy * f }, at, true);
      // Clamped things don't roll.
      if (gap < 0.12) o.body.setAngularVelocity(o.body.getAngularVelocity() + (item.body.getAngularVelocity() - o.body.getAngularVelocity()) * 0.12);
    }
    item.mood = held && !this.scrap.some((c) => c.mood) ? { text: `Holding ${held}`, level: 1, warn: false } : null;
  }

  /** Scrap beside the road rattles as the magnet comes near, then leaps for it if there's time. */
  private passing(aboard: readonly CargoItem[], over: boolean): void {
    const t = ODD.magnet;
    const magnet = aboard.find((c) => c.kind === 'magnet');
    const speed = Math.abs(this.truck.forwardSpeed);
    for (const [item, s] of this.flying) {
      const top = magnet && !magnet.lost ? this.truck.deck.body.getWorldPoint({ x: magnet.localTo(this.truck).x + s.level, y: magnet.topOn(this.truck) + 0.35 }) : null;
      s.clock += STEP_DT / t.flight;
      const p = item.body.getPosition();
      const left = Math.max((1 - s.clock) * t.flight, STEP_DT);
      if (top) item.body.setLinearVelocity({ x: (top.x - p.x) / left, y: (top.y - p.y) / left + (1 - s.clock) * 3 });
      if (s.clock < 1) continue;
      this.flying.delete(item);
      item.collide(true);
      item.body.setLinearVelocity(this.truck.deck.body.getLinearVelocity());
      const at = item.localTo(this.truck);
      item.restY = at.y;
    }
    if (!magnet || over) {
      for (const c of this.scrap) c.mood = null;
      return;
    }
    const x = magnet.body.getPosition().x;
    for (const item of this.scrap) {
      if (!item.aside) continue;
      const ahead = item.body.getPosition().x - x;
      item.mood = null;
      if (ahead > t.hears || ahead < -t.grabs) continue;
      if (item.look === 'missed') continue;
      if (item.look !== 'rattle') {
        item.look = 'rattle';
        this.tell('rattle', item, null);
      }
      const fast = speed > t.tooFast;
      item.mood = { text: fast ? 'Too fast to grab' : 'Scrap rattling', level: clamp(1 - ahead / t.hears), warn: !fast };
      // It shivers where it lies.
      if (item.body.getLinearVelocity().length() < 0.4) item.body.setAngularVelocity(Math.sin(this.time * 60) * 1.4);
      if (Math.abs(ahead) > t.grabs) continue;
      if (fast) {
        if (ahead < 1 - t.grabs) {
          item.look = 'missed';
          item.mood = null;
          this.tell('missed', item, null);
        }
        continue;
      }
      item.aside = false;
      item.look = '';
      item.mood = null;
      item.aboard = item.bonus = true;
      this.cargo.push(item);
      this.flying.set(item, { ...idle(), level: ((this.cargo.length % 3) - 1) * 0.3 });
      item.collide(false);
      const n = this.cargo.filter((c) => c.bonus).length;
      const line = this.story.findIndex((l) => l.startsWith('The magnet'));
      if (line >= 0) this.story.splice(line, 1);
      this.tell('grab', item, magnet, `The magnet picked up ${n === 1 ? 'some scrap' : `${n} pieces of scrap`} on the way.`);
    }
  }

  private cake(item: CargoItem, s: State): void {
    const t = ODD.cake;
    const soft = this.touching(item).some(Oddities.soft) ? 0.45 : 1;
    const tilt = Math.abs(item.body.getAngle());
    const slides = this.build(s, (this.rough(s, t.light) * t.wobble + Math.max(tilt - t.tilt, 0) * t.lean) * soft - t.settle, 0.4);
    item.mood = s.level < 0.4 ? null : { text: s.level > 0.75 ? 'About to slide' : 'Wobbling', level: s.level, warn: s.level > 0.75 };
    if (!slides) return;
    s.level = 0.45;
    s.warned = 0;
    this.harm(item, t.slide);
    this.tell('slide', item, null, 'The cake lost a little of its composure.');
  }

  /** How much a cake sways or a bear stirs, for drawing. */
  unrest(item: CargoItem): number {
    return this.states.get(item)?.level ?? 0;
  }
}

/** Weight of the vehicle with nothing on it, in kg. */
export const emptyMass = (t: Tuning, spec: VehicleSpec): number => t.chassis.mass + (spec.trailer?.mass ?? 0) + t.wheels.mass * spec.axles.length;
/** Below this many kilograms, truck and all, the balloons have the last word. */
export const FLOATS = 330;

export const isOdd = (k: CargoKind): boolean => ['bear', 'popcorn', 'balloons', 'cat', 'fishbowl', 'magnet', 'cake', 'mystery'].includes(k);
