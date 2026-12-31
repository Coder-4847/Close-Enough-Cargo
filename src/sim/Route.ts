import type { VehicleId } from '../config/vehicles';
import type { AirInfo, ColdCloud, Draft, Gusts, Jet, Stretch, TrafficSpec } from './Air';
import type { DriftSpec, SeaInfo, Squall, Tide, WaveTrain, Whirl } from './Sea';

const SAMPLE = 0.25;
const RAD = Math.PI / 180;
const smooth = (t: number): number => t * t * (3 - 2 * t);

export interface RouteFeature {
  readonly name: string;
  readonly x: number;
}

export type BiomeId = 'valley' | 'desert' | 'frost' | 'coral' | 'storm' | 'cloud' | 'peaks';
/** What the ground can look like. */
export type LandBiome = 'valley' | 'desert' | 'frost';
export type ZoneKind = 'ice' | 'mud' | 'gravel' | 'tunnel' | 'seabed';
export interface Zone {
  readonly kind: ZoneKind;
  readonly from: number;
  readonly to: number;
  /** Tunnels only: metres between road and roof. */
  readonly clearance: number;
}
/** Ground friction, before the tyre's own grip. */
const ZONE_FRICTION: Record<ZoneKind, number | null> = { ice: 0.035, mud: 0.22, gravel: 0.4, tunnel: null, seabed: 0.03 };

export interface Cliff {
  readonly from: number;
  readonly to: number;
  readonly height: number;
}

/** A hole in the ground, bridged by slabs or not at all. */
export interface Span {
  readonly from: number;
  readonly to: number;
  readonly depth: number;
  /** Length of the loose slabs lying across it, or 0 for thin air. */
  readonly slab: number;
}

export interface RockSpec {
  readonly x: number;
  readonly radius: number;
  /** Metres above the road it waits at. 0 is already lying there. */
  readonly drop: number;
  readonly weight: number;
  /** How far ahead of the truck it lets go. */
  readonly warn: number;
}

/**
 * Builds ground from slopes rather than heights: each piece eases from the current
 * slope to a new one, so the road never has a kink unless we ask for one.
 */
export class RouteBuilder {
  readonly heights: number[] = [0];
  readonly features: RouteFeature[] = [];
  readonly zones: Zone[] = [];
  readonly spans: Span[] = [];
  readonly rocks: RockSpec[] = [];
  readonly crossings: number[] = [];
  /** Rock faces beside the road that stones come off. */
  readonly cliffs: Cliff[] = [];
  private slope = 0;

  constructor(readonly startX: number) {}

  get x(): number {
    return this.startX + (this.heights.length - 1) * SAMPLE;
  }

  /** Ease to `degrees` over `length` metres. */
  to(degrees: number, length: number): this {
    const from = this.slope;
    const target = Math.tan(degrees * RAD);
    const n = Math.round(length / SAMPLE);
    for (let i = 0; i < n; i++) {
      this.slope = from + (target - from) * smooth((i + 0.5) / n);
      this.push(this.slope * SAMPLE);
    }
    this.slope = target;
    return this;
  }

  /** Keep the current slope. */
  hold(length: number): this {
    return this.to(Math.atan(this.slope) / RAD, length);
  }

  /** Washboard on top of the current slope, faded in and out at the ends. */
  washboard(length: number, wavelength: number, amplitude: number): this {
    const n = Math.round(length / SAMPLE);
    const bump = (i: number): number => {
      const s = i * SAMPLE;
      const fade = smooth(Math.min(1, Math.min(s, length - s) / wavelength));
      return amplitude * fade * (1 - Math.cos((s / wavelength) * Math.PI * 2)) * 0.5;
    };
    for (let i = 0; i < n; i++) this.push(this.slope * SAMPLE + bump(i + 1) - bump(i));
    return this;
  }

  /** A sharp ledge: the ground falls `drop` metres and carries on at `degrees`. */
  ledge(drop: number, degrees: number): this {
    this.push(-drop);
    this.slope = Math.tan(degrees * RAD);
    return this;
  }

  /** Whatever `lay` builds gets this surface, or this roof. */
  zone(kind: ZoneKind, lay: (b: this) => unknown, clearance = 0): this {
    const from = this.x;
    lay(this);
    this.zones.push({ kind, from, to: this.x, clearance });
    return this;
  }

