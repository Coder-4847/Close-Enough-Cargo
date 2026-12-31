import * as THREE from 'three';
import { type Baker, hash, rbox, slabOf, tube } from './Baker';
import { PALETTE } from './palette';
import { chrome, glass, lamp, paint, plain } from './shading';

/** Materials and helpers the yard shares with its extensions. */
export interface StageTools {
  readonly b: Baker;
  readonly cream: THREE.Material;
  readonly red: THREE.Material;
  readonly dark: THREE.Material;
  readonly concrete: THREE.Material;
  readonly pane: THREE.Material;
  readonly bulb: THREE.Material;
  readonly window: (x: number, y: number, z: number, w: number, h: number) => void;
  readonly swanNeck: (x: number, y: number, z: number) => void;
  readonly face: (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, clear?: boolean) => void;
  readonly lettering: (text: string, w: number, h: number, back: string, front: string) => THREE.Texture;
}

const teal = paint(PALETTE.teal, { wear: 0.4, dirt: 0.2, scale: 1.3, dirtTop: -9 });

/** Level 1 only: boards over the panes, weeds and a bucket under the leak. */
export function neglect(t: StageTools, x: number, y: number, front: number): void {
  const { b } = t;
  const board = plain('#9c7f58', 0.95);
  for (const [k, wx] of [-5.05, -3.2].entries()) {
    for (let i = 0; i < 3; i++) b.add(rbox(1.72, 0.27, 0.05, 0.012), board, [x + wx, y + 2.0 + i * 0.36, front + 0.16], [0, 0, (hash(i + k * 3) - 0.5) * 0.22]);
  }
  b.add(tube(0.17, 0.3, 'y', 20, 0.21), plain('#8b9091', 0.5, 0.6), [x + 0.55, y + 0.17, front + 0.6]);
  const leaf = plain('#6f8a3c', 0.9);
  for (let i = 0; i < 26; i++) b.add(new THREE.ConeGeometry(0.035, 0.25 + hash(i) * 0.4, 4), leaf, [x - 6 + hash(i + 0.3) * 6.6, y + 0.14, front + 0.14 + hash(i + 0.6) * 0.2], [0, 0, (hash(i + 0.9) - 0.5) * 0.9]);
}

/** Level 3: a second workshop bay beside the garage. */
export function secondBay(t: StageTools, x: number, y: number, z: number): void {
  const { b } = t;
  const front = z + 2.5;
  const w = 4.7;
  const wall = paint('#d9c7a2', { wear: 0, dirt: 0.5, dirtTop: y + 1.0, roughness: 0.85, scale: 0.7 });
  b.add(rbox(w, 3.9, 4.9, 0.03), wall, [x, y + 1.9, z]);
  b.add(rbox(w + 0.2, 0.3, 5.1, 0.06), t.red, [x, y + 3.92, z]);
  b.add(rbox(w + 0.06, 0.5, 5, 0.03), plain('#9c5a41', 0.95), [x, y + 0.24, z]);
  b.add(rbox(3.5, 3.05, 0.1, 0.03), t.cream, [x - 0.1, y + 1.5, front]);
  const slat = paint('#92a59b', { wear: 0.4, dirt: 0.35, dirtTop: y + 0.6, metalness: 0.2, scale: 1.5 });
  for (let i = 0; i < 12; i++) b.add(rbox(3.2, 0.225, 0.09, 0.04), slat, [x - 0.1, y + 0.15 + i * 0.24, front + 0.05]);
  b.add(rbox(0.4, 0.08, 0.08, 0.02), chrome(), [x - 0.1, y + 0.55, front + 0.12]);
  t.face(t.lettering('BAY 2', 1.3, 0.42, PALETTE.cream, PALETTE.paintDark), 1.3, 0.42, x - 0.1, y + 3.42, front + 0.02);
  t.swanNeck(x - 0.1, y + 3.7, front + 0.02);
  // Tool chest and a stack of spare wheels outside
  b.add(rbox(0.75, 0.85, 0.45, 0.04), t.red, [x + 1.98, y + 0.45, front + 0.32]);
  for (let i = 0; i < 4; i++) b.add(rbox(0.6, 0.02, 0.02, 0.008), chrome(), [x + 1.98, y + 0.24 + i * 0.17, front + 0.56]);
}

