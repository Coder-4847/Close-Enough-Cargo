import * as THREE from 'three';
import type { TrinketId } from '../company/style';
import { Baker, rbox, slabOf, tube, type Vec3 } from './Baker';
import { PALETTE } from './palette';
import { chrome, paint, plain } from './shading';

const ball = (r = 1, n = 22): THREE.BufferGeometry => new THREE.SphereGeometry(r, n, Math.round(n * 0.7));

function duck(b: Baker, coat: THREE.Material, bill: THREE.Material): void {
  const eye = plain('#15120f', 0.15);
  b.add(ball(), coat, [0, 0.17, 0], [0, 0, 0.08], [0.25, 0.165, 0.19]);
  b.add(new THREE.ConeGeometry(0.09, 0.17, 16), coat, [-0.24, 0.25, 0], [0, 0, 0.85], [1, 1, 1.1]);
  b.add(ball(), coat, [0.13, 0.4, 0], [0, 0, 0], [0.14, 0.135, 0.135]);
  b.add(ball(), bill, [0.275, 0.385, 0], [0, 0, 0], [0.075, 0.022, 0.065]);
  b.add(ball(), bill, [0.262, 0.366, 0], [0, 0, 0], [0.055, 0.016, 0.05]);
  for (const s of [-1, 1]) {
    b.add(ball(), coat, [-0.04, 0.2, s * 0.165], [s * 0.2, 0, 0.25], [0.14, 0.08, 0.045]);
    b.add(ball(0.02, 10), eye, [0.21, 0.44, s * 0.092]);
  }
}

