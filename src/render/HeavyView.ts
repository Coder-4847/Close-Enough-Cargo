import * as THREE from 'three';
import { NO_UPGRADES, type Upgrades } from '../company/upgrades';
import type { VehicleSpec } from '../config/vehicles';
import type { Craft } from '../sim/Truck';
import { Baker, rbox, slabOf, tube } from './Baker';
import { PALETTE } from './palette';
import { chrome, glass, lamp, paint, plain } from './shading';
import { lettering } from './textures';
import { buildAxle, buildDiscs, type TruckMaterials } from './truckKit';
import { buildDriver, coilGeometry, doorSign, type Headlight, type VehicleView } from './TruckView';

/** Half the width of the bed. */
export const HEAVY_HALF = 1.12;
const ARCH = 0.64;
const ARCH_Y = -0.76;

/** Flatbed or lorry. Cab-over, slab-sided, and built to match its colliders. */
export class HeavyView implements VehicleView {
  readonly group = new THREE.Group();
  readonly headlight: Headlight;
  exhaust = { x: 0, y: 0, z: 0.86 };
  private readonly cab = new THREE.Group();
  /** Bed and everything under it. The cab itself on a flatbed. */
  private readonly deck: THREE.Group;
  private readonly driver: THREE.Group;
  private readonly kit = new THREE.Group();
  private readonly deckKit = new THREE.Group();
  private readonly wheels: THREE.Group[];
  private readonly discs: THREE.Group[];
  private readonly springs: THREE.Mesh[] = [];
  private readonly signs: { material: THREE.MeshStandardMaterial; long: boolean }[] = [];
  private readonly main: THREE.MeshPhysicalMaterial;
  private readonly cream = paint(PALETTE.cream, { roughness: 0.4, clearcoat: 0.6, wear: 0.25, dirt: 0.25, dirtTop: -0.2, scale: 1.1 });
  private readonly red = paint(PALETTE.paint, { roughness: 0.4, clearcoat: 0.6, wear: 0.35, dirt: 0.6, dirtTop: 0, scale: 1.1 });
  private readonly chrome = chrome();
  private readonly dark = plain('#222325', 0.85);
  private readonly frame = paint('#34383a', { wear: 0.4, dirt: 0.8, dirtTop: 0.2, scale: 1.2 });
  private readonly rim = paint(PALETTE.cream, { wear: 0.35, dirt: 0, scale: 3, clearcoat: 0.4 });
  private readonly brakeLight = new THREE.MeshStandardMaterial({ color: '#8c1d13', emissive: '#ff2d14', emissiveIntensity: 0, roughness: 0.25 });
  private readonly reverseLight = new THREE.MeshStandardMaterial({ color: '#d8d4c8', emissive: '#fff0d8', emissiveIntensity: 0, roughness: 0.25 });
  private readonly hoses: THREE.Mesh[] = [];
  private fitted = '';
  private nod = 0;

  constructor(private readonly spec: VehicleSpec) {
    this.main = paint(spec.trailer ? PALETTE.paint : PALETTE.teal, { roughness: 0.38, clearcoat: 0.75, wear: 0.34, dirt: 0.8, dirtTop: 0.05, scale: 0.9 });
    this.rim.side = THREE.DoubleSide;
    this.headlight = { x: spec.nose, y: 0, z: 0.4 };
    this.deck = spec.trailer ? new THREE.Group() : this.cab;
    this.wheels = spec.axles.map(() => new THREE.Group());
    this.discs = spec.axles.map(() => new THREE.Group());
    for (const g of [...this.wheels, ...this.discs]) g.scale.setScalar(spec.wheelRadius / 0.42);
    this.group.add(this.cab, ...this.wheels, ...this.discs);
    if (spec.trailer) this.group.add(this.deck);
    this.buildCab();
    this.buildDeck();
    this.driver = buildDriver(this.dark);
    this.driver.scale.setScalar(1.12);
    this.driver.position.set(spec.nose - 1.12, 1.18, 0.5);
    this.cab.add(this.driver, this.kit);
    this.deck.add(this.deckKit);
    const g = coilGeometry();
    const m = paint(PALETTE.mustard, { wear: 0.6, dirt: 0.4, scale: 4 });
    for (let i = 0; i < spec.axles.length * 2; i++) {
      const s = new THREE.Mesh(g, m);
      s.castShadow = true;
      this.springs.push(s);
      this.group.add(s);
    }
    if (spec.trailer) for (let i = 0; i < 2; i++) {
      const hose = new THREE.Mesh(new THREE.BufferGeometry(), plain(i ? '#b5322a' : '#d59a2e', 0.6));
      hose.castShadow = true;
      this.hoses.push(hose);
      this.group.add(hose);
    }
    this.equip(NO_UPGRADES, 'Close Enough Cargo');
  }

