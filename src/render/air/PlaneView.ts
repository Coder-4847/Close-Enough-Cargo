import * as THREE from 'three';
import { NO_UPGRADES, type Upgrades } from '../../company/upgrades';
import type { VehicleSpec, WingSpec } from '../../config/vehicles';
import { Plane } from '../../sim/Plane';
import type { Craft } from '../../sim/Truck';
import { Baker, rbox, slabOf, tube } from '../Baker';
import { PALETTE } from '../palette';
import { chrome, glass, lamp, paint, plain } from '../shading';
import { canvasTexture, lettering } from '../textures';
import { buildDriver, type Headlight, type VehicleView } from '../TruckView';

/** x, bottom, top, half width. */
type Station = readonly [number, number, number, number];
interface Body {
  readonly stations: readonly Station[];
  /** Hold wall to wall, from the middle. */
  readonly half: number;
  /** Where the near side of the cockpit gives way to window. */
  readonly sill: number;
  readonly seat: readonly [number, number];
  /** Where the far wing folds, and where the near one is cut short. */
  readonly fold: number;
  readonly stub: number;
  /** Engines on the wing, from the middle. The first is on both sides. */
  readonly engines: readonly number[];
  readonly blade: number;
  readonly main: string;
}
const BODIES: Record<'prop' | 'heavy', Body> = {
  prop: {
    stations: [[-9.05, 1.8, 2.35, 0.1], [-8, 1.72, 2.46, 0.28], [-6.2, 1.55, 2.52, 0.62], [-4.4, 1.45, 2.56, 1.02], [-4.399, -0.42, 2.56, 1.1], [-3.8, -0.56, 2.56, 1.15], [2.4, -0.56, 2.56, 1.15], [3.1, -0.56, 2.5, 1.1], [3.45, -0.55, 2.2, 1.07], [3.95, -0.5, 1.42, 1], [4.5, -0.34, 1.28, 0.86], [4.8, -0.24, 1.22, 0.8]],
    half: 1.15, sill: 1.3, seat: [2.95, 0.88], fold: 1.15, stub: 1.75, engines: [], blade: 1.42, main: PALETTE.teal,
  },
  heavy: {
    stations: [[-17.55, 2.85, 3.6, 0.15], [-16, 2.72, 3.72, 0.5], [-13, 2.6, 3.78, 1], [-9.5, 2.5, 3.82, 1.4], [-9.499, -0.66, 3.82, 1.46], [-8.7, -0.86, 3.82, 1.5], [4.5, -0.86, 3.82, 1.5], [6.2, -0.86, 3.7, 1.46], [7.3, -0.86, 3.35, 1.38], [8.1, -0.7, 2.3, 1.24], [8.7, -0.42, 1.75, 1.05], [9.3, -0.02, 1.35, 0.72], [9.62, 0.35, 1.02, 0.3]],
    half: 1.5, sill: 1.95, seat: [6.55, 1.55], fold: 4.1, stub: 3.4, engines: [2.72, 7.2], blade: 1.2, main: '#c9a24c',
  },
};
const POWER = 3.2;
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** A cargo plane with its near side cut away, so you can watch the load slide. */
export class PlaneView implements VehicleView {
  readonly group = new THREE.Group();
  readonly headlight: Headlight;
  readonly exhaust: { x: number; y: number; z: number };
  private readonly body = new THREE.Group();
  private readonly shell = new THREE.Group();
  private readonly hatch = new THREE.Group();
  private readonly door = new THREE.Group();
  private readonly farWing = new THREE.Group();
  private readonly elevator = new THREE.Group();
  private readonly brakes = new THREE.Group();
  private readonly needle: THREE.Mesh;
  private readonly driver: THREE.Group;
  private readonly wheels: THREE.Group[] = [];
  private readonly legs: THREE.Mesh[] = [];
  private readonly props: { readonly hub: THREE.Group; readonly blur: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = [];
  private readonly rime: THREE.MeshStandardMaterial;
  private readonly wing: WingSpec;
  private readonly big: boolean;
  private readonly is: Body;
  private readonly main: THREE.MeshPhysicalMaterial;
  private readonly cream = paint(PALETTE.cream, { roughness: 0.4, clearcoat: 0.5, wear: 0.22, dirt: 0.1, dirtTop: -9, scale: 1.1 });
  private readonly red = paint(PALETTE.paint, { roughness: 0.4, clearcoat: 0.6, wear: 0.25, dirt: 0.1, dirtTop: -9, scale: 1.2 });
  private readonly liner = lamp('#b9b596', '#c9a877', 0.1, 0.16);
  private readonly rib = plain('#8f9078', 0.75);
  private readonly dark = plain('#26282a', 0.8);
  private readonly boards = plain('#9a7650', 0.9);
  private readonly rubber = plain(PALETTE.rubber, 0.95);
  private readonly metal = chrome('#c9ccca', 0.3);
  private readonly pane = glass();
  private readonly bulb = lamp('#fff2d2', '#ffc878', 6, 0.7);
  private fitted = '';
  private open = 1;
  private folded = 1;
  private nod = 0;
  private spin = 0;

  constructor(private readonly spec: VehicleSpec) {
    if (!spec.wing) throw new Error('No wings');
    this.wing = spec.wing;
    this.big = spec.id === 'heavy';
    this.is = BODIES[this.big ? 'heavy' : 'prop'];
    this.main = paint(this.is.main, { roughness: 0.36, clearcoat: 0.75, wear: 0.28, dirt: 0.3, dirtTop: -0.2, scale: 0.9 });
    this.main.side = this.cream.side = this.red.side = this.liner.side = THREE.DoubleSide;
    this.rime = new THREE.MeshStandardMaterial({ color: '#eef6ff', roughness: 0.35, transparent: true, opacity: 0, depthWrite: false });
    this.headlight = { x: spec.nose - 0.2, y: this.big ? 0.4 : 0, z: 0.45 };
    this.exhaust = this.big ? { x: this.wing.screw[0] - 1.6, y: this.wing.screw[1] - 0.2, z: this.is.engines[0]! } : { x: 3.9, y: -0.4, z: 0.75 };
    this.driver = buildDriver(this.dark);
    this.driver.scale.setScalar(1.05);
    this.driver.position.set(this.is.seat[0], this.is.seat[1], 0.3);
    const pointer = new THREE.Shape([[0, -0.02], [0.13, 0.24], [-0.13, 0.24]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.needle = new THREE.Mesh(slabOf(pointer, 0.06, 0.012), this.red);
    this.needle.scale.setScalar(this.big ? 1.6 : 1);
    this.body.add(this.shell, this.driver, this.needle);
    this.group.add(this.body);
    this.equip(NO_UPGRADES, 'Close Enough Cargo');
  }

  /** Bottom, top and half width at a point along the body. */
  private at(x: number): readonly [number, number, number] {
    const s = this.is.stations;
    for (let i = 1; i < s.length; i++) {
      const [ax, ...a] = s[i - 1]!;
      const [bx, ...b] = s[i]!;
      if (x > bx && i < s.length - 1) continue;
      const t = Math.min(Math.max((x - ax) / (bx - ax), 0), 1);
      return [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * t) as [number, number, number];
    }
    return [0, 1, 1];
  }

  /** A point on the skin. `u` runs from the keel (0) up to the spine (1). */
  private skinAt(x: number, u: number, side: number, inset = 0): THREE.Vector3 {
    const [bottom, top, w] = this.at(x);
    const a = -Math.PI / 2 + u * Math.PI;
    const p = 2 / POWER;
    const mid = (bottom + top) / 2;
    const tall = Math.max((top - bottom) / 2 - inset, 0.02);
    return new THREE.Vector3(x, mid + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** p * tall, side * Math.abs(Math.cos(a)) ** p * Math.max(w - inset, 0.01));
  }

  /** Lofts one side between two points along the body, from share `low` to share `high` of the way up. */
  private loft(from: number, to: number, side: number, low: number, high: number | ((x: number) => number), inset = 0, rows = 12): THREE.BufferGeometry {
    const inner = this.is.stations.map((s) => s[0]).filter((x) => x > from + 0.02 && x < to - 0.02);
    const xs = [...new Set([from, to, ...inner, ...Array.from({ length: Math.ceil((to - from) / 0.55) }, (_, i) => from + i * 0.55)])].sort((a, b) => a - b);
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    xs.forEach((x, i) => {
      const top = typeof high === 'number' ? high : high(x);
      for (let k = 0; k <= rows; k++) {
        const p = this.skinAt(x, low + ((top - low) * k) / rows, side, inset);
        position.push(p.x, p.y, p.z);
        uv.push(x, k / rows);
        if (!i || !k) continue;
        const a = (i - 1) * (rows + 1) + k - 1;
        const b = a + rows + 1;
        if (side > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  /** How far up the skin a height is. */
  private shareAt(x: number, y: number): number {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2;
      if (this.skinAt(x, m, 1).y < y) lo = m;
      else hi = m;
    }
    return lo;
  }

  equip(u: Readonly<Upgrades>, name: string): void {
    const key = JSON.stringify([u, name]);
    if (key === this.fitted) return;
    this.fitted = key;
    for (const g of [this.shell, this.hatch, this.door, this.farWing, this.elevator, this.brakes]) {
      g.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      g.clear();
    }
    this.props.length = 0;
    for (const w of [...this.wheels, ...this.legs]) this.group.remove(w);
    this.wheels.length = this.legs.length = 0;
    const b = new Baker();
    this.fuselage(b);
    this.cockpit(b, u);
    this.tail(b, u, name);
    this.wings(b, u);
    this.gauge();
    this.shell.add(b.build(), this.hatch, this.door, this.farWing, this.elevator, this.brakes);
    if (!this.big) this.propeller(this.shell, this.wing.screw[0], this.wing.screw[1], 0, u);
    this.gear(u);
    this.sign(name);
  }

  private fuselage(b: Baker): void {
    const { bed } = this.spec;
    const { half } = this.is;
    const rear = this.spec.rear;
    const { roof } = this.wing;
    const cut = 0.84;
    const floor = this.shareAt(0, 0);
    // Far side whole, near side only below the floor. Roof left open for the hatch.
    b.add(this.loft(bed.from, bed.to, -1, 0, cut, 0, 16), this.main);
    b.add(this.loft(bed.from + 0.02, bed.to, -1, floor, cut, 0.05, 14), this.liner);
    b.add(this.loft(bed.from, bed.to, 1, 0, floor), this.main);
    for (const s of [-1, 1]) b.add(this.loft(rear - 0.05, bed.from, s, 0, 1), this.main);
    // Floor of worn boards, a kick rail and roller tracks
    const long = bed.to - bed.from;
    const mid = (bed.from + bed.to) / 2;
    b.add(rbox(long, 0.09, half * 1.96, 0.01), this.boards, [mid, -0.045, 0]);
    b.add(rbox(long, 0.1, 0.07, 0.02), this.red, [mid, -0.05, half * 0.985]);
    for (const z of [-half * 0.55, half * 0.55]) b.add(rbox(long - 0.1, 0.012, 0.12, 0.004), this.metal, [mid, 0.004, z]);
    // Hoops and stringers inside the far wall
    const hoop = (x: number, r: number, m: THREE.Material): void => {
      const line = Array.from({ length: 13 }, (_, i) => this.skinAt(x, floor + ((cut - floor) * i) / 12, -1, 0.085));
      b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 26, r, 6), m);
    };
    for (let x = bed.from + 0.35; x < bed.to - 0.1; x += this.big ? 1.15 : 0.85) hoop(x, 0.04, this.rib);
    hoop(bed.from + 0.02, 0.075, this.red);
    for (const y of [0.55, 1.15, 1.75, 2.6]) {
      if (y > roof - 0.2) continue;
      const p = this.skinAt(mid, this.shareAt(mid, y), -1, 0.08);
      b.add(rbox(long - 0.1, 0.045, 0.05, 0.012), this.rib, [mid, p.y, p.z]);
    }
    for (let x = bed.from + 1.1; x < bed.to; x += this.big ? 3.4 : 2.6) {
      const p = this.skinAt(x, this.shareAt(x, roof - 0.28), -1, 0.12);
      b.add(rbox(0.34, 0.09, 0.1, 0.03), this.bulb, [x, p.y, p.z]);
    }
    // Portholes: from in here, just bright circles.
    const day = lamp('#cfe4ea', '#ffd9a0', 0.4, 0.55);
    for (let x = bed.from + (this.big ? 1.5 : 1); x < bed.to - 0.5; x += this.big ? 2.3 : 1.7) {
      const p = this.skinAt(x, this.shareAt(x, 1.42), -1, 0.07);
      b.add(tube(0.2, 0.03, 'z', 24), day, [x, p.y, p.z]);
      b.add(new THREE.TorusGeometry(0.215, 0.035, 8, 26), this.metal, [x, p.y, p.z + 0.02]);
    }
    // Front bulkhead with its little door
    const wall = this.section(bed.to, floor, cut, 0.06);
    b.add(wall, this.liner, [bed.to - 0.03, 0, 0]);
    b.add(rbox(0.06, Math.min(roof - 0.3, 1.9), 0.72, 0.02), this.red, [bed.to - 0.07, Math.min(roof - 0.3, 1.9) / 2, -half * 0.42]);

    // Hatch: hinged along the far edge, up for loading.
    const hinge = this.skinAt(mid, cut, -1);
    const lid = new Baker();
    const far = this.loft(bed.from, bed.to, -1, cut, 1, 0, 5);
    const near = this.loft(bed.from, bed.to, 1, this.shareAt(mid, roof + 0.02), 1, 0, 7);
    for (const g of [far, near]) lid.add(g, this.main, [0, -hinge.y, -hinge.z]);
    for (let x = bed.from + 0.35; x < bed.to - 0.1; x += this.big ? 1.15 : 0.85) {
      const line = [...Array.from({ length: 4 }, (_, i) => this.skinAt(x, cut + ((1 - cut) * i) / 3, -1, 0.06)), ...Array.from({ length: 5 }, (_, i) => this.skinAt(x, 1 - ((1 - 0.8) * (i + 1)) / 5, 1, 0.06))];
      lid.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 20, 0.035, 6), this.rib, [0, -hinge.y, -hinge.z]);
    }
    const lip = this.skinAt(mid, this.shareAt(mid, roof + 0.02), 1);
    lid.add(rbox(long, 0.08, 0.08, 0.02), this.red, [mid, lip.y - hinge.y, lip.z - hinge.z]);
    this.hatch.add(lid.build());
    this.hatch.position.set(0, hinge.y, hinge.z);

    // Rear ramp
    const ramp = new THREE.Shape(this.wing.door.map(([x, y]) => new THREE.Vector2(x, y)));
    const d = new Baker();
    d.add(slabOf(ramp, half * 1.9, 0.06, 4), this.main);
    d.add(rbox(0.1, 1.2, half * 1.92, 0.03), this.red, [bed.from - 0.09, this.big ? 0.9 : 0.55, 0]);
    this.door.add(d.build());
  }

  /** A flat wall across the body. */
  private section(x: number, low: number, high: number, inset: number): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const p = this.skinAt(x, low + ((high - low) * i) / n, -1, inset);
      if (i) shape.lineTo(-p.z, p.y);
      else shape.moveTo(-p.z, p.y);
    }
    // The near half stops short, or it would hide the crew.
    for (let i = n; i >= 0; i--) {
      const p = this.skinAt(x, low + ((high - low) * i) / n, 1, inset);
      shape.lineTo(-p.z, p.y);
    }
    return slabOf(shape, 0.05, 0).rotateY(Math.PI / 2);
  }

  private cockpit(b: Baker, u: Readonly<Upgrades>): void {
    const { bed, nose } = this.spec;
    const { sill } = this.is;
    const end = this.is.stations.at(-1)![0];
    const from = bed.to;
    // Where the windscreen begins and ends
    const top = this.big ? 7.3 : 3.1;
    const foot = this.big ? 8.1 : 3.95;
    const face = this.at(foot)[1];
    const limit = (x: number): number => (x < foot ? this.shareAt(x, Math.min(sill, face)) : 1);
    for (const s of [-1, 1]) {
      b.add(this.loft(from, foot, s, 0, limit), this.main);
      b.add(this.loft(foot, end, s, 0, 1), this.main);
      b.add(this.loft(from, top, s, this.shareAt(from, this.at(from)[1] - 0.32), 1, 0, 5), this.main);
    }
    b.add(this.loft(from + 0.05, foot, -1, this.shareAt(from, 0.1), limit, 0.06), this.liner);
    // Glass: the screen, the far window and the frames
    const roofY = this.at(top)[1];
    const w = this.at(top)[2];
    const lean = Math.atan2(roofY - face, foot - top);
    b.add(rbox(Math.hypot(roofY - face, foot - top) - 0.05, 0.05, w * 1.75, 0.015), this.pane, [(top + foot) / 2, (roofY + face) / 2 - 0.02, 0], [0, 0, -lean]);
    for (const z of [-w * 0.92, 0, w * 0.92]) b.add(rbox(Math.hypot(roofY - face, foot - top) + 0.08, 0.09, 0.08, 0.02), this.cream, [(top + foot) / 2, (roofY + face) / 2, z], [0, 0, -lean]);
    const low = Math.min(sill, face);
    const winTop = this.at(from)[1] - 0.34;
    for (const x of [from + 0.05, (from + top) / 2 + 0.1, top]) b.add(rbox(0.08, winTop - low + 0.1, 0.07, 0.02), this.cream, [x, (winTop + low) / 2, w * 0.97]);
    b.add(rbox(top - from, 0.07, 0.1, 0.02), this.cream, [(from + top) / 2, low + 0.02, w * 0.99]);
    b.add(rbox(top - from, winTop - low, 0.03, 0.01), this.pane, [(from + top) / 2, (winTop + low) / 2, -w * 0.94]);
    // Seat, column and panel
    const [sx, sy] = this.is.seat;
    b.add(rbox(0.12, 0.8, 0.5, 0.04), this.dark, [sx - 0.36, sy + 0.05, 0.3], [0, 0, 0.12]);
    b.add(rbox(0.5, 0.12, 0.5, 0.04), this.dark, [sx - 0.1, sy - 0.42, 0.3]);
    b.add(rbox(0.16, 0.44, w * 1.5, 0.03), this.dark, [foot - 0.38, face - 0.16, 0]);
    b.add(tube(0.025, 0.5, 'y', 8), this.dark, [sx + 0.36, sy - 0.18, 0.3], [0, 0, 0.35]);
    // Cheat line in cream along the nose, with a painted grin
    b.add(this.loft(from, end - 0.05, 1, this.shareAt(from, 0.24), this.shareAt(from, 0.46), -0.012, 3), this.cream);
    if (u.capacity >= 4) b.add(this.loft(foot + 0.05, end - 0.1, 1, 0.12, 0.6, -0.025, 6), this.metal);
    if (this.big) {
      b.add(new THREE.SphereGeometry(0.31, 24, 16), this.dark, [nose - 0.12, 0.68, 0], [0, 0, 0], [0.7, 1, 1]);
      for (const z of [-0.5, 0.5]) b.add(tube(0.13, 0.1, 'x', 20), this.bulb, [nose - 0.72, 0.1, z]);
      return;
    }
    // Radial engine: cowl ring, cylinders and exhaust
    const [px, py] = this.wing.screw;
    const ring = new THREE.LatheGeometry([[0.62, -0.72], [0.8, -0.55], [0.86, -0.2], [0.82, 0.04], [0.72, 0.1], [0.62, 0.04], [0.66, -0.3]].map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateZ(-Math.PI / 2);
    b.add(ring, this.red, [px - 0.16, py, 0]);
    b.add(tube(0.6, 0.3, 'x', 28), this.dark, [px - 0.42, py, 0]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      b.add(rbox(0.16, 0.3, 0.17, 0.03), this.metal, [px - 0.2, py + Math.cos(a) * 0.44, Math.sin(a) * 0.44], [a, 0, 0]);
    }
    for (let i = 0; i < 2 + Math.min(u.engine, 3); i++) b.add(tube(0.055, 0.5, 'x', 12), this.metal, [4.25 - i * 0.16, -0.32 + i * 0.13, 0.93 + i * 0.02], [0, 0, 0.25]);
    if (u.engine >= 4) b.add(rbox(0.6, 0.22, 0.4, 0.07), this.red, [4.5, 1.34, 0]);
  }

  private tail(b: Baker, u: Readonly<Upgrades>, name: string): void {
    const { x, y, fin } = this.wing.tail;
    const k = this.big ? 1.75 : 1;
    const base = this.at(x + 1.2)[1] - 0.1;
    const s = new THREE.Shape();
    s.moveTo(x + 3 * k, base).quadraticCurveTo(x + 1.6 * k, base + 0.3, x + 1.05 * k, fin - 0.4 * k).quadraticCurveTo(x + 0.75 * k, fin, x + 0.35 * k, fin);
    s.quadraticCurveTo(x - 0.35 * k, fin, x - 0.35 * k, fin - 0.5 * k).lineTo(x - 0.1, base).closePath();
    b.add(slabOf(s, 0.16 * k, 0.05), this.red);
    b.add(rbox(0.035, fin - base - 0.6, 0.17 * k, 0.01), this.dark, [x + 0.42 * k, (fin + base) / 2, 0]);
    // Tailplane, with the part that moves behind it
    const wide = this.big ? 5 : 2.9;
    const ty = y + 0.42;
    b.add(rbox(1 * k, 0.13, wide, 0.05), this.main, [x + 0.95 * k, ty, -wide / 2 + 0.6]);
    b.add(rbox(1 * k, 0.13, 1.3, 0.05), this.main, [x + 0.95 * k, ty, 0.65]);
    b.add(rbox(1 * k, 0.15, 0.05, 0.02), this.red, [x + 0.95 * k, ty, 1.31]);
    const flap = new Baker();
    const long = (0.62 + u.grip * 0.035) * k;
    flap.add(rbox(long, 0.1, wide, 0.04), this.red, [-long / 2, 0, -wide / 2 + 0.6]);
    flap.add(rbox(long, 0.1, 1.3, 0.04), this.red, [-long / 2, 0, 0.65]);
    this.elevator.add(flap.build());
    this.elevator.position.set(x + 0.44 * k, ty, 0);
    // Initials, as every serious airline has
    const letters = name.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').join('').slice(0, 3);
    const size = 1.05 * k;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.62), new THREE.MeshStandardMaterial({ map: lettering(letters, size, size * 0.62, '#fff', PALETTE.cream, { clear: true, wear: 0.2 }), transparent: true, roughness: 0.6 }));
    face.position.set(x + 0.62 * k, fin - 1 * k, 0.09 * k + 0.01);
    this.shell.add(face);
    b.add(new THREE.SphereGeometry(0.09, 14, 10), lamp('#e8482a', '#ff5030', 7, 1.4), [x + 0.35 * k, fin + 0.06, 0]);
  }

