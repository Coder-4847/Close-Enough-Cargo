import * as THREE from 'three';
import { PICKUP } from '../config/tuning';
import type { Truck } from '../sim/Truck';
import { Baker, rbox, slabOf, tube, type Vec3 } from './Baker';
import { PALETTE } from './palette';
import { chrome, lamp, paint, plain } from './shading';
import { lettering } from './textures';

const HALF = 0.92;
const ARCH = 0.53;
const ARCH_Y = -0.38;

/** The pickup. Its outline matches its colliders, so cargo rests on what you see. */
export class TruckView {
  readonly group = new THREE.Group();
  /** Tail pipe in body space. */
  static readonly exhaust = { x: PICKUP.rear - 0.12, y: -0.3, z: 0.62 };
  private readonly body = new THREE.Group();
  private readonly driver = new THREE.Group();
  private readonly wheels: [THREE.Group, THREE.Group];
  private readonly springs: THREE.Mesh[] = [];
  private readonly brakeLight = new THREE.MeshStandardMaterial({ color: '#8c1d13', emissive: '#ff2d14', emissiveIntensity: 0, roughness: 0.25 });
  private readonly reverseLight = new THREE.MeshStandardMaterial({ color: '#d8d4c8', emissive: '#fff0d8', emissiveIntensity: 0, roughness: 0.25 });
  private readonly beam: THREE.SpotLight;
  private readonly red = paint(PALETTE.paint, { roughness: 0.38, clearcoat: 0.75, wear: 0.42, dirt: 0.85, dirtTop: 0.12, scale: 1 });
  private readonly cream = paint(PALETTE.cream, { roughness: 0.4, clearcoat: 0.6, wear: 0.28, dirt: 0.3, dirtTop: 0, scale: 1.3 });
  private readonly chrome = chrome();
  private readonly dark = plain('#222325', 0.85);
  private nod = 0;

  constructor() {
    this.buildBody();
    this.buildDriver();
    this.wheels = [this.buildAxle(), this.buildAxle()];
    this.group.add(this.body, ...this.wheels);
    this.buildSprings();
    this.beam = new THREE.SpotLight('#ffdf9e', 0, 34, 0.42, 0.75, 1.3);
    this.beam.position.set(PICKUP.nose, 0.15, 0.3);
    this.beam.target.position.set(PICKUP.nose + 12, -1.4, 0);
    this.body.add(this.beam, this.beam.target);
  }