  private sign(w: number, h: number, x: number, y: number, z: number, on: THREE.Group, long: boolean): void {
    for (const side of [-1, 1]) {
      const material = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
      mesh.position.set(x, y, side * z);
      if (side < 0) mesh.rotation.y = Math.PI;
      on.add(mesh);
      this.signs.push({ material, long });
    }
  }

  private buildCab(): void {
    const { spec, main, cream, dark, frame } = this;
    const b = new Baker();
    const outline = spec.cab[1] ?? [];
    const x0 = Math.min(...outline.map((p) => p[0]));
    const x1 = spec.nose;
    const roof = Math.max(...outline.map((p) => p[1]));
    const belt = 0.78;
    const W = HEAVY_HALF;
    const front = spec.axles.find((a) => a.role === 'front')?.x ?? 2.35;
    const sill = -0.52;
    const dx = Math.sqrt(ARCH * ARCH - (sill - ARCH_Y) ** 2);
    const a = Math.atan2(sill - ARCH_Y, dx);
    const lower = new THREE.Shape();
    lower.moveTo(x0, sill).lineTo(front - dx, sill);
    lower.absarc(front, ARCH_Y, ARCH, Math.PI - a, a, true);
    lower.lineTo(x1 - 0.12, sill).quadraticCurveTo(x1, sill, x1, sill + 0.14).lineTo(x1, 0.55).quadraticCurveTo(x1, belt, x1 - 0.1, belt).lineTo(x0, belt).closePath();
    b.add(slabOf(lower, W * 2, 0.1, 36), main);
    const liner = new THREE.CylinderGeometry(ARCH - 0.02, ARCH - 0.02, 0.42, 28, 1, true, 0, Math.PI);
    liner.rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
    const lining = new THREE.MeshStandardMaterial({ color: '#171615', roughness: 1, side: THREE.DoubleSide });
    const flare = new THREE.TorusGeometry(ARCH + 0.02, 0.05, 12, 48, Math.PI - a * 2);
    flare.rotateZ(a);

    // Upper half: solid behind the driver, glass in front.
    const base = belt - 0.04;
    const glassFrom = Math.max(x0 + 0.14, x1 - 1.72);
    const side = new THREE.Shape();
    side.moveTo(x0, base).lineTo(x1 - 0.05, base).lineTo(x1 - 0.3, roof - 0.22).quadraticCurveTo(x1 - 0.36, roof, x1 - 0.62, roof);
    side.lineTo(x0 + 0.14, roof).quadraticCurveTo(x0, roof, x0, roof - 0.14).closePath();
    const hole = new THREE.Path();
    hole.moveTo(glassFrom, base + 0.1).lineTo(glassFrom, roof - 0.24).quadraticCurveTo(glassFrom, roof - 0.17, glassFrom + 0.07, roof - 0.17);
    hole.lineTo(x1 - 0.52, roof - 0.17).lineTo(x1 - 0.22, base + 0.1).closePath();
    side.holes.push(hole);
    const wall = slabOf(side, 0.09, 0.03, 24);
    const top = new THREE.Shape();
    top.moveTo(x0, roof - 0.14).quadraticCurveTo(x0, roof, x0 + 0.14, roof).lineTo(x1 - 0.62, roof).quadraticCurveTo(x1 - 0.36, roof, x1 - 0.3, roof - 0.22);
    top.lineTo(x1 - 0.38, roof - 0.2).quadraticCurveTo(x1 - 0.43, roof - 0.08, x1 - 0.64, roof - 0.08).lineTo(x0 + 0.08, roof - 0.08).closePath();
    b.add(slabOf(top, W * 2 - 0.1, 0.02, 24), cream);
    b.add(rbox(0.09, roof - base - 0.05, W * 2 - 0.12, 0.03), cream, [x0 + 0.05, (roof + base) / 2, 0]);
    // Split screen
    const lean = Math.atan2(0.27, roof - 0.2 - belt);
    b.add(rbox(0.05, roof - belt - 0.12, 0.05, 0.015), cream, [x1 - 0.18, (roof + belt) / 2 - 0.05, 0], [0, 0, lean]);
    for (const s of [-1, 1]) {
      const z = s * (W - 0.05);
      b.add(wall, cream, [0, 0, z]);
      b.add(flare, main, [front, ARCH_Y, s * (W + 0.004)]);
      b.add(liner, lining, [front, ARCH_Y, s * (W - 0.24)]);
      const d0 = glassFrom - 0.05;
      const gap = plain('#152526', 0.9);
      for (const x of [d0, x1 - 0.32]) b.add(rbox(0.016, 0.72, 0.012, 0.004), gap, [x, 0.38, s * (W + 0.003)]);
      b.add(rbox(x1 - x0 - 0.16, 0.045, 0.026, 0.012), this.chrome, [(x0 + x1) / 2 - 0.02, belt - 0.13, s * (W + 0.006)]);
      b.add(rbox(0.2, 0.04, 0.05, 0.016), this.chrome, [d0 + 0.2, 0.5, s * (W + 0.03)]);
      // Steps, grab rail, long mirror
      for (const y of [-0.42, -0.2]) b.add(rbox(0.4, 0.05, 0.16, 0.02), this.chrome, [x1 - 0.42, y, s * (W + 0.02)]);
      b.add(tube(0.016, 0.9, 'y', 10), this.chrome, [d0 - 0.06, 0.95, s * (W + 0.05)]);
      b.add(tube(0.014, 0.3, 'z', 8), this.chrome, [x1 - 0.2, roof - 0.3, s * (W + 0.12)]);
      b.add(rbox(0.07, 0.52, 0.2, 0.03), this.dark, [x1 - 0.18, roof - 0.55, s * (W + 0.24)]);
      b.add(rbox(0.02, 0.46, 0.16, 0.01), this.chrome, [x1 - 0.22, roof - 0.55, s * (W + 0.24)]);
      b.add(rbox(0.1, 0.06, 0.03, 0.012), lamp('#d9822a', '#ff9a34', 3.5, 0.12), [x1 - 0.1, 0.18, s * (W + 0.0)]);
    }
    this.sign(0.95, 0.345, x1 - 1.05, 0.2, W + 0.012, this.cab, false);
    // Roof lamps and a sun visor
    b.add(rbox(0.3, 0.035, W * 2 - 0.2, 0.015), main, [x1 - 0.27, roof - 0.12, 0], [0, 0, -0.42]);
    for (const z of [-0.8, -0.4, 0, 0.4, 0.8]) b.add(rbox(0.11, 0.07, 0.13, 0.025), lamp('#d9822a', '#ff9a34', 5, 0.15), [x1 - 0.68, roof + 0.02, z]);

    // Seats and wheel
    const seat = plain('#7a4a2c', 0.75);
    const sx = x1 - 1.3;
    b.add(rbox(0.14, 0.62, 1.8, 0.05), seat, [sx - 0.12, 0.98, 0], [0, 0, 0.1]);
    b.add(rbox(0.5, 0.15, 1.8, 0.05), seat, [sx + 0.12, 0.76, 0]);
    b.add(rbox(0.24, 0.12, W * 2 - 0.3, 0.04), dark, [x1 - 0.42, belt + 0.04, 0]);
    b.add(new THREE.TorusGeometry(0.2, 0.018, 10, 32), dark, [x1 - 0.7, 1.0, 0.5], [0, Math.PI / 2, 0.75]);

    // Face
    b.add(rbox(0.06, 0.56, 1.3, 0.03), dark, [x1 - 0.005, 0.22, 0]);
    for (let i = 0; i < 8; i++) b.add(rbox(0.05, 0.032, 1.28, 0.012), this.chrome, [x1 + 0.025, 0.0 + i * 0.064, 0]);
    b.add(rbox(0.06, 0.6, 0.05, 0.014), this.chrome, [x1 + 0.025, 0.22, 0]);
    const head = lamp('#fff4d6', '#ffe0a0', 11, 0.5);
    for (const s of [-1, 1]) {
      b.add(tube(0.17, 0.12, 'x', 32), main, [x1 - 0.02, -0.08, s * 0.86]);
      b.add(new THREE.TorusGeometry(0.15, 0.026, 12, 36), this.chrome, [x1 + 0.045, -0.08, s * 0.86], [0, Math.PI / 2, 0]);
      b.add(new THREE.SphereGeometry(0.142, 28, 16), head, [x1 + 0.025, -0.08, s * 0.86], [0, 0, 0], [0.42, 1, 1]);
    }
    b.add(rbox(0.17, 0.24, W * 2 + 0.08, 0.06, 4), this.chrome, [x1 + 0.03, -0.42, 0]);

    // Chassis rails, tank and toolbox
    const railTo = x0 + 0.2;
    for (const s of [-0.46, 0.46]) b.add(rbox(railTo - spec.rear - 0.1, 0.24, 0.11, 0.02), frame, [(railTo + spec.rear) / 2, -0.36, s]);
    if (!spec.trailer) {
      b.add(tube(0.27, 1.15, 'x', 32), this.chrome, [0.35, -0.42, 0.78]);
      for (const x of [0.05, 0.65]) b.add(tube(0.278, 0.05, 'x', 32), dark, [x, -0.42, 0.78]);
      b.add(rbox(1.1, 0.42, 0.5, 0.04), main, [-1.1, -0.4, 0.84]);
      for (const x of [-1.4, -0.8]) b.add(rbox(0.07, 0.09, 0.03, 0.01), this.chrome, [x, -0.25, 1.1]);
      b.add(new THREE.TorusGeometry(0.38, 0.14, 14, 36), plain(PALETTE.rubber, 0.95), [0.4, -0.45, -0.85]);
    } else {
      // Fifth wheel, catwalk and tank
      b.add(tube(0.44, 0.07, 'y', 40), this.chrome, [-1.35, -0.2, 0]);
      b.add(rbox(1.5, 0.05, 1.3, 0.015), this.chrome, [-0.2, -0.22, 0]);
      b.add(tube(0.26, 0.85, 'x', 32), this.chrome, [0.82, -0.4, 0.8]);
      for (const x of [0.58, 1.06]) b.add(tube(0.268, 0.05, 'x', 32), dark, [x, -0.4, 0.8]);
      for (const s of [-1, 1]) b.add(rbox(0.07, 0.18, 0.14, 0.02), this.brakeLight, [spec.rear + 0.05, -0.3, s * 0.6]);
    }
    this.cab.add(b.build());

    const pane = new THREE.MeshPhysicalMaterial({ color: '#b6d2cf', transparent: true, opacity: 0.22, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
    const glazing = new Baker();
    const window = new THREE.Shape();
    window.moveTo(glassFrom, base + 0.08).lineTo(glassFrom, roof - 0.15).lineTo(x1 - 0.5, roof - 0.15).lineTo(x1 - 0.2, base + 0.08).closePath();
    for (const s of [-1, 1]) glazing.add(new THREE.ShapeGeometry(window), pane, [0, 0, s * (W - 0.06)]);
    glazing.add(new THREE.PlaneGeometry(W * 2 - 0.2, roof - belt - 0.12), pane, [x1 - 0.19, (roof + belt) / 2 - 0.05, 0], [0, Math.PI / 2, 0]);
    const panes = glazing.build(false);
    panes.renderOrder = 3;
    this.cab.add(panes);
    if (spec.trailer) {
      // A small round window for the bunk.
      const port = new Baker();
      for (const s of [-1, 1]) {
        port.add(new THREE.TorusGeometry(0.2, 0.03, 10, 32), this.chrome, [x0 + 0.62, 1.42, s * (W - 0.0)]);
        port.add(tube(0.19, 0.02, 'z', 32), glass(), [x0 + 0.62, 1.42, s * (W - 0.005)]);
      }
      this.cab.add(port.build());
    }
  }

  private buildDeck(): void {
    const { spec, main, cream, dark, frame } = this;
    const { from, to, wall } = spec.bed;
    const b = new Baker();
    const W = HEAVY_HALF;
    const length = to - from;
    const mid = (from + to) / 2;
    const plank = plain('#8f6f4b', 0.92);
    const other = plain('#7d5f3f', 0.92);
    for (let i = 0; i < 9; i++) b.add(rbox(length - 0.06, 0.075, 0.236, 0.012), i % 3 === 1 ? other : plank, [mid, -0.0385, -0.96 + i * 0.24]);
    for (const s of [-1, 1]) {
      b.add(rbox(length, 0.2, 0.09, 0.025), main, [mid, -0.11, s * (W - 0.02)]);
      b.add(rbox(length - 0.1, 0.03, 0.1, 0.012), this.chrome, [mid, -0.012, s * (W - 0.02)]);
      for (let x = from + 0.5; x < to - 0.2; x += 0.95) b.add(new THREE.TorusGeometry(0.05, 0.013, 8, 16, Math.PI), this.chrome, [x, -0.2, s * (W + 0.01)], [0, 0, Math.PI]);
      for (let x = from + 1.2; x < to - 0.5; x += 2.4) b.add(rbox(0.12, 0.06, 0.03, 0.012), lamp('#d9822a', '#ff9a34', 3.5, 0.12), [x, -0.11, s * (W + 0.03)]);
      // Tail lamps and flaps
      b.add(rbox(0.07, 0.17, 0.34, 0.025), this.brakeLight, [from - 0.01, -0.25, s * 0.86]);
      b.add(rbox(0.09, 0.15, 0.03, 0.012), this.brakeLight, [from + 0.06, -0.12, s * (W + 0.03)]);
      b.add(rbox(0.06, 0.1, 0.14, 0.02), this.reverseLight, [from - 0.01, -0.25, s * 0.58]);
    }
    for (let x = from + 0.3; x < to; x += 0.62) b.add(rbox(0.08, 0.1, W * 2 - 0.1, 0.01), frame, [x, -0.13, 0]);
    // Tail stop you can see over, striped so nobody walks into it twice.
    for (let i = 0; i < 8; i++) b.add(rbox(0.085, wall, 0.275, 0.01), i % 2 ? cream : this.red, [from + 0.05, wall / 2, -0.965 + i * 0.276]);
    b.add(rbox(0.07, 0.14, W * 2 - 0.2, 0.03), frame, [from + 0.1, -0.52, 0]);
    // Headboard: posts, planks and a rack for the ropes
    const hx = to + (spec.trailer ? -0.075 : 0.08);
    const high = spec.trailer ? 1.25 : 1.2;
    for (const z of [-W + 0.08, -0.36, 0.36, W - 0.08]) b.add(rbox(0.1, high, 0.1, 0.02), main, [hx, high / 2, z]);
    for (let i = 0; i < 5; i++) b.add(rbox(0.05, 0.17, W * 2 - 0.12, 0.012), plank, [hx + 0.01, 0.13 + i * 0.235, 0]);
    b.add(rbox(0.14, 0.07, W * 2, 0.025), cream, [hx, high + 0.01, 0]);
    // The trailer's own running gear
    if (spec.trailer) {
      for (const s of [-0.46, 0.46]) {
        const beam = new THREE.Shape();
        beam.moveTo(from + 0.1, -0.12).lineTo(from + 0.1, -0.34).lineTo(from + 0.6, -0.46).lineTo(-8.1, -0.46).lineTo(-7.3, -0.24).lineTo(-0.5, -0.24).lineTo(-0.5, -0.12).closePath();
        b.add(slabOf(beam, 0.12, 0.02, 4), frame, [0, 0, s]);
      }
      for (const s of [-1, 1]) {
        b.add(rbox(0.13, 0.72, 0.13, 0.02), frame, [-4.3, -0.5, s * 0.66]);
        b.add(rbox(0.3, 0.05, 0.28, 0.02), dark, [-4.3, -0.87, s * 0.66]);
        b.add(tube(0.02, 0.9, 'x', 8), frame, [-4.0, -0.42, s * 0.66], [0, 0, 0.7]);
        // Side guard rails
        for (const y of [-0.42, -0.62]) b.add(rbox(3.0, 0.07, 0.05, 0.02), cream, [-6.35, y, s * (W - 0.06)]);
        for (const x of [-7.7, -6.35, -5.0]) b.add(rbox(0.07, 0.5, 0.05, 0.02), frame, [x, -0.42, s * (W - 0.1)]);
      }
      this.sign(5.4, 0.18, -6.2, -0.11, W + 0.03, this.deck, true);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.24), new THREE.MeshStandardMaterial({ map: lettering('LONG-ISH VEHICLE', 1.5, 0.24, PALETTE.mustard, PALETTE.ink, { wear: 0.4, resolution: 260 }), roughness: 0.5 }));
      board.position.set(from - 0.03, -0.5, 0);
      board.rotation.y = -Math.PI / 2;
      this.deck.add(board);
    } else this.sign(3.3, 0.17, mid - 0.6, -0.11, W + 0.03, this.deck, true);
    this.deck.add(b.build());
  }