  /** Airfoil from leading edge to trailing edge, thick enough to notice. */
  private foil(chord: number, grow = 0): THREE.Shape {
    const t = chord * 0.12 + grow;
    const s = new THREE.Shape();
    const lead = chord * 0.36 + grow;
    const trail = -chord * 0.64 - grow;
    s.moveTo(trail, 0).quadraticCurveTo(-chord * 0.1, t * 1.25, lead * 0.75, t * 0.86).quadraticCurveTo(lead * 1.06, t * 0.5, lead, 0).quadraticCurveTo(lead * 0.9, -t * 0.42, lead * 0.5, -t * 0.42).closePath();
    return s;
  }

  /** Wing panel from z = 0 outward (away from the camera), narrowing to the tip. */
  private panel(chord: number, length: number, taper: number, grow = 0): THREE.BufferGeometry {
    const g = slabOf(this.foil(chord, grow), length, 0.03, 14);
    g.translate(0, 0, -length / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = 1 - (1 - taper) * Math.min(Math.max(-p.getZ(i) / length, 0), 1);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k + -p.getZ(i) * 0.045, p.getZ(i));
    }
    g.computeVertexNormals();
    return g;
  }

  private wings(b: Baker, u: Readonly<Upgrades>): void {
    const { at, chord, span, screw } = this.wing;
    const { half, fold, stub, engines } = this.is;
    const [wx, wy] = at;
    const y = wy - 0.08;
    // Near side: cut short like a model in a museum, with the ribs showing.
    b.add(this.panel(chord, stub - half * 0.7, 1), this.main, [wx, y, stub]);
    b.add(slabOf(this.foil(chord, 0.05), 0.06, 0.015), this.red, [wx, y, stub + 0.02]);
    b.add(slabOf(this.foil(chord * 0.86), 0.02, 0), this.cream, [wx, y + 0.02, stub + 0.055]);
    for (let i = -2; i < 2; i++) b.add(tube(chord * 0.035, 0.03, 'z', 18), this.dark, [wx + i * chord * 0.15, y + chord * 0.035, stub + 0.06]);
    if (fold > half) b.add(this.panel(chord, fold - half * 0.7, 1), this.main, [wx, y, -half * 0.7]);
    // Far side, hinged
    const f = new Baker();
    const length = span - fold;
    f.add(this.panel(chord, length, 0.62), this.main);
    f.add(this.panel(chord * 0.63, 0.7, 0.8, 0.02), this.red, [0, length * 0.045 - 0.02, -length + 0.68]);
    if (u.brakes >= 2) f.add(tube(0.05, length * 0.9, 'z', 10), this.metal, [chord * 0.33, 0.22, -length * 0.48], [0, 0, 0]);
    this.farWing.add(f.build());
    this.farWing.position.set(wx, y, -fold);
    // Air brakes
    const lid = new Baker();
    lid.add(rbox(chord * 0.24, 0.05, Math.max(stub - half - 0.35, 0.5), 0.015), this.red, [-chord * 0.12, 0, 0]);
    this.brakes.add(lid.build());
    this.brakes.position.set(wx - chord * 0.12, y + chord * 0.115, (half + stub) / 2);
    // Frost along the leading edges
    for (const [parent, z, l, taper] of [[this.shell, stub, stub - half * 0.7, 1], [this.farWing, 0, length, 0.62]] as const) {
      const ice = new THREE.Mesh(this.panel(chord, l, taper, 0.06), this.rime);
      ice.position.set(parent === this.shell ? wx + 0.05 : 0.05, parent === this.shell ? y : 0, z);
      parent.add(ice);
    }
    // and along the spine, the nose and the fin
    const { bed } = this.spec;
    for (const g of [this.loft(this.spec.rear, bed.from, 1, 0.62, 1, -0.025, 6), this.loft(bed.to, this.is.stations.at(-1)![0], 1, 0.7, 1, -0.025, 6)]) this.shell.add(new THREE.Mesh(g, this.rime));
    const crest = new THREE.Mesh(this.loft(bed.from, bed.to, 1, this.shareAt((bed.from + bed.to) / 2, this.wing.roof + 0.1), 1, -0.03, 5), this.rime);
    crest.position.set(0, -this.hatch.position.y, -this.hatch.position.z);
    this.hatch.add(crest);
    engines.forEach((z, i) => {
      for (const side of i ? [-1] : [-1, 1]) {
        const nacelle = new THREE.LatheGeometry([[0.02, -3], [0.32, -2.2], [0.52, -1.1], [0.6, -0.4], [0.56, -0.12], [0.46, -0.06], [0.42, -0.2]].map(([r, yy]) => new THREE.Vector2(r, yy)), 32).rotateZ(-Math.PI / 2);
        const to = i ? f : b;
        const root = i ? this.farWing : this.shell;
        const zz = i ? -(z - fold) : side * z;
        const nx = i ? screw[0] - wx : screw[0];
        const ny = i ? screw[1] - y + 0.25 : screw[1];
        if (i) {
          const only = new Baker();
          only.add(nacelle, this.cream, [nx, ny, zz]);
          only.add(tube(0.4, 0.1, 'x', 24), this.dark, [nx - 0.2, ny, zz]);
          root.add(only.build());
        } else {
          to.add(nacelle, this.cream, [nx, ny, zz]);
          to.add(new THREE.TorusGeometry(0.52, 0.05, 10, 30), this.red, [nx - 0.1, ny, zz], [0, Math.PI / 2, 0]);
          to.add(tube(0.4, 0.1, 'x', 24), this.dark, [nx - 0.2, ny, zz]);
          to.add(tube(0.07, 0.6, 'x', 12), this.metal, [nx - 1.6, ny - 0.42, zz + 0.2], [0, 0, 0.2]);
        }
        this.propeller(root, nx + 0.06, ny, zz, u);
      }
    });
  }

  private propeller(parent: THREE.Object3D, x: number, y: number, z: number, u: Readonly<Upgrades>): void {
    const hub = new THREE.Group();
    const b = new Baker();
    const r = this.is.blade;
    const n = u.engine >= 5 ? 4 : u.engine >= 2 ? 3 : 2;
    b.add(new THREE.ConeGeometry(0.17, 0.4, 24).rotateZ(-Math.PI / 2), this.red, [0.16, 0, 0]);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      b.add(rbox(0.05, r - 0.1, 0.2, 0.02), this.dark, [0.03, Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52], [a, 0.45, 0]);
      b.add(rbox(0.055, 0.17, 0.205, 0.02), this.cream, [0.03, Math.cos(a) * (r - 0.08), Math.sin(a) * (r - 0.08)], [a, 0.45, 0]);
    }
    hub.add(b.build());
    hub.position.set(x, y, z);
    const blur = new THREE.Mesh(
      new THREE.CircleGeometry(r, 40).rotateY(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#cfc7b4', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    blur.position.set(x + 0.04, y, z);
    // Edge on it would vanish, so it leans a touch.
    blur.rotation.y = 0.12;
    parent.add(hub, blur);
    this.props.push({ hub, blur });
  }

  private gear(u: Readonly<Upgrades>): void {
    const { axles, wheelRadius: r } = this.spec;
    const fat = 1 + Math.max(u.suspension - 1, 0) * 0.12;
    const leg = new THREE.CylinderGeometry(this.big ? 0.12 : 0.085, this.big ? 0.12 : 0.085, 1, 14);
    axles.forEach((a) => {
      const g = new THREE.Group();
      const b = new Baker();
      const main = a.role === 'rear';
      const wide = (this.big ? 0.42 : 0.26) * fat;
      for (const z of main ? [-this.is.half * 0.88, this.is.half * 0.88] : [-0.24, 0.24]) {
        b.add(tube(r - 0.06, wide * 0.6, 'z', 36), this.rubber, [0, 0, z]);
        b.add(new THREE.TorusGeometry(r - wide * 0.42, wide * 0.42, 14, 40), this.rubber, [0, 0, z]);
        b.add(tube(r * 0.5, wide * 0.8, 'z', 28), this.cream, [0, 0, z]);
        b.add(tube(r * 0.17, wide * 0.94, 'z', 18), this.metal, [0, 0, z]);
        for (let i = 0; i < 5; i++) b.add(tube(0.035, wide * 0.86, 'z', 8), this.dark, [Math.cos(i * 1.257) * r * 0.33, Math.sin(i * 1.257) * r * 0.33, z]);
      }
      b.add(tube(0.07, main ? this.is.half * 1.7 : 0.5, 'z', 12), this.dark);
      g.add(b.build());
      this.wheels.push(g);
      const strut = new THREE.Mesh(leg, this.metal);
      strut.castShadow = true;
      this.legs.push(strut);
      this.group.add(g, strut);
    });
  }

  /** Balance gauge on the sill: the needle is where the weight is, the teal is where the wing can hold it. */
  private gauge(): void {
    const w = this.gaugeLength;
    const h = this.big ? 0.42 : 0.27;
    const map = canvasTexture(1024, Math.round((1024 * h) / w), (c) => {
      const H = c.canvas.height;
      c.fillStyle = PALETTE.cream;
      c.fillRect(0, 0, 1024, H);
      c.fillStyle = PALETTE.paint;
      c.fillRect(0, 0, 126, H);
      c.fillRect(898, 0, 126, H);
      c.fillStyle = PALETTE.mustard;
      c.fillRect(126, 0, 184, H);
      c.fillRect(714, 0, 184, H);
      c.fillStyle = PALETTE.teal;
      c.fillRect(310, 0, 404, H);
      c.fillStyle = PALETTE.ink;
      for (let i = 0; i <= 20; i++) c.fillRect(i * 51.2 - (i % 5 ? 2 : 4), H, i % 5 ? 4 : 8, -H * (i % 5 ? 0.24 : 0.46));
      c.fillStyle = PALETTE.cream;
      c.beginPath();
      c.moveTo(512, H * 0.08);
      c.lineTo(530, H * 0.46);
      c.lineTo(494, H * 0.46);
      c.fill();
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25 }));
    m.position.set(this.wing.at[0], -h / 2 - 0.06, this.is.stub + 0.14);
    this.shell.add(m);
    this.needle.position.set(this.wing.at[0], -0.12, this.is.stub + 0.2);
  }

  private get gaugeLength(): number {
    return this.big ? 6 : 3.6;
  }

  private sign(name: string): void {
    const { bed } = this.spec;
    const w = (bed.to - bed.from) * 0.62;
    const h = this.big ? 0.44 : 0.27;
    const mid = (bed.from + bed.to) / 2;
    const p = this.skinAt(mid, this.shareAt(mid, this.wing.roof + 0.02 + h / 2), 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: lettering(name.toUpperCase(), w, h, '#fff', PALETTE.cream, { clear: true, wear: 0.2 }), transparent: true, roughness: 0.6 }));
    m.position.set(mid, p.y - this.hatch.position.y, p.z - this.hatch.position.z + 0.13);
    m.rotation.x = -0.5;
    this.hatch.add(m);
  }

  update(truck: Craft, alpha: number, dt: number, _lamps: number): void {
    const p = truck.chassis.pose(alpha);
    this.body.position.set(p.x, p.y, 0);
    this.body.rotation.z = p.angle;
    this.nod += (-truck.chassis.body.getAngularVelocity() * 0.3 - p.angle * 0.4 - this.nod) * (1 - Math.exp(-6 * dt));
    this.driver.rotation.z = Math.min(Math.max(this.nod, -0.35), 0.35);
    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);
    truck.axles.forEach((axle, i) => {
      const w = axle.tracked.pose(alpha);
      const g = this.wheels[i];
      const leg = this.legs[i];
      if (!g || !leg) return;
      g.position.set(w.x, w.y, 0);
      g.rotation.z = w.angle;
      const top = new THREE.Vector3(p.x + axle.spec.x * cos + 0.4 * sin, p.y + axle.spec.x * sin - 0.4 * cos, 0);
      const low = g.position;
      leg.position.copy(top).add(low).multiplyScalar(0.5);
      leg.scale.y = Math.max(top.distanceTo(low), 0.01);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.sub(low).normalize());
    });
    if (!(truck instanceof Plane)) return;
    const { bed } = this.spec;
    const ease = (from: number, to: number, seconds: number): number => from + Math.min(Math.max(to - from, -dt / seconds), dt / seconds);
    this.open = ease(this.open, truck.closed ? 0 : 1, 0.5);
    this.hatch.rotation.x = -smooth(this.open) * 1.75;
    // Tucked away beside buildings, out as soon as there's room.
    this.folded = dt > 0.5 ? (truck.tucked ? 1 : 0) : ease(this.folded, truck.tucked ? 1 : 0, 1.1);
    this.farWing.rotation.x = smooth(this.folded) * 1.5;
    this.elevator.rotation.z += (-truck.stick * 0.45 - this.elevator.rotation.z) * (1 - Math.exp(-14 * dt));
    this.brakes.rotation.z = -truck.spoilers * 0.85;
    this.door.visible = !truck.doorOpen;
    this.rime.opacity = Math.min(truck.ice * 1.25, 0.94);
    const scale = this.gaugeLength / 2 / truck.balance;
    this.needle.position.x = this.wing.at[0] - Math.min(Math.max(truck.tailHeavy * scale, -this.gaugeLength / 2), this.gaugeLength / 2);
    this.needle.visible = bed.to > bed.from;
    this.spin += (truck.throttle * 42 + (truck.airspeed > 6 ? 5 : 0) + (truck.closed && !truck.engineOut ? 7 : 0)) * dt;
    const fast = Math.min(truck.throttle * 2.2 + (truck.closed && !truck.engineOut ? 0.35 : 0), 1);
    this.props.forEach(({ hub, blur }, i) => {
      hub.rotation.x = this.spin * (i % 2 ? -1 : 1) + i;
      blur.material.opacity = fast * 0.3;
    });
  }

  get coats(): readonly [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial] {
    return [this.main, this.cream];
  }

  mount(thing: THREE.Object3D): void {
    this.body.add(thing);
  }
}
