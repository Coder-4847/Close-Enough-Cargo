import * as THREE from 'three';
import { Baker, hash, rbox, slabOf, tube } from '../Baker';
import { PALETTE } from '../palette';
import { lamp, paint, plain } from '../shading';
import { lettering } from '../textures';
import type { Props } from './props';

type Along = (share: number) => number;

/** Layered rock, wider at the foot. */
function butte(b: Baker, x: number, y: number, z: number, r: number, h: number, seed: number): void {
  const bands = ['#8a4a32', '#a3603f', '#965338', '#b57a55', '#9c5a3b', '#bd8862', '#8f4c33'];
  const layers = 12;
  let from = 0;
  for (let i = 0; i < layers; i++) {
    // Thick hard layers stick out, thin soft ones wear back.
    const thick = (0.5 + hash(seed * 1.7 + i) * 1.1) / layers;
    const t = from;
    const top = i === layers - 1 ? 1 : Math.min(from + thick, 0.96);
    from = top;
    // A skirt of rubble below, near-vertical above.
    const skirt = Math.max(1 - t / 0.34, 0);
    const wide = r * (0.92 + skirt * 0.62 + (hash(seed + i) - 0.5) * 0.09);
    const upper = Math.max(1 - top / 0.34, 0);
    const g = new THREE.CylinderGeometry(r * (0.9 + upper * 0.62), wide, (top - t) * h + 0.04, 28);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const a = Math.atan2(p.getZ(k), p.getX(k));
      const s = 1 + 0.1 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 7 + seed * 2) + 0.028 * Math.sin(a * 13 + seed + i * 0.4);
      p.setXYZ(k, p.getX(k) * s, p.getY(k), p.getZ(k) * s * 0.7);
    }
    g.computeVertexNormals();
    b.add(g, plain(bands[(i + Math.floor(seed)) % bands.length] ?? '#a3603f', 1), [x, y + ((t + top) / 2) * h - 0.6, z]);
  }
}

export function buildDesert(props: Props, at: Along): void {
  const { baker: b, land } = props;
  const { route } = land;
  const steel = plain('#8a8d8c', 0.55, 0.6);
  const wood = plain('#a5805c', 0.95);
  const span = route.endX - route.startX;
  for (let i = 0; i * 62 < span + 120; i++) {
    const x = route.startX - 40 + i * 62 + hash(i + 0.3) * 34;
    const z = -58 - hash(i + 0.7) * 44;
    butte(b, x, props.y(x, z) - 1, z, 4 + hash(i) * 7, 9 + hash(i + 0.5) * 13, i * 3 + 1);
  }
  // A natural arch, because every desert has one on the postcard.
  const ax = at(0.55);
  const ay = props.y(ax, -40);
  const arch = new THREE.TorusGeometry(6, 1.7, 9, 22, Math.PI);
  const ap = arch.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < ap.count; i++) ap.setXYZ(i, ap.getX(i) * (1 + Math.sin(i * 1.7) * 0.03), ap.getY(i) * 1.15, ap.getZ(i) * (1 + Math.sin(i * 2.3) * 0.12));
  arch.computeVertexNormals();
  b.add(arch, plain('#a3603f', 1), [ax, ay - 1.2, -40]);

  // Petrol station with a tired sign
  const px = at(0.3);
  const pz = -22;
  const py = Math.min(props.y(px - 6, pz), props.y(px + 6, pz), props.y(px, pz + 3)) - 0.1;
  const wall = paint('#ecd9b0', { wear: 0.2, dirt: 0.7, dirtTop: py + 1.4, roughness: 0.9, scale: 0.5 });
  const trim = paint(PALETTE.teal, { wear: 0.6, dirt: 0.3, dirtTop: -9, scale: 0.8 });
  b.add(rbox(9, 3.4, 4.5, 0.06), wall, [px, py + 1.5, pz]);
  b.add(rbox(9.5, 0.45, 5, 0.06), trim, [px, py + 3.3, pz]);
  for (const s of [-2.7, 0.2]) b.add(rbox(1.9, 1.3, 0.1, 0.03), props.window, [px + s, py + 1.7, pz + 2.26]);
  b.add(rbox(1.1, 2.2, 0.1, 0.03), trim, [px + 2.9, py + 1.1, pz + 2.27]);
  b.add(rbox(7, 0.3, 4.4, 0.05), trim, [px - 1, py + 3.9, pz + 4.8]);
  for (const s of [-3.9, 1.9]) b.add(tube(0.11, 4, 'y', 14), steel, [px + s, py + 1.9, pz + 6.4]);
  for (const s of [-2, 0]) {
    b.add(rbox(0.65, 1.5, 0.45, 0.08), plain(PALETTE.paint, 0.5), [px + s, py + 0.75, pz + 5.4]);
    b.add(new THREE.SphereGeometry(0.24, 20, 14), lamp('#f6e6c0', '#ffd28a', 3.2, 0.12), [px + s, py + 1.75, pz + 5.4]);
  }
  props.board('LAST PETROL-ISH', px + 9, pz + 6, 4.2, 1.1, 3.6, PALETTE.cream, PALETTE.paint, 0.03);

  // Wind pump
  for (const [f, z] of [[0.14, -30], [0.76, -27]] as const) {
    const x = at(f);
    const y = props.y(x, z);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.add(tube(0.07, 9.2, 'y', 8), wood, [x + sx * 0.75, y + 4.4, z + sz * 0.75], [-sz * 0.095, 0, sx * 0.095]);
    for (const h of [2, 4.4, 6.8]) for (const s of [-1, 1]) b.add(rbox(2 - h * 0.16, 0.08, 0.08, 0.02), wood, [x, y + h, z + s * (1 - h * 0.08)]);
    b.add(rbox(2.2, 0.9, 0.05, 0.02), plain(PALETTE.paint, 0.7), [x - 1.6, y + 9.2, z - 0.2]);
    const wheel = new Baker();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      wheel.add(rbox(0.95, 0.3, 0.03, 0.01), steel, [Math.cos(a) * 1.0, Math.sin(a) * 1.0, 0], [0.45, 0, a]);
    }
    wheel.add(new THREE.TorusGeometry(1.45, 0.03, 6, 40), steel);
    wheel.add(tube(0.14, 0.3, 'z', 14), steel);
    const root = wheel.build();
    root.position.set(x, y + 9.2, z + 0.35);
    props.group.add(root);
    props.spinners.push({ root, speed: 1.1 });
    b.add(tube(1.5, 0.8, 'y', 28), wood, [x + 3.2, y + 0.35, z + 1]);
  }
  // A skull, a wrecked cart, the usual
  const bone = plain('#eee2c6', 0.8);
  for (let i = 0; i < 4; i++) {
    const x = at(0.1 + i * 0.23) + 9;
    if (!land.clear(x, -5, 2)) continue;
    const z = -5;
    const y = props.y(x, z);
    b.add(new THREE.SphereGeometry(0.17, 16, 12), bone, [x, y + 0.14, z], [0, 0, 0.3], [1.5, 0.85, 0.8]);
    for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.24, 0.03, 8, 16, 1.7), bone, [x - 0.1, y + 0.22, z + s * 0.12], [s * 0.9, 0, 0.6]);
  }
}