  equip(u: Readonly<Upgrades>, name: string): void {
    const key = JSON.stringify([u, name]);
    if (key === this.fitted) return;
    this.fitted = key;
    const { spec } = this;
    const m: TruckMaterials = { red: this.red, cream: this.cream, chrome: this.chrome, dark: this.dark };
    const swap = (holder: THREE.Group, part: THREE.Group | null): void => {
      holder.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      holder.clear();
      if (part) holder.add(part);
    };
    this.wheels.forEach((w) => swap(w, buildAxle(m, this.rim, u.grip, u.brakes)));
    this.discs.forEach((d, i) => swap(d, buildDiscs(u.brakes, spec.axles[i]?.role === 'front', m)));
    swap(this.kit, this.engineKit(u, m));
    swap(this.deckKit, this.bedKit(u, m));
    for (const s of this.signs) {
      s.material.map?.dispose();
      s.material.map = s.long ? lettering(name.toUpperCase(), 5.4, 0.18, '#fff', PALETTE.cream, { clear: true, wear: 0.4, resolution: 240 }) : doorSign(name);
      s.material.needsUpdate = true;
    }
  }

  /** Exhaust stacks grow with the engine. */
  private engineKit(u: Readonly<Upgrades>, m: TruckMaterials): THREE.Group {
    const b = new Baker();
    const x0 = Math.min(...(this.spec.cab[1] ?? []).map((p) => p[0]));
    const roof = Math.max(...(this.spec.cab[1] ?? []).map((p) => p[1]));
    const x = this.spec.trailer ? x0 - 0.16 : x0 - 0.06;
    const r = 0.065 + u.engine * 0.012;
    const top = roof + 0.25 + u.engine * 0.09;
    const z = 0.94;
    for (const s of u.engine >= 3 ? [-1, 1] : [1]) {
      b.add(tube(r, top + 0.35, 'y', 24), u.engine >= 1 ? m.chrome : m.dark, [x, (top - 0.35) / 2, s * z]);
      b.add(tube(r + 0.035, 0.75, 'y', 24), u.engine >= 4 ? m.chrome : m.dark, [x, 0.75, s * z]);
      b.add(tube(r + 0.01, 0.16, 'x', 20), m.chrome, [x - 0.06, top + 0.03, s * z], [0, 0, 0.6]);
    }
    if (u.engine >= 2) {
      b.add(rbox(0.5, 0.2, 0.9, 0.06), m.dark, [x1Of(this.spec) - 1.1, roof + 0.1, -0.2]);
      b.add(rbox(0.04, 0.13, 0.78, 0.015), m.chrome, [x1Of(this.spec) - 0.85, roof + 0.1, -0.2]);
    }
    if (u.engine >= 5) for (const s of [-1, 1]) b.add(tube(0.05, 0.6, 'x', 18, 0.1), m.chrome, [x1Of(this.spec) - 1.0, roof + 0.13, s * 0.72]);
    this.exhaust = { x: x - 0.12, y: top + 0.1, z };
    return b.build();
  }