/** Level 4: the office on top of bay two, with a balcony and an outside stair. */
export function office(t: StageTools, x: number, y: number, z: number): void {
  const { b } = t;
  const base = y + 4.07;
  const front = z + 1.5;
  const wall = paint('#b9c8b4', { wear: 0, dirt: 0.25, dirtTop: base + 0.5, roughness: 0.85, scale: 0.7 });
  b.add(rbox(4.2, 2.3, 3.4, 0.03), wall, [x, base + 1.15, z - 0.2]);
  const roof = new THREE.Shape();
  roof.moveTo(-2.45, 0).lineTo(0, 0.85).lineTo(2.45, 0).lineTo(2.45, -0.14).lineTo(0, 0.68).lineTo(-2.45, -0.14).closePath();
  b.add(slabOf(roof, 3.9, 0.03), t.red, [x, base + 2.36, z - 0.2]);
  const gable = new THREE.Shape();
  gable.moveTo(-2.08, 0).lineTo(0, 0.72).lineTo(2.08, 0).closePath();
  b.add(slabOf(gable, 3.3, 0.01), wall, [x, base + 2.24, z - 0.2]);
  for (const wx of [-1.15, 0.35]) t.window(x + wx, base + 1.25, front + 0.02, 1.15, 1.05);
  b.add(rbox(0.85, 1.95, 0.1, 0.03), t.cream, [x + 1.5, base + 0.98, front + 0.02]);
  b.add(rbox(0.68, 1.78, 0.1, 0.03), teal, [x + 1.5, base + 0.92, front + 0.05]);
  // Balcony rail
  for (let i = 0; i < 16; i++) b.add(rbox(0.035, 0.75, 0.035, 0.01, 1), t.dark, [x - 2.2 + i * 0.293, base + 0.42, front + 0.95]);
  b.add(rbox(4.5, 0.06, 0.07, 0.02), t.dark, [x, base + 0.82, front + 0.95]);
  // Window boxes and a flag that has seen some weather
  const petals = [plain('#d8584a', 0.7), plain('#e3b341', 0.7), plain('#f1e7d2', 0.7)];
  for (const wx of [-1.15, 0.35]) {
    b.add(rbox(1.15, 0.18, 0.22, 0.02), t.red, [x + wx, base + 0.52, front + 0.2]);
    for (let i = 0; i < 11; i++) b.add(new THREE.SphereGeometry(0.055 + hash(i) * 0.03, 10, 8), petals[i % 3]!, [x + wx - 0.5 + i * 0.1, base + 0.67 + hash(i + 0.4) * 0.06, front + 0.2]);
  }
  b.add(tube(0.03, 2.4, 'y', 10), t.cream, [x + 1.95, base + 3.4, z + 0.6]);
  b.add(new THREE.SphereGeometry(0.06, 14, 10), chrome('#d8b25a', 0.25), [x + 1.95, base + 4.62, z + 0.6]);
  const flag = new THREE.PlaneGeometry(1.15, 0.62, 14, 4);
  const at = flag.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setZ(i, Math.sin(at.getX(i) * 5) * 0.09);
  flag.computeVertexNormals();
  const cloth = new THREE.MeshStandardMaterial({ color: PALETTE.paint, roughness: 0.9, side: THREE.DoubleSide });
  b.add(flag, cloth, [x + 2.55, base + 4.22, z + 0.6]);
}

/** Level 5: a warehouse across the yard, with a van waiting for a job. */
export function warehouse(t: StageTools, x: number, y: number, z: number, name: string): void {
  const { b } = t;
  const front = z + 2.6;
  const tin = paint('#7f9a94', { wear: 0.35, dirt: 0.5, dirtTop: y + 1.2, metalness: 0.15, scale: 0.8 });
  const w = 9;
  b.add(rbox(w, 4.3, 5.2, 0.03), tin, [x, y + 2.1, z]);
  // Corrugated front
  for (let i = 0; i < 44; i++) b.add(rbox(0.07, 4.1, 0.05, 0.02, 1), tin, [x - w / 2 + 0.13 + i * 0.2035, y + 2.1, front + 0.01]);
  const roof = new THREE.Shape();
  roof.moveTo(-w / 2 - 0.3, 0).lineTo(0, 1.5).lineTo(w / 2 + 0.3, 0).lineTo(w / 2 + 0.3, -0.18).lineTo(-w / 2 - 0.3, -0.18).closePath();
  b.add(slabOf(roof, 5.7, 0.04), t.red, [x, y + 4.4, z]);
  b.add(rbox(3.9, 3.4, 0.12, 0.03), t.cream, [x - 1.6, y + 1.7, front + 0.06]);
  b.add(rbox(3.55, 3.2, 0.12, 0.02), plain('#2b2723', 0.95), [x - 1.6, y + 1.6, front + 0.08]);
  // Shelves of parcels, just inside
  const box = plain('#b98e58', 0.92);
  const box2 = plain('#a57b48', 0.92);
  for (let r = 0; r < 3; r++) {
    b.add(rbox(3.3, 0.07, 0.12, 0.02), t.dark, [x - 1.6, y + 0.35 + r * 0.95, front + 0.17]);
    for (let i = 0; i < 6; i++) {
      const h = 0.35 + hash(r * 7 + i) * 0.36;
      b.add(rbox(0.36 + hash(i + r) * 0.12, h, 0.1, 0.02), (i + r) % 2 ? box : box2, [x - 2.95 + i * 0.54, y + 0.39 + r * 0.95 + h / 2, front + 0.18]);
    }
  }
  t.window(x + 2.6, y + 2.5, front + 0.06, 1.7, 1.1);
  t.face(t.lettering(`${name} WAREHOUSE`, 6.6, 0.62, '#7f9a94', PALETTE.cream), 6.6, 0.62, x, y + 3.8, front + 0.07);
  for (const s of [-3, 0.4]) t.swanNeck(x + s, y + 4.16, front + 0.02);
  b.add(new THREE.BoxGeometry(w + 1.6, 0.3, 5.4), t.concrete, [x, y - 0.12, front + 1.3]);
  van(t, x + 2.3, y, front + 1.7, name);
}

