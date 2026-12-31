import * as THREE from 'three';
import { NO_UPGRADES, type Upgrades } from '../../company/upgrades';
import type { HullSpec, VehicleSpec } from '../../config/vehicles';
import { Boat } from '../../sim/Boat';
import type { Craft } from '../../sim/Truck';
import { Baker, rbox, slabOf, tube } from '../Baker';
import { PALETTE } from '../palette';
import { chrome, lamp, paint, plain } from '../shading';
import { lettering } from '../textures';
import { STRAP_COLOUR } from '../truckKit';
import { buildDriver, doorSign, type Headlight, type VehicleView } from '../TruckView';

type Line = readonly (readonly [number, number])[];
const along = (line: Line, x: number): number => {
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1]!;
    const [x1, y1] = line[i]!;
    if (x <= x1) return y0 + ((y1 - y0) * Math.max(x - x0, 0)) / (x1 - x0);
  }
  return line.at(-1)![1];
};

/** Coaster or barge. The hull is lofted from the same lines the water pushes on. */
export class BoatView implements VehicleView {
  readonly group = new THREE.Group();
  readonly headlight: Headlight;
  exhaust = { x: 0, y: 0, z: -0.45 };
  private readonly body = new THREE.Group();
  private readonly shell = new THREE.Group();
  private readonly driver: THREE.Group;
  private readonly screws: THREE.Group[] = [];
  private readonly bilge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly hull: HullSpec;
  private readonly big: boolean;
  private readonly house: { readonly from: number; readonly to: number; readonly top: number; readonly sill: number };
  private readonly main: THREE.MeshPhysicalMaterial;
  private readonly bottom = paint('#8f2a1e', { roughness: 0.7, wear: 0.3, dirt: 0.25, dirtTop: 0, scale: 0.8 });
  private readonly cream = paint(PALETTE.cream, { roughness: 0.4, clearcoat: 0.5, wear: 0.25, dirt: 0.1, dirtTop: -9, scale: 1.2 });
  private readonly red = paint(PALETTE.paint, { roughness: 0.4, clearcoat: 0.6, wear: 0.3, dirt: 0.1, dirtTop: -9, scale: 1.2 });
  private readonly yellow = paint(PALETTE.mustard, { wear: 0.35, dirt: 0.1, dirtTop: -9, scale: 2 });
  private readonly planks = plain('#a07d54', 0.9);
  private readonly dark = plain('#26282a', 0.8);
  private readonly rope = plain('#c4a874', 1);
  private readonly rubber = plain(PALETTE.rubber, 0.95);
  private readonly chrome = chrome();
  private readonly brass = chrome('#d8b25a', 0.28);
  private fitted = '';
  private nod = 0;
  private spin = 0;