  /** Taller tail stop, then stakes and a bigger rack. */
  private bedKit(u: Readonly<Upgrades>, m: TruckMaterials): THREE.Group {
    const b = new Baker();
    const { from, to, wall } = this.spec.bed;
    const W = HEAVY_HALF;
    if (u.capacity >= 1) {
      const lift = u.capacity * 0.05;
      b.add(rbox(0.09, lift, W * 2, 0.02), m.chrome, [from + 0.05, wall + lift / 2, 0]);
    }
    if (u.capacity >= 2) for (const s of [-1, 1]) for (let x = from + 0.7; x < to - 0.3; x += 1.9) b.add(rbox(0.08, 0.16 + u.capacity * 0.045, 0.06, 0.015), m.red, [x, 0.02 + u.capacity * 0.02, s * (W + 0.05)]);
    if (u.capacity >= 4) for (const z of [-0.7, 0, 0.7]) b.add(rbox(0.1, 0.5, 0.08, 0.02), m.red, [to + (this.spec.trailer ? -0.075 : 0.08), 1.45, z]);
    if (u.capacity >= 5) b.add(tube(0.045, W * 2, 'z', 16), m.chrome, [to + (this.spec.trailer ? -0.075 : 0.08), 1.7, 0]);
    if (u.straps >= 1) for (const [k, z] of [-0.8, -0.5, 0.5, 0.8].entries()) if (k < u.straps) b.add(new THREE.TorusGeometry(0.12, 0.028, 8, 24), plain('#d9a441', 0.8), [to + (this.spec.trailer ? 0 : 0.16), 0.85, z], [0, Math.PI / 2, 0]);
    if (u.suspension >= 4) for (const a of this.spec.axles.filter((x) => (x.on === 'trailer') === (this.spec.trailer !== null))) for (const s of [-1, 1]) b.add(tube(0.13, 0.24, 'y', 20), m.dark, [a.x + 0.3, -0.42, s * 0.62]);
    return b.build();
  }