  /** A gap in the road, `length` metres across, with an optional floor of loose slabs. */
  gap(length: number, depth: number, slab = 0): this {
    const from = this.x;
    if (slab) this.hold(length);
    else {
      // The far side is a little lower, and falls away to meet the wheels.
      const n = Math.round(length / SAMPLE);
      for (let i = 0; i < n; i++) this.push(-0.5 / n);
      this.slope = Math.tan(-4 * RAD);
    }
    this.spans.push({ from, to: this.x, depth, slab });
    return this;
  }

  /** Rocks along whatever `lay` builds. */
  rubble(count: number, size: readonly [number, number], lay: (b: this) => unknown, drop = 0, weight = 3): this {
    const from = this.x;
    lay(this);
    if (drop > 0) this.cliffs.push({ from, to: this.x, height: drop * 0.78 });
    for (let i = 0; i < count; i++) {
      const r = (k: number): number => Math.abs(Math.sin((i + 1) * k + from) * 4375.5) % 1;
      this.rocks.push({ x: from + ((i + 0.2 + r(3.1) * 0.6) / count) * (this.x - from), radius: size[0] + r(7.7) * (size[1] - size[0]), drop: drop * (0.8 + r(5.3) * 0.4), weight, warn: 16 + r(1.9) * 6 });
    }
    return this;
  }

  /** Level ground with a railway over it. */
  crossing(): this {
    this.to(0, 10).hold(5);
    this.crossings.push(this.x);
    return this.hold(9);
  }

  mark(name: string): this {
    this.features.push({ name, x: this.x });
    return this;
  }

  protected push(dy: number): void {
    this.heights.push((this.heights[this.heights.length - 1] ?? 0) + dy);
  }
}

/** Lays the sea bed, and says what the water above it is up to. Depths are below the middle water level. */
export class SeaBuilder extends RouteBuilder {
  readonly rough: number[] = [0];
  readonly whirls: Whirl[] = [];
  readonly drift: DriftSpec[] = [];
  readonly squalls: Squall[] = [];
  private roughNow = 0;
  private quayTo = 0;

  /** `quayTo` is where the quay drops into the water. */
  constructor(startX: number, quayTo: number, readonly level: number, readonly calm: number) {
    super(startX);
    this.to(0, quayTo - startX);
    this.quayTo = quayTo;
    this.roughNow = calm;
  }

  protected override push(dy: number): void {
    super.push(dy);
    this.rough?.push(this.roughNow);
  }

  private get y(): number {
    return this.heights[this.heights.length - 1] ?? 0;
  }

  /** Ease the bottom to `depth` and the waves to `rough` over `length` metres. */
  sail(length: number, rough = this.roughNow, depth?: number): this {
    const n = Math.round(length / SAMPLE);
    const y0 = this.y;
    const y1 = depth === undefined ? y0 : this.level - depth;
    const r0 = this.roughNow;
    for (let i = 1; i <= n; i++) {
      const t = smooth(i / n);
      this.roughNow = r0 + (rough - r0) * t;
      this.push(y0 + (y1 - y0) * t - this.y);
    }
    return this;
  }

  /** Straight down from the quay. */
  drop(depth: number): this {
    this.push(this.level - depth - this.y);
    return this;
  }

  /** A rounded hump whose top is `top` metres under, `flat` metres long, with sides `side` metres long. */
  hump(top: number, flat: number, side: number): this {
    const depth = this.level - this.y;
    return this.sail(side, this.roughNow, top).sail(flat).sail(side, this.roughNow, depth);
  }

  whirl(w: Omit<Whirl, 'x'>, length: number): this {
    this.whirls.push({ ...w, x: this.x + length / 2 });
    return this.sail(length);
  }

  /** Things floating about on whatever `lay` builds. */
  flotsam(kinds: readonly DriftSpec['kind'][], lay: (b: this) => unknown): this {
    const from = this.x;
    lay(this);
    const step = (this.x - from) / kinds.length;
    kinds.forEach((kind, i) => this.drift.push({ kind, x: from + (i + 0.35 + 0.3 * Math.abs(Math.sin(i * 5.1 + from))) * step }));
    return this;
  }

  squall(lay: (b: this) => unknown): this {
    const from = this.x;
    lay(this);
    this.squalls.push({ from, to: this.x });
    return this;
  }