/** The second vehicle. It never seems to leave. */
function van(t: StageTools, x: number, y: number, z: number, name: string): void {
  const { b } = t;
  const body = paint('#d9b45a', { wear: 0.2, dirt: 0.6, dirtTop: y + 0.9, clearcoat: 0.5, scale: 1.2 });
  const s = new THREE.Shape();
  s.moveTo(-2.1, 0.38).lineTo(-2.1, 2.1).quadraticCurveTo(-2.08, 2.36, -1.8, 2.36).lineTo(0.9, 2.36).quadraticCurveTo(1.32, 2.34, 1.5, 1.95).lineTo(1.72, 1.32);
  s.quadraticCurveTo(2.2, 1.26, 2.3, 0.95).lineTo(2.32, 0.38).closePath();
  b.add(slabOf(s, 1.8, 0.13, 24), body, [x, y, z]);
  b.add(rbox(0.75, 0.6, 1.83, 0.07), glass(), [x + 1.03, y + 1.78, z]);
  b.add(rbox(4.3, 0.06, 1.84, 0.02), t.cream, [x + 0.05, y + 1.2, z]);
  for (const w of [-1.25, 1.35]) {
    b.add(tube(0.4, 1.86, 'z', 32), plain(PALETTE.rubber, 0.95), [x + w, y + 0.4, z]);
    b.add(tube(0.2, 1.89, 'z', 28), t.cream, [x + w, y + 0.4, z]);
    b.add(tube(0.08, 1.93, 'z', 20), chrome(), [x + w, y + 0.4, z]);
  }
  for (const e of [-2.12, 2.32]) b.add(rbox(0.12, 0.14, 1.86, 0.05), chrome(), [x + e, y + 0.5, z]);
  b.add(rbox(0.05, 0.2, 1.4, 0.02), lamp('#fff1cf', '#ffe0a0', 7, 0.3), [x + 2.31, y + 0.82, z]);
  t.face(t.lettering(name, 2.2, 0.42, '#d9b45a', PALETTE.paintDark), 2.2, 0.42, x - 0.75, y + 1.65, z + 0.915);
}

/** Level 6: the name in lights, on a frame over the garage. */
export function roofSign(t: StageTools, x: number, y: number, z: number, name: string): THREE.Mesh {
  const { b } = t;
  const w = 7.4;
  for (let i = 0; i < 5; i++) {
    const px = x - w / 2 + 0.4 + (i * (w - 0.8)) / 4;
    b.add(rbox(0.1, 2.1, 0.1, 0.02), t.dark, [px, y + 0.9, z - 0.12]);
    b.add(rbox(0.08, 1.9, 0.08, 0.02), t.dark, [px, y + 0.7, z - 0.7], [0.62, 0, 0]);
  }
  b.add(rbox(w, 1.35, 0.14, 0.05), t.red, [x, y + 1.35, z]);
  for (const s of [-0.74, 0.74]) for (let i = 0; i < 25; i++) b.add(new THREE.SphereGeometry(0.052, 12, 8), t.bulb, [x - w / 2 + 0.1 + (i * (w - 0.2)) / 24, y + 1.35 + s, z + 0.06]);
  const map = t.lettering(name, w - 0.4, 1.0, '#5d1712', '#fff0c8');
  // Lit from behind its own letters.
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 1.0), new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffd58a', emissiveIntensity: 0.9, roughness: 0.6 }));
  m.position.set(x, y + 1.35, z + 0.08);
  return m;
}