/** Bits for the roof. A child named `moves` spins, flaps or wobbles. */
export function trinket(id: TrinketId): THREE.Group | null {
  if (id === 'none') return null;
  const b = new Baker();
  const m = new Baker();
  const steel = chrome('#d5d6d2', 0.2);
  const red = paint(PALETTE.paint, { clearcoat: 0.6, wear: 0.1 });
  let joint: Vec3 = [0, 0, 0];
  if (id === 'duck') duck(m, plain('#e9b62c', 0.35), plain('#d8622a', 0.4));
  if (id === 'swan') {
    duck(m, chrome('#e8b64a', 0.22), chrome('#c98a2c', 0.3));
    b.add(tube(0.24, 0.05, 'y', 32), plain('#3a2516', 0.5), [0, 0.02, 0]);
  }
  if (id === 'flag') {
    b.add(tube(0.016, 0.95, 'y', 10), steel, [0, 0.47, 0]);
    b.add(ball(0.03, 12), steel, [0, 0.96, 0]);
    b.add(tube(0.06, 0.03, 'y', 16), steel, [0, 0.015, 0]);
    const cloth = new THREE.Shape([[0, 0.15], [-0.62, 0], [0, -0.15]].map(([x, y]) => new THREE.Vector2(x, y)));
    const stripe = new THREE.Shape([[0, 0.055], [-0.22, 0.0], [0, -0.055]].map(([x, y]) => new THREE.Vector2(x, y)));
    m.add(slabOf(cloth, 0.012, 0.002), red);
    for (const z of [-0.009, 0.009]) m.add(slabOf(stripe, 0.004, 0), plain(PALETTE.cream, 0.9), [0, 0, z]);
    joint = [0, 0.78, 0];
  }
  if (id === 'antlers') {
    const horn = plain('#a5825a', 0.7);
    b.add(rbox(0.16, 0.06, 0.5, 0.02), plain('#5a3d26', 0.8), [0, 0.03, 0]);
    for (const s of [-1, 1]) {
      const beam = new THREE.CatmullRomCurve3([[0, 0.05, 0.14], [-0.06, 0.24, 0.3], [-0.12, 0.42, 0.44], [0, 0.66, 0.5]].map(([x, y, z]) => new THREE.Vector3(x, y, (z as number) * s)));
      b.add(new THREE.TubeGeometry(beam, 18, 0.03, 8), horn);
      for (const [t, x, y, z] of [[0.35, 0.22, 0.16, 0.02], [0.62, 0.24, 0.18, 0.04], [0.85, 0.2, 0.14, -0.02]] as const) {
        const p = beam.getPoint(t);
        const end = new THREE.Vector3(p.x + x, p.y + y, p.z + z * s);
        b.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p, new THREE.Vector3(p.x + x * 0.8, p.y + y * 0.2, p.z), end), 10, 0.02, 7), horn);
        b.add(ball(0.02, 8), horn, [end.x, end.y, end.z]);
      }
      const top = beam.getPoint(1);
      b.add(ball(0.03, 8), horn, [top.x, top.y, top.z]);
    }
  }
  if (id === 'propeller') {
    const hues = [red, plain('#d59a2e', 0.6), plain('#3c6f73', 0.6), plain('#f1e8d2', 0.7)];
    for (let i = 0; i < 8; i++) {
      const cap = new THREE.SphereGeometry(0.27, 6, 12, (i / 8) * Math.PI * 2, Math.PI / 4, 0, Math.PI / 2);
      b.add(cap, hues[i % 4] as THREE.Material, [0, 0, 0], [0, 0, 0], [1, 0.8, 1]);
    }
    b.add(new THREE.TorusGeometry(0.27, 0.022, 8, 36), hues[3] as THREE.Material, [0, 0.015, 0], [Math.PI / 2, 0, 0]);
    b.add(tube(0.014, 0.16, 'y', 8), steel, [0, 0.28, 0]);
    for (const s of [-1, 1]) m.add(rbox(0.26, 0.016, 0.075, 0.007), s > 0 ? red : (hues[1] as THREE.Material), [s * 0.14, 0, 0], [s * 0.45, 0, 0]);
    m.add(ball(0.032, 12), steel);
    joint = [0, 0.37, 0];
  }
  if (id === 'gnome') {
    const skin = plain('#d9a07a', 0.7);
    const beard = plain('#f3efe6', 0.95);
    const coat = plain('#3c6f73', 0.7);
    const boot = plain('#33241a', 0.6);
    m.add(new THREE.CylinderGeometry(0.1, 0.17, 0.3, 20), coat, [0, 0.22, 0]);
    m.add(new THREE.TorusGeometry(0.145, 0.018, 8, 24), boot, [0, 0.2, 0], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      m.add(ball(), boot, [0.06, 0.045, s * 0.075], [0, 0, 0], [0.1, 0.05, 0.055]);
      m.add(tube(0.034, 0.2, 'y', 10), coat, [0.05, 0.27, s * 0.135], [0, 0, 0.7]);
      m.add(ball(0.036, 10), skin, [0.13, 0.215, s * 0.13]);
      m.add(ball(0.014, 8), boot, [0.1, 0.46, s * 0.042]);
    }
    m.add(ball(), skin, [0.01, 0.44, 0], [0, 0, 0], [0.105, 0.1, 0.1]);
    m.add(ball(0.028, 10), skin, [0.12, 0.43, 0]);
    m.add(ball(), beard, [0.065, 0.35, 0], [0, 0, 0.15], [0.075, 0.13, 0.095]);
    m.add(new THREE.ConeGeometry(0.12, 0.33, 22), red, [-0.02, 0.63, 0], [0, 0, 0.16]);
    m.add(new THREE.TorusGeometry(0.105, 0.02, 8, 24), red, [0, 0.49, 0], [Math.PI / 2, 0.1, 0]);
  }
  const g = b.build();
  const moves = m.build();
  moves.name = 'moves';
  moves.position.set(...joint);
  g.add(moves);
  return g;
}

/** Keeps it lively. `speed` is in m/s along the road. */
export function wiggle(g: THREE.Group, id: TrinketId, speed: number, bump: number, time: number, dt: number): void {
  const part = g.getObjectByName('moves');
  if (!part) return;
  const fast = Math.min(Math.abs(speed) / 14, 1.4);
  if (id === 'propeller') part.rotation.y += (0.6 + speed * 1.8) * dt;
  else if (id === 'flag') part.rotation.set(0, Math.sin(time * (3 + fast * 9)) * (0.16 + fast * 0.12), -0.35 * (1 - Math.min(fast * 1.4, 1)) * -1);
  else {
    // Loose on its bolts
    part.rotation.z += (Math.min(Math.max(bump * 0.02, -0.12), 0.12) + Math.sin(time * 11) * 0.012 * fast - part.rotation.z) * (1 - Math.exp(-10 * dt));
  }
}