  update(truck: Craft, alpha: number, dt: number, lamps: number): void {
    const pose = truck.chassis.pose(alpha);
    const place = (g: THREE.Group, p: { x: number; y: number; angle: number }): void => {
      g.position.set(p.x, p.y, 0);
      g.rotation.z = p.angle;
    };
    place(this.cab, pose);
    const back = truck.trailer?.pose(alpha);
    if (back) place(this.deck, back);
    const up = new THREE.Vector3(0, 1, 0);
    truck.axles.forEach((axle, i) => {
      const wheel = this.wheels[i];
      const disc = this.discs[i];
      if (!wheel || !disc) return;
      const p = axle.tracked.pose(alpha);
      const body = axle.spec.on === 'trailer' && back ? back : pose;
      place(wheel, p);
      place(disc, { ...p, angle: body.angle });
      const cos = Math.cos(body.angle);
      const sin = Math.sin(body.angle);
      const top = new THREE.Vector3(body.x + axle.localX * cos + 0.2 * sin, body.y + axle.localX * sin - 0.2 * cos, 0);
      const base = new THREE.Vector3(p.x, p.y, 0);
      for (const s of [0, 1]) {
        const spring = this.springs[i * 2 + s];
        if (!spring) continue;
        const d = top.clone().sub(base);
        spring.position.copy(top).add(base).multiplyScalar(0.5);
        spring.position.z = s ? 0.6 : -0.6;
        spring.scale.set(1.6, Math.max(d.length(), 0.05), 1.6);
        spring.quaternion.setFromUnitVectors(up, d.normalize());
      }
    });
    if (back) this.hoses.forEach((hose, i) => {
      const at = (p: { x: number; y: number; angle: number }, x: number, y: number): [number, number] => [p.x + x * Math.cos(p.angle) - y * Math.sin(p.angle), p.y + x * Math.sin(p.angle) + y * Math.cos(p.angle)];
      const z = i ? -0.25 : 0.25;
      const [ax, ay] = at(pose, 0.52, 0.75);
      const [bx, by] = at(back, -0.22, 0.45);
      hose.geometry.dispose();
      hose.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(ax, ay, z), new THREE.Vector3((ax + bx) / 2, Math.min(ay, by) - 0.55, z), new THREE.Vector3(bx, by, z)), 14, 0.022, 7);
    });
    this.nod += (-truck.chassis.body.getAngularVelocity() * 0.12 - this.nod) * (1 - Math.exp(-7 * dt));
    this.driver.rotation.z = Math.min(Math.max(this.nod, -0.3), 0.3);
    this.brakeLight.emissiveIntensity = truck.braking ? 7 : lamps * 1.6;
    this.reverseLight.emissiveIntensity = truck.reversing ? 5 : 0;
  }

  get coats(): readonly [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial] {
    return [this.main, this.cream];
  }

  mount(thing: THREE.Object3D): void {
    this.cab.add(thing);
  }
}

const x1Of = (s: VehicleSpec): number => s.nose;
