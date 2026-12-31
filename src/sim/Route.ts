const SAMPLE = 0.25;
const RAD = Math.PI / 180;
const smooth = (t: number): number => t * t * (3 - 2 * t);

export interface RouteFeature {
  readonly name: string;
  readonly x: number;
}

/**
 * Builds ground from slopes rather than heights: each piece eases from the current
 * slope to a new one, so the road never has a kink unless we ask for one.
 */
export class RouteBuilder {
  readonly heights: number[] = [0];
  readonly features: RouteFeature[] = [];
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

  mark(name: string): this {
    this.features.push({ name, x: this.x });
    return this;
  }

  private push(dy: number): void {
    this.heights.push((this.heights[this.heights.length - 1] ?? 0) + dy);
  }
}

export interface DeliveryInfo {
  readonly yard: { readonly from: number; readonly to: number };
  readonly bay: { readonly from: number; readonly to: number };
  /** Seconds. Arriving sooner earns a time bonus. */
  readonly par: number;
  /** Total pay needed for one, two and three stars. */
  readonly stars: readonly [number, number, number];
}

export class Route {
  readonly spacing = SAMPLE;
  readonly startX: number;
  readonly endX: number;
  readonly spawnX = 0;
  readonly heights: readonly number[];
  readonly features: readonly RouteFeature[];

  constructor(
    readonly id: string,
    readonly name: string,
    builder: RouteBuilder,
    readonly finishX: number,
    /** Delivery routes start in a loading yard and end in a bay where the truck must stop. */
    readonly delivery: DeliveryInfo | null = null,
  ) {
    this.startX = builder.startX;
    this.endX = builder.x;
    this.heights = builder.heights;
    this.features = builder.features;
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
    return this.heights.map((y, i) => ({ x: this.startX + i * SAMPLE, y }));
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

/** The first real delivery: gentle enough to finish first time, lumpy enough to punish a bad load. */
export function createMillLane(): Route {
  const b = new RouteBuilder(-44).to(0, 74);
  b.mark('Rollers').to(4, 11).to(-5, 15).to(6, 15).to(-5, 14).to(0, 10);
  b.mark('Mill Hill').to(14, 20).hold(24).to(0, 15).to(0, 8).to(-12, 18).hold(20).to(0, 18).to(0, 12);
  b.mark('Washboard').washboard(36, 3.7, 0.15).to(0, 14);
  b.mark('Hopper').to(13, 13).to(-9, 9).to(0, 14).to(0, 14);
  b.mark('The ford').to(-13, 11).to(13, 16).to(0, 11).to(5, 12).to(-5, 13).to(0, 10).to(0, 18);
  const bay = { from: b.x, to: b.x + 17 };
  b.to(0, 52);
  return new Route('mill-lane', 'Mill Lane', b, bay.from + 5, {
    yard: { from: -17, to: -3.6 },
    bay,
    par: 48,
    stars: [250, 600, 1000],
  });
}