export function buildFrost(props: Props, at: Along): void {
  const { baker: b, land } = props;
  const { route } = land;
  const log = plain('#75553a', 0.95);
  const dark = plain('#4b3626', 0.95);
  const snow = plain('#e8eef6', 0.95);
  const stone = plain('#8d959f', 0.95);
  const snowRoof = (x: number, y: number, z: number, w: number, h: number, d: number): void => {
    for (const [lift, m, over] of [[0, dark, 0.35], [0.16, snow, 0.45]] as const) {
      const s = new THREE.Shape();
      s.moveTo(-w / 2 - over, -0.35).lineTo(0, h).lineTo(w / 2 + over, -0.35).lineTo(w / 2 + over - 0.25, -0.6).lineTo(0, h - 0.4).lineTo(-w / 2 - over + 0.25, -0.6).closePath();
      b.add(slabOf(s, d + over, 0.09), m, [x, y + lift, z]);
    }
  };
  const cabin = (x: number, z: number, w: number): void => {
    const y = Math.min(props.y(x - w / 2, z), props.y(x + w / 2, z), props.y(x, z + 2)) - 0.1;
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.add(tube(0.2, w + 0.5, 'x', 12), log, [x, y + 0.2 + i * 0.38, z + s * 2.1]);
    b.add(rbox(w - 0.2, 3.1, 4.1, 0.03), dark, [x, y + 1.5, z]);
    const gable = new THREE.Shape();
    gable.moveTo(-w / 2, 0).lineTo(0, 2.5).lineTo(w / 2, 0).closePath();
    b.add(slabOf(gable, 4.1, 0.02), log, [x, y + 3.0, z]);
    snowRoof(x, y + 3.15, z, w, 2.7, 4.8);
    for (const s of [-w * 0.27, w * 0.27]) {
      b.add(rbox(1.25, 1.15, 0.1, 0.03), plain(PALETTE.cream, 0.8), [x + s, y + 1.75, z + 2.32]);
      b.add(rbox(1.0, 0.9, 0.12, 0.02), props.window, [x + s, y + 1.75, z + 2.34]);
    }
    b.add(rbox(1, 2.1, 0.12, 0.03), plain(PALETTE.paint, 0.7), [x, y + 1.05, z + 2.34]);
    b.add(rbox(0.9, 2.6, 0.9, 0.05), stone, [x + w * 0.28, y + 5.1, z - 0.7]);
    b.add(rbox(1.1, 0.22, 1.1, 0.06), snow, [x + w * 0.28, y + 6.45, z - 0.7]);
    props.chimneys.push(new THREE.Vector3(x + w * 0.28, y + 6.7, z - 0.7));
    for (let i = 0; i < 14; i++) b.add(tube(0.16, 0.9, 'z', 10), log, [x - w / 2 - 1.3 - (i % 5) * 0.33 - (Math.floor(i / 5) % 2) * 0.16, y + 0.2 + Math.floor(i / 5) * 0.29, z + 1.4]);
  };
  cabin(at(0.22), -25, 6.6);
  cabin(at(0.245) + 13, -33, 5.6);
  cabin(at(0.66), -27, 7.4);

  // Chairlift climbing away into the hills
  const steel = plain('#7d868f', 0.5, 0.6);
  const x0 = at(0.42);
  const tops: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const x = x0 + i * 13;
    const z = -26 - i * 11;
    const y = props.y(x, z);
    b.add(tube(0.2, 9, 'y', 12, 0.14), steel, [x, y + 4.2, z]);
    b.add(rbox(0.2, 0.2, 3.2, 0.04), steel, [x, y + 8.6, z]);
    tops.push(new THREE.Vector3(x, y + 8.7, z));
  }
  const line: number[] = [];
  for (let i = 1; i < tops.length; i++) for (const s of [-1.5, 1.5]) for (let k = 0; k < 10; k++) for (const t of [k / 10, (k + 1) / 10]) {
    const p = (tops[i - 1] as THREE.Vector3).clone().lerp(tops[i] as THREE.Vector3, t);
    line.push(p.x, p.y - (1 - (t * 2 - 1) ** 2) * 0.9, p.z + s);
  }
  const wire = new THREE.BufferGeometry();
  wire.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
  props.group.add(new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: '#3c434b', transparent: true, opacity: 0.7 })));
  for (let i = 1; i < tops.length; i++) for (const s of [-1.5, 1.5]) {
    const p = (tops[i - 1] as THREE.Vector3).clone().lerp(tops[i] as THREE.Vector3, 0.5);
    b.add(rbox(0.05, 1.5, 0.05, 0.01), steel, [p.x, p.y - 1.65, p.z + s]);
    b.add(rbox(1.3, 0.09, 0.45, 0.03), plain(PALETTE.paint, 0.6), [p.x, p.y - 2.4, p.z + s]);
    b.add(rbox(1.3, 0.5, 0.06, 0.03), plain(PALETTE.paint, 0.6), [p.x, p.y - 2.1, p.z + s - 0.2]);
  }

  // Weather station on a rock
  const wx = at(0.85);
  const wy = props.y(wx, -36) - 0.4;
  b.add(tube(2.6, 5, 'y', 10, 2.1), stone, [wx, wy + 2.5, -36]);
  b.add(new THREE.SphereGeometry(2.4, 28, 16, 0, 6.3, 0, 1.6), snow, [wx, wy + 5, -36]);
  b.add(rbox(0.9, 1.1, 0.1, 0.03), props.window, [wx - 0.3, wy + 3, -33.7]);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.6), new THREE.MeshStandardMaterial({ map: lettering('WEATHER: YES', 3.4, 0.6, PALETTE.cream, PALETTE.ink, { wear: 0.3 }), roughness: 0.7 }));
  sign.position.set(wx, wy + 4.35, -33.55);
  props.group.add(sign);

  // Snow poles and a few snowmen who have seen things
  for (let x = route.startX + 22; x < route.endX - 10; x += 12) {
    if (!land.clear(x, -3, 1.5)) continue;
    const y = props.y(x, -3.55);
    for (let k = 0; k < 5; k++) b.add(tube(0.035, 0.42, 'y', 8), k % 2 ? snow : plain(PALETTE.paint, 0.7), [x, y + 0.2 + k * 0.42, -3.55], [0, 0, (hash(x) - 0.5) * 0.1]);
  }
  for (let i = 0; i < 4; i++) {
    const x = at(0.16 + i * 0.22);
    if (!land.clear(x, -6, 3)) continue;
    const y = props.y(x, -6);
    const lean = (hash(i) - 0.5) * 0.3;
    for (const [r, h] of [[0.5, 0.4], [0.36, 1.1], [0.25, 1.6]] as const) b.add(new THREE.SphereGeometry(r, 24, 16), snow, [x - lean * h * 0.4, y + h, -6]);
    b.add(new THREE.ConeGeometry(0.045, 0.32, 10), plain('#e07b28', 0.7), [x - lean * 0.64, y + 1.6, -5.62], [Math.PI / 2, 0, 0]);
    for (const s of [-0.09, 0.09]) b.add(new THREE.SphereGeometry(0.03, 8, 6), dark, [x - lean * 0.64 + s, y + 1.68, -5.77]);
    b.add(tube(0.2, 0.26, 'y', 20), dark, [x - lean * 0.7, y + 1.94, -6], [0, 0, lean]);
    b.add(tube(0.31, 0.04, 'y', 22), dark, [x - lean * 0.68, y + 1.82, -6], [0, 0, lean]);
    for (const s of [-1, 1]) b.add(tube(0.02, 0.8, 'x', 6), dark, [x - lean * 0.44 + s * 0.6, y + 1.2, -6], [0, 0, s * 0.45]);
  }
}