/** Level 7: a radio mast and a windsock, for looking up at. */
export function radioMast(t: StageTools, x: number, y: number, z: number): void {
  const { b } = t;
  const h = 13;
  const leg = (yy: number): number => 1.05 * (1 - yy / h) + 0.12;
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * h;
    const c = ((i + 1) / 11) * h;
    const paintwork = i % 2 ? t.cream : t.red;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) b.add(tube(0.055, h / 11 + 0.03, 'y', 8), paintwork, [x + (sx * (leg(a) + leg(c))) / 2, y + (a + c) / 2, z + (sz * (leg(a) + leg(c))) / 2]);
    for (const s of [-1, 1]) b.add(rbox(0.05, Math.hypot(h / 11, leg(a) * 2), 0.04, 0.01), paintwork, [x, y + (a + c) / 2, z + leg((a + c) / 2) * s], [0, 0, (i % 2 ? 1 : -1) * Math.atan2(leg(a) * 2, h / 11)]);
  }
  for (const [k, s] of [2.2, 1.6, 1].entries()) b.add(rbox(s, 0.05, 0.05, 0.01), t.dark, [x, y + h + 0.3 + k * 0.4, z]);
  b.add(tube(0.045, 2.2, 'y', 8), t.dark, [x, y + h + 0.7, z]);
  b.add(new THREE.SphereGeometry(0.16, 14, 10), lamp('#e0452c', '#ff4a30', 7, 1.4), [x, y + h + 1.85, z]);
  b.add(tube(0.4, 0.14, 'z', 28), t.cream, [x + 0.45, y + 9, z + 0.6], [0.2, 0.3, 0]);
  // The windsock stands clear of it.
  const px = x + 1.9;
  b.add(tube(0.06, 5.4, 'y', 10), t.cream, [px, y + 2.7, z + 2.6]);
  for (let i = 0; i < 5; i++) b.add(new THREE.CylinderGeometry(0.3 - i * 0.04, 0.34 - i * 0.04, 0.44, 18).rotateZ(-Math.PI / 2 - 0.35), i % 2 ? t.cream : t.red, [px + 0.25 + i * 0.41, y + 5.2 - i * 0.15, z + 2.6]);
}

/** Level 8: the old plane on a pole outside, as at every self-respecting airfield. */
export function gateGuard(t: StageTools, x: number, y: number, z: number): void {
  const { b } = t;
  const cy = y + 8.6;
  const lean = 0.2;
  const put = (g: THREE.BufferGeometry, m: THREE.Material, dx: number, dy: number, dz: number, rz = 0): void => {
    b.add(g, m, [x + dx * Math.cos(lean) - dy * Math.sin(lean), cy + dx * Math.sin(lean) + dy * Math.cos(lean), z + dz], [0, 0, lean + rz]);
  };
  b.add(tube(0.28, 8.4, 'y', 24, 0.2), t.concrete, [x, y + 4.1, z]);
  b.add(tube(1.3, 0.5, 'y', 32), t.concrete, [x, y + 0.2, z]);
  const body = new THREE.Shape();
  body.moveTo(3.1, -0.35).quadraticCurveTo(3.4, 0.2, 3, 0.62).lineTo(1.4, 0.72).lineTo(0.9, 1.2).lineTo(-0.3, 1.15).quadraticCurveTo(-2.6, 0.72, -4.2, 0.62).lineTo(-4.2, 0.36).quadraticCurveTo(-1, -0.6, 3.1, -0.35).closePath();
  put(slabOf(body, 0.95, 0.18), teal, 0, 0, 0);
  const fin = new THREE.Shape();
  fin.moveTo(-3, 0.5).quadraticCurveTo(-3.7, 2, -4.3, 2.05).quadraticCurveTo(-4.7, 1.9, -4.4, 0.4).closePath();
  put(slabOf(fin, 0.12, 0.04), t.red, 0, 0, 0);
  put(rbox(0.9, 0.1, 3.2, 0.04), t.cream, -3.9, 0.5, 0);
  put(rbox(1.7, 0.18, 9.4, 0.07), t.cream, 0.7, -0.2, 0);
  put(rbox(1.72, 0.19, 0.9, 0.07), t.red, 0.7, -0.2, 4.3);
  put(rbox(1, 0.4, 0.98, 0.08), glass(), 0.32, 0.92, 0);
  put(tube(0.12, 0.3, 'x', 16), chrome(), 3.45, 0.15, 0);
  for (const a of [0.5, 0.5 + Math.PI / 2]) b.add(rbox(0.06, 2.2, 0.16, 0.02), t.dark, [x + 3.45 * Math.cos(lean) - 0.15 * Math.sin(lean), cy + 3.45 * Math.sin(lean) + 0.15, z], [a, 0, lean]);
}
