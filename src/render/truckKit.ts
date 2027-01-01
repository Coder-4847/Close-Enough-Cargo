import * as THREE from 'three';
import type { Upgrades } from '../company/upgrades';
import { PICKUP, type PickupShape } from '../config/tuning';
import { Baker, rbox, slabOf, tube, type Vec3 } from './Baker';
import { PALETTE } from './palette';
import { lamp, paint, plain } from './shading';

export const HALF = 0.92;

/** Paint and metal shared by the truck and everything bolted to it. */
export interface TruckMaterials {
  readonly red: THREE.Material;
  readonly cream: THREE.Material;
  readonly chrome: THREE.Material;
  readonly dark: THREE.Material;
}

const steel = plain('#8d9190', 0.42, 0.75);
const wood = plain('#a9834f', 0.88);
const yellow = paint(PALETTE.mustard, { wear: 0.35, dirt: 0.3, scale: 3 });
const rubber = plain('#1e1f21', 0.92);
const caliper = paint('#c8321f', { wear: 0.05, dirt: 0.1, scale: 4, clearcoat: 0.6 });

/** Parts fixed to the body: every upgrade level adds or swaps something you can see. */
export function bodyKit(u: Readonly<Upgrades>, m: TruckMaterials, p: PickupShape = PICKUP): THREE.Group {
  const b = new Baker();
  const { chrome, dark, red, cream } = m;

  // Engine
  if (u.engine >= 1) {
    b.add(tube(0.085, 0.34, 'x', 24), chrome, [p.rear + 0.0, -0.3, 0.62]);
    b.add(tube(0.066, 0.03, 'x', 20), dark, [p.rear - 0.165, -0.3, 0.62]);
  }
  if (u.engine >= 2 && u.engine < 5) {
    const scoop = new THREE.Shape();
    scoop.moveTo(-0.38, 0).quadraticCurveTo(-0.1, 0.17, 0.2, 0.19).lineTo(0.24, 0.02).lineTo(0.2, 0).closePath();
    b.add(slabOf(scoop, 0.56, 0.03), red, [1.42, p.hoodRear + 0.02, 0], [0, 0, -0.05]);
    b.add(rbox(0.03, 0.12, 0.44, 0.012), dark, [1.655, p.hoodRear + 0.09, 0]);
  }
  if (u.engine >= 3) {
    for (const s of [-1, 1]) {
      const z = s * (HALF + 0.06);
      b.add(tube(0.052, 1.42, 'x', 18), chrome, [0.24, -0.235, z]);
      b.add(new THREE.SphereGeometry(0.052, 16, 12), chrome, [0.95, -0.235, z]);
      b.add(tube(0.06, 0.12, 'x', 18), chrome, [-0.5, -0.235, z]);
      b.add(rbox(0.86, 0.085, 0.03, 0.012), steel, [0.3, -0.2, z + s * 0.045]);
      for (let i = 0; i < 6; i++) b.add(rbox(0.07, 0.05, 0.01, 0.004), dark, [0 + i * 0.12, -0.2, z + s * 0.063]);
    }
  }
  if (u.engine >= 4) {
    for (const s of [-1, 1]) {
      b.add(tube(0.05, 1.42, 'y', 20), chrome, [-0.16, 0.98, s * 0.88]);
      b.add(tube(0.064, 0.62, 'y', 20), steel, [-0.16, 0.86, s * 0.88]);
      b.add(tube(0.052, 0.2, 'y', 20), chrome, [-0.2, 1.74, s * 0.88], [0, 0, 0.45]);
    }
  }
  if (u.engine >= 5) {
    // Supercharger standing through the bonnet
    b.add(rbox(0.62, 0.2, 0.44, 0.03), steel, [1.42, p.hoodRear + 0.13, 0]);
    for (let i = 0; i < 6; i++) b.add(rbox(0.035, 0.21, 0.47, 0.01), chrome, [1.18 + i * 0.096, p.hoodRear + 0.13, 0]);
    b.add(tube(0.11, 0.09, 'x', 28), chrome, [1.79, p.hoodRear + 0.14, 0]);
    b.add(rbox(0.36, 0.11, 0.3, 0.03), dark, [1.42, p.hoodRear + 0.27, 0]);
    const mouth = new THREE.Shape();
    mouth.moveTo(-0.22, 0).lineTo(-0.16, 0.2).quadraticCurveTo(0, 0.25, 0.2, 0.23).lineTo(0.22, 0).closePath();
    b.add(slabOf(mouth, 0.42, 0.03), red, [1.42, p.hoodRear + 0.31, 0]);
    for (const z of [-0.12, 0, 0.12]) b.add(tube(0.052, 0.03, 'x', 20), dark, [1.635, p.hoodRear + 0.42, z]);
  }

  // Suspension: a skid plate and long arms
  if (u.suspension >= 3) {
    b.add(rbox(0.5, 0.035, 1.1, 0.015), steel, [p.nose - 0.22, p.frameBottom - 0.02, 0], [0, 0, 0.3]);
    for (const s of [-1, 1]) b.add(rbox(0.07, 0.17, 0.05, 0.012), red, [p.nose + 0.06, -0.33, s * 0.5]);
  }
  if (u.suspension >= 5) {
    for (const s of [-1, 1]) {
      b.add(tube(0.032, 1.05, 'x', 14), yellow, [-0.62, -0.47, s * 0.6], [0, 0, 0.28]);
      b.add(tube(0.032, 0.85, 'x', 14), yellow, [0.98, -0.47, s * 0.6], [0, 0, -0.32]);
    }
  }

  // Brakes: an extra lamp on the cab once they're worth warning people about
  if (u.brakes >= 4) b.add(rbox(0.05, 0.07, 0.5, 0.02), lamp('#8c1d13', '#ff3a20', 3, 0.3), [p.cabRear + 0.02, p.roof - 0.06, 0]);

  // Capacity
  const gate = p.bedWall + u.capacity * 0.05;
  const mid = (p.rear + p.cabRear) / 2;
  const length = p.cabRear - p.rear;
  if (u.capacity >= 1) {
    b.add(rbox(0.1, gate - p.bedWall + 0.06, HALF * 2 - 0.26, 0.03), cream, [p.rear + 0.055, (gate + p.bedWall) / 2 - 0.02, 0]);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) b.add(rbox(1.0 - i * 0.24, 0.028, 0.09, 0.008), steel, [p.rearAxleX, -0.5 + i * 0.036, s * 0.56]);
      b.add(rbox(0.07, 0.17, 0.12, 0.015), yellow, [p.rearAxleX, -0.46, s * 0.56]);
    }
  }
  if (u.capacity >= 2) {
    const h = gate + (u.capacity >= 3 ? 0.06 : 0.03);
    for (const s of [-1, 1]) {
      const z = s * (HALF - 0.06);
      b.add(tube(0.026, length - 0.12, 'x', 14), chrome, [mid, h, z]);
      for (let i = 0; i < 4; i++) b.add(tube(0.02, h - p.bedWall + 0.06, 'y', 10), chrome, [p.rear + 0.12 + i * ((length - 0.24) / 3), (h + p.bedWall) / 2 - 0.02, z]);
      if (u.capacity >= 3) b.add(rbox(length - 0.14, 0.075, 0.035, 0.012), wood, [mid, p.bedWall + (h - p.bedWall) * 0.52, z]);
    }
  }
  if (u.capacity >= 4) {
    for (const s of [-1, 1]) {
      b.add(rbox(2.0, 0.09, 0.05, 0.015), yellow, [0.2, p.frameBottom - 0.0, s * 0.72]);
    }
  }
  if (u.capacity >= 5) {
    // Headboard guard behind the cab
    for (const z of [-0.78, -0.39, 0, 0.39, 0.78]) b.add(tube(0.028, p.roof - 0.02, 'y', 12), yellow, [p.cabRear - 0.055, p.roof / 2 + 0.12, z]);
    for (const y of [0.62, p.roof + 0.13]) b.add(tube(0.034, 1.66, 'z', 14), yellow, [p.cabRear - 0.055, y, 0]);
    for (const s of [-1, 1]) b.add(tube(0.028, 0.62, 'x', 12), yellow, [p.cabRear + 0.22, p.roof + 0.13, s * 0.78]);
    b.add(tube(0.028, 1.56, 'z', 12), yellow, [p.cabRear + 0.52, p.roof + 0.13, 0]);
  }

  // Straps not in use hang coiled on the bed side
  if (u.straps >= 1) {
    const webbing = plain(STRAP_COLOUR[u.straps] ?? '#c9a26a', 0.85, u.straps >= 5 ? 0.6 : 0);
    for (let i = 0; i < Math.min(u.straps, 3); i++) {
      const x = p.cabRear - 0.17 - i * 0.17;
      b.add(new THREE.TorusGeometry(0.062, 0.017, 8, 22), webbing, [x, 0.13, HALF + 0.03]);
      b.add(rbox(0.035, 0.05, 0.03, 0.008), chrome, [x, 0.21, HALF + 0.03]);
    }
  }
  return b.build();
}