  /** The far quay, and solid ground behind it. */
  land(length: number): this {
    this.zones.push({ kind: 'seabed', from: this.quayTo + 0.3, to: this.x, clearance: 0 });
    this.push(-this.y);
    return this.sail(length);
  }

  info(trains: readonly WaveTrain[], tide: Tide | null, wind: number, landAt: number): SeaInfo {
    return { level: this.level, trains, rough: this.rough, startX: this.startX, spacing: SAMPLE, tide, whirls: this.whirls, drift: this.drift, squalls: this.squalls, wind, quay: [this.quayTo, landAt] };
  }
}

/** Lays the country below a flight, and says what the air above it is up to. */
export class AirBuilder extends RouteBuilder {
  readonly fields: Stretch[] = [];
  readonly gusts: Gusts[] = [];
  readonly drafts: Draft[] = [];
  readonly jets: Jet[] = [];
  readonly cold: ColdCloud[] = [];
  readonly traffic: TrafficSpec[] = [];

  private over(lay: (b: this) => unknown): Stretch {
    const from = this.x;
    lay(this);
    return { from, to: this.x };
  }

  /** Mown grass, long enough to put it down in a hurry. */
  field(length = 130): this {
    this.fields.push(this.over((b) => b.to(0, length)));
    return this;
  }

  gusty(strength: number, lay: (b: this) => unknown, storm = false): this {
    this.gusts.push({ ...this.over(lay), strength, storm });
    return this;
  }

  /** Rising air here, or sinking if `speed` is below zero. */
  draft(speed: number, half: number): this {
    this.drafts.push({ x: this.x, half, speed });
    return this;
  }

  jet(above: number, speed: number, lay: (b: this) => unknown): this {
    this.jets.push({ ...this.over(lay), above, speed });
    return this;
  }

  freeze(bottom: number, top: number, lay: (b: this) => unknown): this {
    this.cold.push({ ...this.over(lay), bottom, top });
    return this;
  }

  /** Something coming the other way, to be met about here. */
  meet(kind: TrafficSpec['kind'], offset = 0): this {
    this.traffic.push({ kind, x: this.x, offset });
    return this;
  }

  info(runway: Stretch, strip: Stretch, ceiling: number): AirInfo {
    const { fields, gusts, drafts, jets, cold, traffic } = this;
    return { runway, strip, fields, gusts, drafts, jets, cold, traffic, ceiling };
  }
}

export interface DeliveryInfo {
  /** Right-hand end of the yard's concrete. */
  readonly pad: number;
  /** Speed a sensible driver keeps to, in m/s. */
  readonly cruise: number;
  readonly vehicle: VehicleId;
  readonly biome: BiomeId;
  /** The one thing this road is about. */
  readonly idea: string;
  readonly yard: { readonly from: number; readonly to: number };
  readonly bay: { readonly from: number; readonly to: number };
  /** Seconds. Arriving sooner earns a time bonus. */
  readonly par: number;
  readonly surface: { readonly name: string; /** 1 is dry tarmac. */ readonly friction: number };
  /** Total pay needed for one, two and three stars. */
  readonly stars: readonly [number, number, number];
}

export class Route {
  readonly spacing = SAMPLE;
  readonly startX: number;
  readonly endX: number;
  readonly spawnX = 0;
  /** The line of the road, across any gaps. */
  readonly heights: readonly number[];
  /** The ground itself, gaps and all. */
  readonly ground: readonly number[];
  readonly zones: readonly Zone[];
  readonly spans: readonly Span[];
  readonly rocks: readonly RockSpec[];
  readonly crossings: readonly number[];
  readonly cliffs: readonly Cliff[];
  readonly features: readonly RouteFeature[];

  constructor(
    readonly id: string,
    readonly name: string,
    builder: RouteBuilder,
    readonly finishX: number,
    /** Delivery routes start in a loading yard and end in a bay where the truck must stop. */
    readonly delivery: DeliveryInfo | null = null,
    /** Null on dry land. */
    readonly sea: SeaInfo | null = null,
    /** Set when the way there is up. */
    readonly air: AirInfo | null = null,
  ) {
    this.startX = builder.startX;
    this.endX = builder.x;
    this.heights = builder.heights;
    this.features = builder.features;
    this.zones = builder.zones;
    this.spans = builder.spans;
    this.rocks = builder.rocks;
    this.crossings = builder.crossings;
    this.cliffs = builder.cliffs;
    this.ground = this.heights.map((y, i) => {
      const x = this.startX + i * SAMPLE;
      const span = this.spans.find((s) => x > s.from + 0.1 && x < s.to - 0.1);
      if (!span) return y;
      // Steep sides, then an uneven floor.
      const edge = Math.min(x - span.from, span.to - x);
      return y - Math.min(edge * 7, span.depth + Math.sin(x * 1.3) * 0.25);
    });
  }