  constructor(private readonly spec: VehicleSpec) {
    if (!spec.hull) throw new Error('No hull');
    this.hull = spec.hull;
    this.big = spec.nose - spec.rear > 14;
    this.main = paint(this.big ? '#2f5d73' : PALETTE.teal, { roughness: 0.38, clearcoat: 0.7, wear: 0.34, dirt: 0.35, dirtTop: -0.1, scale: 0.9 });
    this.main.side = this.bottom.side = this.cream.side = THREE.DoubleSide;
    const box = spec.cab[1]!;
    const xs = box.map((p) => p[0]);
    const top = Math.max(...box.map((p) => p[1]));
    this.house = { from: Math.min(...xs), to: Math.max(...xs), top, sill: this.big ? top - 1 : top - 1.12 };
    this.headlight = { x: this.house.to - 0.2, y: top + 0.15, z: 0.2 };
    this.driver = buildDriver(this.dark);
    this.driver.scale.setScalar(1.05);
    this.driver.position.set((this.house.from + this.house.to) / 2 + 0.1, this.house.sill + 0.38, 0.28);
    this.bilge = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.bed.to - spec.bed.from, this.hull.beam * 1.8, 20, 6).rotateX(-Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: '#1f6470', roughness: 0.12, transparent: true, opacity: 0.8, clearcoat: 1 }),
    );
    this.bilge.position.x = (spec.bed.from + spec.bed.to) / 2;
    this.body.add(this.shell, this.driver, this.bilge);
    this.group.add(this.body);
    this.equip(NO_UPGRADES, 'Close Enough Cargo');
  }

  private get length(): number {
    return this.spec.nose - this.spec.rear;
  }

  /** Half the width at a point along the deck, and at a height above the keel. */
  private breadth(x: number, rise = 1): number {
    const u = (x - this.spec.rear) / this.length;
    const bow = Math.min(Math.max((u - (this.big ? 0.84 : 0.66)) / (this.big ? 0.16 : 0.34), 0), 1);
    const plan = (0.9 + 0.1 * Math.min(u / 0.12, 1)) * Math.sqrt(Math.max(1 - bow ** (this.big ? 2.6 : 2.1), 0.0012));
    // Round at the bilge, and flared towards the bow.
    const section = Math.min(0.62 + 0.38 * Math.min(rise / 0.42, 1) ** 0.6, 1) * (1 - bow * 0.35 * (1 - rise));
    return this.hull.beam * plan * section;
  }

  /** Both sides of the hull between two heights, as shares or as limits. */
  private skin(low: (x: number) => number, high: (x: number) => number, inset = 0, rows = 6): THREE.BufferGeometry {
    const { rear, nose } = this.spec;
    const n = 54;
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const topAt = (x: number): number => this.gate + along(this.hull.sheer, x);
    for (const s of [-1, 1]) {
      const base = position.length / 3;
      for (let i = 0; i <= n; i++) {
        // More stations where the bow curves in.
        const t = i / n;
        const x = rear + (1 - (1 - t) ** 1.25) * (nose - rear);
        const keel = along(this.hull.keel, x);
        const top = topAt(x);
        for (let k = 0; k <= rows; k++) {
          const lo = Math.max(low(x), keel);
          const hi = Math.max(high(x), lo);
          const y = lo + ((hi - lo) * k) / rows;
          const rise = Math.min(Math.max((y - keel) / Math.max(top - keel, 0.01), 0), 1);
          const w = Math.max(this.breadth(x, rise) - inset, 0.005);
          position.push(x + (t > 0.94 ? (t - 0.94) * 2.2 * rise : 0), y, s * w);
          uv.push(t, rise);
        }
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < rows; k++) {
        const a = base + i * (rows + 1) + k;
        const b = a + rows + 1;
        if (s > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    // The transom, joining both sides at the stern.
    const half = position.length / 6;
    const base = position.length / 3;
    for (const side of [0, half]) for (let k = 0; k <= rows; k++) {
      const p = (side + k) * 3;
      position.push(position[p]!, position[p + 1]!, position[p + 2]!);
      uv.push(0, k / rows);
    }
    for (let k = 0; k < rows; k++) {
      const a = base + k;
      const b = base + rows + 1 + k;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return this.finish(position, uv, index);
  }

  /** A flat floor filling the hull from side to side. */
  private floor(from: number, to: number, y: (x: number) => number, inset: number): THREE.BufferGeometry {
    const n = 26;
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= n; i++) {
      const x = from + ((to - from) * i) / n;
      const w = Math.max(this.breadth(x, 0.75) - inset, 0.01);
      position.push(x, y(x), -w, x, y(x), w);
      uv.push(i / n, 0, i / n, 1);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    return this.finish(position, uv, index);
  }

  private finish(position: number[], uv: number[], index: number[]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  private gate = 0;

  equip(u: Readonly<Upgrades>, name: string): void {
    const key = JSON.stringify([u, name]);
    if (key === this.fitted) return;
    this.fitted = key;
    this.gate = this.hull.side + u.capacity * 0.04;
    for (const old of [...this.shell.children]) {
      this.shell.remove(old);
      old.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    }
    this.screws.length = 0;
    const b = new Baker();
    this.build(b, u);
    this.superstructure(b, u);
    this.fittings(b, u);
    this.shell.add(b.build());
    this.propellers(u);
    this.signs(name);
  }

  private build(b: Baker, u: Readonly<Upgrades>): void {
    const { spec, hull, main, cream, bottom } = this;
    const boot = this.big ? -0.62 : -0.42;
    const top = (x: number): number => this.gate + along(hull.sheer, x);
    b.add(this.skin(() => -9, () => boot), bottom);
    b.add(this.skin(() => boot, () => boot + 0.1, 0, 1), cream);
    b.add(this.skin(() => boot + 0.1, top), main);
    // Inside of the bulwarks
    b.add(this.skin(() => -0.02, top, 0.09, 2), cream);
    // Capping rail and rubbing strake
    for (const s of [-1, 1]) {
      const rail = (y: (x: number) => number, out: number, r: number, m: THREE.Material): void => {
        const points = Array.from({ length: 24 }, (_, i) => {
          const x = spec.rear + 0.02 + (1 - (1 - i / 23) ** 1.4) * (this.length - 0.05);
          return new THREE.Vector3(x + (i > 21 ? 0.1 : 0), y(x), s * (this.breadth(x) + out));
        });
        b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 60, r, 8), m);
      };
      rail(top, -0.045, this.big ? 0.085 : 0.06, u.capacity >= 3 ? this.yellow : this.planks);
      rail((x) => -0.08 + along(hull.sheer, x) * 0.6, 0.03, this.big ? 0.08 : 0.055, this.rubber);
    }
    b.add(tube(this.big ? 0.085 : 0.06, this.breadth(spec.rear) * 1.94, 'z', 12), this.planks, [spec.rear + 0.04, top(spec.rear), 0]);
    // Hold planking, laid lengthways with gaps
    const w = hull.beam - 0.12;
    const count = this.big ? 13 : 10;
    const long = spec.bed.to + 0.15 - (spec.rear + 0.1);
    b.add(this.floor(spec.rear + 0.06, spec.nose - 0.4, () => -0.035, 0.07), this.dark);
    for (let i = 0; i < count; i++) {
      const pz = -w + ((i + 0.5) / count) * w * 2;
      const short = Math.abs(pz) > w * 0.88 ? 0.7 : 0;
      b.add(rbox(long - short, 0.05, (w * 2) / count - 0.022, 0.012, 1), this.planks, [spec.rear + 0.1 + long / 2 + short / 2, -0.026, pz]);
    }
    // Ribs along the bulwark
    for (let x = spec.bed.from + 0.4; x < spec.bed.to; x += this.big ? 1.25 : 0.95) for (const s of [-1, 1]) b.add(rbox(0.07, top(x) + 0.02, 0.1, 0.015), cream, [x, top(x) / 2, s * (this.breadth(x) - 0.13)]);
    // Foredeck
    const fore = spec.cab[2]!;
    const [low, high] = [fore[3]![1], fore[2]![1]];
    const from = fore[0]![0];
    const to = fore[2]![0];
    b.add(this.floor(from, spec.nose - 0.12, (x) => low + ((high - low) * (x - from)) / (to - from) - 0.01, 0.07), this.planks);
    b.add(rbox(0.08, low, this.breadth(from) * 1.86, 0.02), cream, [from + 0.02, low / 2, 0]);
  }

  private superstructure(b: Baker, u: Readonly<Upgrades>): void {
    const { cream, red, dark, chrome, big } = this;
    const { from, to, top, sill } = this.house;
    const w = big ? 2.7 : 2.05;
    const box = this.spec.cab[1]!;
    const front = (y: number): number => along([[0, to], [box[2]![1], box[2]![0]], [top, box[3]![0]]].map(([a, c]) => [a!, c!] as const), y);
    const shape = new THREE.Shape();
    shape.moveTo(from, 0).lineTo(to, 0).lineTo(front(sill * 0.5), sill * 0.5).lineTo(front(sill), sill).lineTo(from, sill).closePath();
    b.add(slabOf(shape, w, 0.05), cream);
    b.add(rbox(to - from + 0.12, 0.07, w + 0.1, 0.02), big ? this.yellow : red, [(from + front(sill)) / 2 + 0.02, sill, 0]);
    // Posts and roof leave the wheelhouse open, so the skipper can be seen having second thoughts.
    const height = top - sill;
    for (const s of [-1, 1]) {
      b.add(rbox(0.12, height, 0.1, 0.02), cream, [from + 0.07, sill + height / 2, s * (w / 2 - 0.07)]);
      const lean = Math.atan2(front(sill) - front(top), height);
      b.add(rbox(0.1, height * 1.03, 0.1, 0.02), cream, [(front(sill) + front(top)) / 2 - 0.08, sill + height / 2, s * (w / 2 - 0.07)], [0, 0, lean]);
      b.add(rbox(0.07, height, 0.07, 0.015), cream, [from + (to - from) * 0.42, sill + height / 2, -(w / 2 - 0.06)]);
    }
    b.add(rbox(0.05, height, w - 0.1, 0.01), cream, [from + 0.05, sill + height / 2, 0]);
    b.add(rbox(front(top) - from + 0.42, 0.11, w + 0.32, 0.045), big ? this.main : red, [(from + front(top)) / 2 + 0.04, top - 0.02, 0]);
    // Far side windows, console and wheel
    b.add(rbox(front(sill) - from - 0.2, height - 0.06, 0.03, 0.01), lamp('#7fa9ad', '#ffc070', 1.6), [(from + front(sill)) / 2, sill + height / 2, -(w / 2 - 0.05)]);
    b.add(rbox(0.3, 0.42, w * 0.8, 0.04), this.planks, [front(sill) - 0.3, sill + 0.18, 0]);
    b.add(new THREE.TorusGeometry(0.21, 0.022, 8, 30), this.planks, [front(sill) - 0.52, sill + 0.42, 0.28], [0, Math.PI / 2, 0]);
    for (let k = 0; k < 3; k++) b.add(tube(0.014, 0.56, 'y', 6), this.planks, [front(sill) - 0.52, sill + 0.42, 0.28], [(k * Math.PI) / 3, 0, 0]);
    const z = w / 2 + 0.012;
    if (big) {
      for (const px of [0.45, 1.05]) this.porthole(b, from + px, sill * 0.62, z);
      b.add(rbox(0.72, 1.55, 0.06, 0.03), this.main, [to - 0.52, 0.84, z]);
      this.porthole(b, to - 0.52, 1.25, z + 0.03, 0.12);
      for (const s of [-1, 1]) b.add(rbox(1.9, 0.05, 0.05, 0.01), chrome, [from + 1.2, sill + 0.32, s * (w / 2 + 0.08)]);
    }
    // Life ring
    const rx = big ? from + 1.62 : to - 0.42;
    const ry = big ? 0.5 : sill * 0.52;
    for (let k = 0; k < 8; k++) b.add(new THREE.TorusGeometry(0.2, 0.052, 10, 8, Math.PI / 4), k % 2 ? cream : red, [rx, ry, z + 0.05], [0, 0, (k * Math.PI) / 4]);
    // Mast with a light at the top
    const mx = from + 0.35;
    const mast = big ? 2.3 : 1.7;
    b.add(tube(0.05, mast, 'y', 12, 0.03), cream, [mx, top + mast / 2, 0]);
    b.add(rbox(0.05, 0.05, 1.1, 0.012), cream, [mx, top + mast * 0.66, 0]);
    b.add(new THREE.SphereGeometry(0.075, 16, 12), lamp('#fff2d2', '#fff0d0', 14, 0.4), [mx, top + mast + 0.05, 0]);
    b.add(tube(0.012, this.spec.nose - mx - 0.4, 'y', 5), dark, [(mx + this.spec.nose - 0.3) / 2, (top + mast * 0.95 + 1) / 2, 0], [0, 0, Math.PI / 2 + Math.atan2(1 - (top + mast * 0.95), this.spec.nose - 0.3 - mx)], [1, 1.02, 1]);
    // Side lights and a searchlight
    b.add(tube(0.07, 0.14, 'y', 14), lamp('#a8231a', '#ff3020', 9, 0.4), [front(top) - 0.25, top + 0.11, w / 2 + 0.02]);
    b.add(tube(0.07, 0.14, 'y', 14), lamp('#1f7a45', '#30ff80', 7, 0.4), [front(top) - 0.25, top + 0.11, -w / 2 - 0.02]);
    b.add(tube(0.13, 0.2, 'x', 22, 0.16), chrome, [front(top) - 0.05, top + 0.2, 0.2]);
    b.add(tube(0.135, 0.02, 'x', 22), lamp('#fff4d6', '#ffe6b0', 12, 0.35), [front(top) + 0.06, top + 0.2, 0.2]);
    // Funnels
    const count = u.engine >= 3 ? 2 : 1;
    const tall = (big ? 1.05 : 0.72) + (u.engine >= 1 ? 0.22 : 0) + u.engine * 0.04;
    const r = (big ? 0.24 : 0.15) + (u.engine >= 1 ? 0.03 : 0);
    const fx = (from + front(top)) / 2 - (big ? 0.1 : 0.05);
    for (let k = 0; k < count; k++) {
      const fz = count === 1 ? -0.45 : k ? 0.42 : -0.5;
      b.add(tube(r, tall, 'y', 26, r * 0.9), this.yellow, [fx, top + tall / 2, fz]);
      b.add(tube(r * 0.97, tall * 0.24, 'y', 26), red, [fx, top + tall * 0.7, fz]);
      b.add(tube(r * 0.95, 0.07, 'y', 26), dark, [fx, top + tall, fz]);
      if (u.engine >= 4) for (const h of [0.25, 0.48]) b.add(new THREE.TorusGeometry(r, 0.022, 8, 26), chrome, [fx, top + tall * h, fz], [Math.PI / 2, 0, 0]);
    }
    if (u.engine >= 5) b.add(new THREE.TorusGeometry(r * 0.9, r * 0.45, 12, 26), chrome, [fx + 0.35, top + 0.2, 0], [0, 0.4, 0]);
    this.exhaust = { x: fx, y: top + tall + 0.1, z: count === 1 ? -0.45 : 0.42 };
  }

  private porthole(b: Baker, x: number, y: number, z: number, r = 0.17): void {
    b.add(tube(r, 0.05, 'z', 28), this.brass, [x, y, z]);
    b.add(tube(r * 0.74, 0.06, 'z', 28), lamp('#35505a', '#ffb765', 3), [x, y, z + 0.005]);
  }

  private fittings(b: Baker, u: Readonly<Upgrades>): void {
    const { spec, hull, big, dark, red, chrome, rubber } = this;
    const fore = spec.cab[2]!;
    const [x0, x1] = [fore[0]![0], fore[2]![0]];
    const [low, high] = [fore[3]![1], fore[2]![1]];
    const deck = (x: number): number => low + ((high - low) * (x - x0)) / (x1 - x0);
    // Windlass, bollards, anchor
    const wx = x0 + (x1 - x0) * 0.4;
    b.add(tube(0.13, 0.55, 'z', 22), dark, [wx, deck(wx) + 0.17, 0]);
    for (const s of [-1, 1]) b.add(tube(0.19, 0.06, 'z', 22), this.yellow, [wx, deck(wx) + 0.17, s * 0.27]);
    for (const s of [-1, 1]) for (const bx of [spec.rear + 0.28, x0 + 0.24]) {
      const y = bx > 0 ? deck(bx) : 0;
      b.add(tube(0.07, 0.3, 'y', 16), dark, [bx, y + 0.15, s * (this.breadth(bx) - 0.32)]);
      b.add(tube(0.1, 0.05, 'y', 16), dark, [bx, y + 0.31, s * (this.breadth(bx) - 0.32)]);
    }
    const ax = spec.nose - (big ? 1.7 : 1.25);
    const az = this.breadth(ax) + 0.05;
    const ay = 0.22 + along(hull.sheer, ax) * 0.3;
    b.add(tube(0.035, 0.52, 'y', 10), dark, [ax, ay, az]);
    b.add(new THREE.TorusGeometry(0.21, 0.04, 8, 20, Math.PI), dark, [ax, ay - 0.1, az], [0, 0, Math.PI]);
    b.add(new THREE.TorusGeometry(0.055, 0.016, 8, 16), dark, [ax, ay + 0.3, az]);
    // Tyres hung over the side
    const n = big ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const x = spec.rear + 1.1 + (i * (spec.bed.to - spec.rear - 1.4)) / (n - 1) + 0.01;
      const z = this.breadth(x) + 0.1;
      b.add(new THREE.TorusGeometry(0.25, 0.1, 12, 26), rubber, [x, -0.16, z]);
      for (const s of [-0.12, 0.12]) b.add(tube(0.012, 0.34 + this.gate, 'y', 5), this.rope, [x + s, 0.14 + this.gate / 2, z - 0.03]);
    }
    // Rudder
    b.add(rbox(0.55, 0.78, 0.07, 0.025), this.bottom, [spec.rear + 0.15, hull.screw[1] + 0.28, 0]);
    b.add(tube(0.045, 1.2, 'y', 10), dark, [spec.rear + 0.32, hull.screw[1] + 0.6, 0]);

    // Keel
    const mid = (spec.rear + spec.nose) / 2 - 0.5;
    const floor = along(hull.keel, mid);
    if (u.suspension >= 1) for (const s of [-1, 1]) b.add(rbox(this.length * 0.4, 0.05, 0.26, 0.015), this.bottom, [mid, floor + 0.2, s * hull.beam * 0.8], [s * 0.7, 0, 0]);
    if (u.suspension >= 2) b.add(rbox(this.length * 0.5, u.suspension >= 4 ? 0.34 : 0.2, 0.14, 0.03), u.suspension >= 4 ? dark : this.bottom, [mid, floor - 0.08, 0]);
    if (u.suspension >= 3) b.add(new THREE.SphereGeometry(0.34, 26, 18), this.bottom, [spec.nose - (big ? 1.6 : 1.45), floor + 0.46, 0], [0, 0, 0], [big ? 2.1 : 1.7, 1, 0.9]);
    if (u.suspension >= 5) for (const s of [-1, 1]) b.add(rbox(0.7, 0.06, 0.62, 0.025), this.yellow, [mid + 0.8, floor + 0.38, s * (hull.beam * 0.86 + 0.25)], [s * 0.25, 0, 0]);
    // Stopping, or trying to
    if (u.brakes >= 1) b.add(rbox(0.34, 0.24, 0.3, 0.04), red, [spec.rear + 0.26, 0.12, 0]);
    if (u.brakes >= 3) for (const s of [-1, 1]) b.add(rbox(0.4, 0.5, 0.05, 0.02), chrome, [spec.rear + 0.02, hull.screw[1] + 0.1, s * 0.34], [0, s * 0.35, 0]);
    if (u.brakes >= 4) {
      const tx = spec.nose - (big ? 2.7 : 2.4);
      const tz = this.breadth(tx, 0.35);
      const ty = along(hull.keel, tx) + 0.36;
      for (const s of [-1, 1]) {
        b.add(new THREE.TorusGeometry(0.2, 0.035, 10, 28), this.yellow, [tx, ty, s * tz]);
        b.add(tube(0.19, 0.06, 'z', 26), dark, [tx, ty, s * tz]);
      }
    }
    if (u.brakes >= 5) b.add(rbox(0.14, 0.16, 0.5, 0.03), lamp('#8c1d13', '#ff3a20', 3, 0.5), [spec.rear + 0.05, this.gate + 0.16, 0]);
    // Staying up
    if (u.capacity >= 1) {
      b.add(tube(0.14, 0.34, 'y', 20), this.yellow, [spec.bed.to - 0.2 + (big ? 0.1 : 0.12), 0.17, this.hull.beam - 0.42]);
      b.add(tube(0.045, 0.5, 'z', 12), chrome, [spec.bed.to - 0.08, 0.28, this.hull.beam - 0.2]);
    }
    if (u.capacity >= 2) for (const s of [-1, 1]) {
      const long = spec.bed.to - spec.bed.from - 1.2;
      const fat = u.capacity >= 5 ? 0.27 : u.capacity >= 4 ? 0.21 : 0.16;
      const at: [number, number, number] = [(spec.bed.from + spec.bed.to) / 2, -0.3, s * (hull.beam + fat * 0.7)];
      const m = u.capacity >= 5 ? red : this.yellow;
      b.add(tube(fat, long, 'x', 24), m, at);
      for (const e of [-1, 1]) b.add(new THREE.SphereGeometry(fat, 24, 16), m, [at[0] + (e * long) / 2, at[1], at[2]]);
      for (let k = 0; k < 4; k++) b.add(new THREE.TorusGeometry(fat + 0.012, 0.025, 8, 24), dark, [at[0] + ((k - 1.5) * long) / 4, at[1], at[2]], [0, Math.PI / 2, 0]);
    }
    if (u.straps >= 1) for (let k = 0; k < Math.min(u.straps, 4); k++) b.add(new THREE.TorusGeometry(0.11, 0.026, 8, 24), plain(STRAP_COLOUR[u.straps] ?? '#d9a441', 0.8), [this.house.from + 0.24 + k * 0.29, 0.62, (big ? 2.7 : 2.05) / 2 + 0.05]);
  }

  private propellers(u: Readonly<Upgrades>): void {
    const { screw } = this.hull;
    const size = (this.big ? 0.42 : 0.3) * (1 + u.grip * 0.05);
    const blades = u.grip >= 3 ? 4 : 3;
    const metal = u.grip >= 2 ? this.brass : u.grip >= 1 ? this.chrome : plain('#6f6a60', 0.6, 0.5);
    for (let k = 0; k < (u.grip >= 5 ? 2 : 1); k++) {
      const b = new Baker();
      b.add(new THREE.SphereGeometry(size * 0.26, 18, 12), metal, [0, 0, 0], [0, 0, 0], [1.6, 1, 1]);
      for (let i = 0; i < blades; i++) {
        const a = (i / blades) * Math.PI * 2;
        const g = new THREE.SphereGeometry(size * 0.5, 16, 10).scale(0.12, 1, 0.62).rotateY(k ? -0.6 : 0.6).translate(0, size * 0.6, 0).rotateX(a);
        b.add(g, metal);
      }
      const root = b.build();
      root.position.set(screw[0] + 0.12 + k * 0.26, screw[1] + 0.2, 0);
      this.shell.add(root);
      this.screws.push(root);
    }
    if (u.grip < 4) return;
    const ring = new Baker().add(new THREE.CylinderGeometry(size * 1.22, size * 1.32, 0.34, 32, 1, true).rotateZ(Math.PI / 2), this.yellow, [screw[0] + 0.2, screw[1] + 0.2, 0]).build();
    this.shell.add(ring);
  }

  private signs(name: string): void {
    const face = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, turn = 0): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.position.set(x, y, z);
      m.rotation.y = turn;
      m.receiveShadow = true;
      this.shell.add(m);
    };
    // Along the side, on the widest part of the hull
    const long = this.big ? 6.2 : 3;
    const tall = this.big ? 0.5 : 0.36;
    const x = this.big ? -2.9 : -1.55;
    face(lettering(name.toUpperCase(), long, tall, '#000', PALETTE.cream, { wear: 0.3, clear: true, resolution: 150 }), long, tall, x, this.gate - tall / 2 - 0.03, this.breadth(x) + 0.03);
    const { from, sill } = this.house;
    const w = this.big ? 1.3 : 1.12;
    face(this.big ? doorSign(name) : this.badge(name), w, w * 0.364, (this.big ? from + 0.8 : from + 0.68), this.big ? sill * 0.93 - 0.05 : sill * 0.4, (this.big ? 2.7 : 2.05) / 2 + 0.02);
  }

  /** The coaster's wheelhouse is cream, so its sign is red. */
  private badge(name: string): THREE.Texture {
    return lettering(name.toUpperCase(), 1.12, 0.41, PALETTE.paint, PALETTE.cream, { wear: 0.25, border: true, resolution: 260 });
  }

  update(truck: Craft, alpha: number, dt: number, _lamps: number): void {
    const p = truck.chassis.pose(alpha);
    this.body.position.set(p.x, p.y, 0);
    this.body.rotation.z = p.angle;
    this.nod += (-truck.chassis.body.getAngularVelocity() * 0.35 - p.angle * 0.55 - this.nod) * (1 - Math.exp(-6 * dt));
    this.driver.rotation.z = Math.min(Math.max(this.nod, -0.35), 0.35);
    if (!(truck instanceof Boat)) return;
    this.spin += truck.throttle * (truck.reversing ? -1 : 1) * (truck.bite < 0.5 ? 46 : 28) * dt;
    this.screws.forEach((s, i) => (s.rotation.x = i ? -this.spin : this.spin));
    // Water in the bilge lies level whatever the hull is doing.
    const full = truck.swamped;
    this.bilge.visible = full > 0.015;
    this.bilge.position.y = -0.02 + Math.min(full * 1.5, 1) * (this.gate + 0.12);
    const long = this.spec.bed.to - this.spec.bed.from;
    this.bilge.rotation.z = Math.min(Math.max(-p.angle, (-0.9 * this.gate) / long), (0.9 * this.gate) / long);
  }

  get coats(): readonly [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial] {
    return [this.main, this.cream];
  }

  mount(thing: THREE.Object3D): void {
    this.body.add(thing);
  }
}