export const STRAP_COLOUR: readonly string[] = ['', '#b99867', '#3f6f86', '#d8902c', '#d8902c', '#a7abaa'];

/** One axle with both wheels. Tyres change with grip, what's behind the rims with brakes. */
export function buildAxle(m: TruckMaterials, rim: THREE.Material, grip: number, brakes: number): THREE.Group {
  const axle = new THREE.Group();
  const { chrome, dark } = m;
  const r = PICKUP.wheelRadius;
  const b = new Baker();
  // Wider and blockier with each level, but never taller: the wheel you see is the wheel that rolls.
  const wide = 0.145 + Math.max(grip - 1, 0) * 0.016;
  const lug = [0.012, 0.024, 0.032, 0.038, 0.05, 0.062][grip] ?? 0.024;
  const count = [40, 34, 30, 28, 22, 18][grip] ?? 34;
  const core = r - lug * 0.55;
  const profile = [[0.22, -wide * 0.7], [0.25, -wide * 0.9], [core - 0.06, -wide], [core - 0.012, -wide * 0.84], [core, -wide * 0.42], [core, wide * 0.42], [core - 0.012, wide * 0.84], [core - 0.06, wide], [0.25, wide * 0.9], [0.22, wide * 0.7]].map(([x, y]) => new THREE.Vector2(x, y));
  const tyre = new THREE.LatheGeometry(profile, 56).rotateX(Math.PI / 2);
  const block = new THREE.BoxGeometry(lug, 0.052 + grip * 0.007, wide * 0.8);
  const open = brakes >= 3;
  for (const s of [-1, 1]) {
    const at = (x: number, y: number, z: number): Vec3 => [x, y, s * (0.76 + z)];
    b.add(tyre, rubber, at(0, 0, 0));
    for (let i = 0; i < count; i++) for (const row of [-1, 1]) {
      const t = ((i + (row > 0 ? 0.5 : 0)) / count) * Math.PI * 2;
      const mid = r - lug / 2;
      b.add(block, rubber, at(Math.cos(t) * mid, Math.sin(t) * mid, row * wide * 0.46), [0, 0, t]);
      // Shoulder lugs on serious tyres
      if (grip >= 3) b.add(new THREE.BoxGeometry(0.06, 0.05, 0.03), rubber, at(Math.cos(t) * (r - 0.055), Math.sin(t) * (r - 0.055), row * wide * 0.97), [0, 0, t]);
    }
    const face = wide + 0.0005;
    const turn: Vec3 = [0, s > 0 ? 0 : Math.PI, 0];
    if (grip < 3) b.add(new THREE.RingGeometry(0.262, grip === 0 ? 0.31 : 0.292, 56), plain('#e6dcc4', 0.8), at(0, 0, face), turn);
    else b.add(new THREE.RingGeometry(0.3, 0.312, 56), plain('#e6dcc4', 0.8), at(0, 0, face), turn);

    const out = wide - 0.145;
    if (open) {
      // Five-spoke rims, so the discs show.
      const barrel = [[0.236, -0.02], [0.24, 0.11], [0.252, 0.125]].map(([x, y]) => new THREE.Vector2(x, y! + out));
      b.add(new THREE.LatheGeometry(barrel, 48).rotateX(Math.PI / 2), rim, at(0, 0, 0), turn);
      for (let i = 0; i < 5; i++) {
        const t = (i / 5) * Math.PI * 2;
        b.add(rbox(0.19, 0.062, 0.03, 0.013), rim, at(Math.cos(t) * 0.15, Math.sin(t) * 0.15, 0.085 + out), [0, 0, t]);
      }
      b.add(tube(0.082, 0.05, 'z', 28), rim, at(0, 0, 0.085 + out));
    } else {
      const dish = [[0, 0.055], [0.1, 0.06], [0.145, 0.045], [0.19, 0.035], [0.215, 0.09], [0.245, 0.115], [0.252, 0.12]].map(([x, y]) => new THREE.Vector2(x, y! + out));
      b.add(new THREE.LatheGeometry(dish, 48).rotateX(Math.PI / 2), rim, at(0, 0, 0), turn);
      for (let i = 0; i < 8; i++) {
        const t = (i / 8) * Math.PI * 2;
        b.add(rbox(0.045, 0.062, 0.02, 0.009), brakes === 0 ? dark : caliper, at(Math.cos(t) * 0.178, Math.sin(t) * 0.178, 0.034 + out), [0, 0, t]);
      }
      // Finned drums stand proud of the rim
      if (brakes === 2) for (let i = 0; i < 20; i++) {
        const t = (i / 20) * Math.PI * 2;
        b.add(rbox(0.05, 0.009, 0.045, 0.003), steel, at(Math.cos(t) * 0.112, Math.sin(t) * 0.112, 0.07 + out), [0, 0, t]);
      }
    }
    for (let i = 0; i < 5; i++) {
      const t = (i / 5) * Math.PI * 2 + 0.3;
      const reach = open ? 0.058 : 0.118;
      b.add(tube(0.014, 0.03, 'z', 6), chrome, at(Math.cos(t) * reach, Math.sin(t) * reach, (open ? 0.115 : 0.063) + out));
    }
    b.add(new THREE.SphereGeometry(open ? 0.038 : 0.078, 28, 16), chrome, at(0, 0, (open ? 0.108 : 0.058) + out), [0, 0, 0], [1, 1, 0.6]);
    // A chip of red on the cap makes slow rolling easy to read.
    b.add(rbox(0.05, 0.018, 0.012, 0.005), m.red, at(open ? 0.02 : 0.032, 0, (open ? 0.131 : 0.099) + out));
  }
  b.add(tube(0.05, 1.45, 'z', 16), dark);
  b.add(new THREE.SphereGeometry(0.15, 24, 16), dark, [0, 0, 0], [0, 0, 0], [1, 1, 1.1]);
  axle.add(b.build());
  return axle;
}

/** Discs and calipers follow the axle but don't spin with it. */
export function buildDiscs(brakes: number, front: boolean, m: TruckMaterials): THREE.Group | null {
  if (brakes < (front ? 3 : 4)) return null;
  const b = new Baker();
  const big = brakes >= 5;
  for (const s of [-1, 1]) {
    b.add(tube(0.19, 0.024, 'z', 48), m.chrome, [0, 0, s * 0.79]);
    b.add(tube(0.1, 0.03, 'z', 28), m.dark, [0, 0, s * 0.793]);
    const shape = new THREE.Shape();
    const [a0, a1] = big ? [0.35, 1.75] : [0.6, 1.5];
    shape.absarc(0, 0, 0.212, a0, a1, false);
    shape.absarc(0, 0, 0.115, a1, a0, true);
    b.add(slabOf(shape, big ? 0.09 : 0.07, 0.015), caliper, [0, 0, s * 0.795]);
  }
  return b.build();
}