  /** The yard's floor. */
  get yardY(): number {
    return this.sea ? 0 : this.heightAt(this.spawnX);
  }

  heightAt(x: number): number {
    const f = Math.min(Math.max((x - this.startX) / SAMPLE, 0), this.heights.length - 1.001);
    const i = Math.floor(f);
    const a = this.heights[i] ?? 0;
    return a + ((this.heights[i + 1] ?? a) - a) * (f - i);
  }

  /** Ground angle in radians, averaged over `span` metres. */
  angleAt(x: number, span = 1): number {
    return Math.atan2(this.heightAt(x + span / 2) - this.heightAt(x - span / 2), span);
  }

  points(): { x: number; y: number }[] {
    return this.ground.map((y, i) => ({ x: this.startX + i * SAMPLE, y }));
  }

  /** The ground, gaps and all. */
  groundAt(x: number): number {
    const f = Math.min(Math.max((x - this.startX) / SAMPLE, 0), this.ground.length - 1);
    const i = Math.floor(f);
    const a = this.ground[i] ?? 0;
    return a + ((this.ground[i + 1] ?? a) - a) * (f - i);
  }

  /** What something resting on the road would sit on. */
  floorAt(x: number): number {
    const span = this.spans.find((s) => x > s.from && x < s.to);
    return span && !span.slab ? this.groundAt(x) : this.heightAt(x);
  }

  zoneAt(x: number, kind?: ZoneKind): Zone | null {
    return this.zones.find((z) => x >= z.from && x < z.to && z.kind !== 'tunnel' && (!kind || z.kind === kind)) ?? null;
  }

  /** The ground, cut wherever the surface changes. */
  surfaces(base: number): { points: { x: number; y: number }[]; friction: number; before?: { x: number; y: number }; after?: { x: number; y: number } }[] {
    const all = this.points();
    const frictionAt = (x: number): number => {
      const zone = this.zoneAt(x);
      return (zone && ZONE_FRICTION[zone.kind]) ?? base;
    };
    const out: ReturnType<Route['surfaces']> = [];
    let start = 0;
    for (let i = 1; i < all.length; i++) {
      const here = frictionAt((all[i - 1]?.x ?? 0) + SAMPLE / 2);
      const last = i === all.length - 1;
      if (!last && frictionAt((all[i]?.x ?? 0) + SAMPLE / 2) === here) continue;
      const before = all[start - 1];
      const after = all[i + 1];
      out.push({ points: all.slice(start, i + 1), friction: here, ...(before && { before }), ...(after && { after }) });
      start = i;
    }
    return out;
  }

  progress(x: number): number {
    return Math.min(Math.max((x - this.spawnX) / (this.finishX - this.spawnX), 0), 1);
  }
}

/** The Phase 1 test route: one of everything the pickup has to feel good on. */
export function createProvingGround(): Route {
  const b = new RouteBuilder(-24).to(0, 46);
  b.mark('Rollers').to(7, 11).to(-7, 16).to(9, 17).to(-9, 18).to(8, 16).to(0, 12);
  b.mark('First hill').to(17, 22).hold(18).to(0, 14).to(-15, 20).hold(14).to(0, 20);
  b.mark('Dip').to(-17, 12).to(17, 20).to(0, 12).to(0, 14);
  b.mark('Washboard').washboard(52, 3.9, 0.24).to(0, 12);
  b.mark('The climb').to(25, 26).hold(26).to(0, 9).to(-19, 13).hold(26).to(0, 24).to(0, 34);
  b.mark('The jump').to(19, 17).hold(2).ledge(2, -10).to(-17, 10).hold(40).to(0, 26).to(0, 14);
  b.mark('Big rollers').to(13, 13).to(-13, 17).to(15, 18).to(-15, 19).to(12, 17).to(0, 14).to(0, 26);
  const finishX = b.x;
  b.to(0, 70);
  return new Route('proving-ground', 'Proving Ground', b, finishX);
}