  private buildBody(): void {
    const p = PICKUP;
    const b = new Baker();
    const { red, cream, dark } = this;
    const sill = p.frameBottom + 0.05;
    const dx = Math.sqrt(ARCH * ARCH - (sill - ARCH_Y) ** 2);
    const a = Math.atan2(sill - ARCH_Y, dx);

    // Bed: stepped side walls, ribs, stake pockets, plank floor, tailgate.
    const wall = new THREE.Shape();
    wall.moveTo(p.rear + 0.04, p.bedWall).lineTo(p.rear, p.bedWall - 0.08).lineTo(p.rear, sill).lineTo(p.rearAxleX - dx, sill);
    wall.absarc(p.rearAxleX, ARCH_Y, ARCH, Math.PI - a, a, true);
    wall.lineTo(p.cabRear - 0.02, sill).lineTo(p.cabRear - 0.02, p.bedWall).closePath();
    const side = slabOf(wall, 0.12, 0.035, 32);
    const length = p.cabRear - p.rear;
    const mid = (p.cabRear + p.rear) / 2;
    const plank = plain('#8a6a48', 0.92);
    const flare = new THREE.TorusGeometry(ARCH + 0.015, 0.045, 12, 48, Math.PI - a * 2);
    flare.rotateZ(a);
    for (const s of [-1, 1]) {
      const z = s * (HALF - 0.06);
      b.add(side, red, [0, 0, z]);
      b.add(rbox(length - 0.03, 0.075, 0.17, 0.034), cream, [mid, p.bedWall - 0.012, z]);
      for (const x of [p.rear + 0.32, p.cabRear - 0.22]) b.add(rbox(0.12, 0.42, 0.05, 0.02), red, [x, 0.12, s * (HALF + 0.005)]);
      b.add(rbox(length - 0.75, 0.035, 0.035, 0.016), red, [mid + 0.02, 0.24, s * (HALF + 0.004)]);
      b.add(rbox(1.16, 0.17, 0.32, 0.05), red, [p.rearAxleX, 0.085, s * (HALF - 0.24)]);
      for (const x of [p.rearAxleX, p.frontAxleX]) {
        b.add(flare, red, [x, ARCH_Y, s * (HALF + 0.005)]);
        // Dark liner behind the wheel
        const liner = new THREE.CylinderGeometry(ARCH - 0.02, ARCH - 0.02, 0.3, 28, 1, true, 0, Math.PI);
        liner.rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
        b.add(liner, this.lining, [x, ARCH_Y, s * (HALF - 0.21)]);
      }
      // Rope hooks
      for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.035, 0.01, 8, 16, Math.PI), this.chrome, [p.rear + 0.45 + i * 0.6, 0.31, s * (HALF + 0.012)], [0, 0, Math.PI]);
      // Mud flaps
      b.add(rbox(0.03, 0.3, 0.3, 0.01), dark, [p.rearAxleX - 0.6, -0.42, s * 0.76], [0, 0, -0.1]);
      b.add(rbox(0.04, 0.05, 0.31, 0.01), this.chrome, [p.rearAxleX - 0.615, -0.55, s * 0.76], [0, 0, -0.1]);
    }
    for (let i = 0; i < 9; i++) b.add(rbox(length - 0.12, 0.07, 0.172, 0.012), plank, [mid, p.bedFloor - 0.036, -0.7 + i * 0.175]);
    for (let i = 0; i < 4; i++) b.add(rbox(length - 0.12, 0.012, 0.03, 0.005), this.chrome, [mid, p.bedFloor + 0.001, -0.525 + i * 0.35]);
    b.add(rbox(0.1, p.bedWall + 0.24, HALF * 2 - 0.26, 0.035), red, [p.rear + 0.055, p.bedWall / 2 - 0.13, 0]);
    b.add(rbox(0.06, p.bedWall + 0.2, HALF * 2 - 0.26, 0.02), red, [p.cabRear - 0.04, p.bedWall / 2 - 0.1, 0]);
    b.add(rbox(0.03, 0.24, 1.2, 0.012), cream, [p.rear + 0.005, 0.14, 0]);
    // Frame rails, tank, exhaust, step
    for (const s of [-0.42, 0.42]) b.add(rbox(p.nose - p.rear - 0.35, 0.13, 0.1, 0.02), dark, [-0.15, p.frameBottom + 0.05, s]);
    b.add(tube(0.045, 1.5, 'x', 16), this.chrome, [p.rear + 0.65, -0.3, 0.62]);
    b.add(tube(0.058, 0.18, 'x', 20), this.chrome, [p.rear + 0.02, -0.3, 0.62]);
    b.add(tube(0.04, 0.02, 'x', 16), dark, [p.rear - 0.075, -0.3, 0.62]);
    b.add(rbox(1.3, 0.05, 0.16, 0.02), this.chrome, [0.32, p.frameBottom + 0.02, HALF - 0.02]);
    b.add(rbox(1.3, 0.05, 0.16, 0.02), this.chrome, [0.32, p.frameBottom + 0.02, -HALF + 0.02]);

    // Cab base, bonnet and wings
    const nose = new THREE.Shape();
    nose.moveTo(p.cabRear, sill).lineTo(p.frontAxleX - dx, sill);
    nose.absarc(p.frontAxleX, ARCH_Y, ARCH, Math.PI - a, a, true);
    nose.lineTo(p.nose - 0.06, sill + 0.02).quadraticCurveTo(p.nose, sill + 0.03, p.nose, -0.12).lineTo(p.nose, 0.12);
    nose.quadraticCurveTo(p.nose, p.hoodFront, p.nose - 0.22, p.hoodFront + 0.02);
    nose.quadraticCurveTo(1.6, p.hoodRear, p.cabFront, p.hoodRear).lineTo(p.cabRear, p.hoodRear).closePath();
    b.add(slabOf(nose, HALF * 2, 0.1, 40), red);
    // Raised bonnet centre with a chrome spear
    const bonnet = new THREE.Shape();
    bonnet.moveTo(p.cabFront - 0.02, 0.3).lineTo(p.nose - 0.12, 0.2).quadraticCurveTo(p.nose - 0.05, 0.36, p.nose - 0.32, p.hoodFront + 0.065);
    bonnet.quadraticCurveTo(1.55, p.hoodRear + 0.045, p.cabFront - 0.02, p.hoodRear + 0.045).closePath();
    b.add(slabOf(bonnet, 1.05, 0.06, 30), red);
    b.add(rbox(0.72, 0.03, 0.045, 0.014), this.chrome, [1.42, p.hoodRear + 0.036, 0], [0, 0, -0.055]);
    b.add(rbox(0.17, 0.045, 0.035, 0.016), this.chrome, [1.86, p.hoodFront + 0.115, 0], [0, 0, 0.12]);

    // Two-tone sides with a chrome strip, door gaps, handle, badge
    for (const s of [-1, 1]) {
      const z = s * (HALF + 0.004);
      b.add(rbox(p.nose - p.cabRear - 0.24, 0.036, 0.024, 0.01), this.chrome, [(p.nose + p.cabRear) / 2 - 0.02, 0.2, z]);
      const gap = plain('#4c140d', 0.9);
      for (const x of [p.cabRear + 0.07, 0.86]) b.add(rbox(0.014, 0.66, 0.012, 0.004), gap, [x, 0.12, z - s * 0.001]);
      b.add(rbox(0.79, 0.014, 0.012, 0.004), gap, [0.465, -0.215, z - s * 0.001]);
      b.add(rbox(0.17, 0.034, 0.04, 0.015), this.chrome, [0.19, 0.3, s * (HALF + 0.028)]);
      b.add(rbox(0.022, 0.05, 0.03, 0.008), this.chrome, [0.12, 0.29, s * (HALF + 0.012)]);
      // Mirror on a stalk
      b.add(tube(0.012, 0.22, 'y', 8), this.chrome, [0.86, 0.6, s * (HALF + 0.055)], [s * 0.5, 0, 0]);
      b.add(rbox(0.05, 0.2, 0.14, 0.022), this.chrome, [0.86, 0.75, s * (HALF + 0.12)]);
      // Bonnet vents and side marker
      for (let i = 0; i < 4; i++) b.add(rbox(0.13, 0.018, 0.014, 0.006), dark, [1.04, 0.05 + i * 0.045, z]);
      b.add(rbox(0.09, 0.05, 0.025, 0.012), lamp('#d9822a', '#ff9a34', 3.5, 0.12), [p.nose - 0.12, 0.08, s * (HALF - 0.0)]);
    }
    const badge = lettering('CLOSE ENOUGH', 0.7, 0.15, '#fff', PALETTE.cream, { clear: true, wear: 0.4, resolution: 420 });
    const under = lettering('CARGO CO.', 0.46, 0.13, '#fff', PALETTE.cream, { clear: true, wear: 0.4, resolution: 420 });
    for (const s of [-1, 1]) for (const [map, w, h, y] of [[badge, 0.68, 0.145, 0.085], [under, 0.42, 0.119, -0.055]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.5 }));
      m.position.set(0.465, y, s * (HALF + 0.006));
      if (s < 0) m.rotation.y = Math.PI;
      this.body.add(m);
    }

    this.buildCab(b);
    this.buildLights(b);
    this.body.add(b.build());
  }

  private readonly lining = new THREE.MeshStandardMaterial({ color: '#171615', roughness: 1, side: THREE.DoubleSide });

  /** Open pillars and thin roof, so the driver shows through real glass. */
  private buildCab(b: Baker): void {
    const p = PICKUP;
    const { cream, dark } = this;
    const base = p.hoodRear - 0.03;
    const outer = new THREE.Shape();
    outer.moveTo(p.cabRear, base).lineTo(p.cabFront - 0.02, base);
    outer.lineTo(p.cabFront - 0.34, p.roof - 0.14).quadraticCurveTo(p.cabFront - 0.41, p.roof, p.cabFront - 0.6, p.roof);
    outer.lineTo(p.cabRear + 0.16, p.roof).quadraticCurveTo(p.cabRear, p.roof, p.cabRear, p.roof - 0.16).closePath();
    const hole = new THREE.Path();
    hole.moveTo(p.cabRear + 0.13, base + 0.07).lineTo(p.cabRear + 0.13, p.roof - 0.16).quadraticCurveTo(p.cabRear + 0.13, p.roof - 0.115, p.cabRear + 0.18, p.roof - 0.115);
    hole.lineTo(p.cabFront - 0.5, p.roof - 0.115).quadraticCurveTo(p.cabFront - 0.45, p.roof - 0.12, p.cabFront - 0.43, p.roof - 0.17);
    hole.lineTo(p.cabFront - 0.15, base + 0.07).closePath();
    outer.holes.push(hole);
    const frame = slabOf(outer, 0.09, 0.03, 24);
    const w = HALF * 2 - 0.2;
    for (const s of [-1, 1]) {
      b.add(frame, cream, [0, 0, s * (w / 2 - 0.045)], [-s * 0.045, 0, 0]);
      b.add(rbox(0.028, 0.5, 0.05, 0.01), cream, [0.62, 0.76, s * (w / 2 - 0.03)], [-s * 0.045, 0, 0]);
    }
    const top = new THREE.Shape();
    top.moveTo(p.cabRear, p.roof - 0.15).quadraticCurveTo(p.cabRear, p.roof, p.cabRear + 0.16, p.roof).lineTo(p.cabFront - 0.6, p.roof);
    top.quadraticCurveTo(p.cabFront - 0.41, p.roof, p.cabFront - 0.34, p.roof - 0.14).lineTo(p.cabFront - 0.42, p.roof - 0.12).quadraticCurveTo(p.cabFront - 0.47, p.roof - 0.065, p.cabFront - 0.6, p.roof - 0.065);
    top.lineTo(p.cabRear + 0.16, p.roof - 0.065).quadraticCurveTo(p.cabRear + 0.07, p.roof - 0.07, p.cabRear + 0.07, p.roof - 0.15).closePath();
    b.add(slabOf(top, w - 0.03, 0.02, 24), cream);
    b.add(rbox(0.1, 0.12, w - 0.1, 0.03), cream, [p.cabRear + 0.05, base + 0.05, 0]);
    // Sun visor and marker lamps
    b.add(rbox(0.22, 0.03, w - 0.06, 0.014), this.red, [p.cabFront - 0.3, p.roof - 0.09, 0], [0, 0, -0.35]);
    for (const z of [-0.45, 0, 0.45]) b.add(rbox(0.09, 0.05, 0.12, 0.022), lamp('#d9822a', '#ff9a34', 5, 0.15), [p.cabFront - 0.6, p.roof - 0.005, z]);

    // Interior
    const seat = plain('#7a4a2c', 0.75);
    b.add(rbox(0.13, 0.52, 1.35, 0.05), seat, [p.cabRear + 0.2, 0.56, 0], [0, 0, 0.1]);
    b.add(rbox(0.42, 0.14, 1.35, 0.05), seat, [p.cabRear + 0.42, 0.42, 0]);
    b.add(rbox(0.2, 0.1, 1.4, 0.04), dark, [0.86, 0.5, 0]);
    b.add(new THREE.TorusGeometry(0.15, 0.015, 10, 32), dark, [0.7, 0.64, 0.38], [0, Math.PI / 2, 0.5]);

    const pane = new THREE.MeshPhysicalMaterial({
      color: '#b6d2cf', transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false,
    });
    const glazing = new Baker();
    const window = new THREE.Shape();
    window.moveTo(p.cabRear + 0.1, base + 0.04).lineTo(p.cabRear + 0.1, p.roof - 0.1).lineTo(p.cabFront - 0.45, p.roof - 0.1).lineTo(p.cabFront - 0.12, base + 0.04).closePath();
    for (const s of [-1, 1]) glazing.add(new THREE.ShapeGeometry(window), pane, [0, 0, s * (w / 2 - 0.05)], [-s * 0.045, 0, 0]);
    glazing.add(new THREE.PlaneGeometry(w - 0.12, 0.65), pane, [p.cabFront - 0.2, 0.76, 0], [0, Math.PI / 2, 0]);
    const panes = glazing.build(false);
    panes.renderOrder = 3;
    this.body.add(panes);
  }

  private buildLights(b: Baker): void {
    const p = PICKUP;
    const { dark } = this;
    // Grille
    b.add(rbox(0.05, 0.27, 1.02, 0.02), dark, [p.nose - 0.005, 0.03, 0]);
    for (let i = 0; i < 5; i++) b.add(rbox(0.04, 0.024, 1.0, 0.01), this.chrome, [p.nose + 0.022, -0.07 + i * 0.052, 0]);
    b.add(rbox(0.05, 0.3, 0.04, 0.012), this.chrome, [p.nose + 0.02, 0.03, 0]);
    const head = lamp('#fff4d6', '#ffe0a0', 11, 0.5);
    for (const s of [-1, 1]) {
      const z = s * 0.69;
      b.add(tube(0.155, 0.13, 'x', 32), this.red, [p.nose - 0.04, 0.06, z]);
      b.add(new THREE.TorusGeometry(0.135, 0.024, 12, 36), this.chrome, [p.nose + 0.03, 0.06, z], [0, Math.PI / 2, 0]);
      b.add(new THREE.SphereGeometry(0.128, 28, 16), head, [p.nose + 0.012, 0.06, z], [0, 0, 0], [0.42, 1, 1]);
      b.add(rbox(0.06, 0.07, 0.12, 0.025), lamp('#d9822a', '#ff9a34', 3.5, 0.12), [p.nose + 0.01, -0.12, z]);
      b.add(rbox(0.07, 0.21, 0.1, 0.025), this.brakeLight, [p.rear - 0.005, 0.13, s * (HALF - 0.075)]);
      b.add(rbox(0.06, 0.07, 0.09, 0.02), this.reverseLight, [p.rear - 0.004, -0.03, s * (HALF - 0.075)]);
      // Side of the tail lamp, seen from the camera
      b.add(rbox(0.07, 0.16, 0.03, 0.012), this.brakeLight, [p.rear + 0.06, 0.14, s * (HALF + 0.004)]);
    }
    // Bumpers wrap round the corners
    for (const [x, y, dir] of [[p.nose + 0.03, -0.2, 1], [p.rear - 0.03, -0.2, -1]] as const) {
      b.add(rbox(0.12, 0.14, HALF * 2 + 0.06, 0.055, 5), this.chrome, [x, y, 0]);
      for (const s of [-1, 1]) b.add(rbox(0.28, 0.14, 0.06, 0.028, 4), this.chrome, [x - dir * 0.12, y, s * (HALF + 0.015)]);
      for (const s of [-0.42, 0.42]) b.add(rbox(0.07, 0.19, 0.08, 0.03), this.chrome, [x + dir * 0.05, y + 0.02, s]);
    }
    const plate = lettering('NVR LATE', 0.42, 0.13, PALETTE.mustard, PALETTE.ink, { wear: 0.4, resolution: 260 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.12), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 }));
    m.position.set(p.rear - 0.03, -0.09, -0.3);
    m.rotation.y = -Math.PI / 2;
    this.body.add(m);
    b.add(tube(0.008, 0.62, 'y', 6), this.chrome, [0.96, 0.75, -0.78], [0, 0, 0.12]);
  }

  /** Flat cap, moustache, no concerns. */
  private buildDriver(): void {
    const b = new Baker();
    const skin = plain('#d49a70', 0.7);
    const shirt = plain('#3f6f86', 0.9);
    const cap = plain('#6d5a3c', 0.95);
    const hair = plain('#5a4634', 0.95);
    b.add(rbox(0.3, 0.42, 0.42, 0.12), shirt, [0, -0.3, 0]);
    b.add(tube(0.055, 0.12, 'y', 14), skin, [0, -0.07, 0]);
    b.add(new THREE.SphereGeometry(0.135, 28, 20), skin, [0.01, 0.06, 0], [0, 0, 0], [1, 1.1, 0.95]);
    b.add(new THREE.SphereGeometry(0.035, 14, 10), skin, [0.15, 0.045, 0]);
    b.add(rbox(0.05, 0.035, 0.13, 0.016), hair, [0.135, 0.005, 0]);
    b.add(new THREE.SphereGeometry(0.03, 12, 10), skin, [-0.01, 0.05, 0.13]);
    for (const z of [-0.055, 0.055]) b.add(new THREE.SphereGeometry(0.016, 10, 8), this.dark, [0.125, 0.09, z]);
    b.add(new THREE.SphereGeometry(0.15, 28, 14, 0, 6.3, 0, 1.45), cap, [-0.01, 0.11, 0], [0, 0, 0.06], [1.06, 0.72, 1.04]);
    b.add(rbox(0.13, 0.025, 0.2, 0.012), cap, [0.16, 0.135, 0], [0, 0, -0.16]);
    for (const z of [-0.17, 0.17]) b.add(tube(0.045, 0.32, 'x', 12, 0.038), shirt, [0.17, -0.24, z], [0, 0, 0.12]);
    for (const z of [-0.17, 0.17]) b.add(new THREE.SphereGeometry(0.045, 12, 10), skin, [0.34, -0.22, z]);
    this.driver.add(b.build());
    this.driver.position.set(0.33, 0.82, 0.38);
    this.body.add(this.driver);
  }

  private buildAxle(): THREE.Group {
    const axle = new THREE.Group();
    const r = PICKUP.wheelRadius;
    const rubber = plain('#1e1f21', 0.92);
    const rim = paint(PALETTE.cream, { wear: 0.35, dirt: 0, scale: 3, clearcoat: 0.4 });
    const b = new Baker();
    const profile = [[0.22, -0.1], [0.25, -0.13], [r - 0.07, -0.145], [r - 0.02, -0.12], [r - 0.012, -0.06], [r - 0.012, 0.06], [r - 0.02, 0.12], [r - 0.07, 0.145], [0.25, 0.13], [0.22, 0.1]].map(([x, y]) => new THREE.Vector2(x, y));
    const tyre = new THREE.LatheGeometry(profile, 56).rotateX(Math.PI / 2);
    for (const s of [-1, 1]) {
      const at = (x: number, y: number, z: number): Vec3 => [x, y, s * (0.76 + z)];
      b.add(tyre, rubber, at(0, 0, 0));
      // Tread blocks, staggered
      for (let i = 0; i < 34; i++) for (const row of [-1, 1]) {
        const t = ((i + (row > 0 ? 0.5 : 0)) / 34) * Math.PI * 2;
        b.add(new THREE.BoxGeometry(0.024, 0.052, 0.115), rubber, at(Math.cos(t) * (r - 0.012), Math.sin(t) * (r - 0.012), row * 0.066), [0, 0, t]);
      }
      // Whitewall, dish, slots and hub cap
      b.add(new THREE.RingGeometry(0.262, 0.31, 56), plain('#e6dcc4', 0.8), at(0, 0, 0.1445), [0, s > 0 ? 0 : Math.PI, 0]);
      const dish = [[0, 0.055], [0.1, 0.06], [0.145, 0.045], [0.19, 0.035], [0.215, 0.09], [0.245, 0.115], [0.252, 0.12]].map(([x, y]) => new THREE.Vector2(x, y));
      const face = new THREE.LatheGeometry(dish, 48).rotateX(Math.PI / 2);
      b.add(face, this.rimSide(rim), at(0, 0, 0), s > 0 ? [0, 0, 0] : [0, Math.PI, 0]);
      for (let i = 0; i < 8; i++) {
        const t = (i / 8) * Math.PI * 2;
        b.add(rbox(0.045, 0.062, 0.02, 0.009), this.dark, at(Math.cos(t) * 0.178, Math.sin(t) * 0.178, 0.034), [0, 0, t]);
      }
      for (let i = 0; i < 5; i++) {
        const t = (i / 5) * Math.PI * 2 + 0.3;
        b.add(tube(0.014, 0.03, 'z', 6), this.chrome, at(Math.cos(t) * 0.118, Math.sin(t) * 0.118, 0.063));
      }
      b.add(new THREE.SphereGeometry(0.078, 28, 16), this.chrome, at(0, 0, 0.058), [0, 0, 0], [1, 1, 0.6]);
      // A chip of red on the cap makes slow rolling easy to read.
      b.add(rbox(0.05, 0.018, 0.012, 0.005), this.red, at(0.032, 0, 0.099));
    }
    b.add(tube(0.05, 1.45, 'z', 16), this.dark);
    b.add(new THREE.SphereGeometry(0.15, 24, 16), this.dark, [0, 0, 0], [0, 0, 0], [1, 1, 1.1]);
    axle.add(b.build());
    return axle;
  }

  private rimSide(m: THREE.Material): THREE.Material {
    m.side = THREE.DoubleSide;
    return m;
  }

  /** Coil springs that really squash between axle and frame. */
  private buildSprings(): void {
    const coil = new THREE.CatmullRomCurve3(Array.from({ length: 80 }, (_, i) => {
      const t = i / 79;
      return new THREE.Vector3(Math.cos(t * Math.PI * 12) * 0.075, t - 0.5, Math.sin(t * Math.PI * 12) * 0.075);
    }));
    const g = new THREE.TubeGeometry(coil, 110, 0.014, 5);
    const m = paint(PALETTE.mustard, { wear: 0.6, dirt: 0.4, scale: 4 });
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(g, m);
      s.castShadow = true;
      this.springs.push(s);
      this.group.add(s);
    }
  }

  update(truck: Truck, alpha: number, dt: number, lamps: number): void {
    const pose = truck.chassis.pose(alpha);
    this.body.position.set(pose.x, pose.y, 0);
    this.body.rotation.z = pose.angle;
    const cos = Math.cos(pose.angle);
    const sin = Math.sin(pose.angle);
    const up = new THREE.Vector3(0, 1, 0);
    truck.axles.forEach((axle, i) => {
      const wheel = this.wheels[i];
      if (!wheel) return;
      const p = axle.tracked.pose(alpha);
      wheel.position.set(p.x, p.y, 0);
      wheel.rotation.z = p.angle;
      const mountX = i === 0 ? PICKUP.rearAxleX : PICKUP.frontAxleX;
      const top = new THREE.Vector3(pose.x + mountX * cos - 0.06 * sin, pose.y + mountX * sin + 0.06 * cos, 0);
      const base = new THREE.Vector3(p.x, p.y, 0);
      for (const s of [0, 1]) {
        const spring = this.springs[i * 2 + s];
        if (!spring) continue;
        const d = top.clone().sub(base);
        spring.position.copy(top).add(base).multiplyScalar(0.5);
        spring.position.z = s ? 0.52 : -0.52;
        spring.scale.set(1, Math.max(d.length(), 0.05), 1);
        spring.quaternion.setFromUnitVectors(up, d.normalize());
      }
    });
    // The driver sways against the truck's pitch.
    this.nod += (-truck.chassis.body.getAngularVelocity() * 0.09 - this.nod) * (1 - Math.exp(-9 * dt));
    this.driver.rotation.z = Math.min(Math.max(this.nod, -0.3), 0.3);
    this.brakeLight.emissiveIntensity = truck.braking ? 7 : lamps * 1.6;
    this.reverseLight.emissiveIntensity = truck.reversing ? 5 : 0;
    this.beam.intensity = lamps * 90;
  }
}
