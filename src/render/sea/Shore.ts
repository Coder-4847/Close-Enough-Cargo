import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Route } from '../../sim/Route';
import type { Sea, SeaInfo } from '../../sim/Sea';
import { DRIFT, type Drifter } from '../../sim/Waters';
import { Baker, hash, rbox, scatter, slabOf, tube } from '../Baker';
import { PALETTE } from '../palette';
import { lamp, paint, patch, plain, shared } from '../shading';
import { lettering } from '../textures';
import { EDGE } from '../world/Land';
import { bedMaterial, drowned, shoreMaterial, wallMaterial } from './shoreMaterials';

const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** How far the quay runs on behind the moored boat. */
export const QUAY_RUN = 25;
const WALL_Z = -3.3;

interface Floater {
  readonly root: THREE.Object3D;
  readonly x: number;
  readonly z: number;
  /** How stiffly it follows the slope of the water. */
  readonly lean: number;
  readonly lift: number;
}

/** Quays, islands, the sea bed and everything that bobs. */
export class Shore {
  readonly group = new THREE.Group();
  readonly chimneys: THREE.Vector3[] = [];
  private readonly info: SeaInfo;
  private readonly stormy: boolean;
  private readonly floaters: Floater[] = [];
  private readonly beams: THREE.Object3D[] = [];
  private readonly drift: THREE.Group[] = [];
  private readonly fish: { mesh: THREE.InstancedMesh; x: number; y: number; z: number; way: number }[] = [];
  private readonly wood = plain('#8d7355', 0.95);
  private readonly white = paint(PALETTE.cream, { wear: 0.35, dirt: 0.3, dirtTop: -9 });
  private readonly red = paint(PALETTE.paint, { wear: 0.4, dirt: 0.2, dirtTop: -9 });
  private readonly dark = plain('#2f3032', 0.8);
  private readonly glow = lamp('#fff2d2', '#ffc878', 9, 0.4);

  constructor(private readonly route: Route, private readonly deep: string) {
    if (!route.sea) throw new Error('No sea');
    this.info = route.sea;
    this.stormy = route.delivery?.biome === 'storm';
    this.quays();
    this.bed();
    this.ports();
    this.islands();
    this.buoys();
    this.gauges();
    this.underwater();
    this.driftwood();
  }

  /** Solid stone where the ground is, at both ends. */
  private quays(): void {
    const b = new Baker();
    const wall = wallMaterial(this.info.level);
    const [from, to] = this.info.quay;
    const { startX, endX } = this.route;
    const block = (x0: number, x1: number, z0: number, z1: number): void => {
      const g = new THREE.BoxGeometry(x1 - x0, 14, z1 - z0);
      b.add(g, wall, [(x0 + x1) / 2, -7.02, (z0 + z1) / 2]);
      // Coping stones along the edge
      b.add(rbox(x1 - x0, 0.2, 0.5, 0.04), plain('#a99c82', 0.95), [(x0 + x1) / 2, -0.09, z1 - 0.2]);
    };
    const d = this.route.delivery;
    const right = from + QUAY_RUN;
    const left = d ? d.bay.from - 5 : to;
    block(startX - 70, from, WALL_Z, EDGE);
    block(startX - 70, right, -17, WALL_Z);
    block(to, endX + 70, WALL_Z, EDGE);
    block(left, endX + 70, -17, WALL_Z);
    // Fenders, ladders and bollards along the moorings
    const tyre = plain(PALETTE.rubber, 0.95);
    const moor = (x0: number, x1: number): void => {
      for (let x = x0 + 1.6; x < x1 - 1; x += 2.7) {
        b.add(new THREE.TorusGeometry(0.34, 0.13, 12, 26), tyre, [x, -0.62, WALL_Z + 0.14]);
        b.add(tube(0.014, 0.6, 'y', 6), this.dark, [x, -0.1, WALL_Z + 0.1]);
      }
      for (let x = x0 + 3; x < x1; x += 8.1) {
        b.add(tube(0.15, 0.42, 'y', 20, 0.12), this.dark, [x, 0.2, WALL_Z - 0.45]);
        b.add(tube(0.2, 0.09, 'y', 20), this.dark, [x, 0.43, WALL_Z - 0.45]);
      }
      const lx = x0 + 6.4;
      for (const s of [-0.24, 0.24]) b.add(tube(0.028, 3, 'y', 8), this.dark, [lx + s, -1.35, WALL_Z + 0.12]);
      for (let k = 0; k < 9; k++) b.add(tube(0.02, 0.48, 'x', 8), this.dark, [lx, -2.6 + k * 0.32, WALL_Z + 0.12]);
    };
    moor(from + 0.5, right);
    if (d) moor(left, to);
    for (const z of [-2.4, -0.8, 0.8, 2.4]) b.add(new THREE.TorusGeometry(0.34, 0.13, 12, 26), tyre, [from + 0.13, -0.66, z], [0, Math.PI / 2, 0]);
    this.group.add(b.build());
  }

  private bed(): void {
    const [from, to] = this.info.quay;
    const zs = [EDGE, 1, -1, -3, -5, -8, -12, -17, -24, -34, -50, -80];
    const n = Math.round((to - from) / 0.5);
    const position: number[] = [];
    const index: number[] = [];
    const put = (x: number, y: number, z: number): number => position.push(x, y, z) / 3 - 1;
    const at = (x: number, z: number): number => {
      const inside = Math.min(Math.max(x, from + 0.35), to - 0.35);
      const y = this.route.heightAt(inside);
      const back = Math.max(-z - 6, 0);
      return Math.max(y - Math.min(back * 0.16, 5), -24) + (z < EDGE ? Math.sin(x * 0.7 + z) * 0.08 : 0);
    };
    let before: number[] = [];
    for (let i = 0; i <= n; i++) {
      const x = from + (i / n) * (to - from);
      const row = zs.map((z) => put(x, at(x, z), z));
      if (i) for (let k = 1; k < zs.length; k++) index.push(before[k - 1]!, row[k - 1]!, before[k]!, before[k]!, row[k - 1]!, row[k]!);
      before = row;
    }
    // The cut face, with its own corners so the edge stays crisp.
    for (let i = 0; i <= n; i++) {
      const x = from + (i / n) * (to - from);
      const a = put(x, at(x, EDGE), EDGE);
      put(x, -30, EDGE);
      if (i) index.push(a - 2, a - 1, a, a, a - 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, bedMaterial(this.stormy, this.deep, EDGE));
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private mound(cx: number, cz: number, rx: number, rz: number, height: (x: number, z: number, r: number) => number, n = 46): THREE.Mesh {
    const g = new THREE.PlaneGeometry(2, 2, n, Math.round(n * 0.7));
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i);
      const v = p.getZ(i);
      p.setXYZ(i, u * rx, height(cx + u * rx, cz + v * rz, Math.hypot(u, v)), v * rz);
    }
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, this.shore);
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
  }
  private shoreCache: THREE.Material | null = null;
  private get shore(): THREE.Material {
    return (this.shoreCache ??= shoreMaterial(this.stormy));
  }

  /** The land each harbour belongs to, rising behind the buildings. */
  private ports(): void {
    const trees: { x: number; y: number; z: number; s: number }[] = [];
    const [from, to] = this.info.quay;
    const land = (x0: number, x1: number, seed: number): void => {
      const cx = (x0 + x1) / 2;
      const rx = (x1 - x0) / 2;
      const height = (x: number, z: number): number => {
        const edge = ease(x0, x0 + 24, x) * (1 - ease(x1 - 26, x1, x)) * ease(-92, -62, z);
        const hill = (4.6 + 3.4 * Math.sin(x * 0.05 + seed) + 1.8 * Math.sin(x * 0.13 + z * 0.09)) * ease(-17, -40, z);
        return -5 + 5.25 * edge + Math.max(hill, 0) * edge + (this.stormy ? Math.abs(Math.sin(x * 0.21 + z * 0.17)) * 2.2 * ease(-24, -40, z) * edge : 0);
      };
      const mesh = this.mound(cx, -54.4, rx, 37.5, height, 70);
      this.group.add(mesh);
      for (let i = 0; i < 80; i++) {
        const x = x0 + 16 + hash(i * 1.3 + seed) * (x1 - x0 - 36);
        const z = -20 - hash(i * 2.1 + seed) * 40;
        const y = height(x, z);
        if (y > 0.15) trees.push({ x, y, z, s: 0.8 + hash(i + seed * 3) * 0.6 });
      }
    };
    land(this.route.startX - 90, from + QUAY_RUN + 28, 1);
    land((this.route.delivery?.bay.from ?? to) - 34, this.route.endX + 90, 4);
    this.trees(trees);
  }

  private trees(spots: readonly { x: number; y: number; z: number; s: number }[]): void {
    if (this.stormy) {
      const parts = [0, 1, 2, 3].map((i) => new THREE.ConeGeometry(1.25 - i * 0.26, 1.7, 9, 1).translate((hash(i) - 0.5) * 0.3 - i * 0.12, 1.6 + i * 0.95, 0));
      const crown = mergeGeometries(parts)!;
      const leaf = plain('#ffffff', 0.95);
      const m = spots.map((t, i) => ({ matrix: new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y - 0.2, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash(i) * 6, 0.06)), new THREE.Vector3(t.s, t.s * 1.15, t.s)), colour: new THREE.Color(['#25392b', '#2f4632', '#1f322b'][i % 3]) }));
      const wood = m.map((p) => ({ matrix: p.matrix, colour: new THREE.Color('#4a3c30') }));
      for (const mesh of [...scatter(crown, leaf, m), ...scatter(tube(0.16, 1.6, 'y', 7).translate(0, 0.7, 0), leaf, wood)]) this.plant(mesh);
      return;
    }
    // Palms: a leaning trunk with a mop of drooping leaves.
    const bend = (t: number): THREE.Vector3 => new THREE.Vector3(t * t * 1.3, t * 5.4, 0);
    const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.3, 0.6, 1].map(bend)), 10, 0.13, 7);
    const fronds: THREE.BufferGeometry[] = [];
    const top = bend(1);
    for (let k = 0; k < 13; k++) {
      const long = 2.3 + hash(k) * 0.7;
      const g = new THREE.PlaneGeometry(long, 0.62, 9, 2);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / long + 0.5;
        const v = p.getY(i);
        const wide = Math.sin(Math.min(u * 1.25 + 0.12, 1) * Math.PI) * (0.75 + 0.35 * Math.abs(Math.sin(u * 22)));
        p.setXYZ(i, u * long, Math.sin(u * 2.4) * 0.55 - u * u * 1.75 - Math.abs(v) * 0.75, v * wide);
      }
      g.rotateY((k / 13) * Math.PI * 2 + hash(k + 0.3) * 0.4);
      g.rotateZ((hash(k + 0.6) - 0.5) * 0.35);
      g.translate(top.x, top.y, top.z);
      fronds.push(g);
    }
    const crown = mergeVertices(mergeGeometries(fronds)!);
    crown.computeVertexNormals();
    const leaf = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, emissive: '#3f6a1c', emissiveIntensity: 0.08 });
    patch(leaf, 'cec-palm', (s) => {
      s.uniforms.uTime = shared.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat away = max(length(position.xz) - 1.0, 0.0);\ntransformed.y += sin(uTime * 1.9 + instanceMatrix[3].x + position.x * 1.3 + position.z) * away * 0.07;');
    });
    const places = spots.map((t, i) => ({ matrix: new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y - 0.15, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash(i * 1.7) * 6.3, 0)), new THREE.Vector3(t.s, t.s * (0.8 + hash(i) * 0.45), t.s)), colour: new THREE.Color(['#5f8f34', '#75a03c', '#4c8038', '#8aa646'][i % 4]) }));
    const bark = places.map((p) => ({ matrix: p.matrix, colour: new THREE.Color('#a08561') }));
    for (const mesh of [...scatter(crown, leaf, places), ...scatter(trunk, plain('#ffffff', 0.95), bark)]) this.plant(mesh);
  }

  private plant(mesh: THREE.InstancedMesh): void {
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** Something to steer by: islands out in the water, with a landmark on every other one. */
  private islands(): void {
    const [from, to] = this.info.quay;
    const trees: { x: number; y: number; z: number; s: number }[] = [];
    const b = new Baker(60);
    const start = from + QUAY_RUN + 45;
    const end = (this.route.delivery?.bay.from ?? to) - 50;
    const n = Math.max(Math.round((end - start) / 48), 1);
    for (let i = 0; i <= n; i++) {
      const x = start + ((i + (hash(i + 0.2) - 0.5) * 0.4) / n) * (end - start);
      const z = -34 - hash(i + 0.6) * 60 - (i % 2) * 14;
      if (this.stormy) this.stacks(b, x, z, i);
      else {
        const rx = 11 + hash(i) * 13;
        const rz = 7 + hash(i + 0.4) * 5;
        const tall = 1.7 + hash(i + 0.8) * 3.2;
        const height = (px: number, pz: number, r: number): number => -4 + (4 + tall) * Math.max(1 - r * (0.96 + 0.08 * Math.sin(px * 0.5)), 0) ** 0.6 * (0.9 + 0.1 * Math.sin(px * 0.7 + pz * 0.5));
        this.group.add(this.mound(x, z, rx, rz, height));
        for (let k = 0; k < 9; k++) {
          const u = (hash(i * 11 + k) - 0.5) * 1.15;
          const v = (hash(i * 7 + k + 0.5) - 0.5) * 1.15;
          const y = height(x + u * rx, z + v * rz, Math.hypot(u, v));
          if (y > 0) trees.push({ x: x + u * rx, y, z: z + v * rz, s: 0.75 + hash(k + i) * 0.5 });
        }
        if (i % 2 === 1) this.huts(b, x + rx * 0.4, z + rz * 0.78);
      }
    }
    // A lighthouse near the end of every crossing.
    const lx = end - 6;
    const lz = -31;
    const rise = (_x: number, _z: number, r: number): number => -4 + 5.4 * Math.max(1 - r, 0) ** 0.5;
    this.group.add(this.mound(lx, lz, 10, 7, rise));
    this.lighthouse(b, lx, 1.2, lz);
    if (this.route.id === 'reef-road' || this.stormy) this.wreck(start + (end - start) * 0.62, -17);
    if (!this.stormy) for (const [k, f] of [0.12, 0.46, 0.83].entries()) this.sailing(start + (end - start) * f, -21 - k * 6, k);
    this.group.add(b.build());
    if (trees.length) this.trees(trees);
  }

  /** Black rocks standing in the sea. */
  private stacks(b: Baker, x: number, z: number, seed: number): void {
    const rock = this.shore;
    for (let k = 0; k < 3; k++) {
      const r = 2.2 + hash(seed * 3 + k) * 3.4;
      const h = 6 + hash(seed * 5 + k) * 13;
      const g = new THREE.CylinderGeometry(r * 0.55, r * 1.25, h, 15, 9);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const y = p.getY(i);
        const s = 1 + 0.2 * Math.sin(a * 3 + seed + y * 0.35) + 0.1 * Math.sin(a * 6 + y * 1.1 + k) + 0.07 * Math.sin(y * 2.7 + seed);
        p.setXYZ(i, p.getX(i) * s + y * 0.06 * Math.sin(seed), y + 0.35 * Math.sin(a * 2 + k), p.getZ(i) * s);
      }
      g.computeVertexNormals();
      b.add(g, rock, [x + (k - 1) * 7.5 + hash(seed + k) * 4, h / 2 - 4, z - hash(k + seed * 2) * 9]);
    }
  }

  /** Huts on stilts over the shallows. */
  private huts(b: Baker, x: number, z: number): void {
    const straw = plain('#c39a55', 1);
    for (const [k, dx] of [0, 5.4].entries()) {
      const y = 0.55;
      for (const px of [-1.4, 1.4]) for (const pz of [-1.1, 1.1]) b.add(tube(0.09, 4, 'y', 8), this.wood, [x + dx + px, y - 1.8, z + pz]);
      b.add(rbox(3.6, 0.14, 3, 0.02), this.wood, [x + dx, y + 0.1, z]);
      b.add(rbox(2.6, 1.7, 2.1, 0.03), k ? this.white : paint(PALETTE.teal, { wear: 0.4, dirt: 0.2, dirtTop: -9 }), [x + dx, y + 1, z - 0.2]);
      b.add(new THREE.ConeGeometry(2.5, 1.7, 4), straw, [x + dx, y + 2.65, z - 0.2], [0, Math.PI / 4, 0], [1, 1, 0.86]);
      b.add(rbox(0.7, 1.25, 0.05, 0.01), this.dark, [x + dx - 0.5, y + 0.8, z + 0.87]);
      b.add(rbox(0.6, 0.55, 0.05, 0.01), lamp('#3b5258', '#ffb765', 2.6), [x + dx + 0.6, y + 1.15, z + 0.87]);
    }
    b.add(rbox(2.2, 0.1, 0.9, 0.02), this.wood, [x + 2.7, 0.65, z + 0.6]);
  }

  private lighthouse(b: Baker, x: number, y: number, z: number): void {
    const h = 11;
    for (let i = 0; i < 6; i++) b.add(new THREE.CylinderGeometry(1.35 - (i + 1) * 0.1, 1.35 - i * 0.1, h / 6 + 0.01, 28), i % 2 ? this.red : this.white, [x, y + (i + 0.5) * (h / 6), z]);
    b.add(tube(1.25, 0.18, 'y', 28), this.dark, [x, y + h + 0.05, z]);
    for (let k = 0; k < 14; k++) b.add(tube(0.025, 0.7, 'y', 6), this.dark, [x + Math.cos(k * 0.449) * 1.15, y + h + 0.45, z + Math.sin(k * 0.449) * 1.15]);
    b.add(new THREE.TorusGeometry(1.15, 0.03, 6, 32), this.dark, [x, y + h + 0.8, z], [Math.PI / 2, 0, 0]);
    b.add(tube(0.55, 1.25, 'y', 20), this.glow, [x, y + h + 0.75, z]);
    b.add(new THREE.ConeGeometry(0.95, 0.8, 24), this.red, [x, y + h + 1.75, z]);
    b.add(rbox(2.6, 1.7, 2.2, 0.04), this.white, [x + 2.3, y + 0.6, z + 0.4]);
    b.add(new THREE.ConeGeometry(2.1, 1, 4), this.red, [x + 2.3, y + 1.9, z + 0.4], [0, Math.PI / 4, 0], [1, 1, 0.85]);
    // Two soft beams that sweep round after dark.
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 0.3, 30, 20, 1, true).rotateZ(-Math.PI / 2).translate(15, 0, 0),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uLamps: shared.lamps, uStormy: { value: this.stormy ? 0.55 : 0 } },
        vertexShader: 'varying float vX; varying vec3 vN; varying vec3 vV; void main() { vX = position.x / 30.0; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform float uLamps, uStormy; varying float vX; varying vec3 vN; varying vec3 vV; void main() { float a = pow(abs(dot(vN, vV)), 1.5) * (1.0 - vX) * (1.0 - vX) * max(uLamps, uStormy) * 0.34; gl_FragColor = vec4(vec3(1.0, 0.85, 0.55) * a, a); }',
      }),
    );
    const turn = new THREE.Group();
    turn.position.set(x, y + h + 0.75, z);
    turn.add(beam);
    this.group.add(turn);
    this.beams.push(turn);
  }

  /** Somebody else's bad day. */
  private wreck(x: number, z: number): void {
    const rust = paint('#8a5138', { wear: 1, dirt: 0.5, dirtTop: 0.4, scale: 0.7 });
    const pale = paint('#a9a08c', { wear: 1, dirt: 0.5, dirtTop: 0, scale: 0.8 });
    const b = new Baker();
    const side = new THREE.Shape();
    side.moveTo(-8, 1.5).lineTo(-7.4, -1.2).lineTo(5.6, -1.2).quadraticCurveTo(7.6, 0.2, 8.6, 2.6).quadraticCurveTo(4, 1.3, 0, 1.3).closePath();
    b.add(slabOf(side, 3.8, 0.35), rust);
    b.add(rbox(16, 0.16, 3.86, 0.05), pale, [-0.1, 0.85, 0]);
    b.add(rbox(3.4, 2, 2.7, 0.08), pale, [-4.6, 2.3, 0]);
    b.add(rbox(3.8, 0.16, 3.1, 0.05), rust, [-4.6, 3.35, 0]);
    for (const dx of [-5.6, -4.6, -3.6]) b.add(rbox(0.6, 0.6, 0.06, 0.02), this.dark, [dx, 2.5, 1.37]);
    b.add(tube(0.52, 2.2, 'y', 20), rust, [-5, 4.4, 0]);
    b.add(tube(0.54, 0.4, 'y', 20), this.red, [-5, 5, 0]);
    b.add(tube(0.08, 5.4, 'y', 10), this.dark, [2.2, 3.9, 0]);
    b.add(tube(0.06, 4.6, 'x', 10), this.dark, [3.6, 3.6, 0], [0, 0, 0.7]);
    for (const [hx, hy, r] of [[2.6, -0.2, 0.55], [3.5, 0.15, 0.32], [-1.4, 0.1, 0.28]] as const) b.add(new THREE.CylinderGeometry(r, r * 0.8, 0.05, 9).rotateX(Math.PI / 2), this.dark, [hx, hy, 1.93]);
    const root = b.build();
    root.position.set(x, -0.9, z);
    root.rotation.set(0.24, 0.3, 0.27);
    this.group.add(root);
  }

  private float(root: THREE.Object3D, x: number, z: number, lean = 0.8, lift = 0): void {
    root.position.set(x, 0, z);
    this.group.add(root);
    this.floaters.push({ root, x, z, lean, lift });
  }

  private sailing(x: number, z: number, k: number): void {
    const b = new Baker();
    const hull = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    b.add(hull, k % 2 ? this.red : this.white, [0, 0.5, 0], [0, 0, 0], [2.6, 0.95, 0.8]);
    b.add(rbox(4.4, 0.08, 1.2, 0.03), this.wood, [0, 0.5, 0]);
    b.add(tube(0.05, 6, 'y', 8), this.wood, [0.3, 3.4, 0]);
    const sail = (pts: [number, number][]): THREE.BufferGeometry => {
      const s = new THREE.Shape(pts.map(([px, py]) => new THREE.Vector2(px, py)));
      return new THREE.ShapeGeometry(s);
    };
    const cloth = new THREE.MeshStandardMaterial({ color: ['#f4ead2', '#e0b24a', '#c8543c'][k % 3], side: THREE.DoubleSide, roughness: 0.9 });
    b.add(sail([[0.2, 1], [0.2, 6.2], [-2.3, 1.1]]), cloth, [0, 0, 0.02]);
    b.add(sail([[0.42, 1.1], [0.42, 5.6], [2.4, 0.9]]), cloth, [0, 0, 0.04]);
    this.float(b.build(), x, z, 0.5, -0.1);
  }

  /** A numbered buoy with a sign wherever the crossing changes its mind. */
  private buoys(): void {
    for (const [i, f] of this.route.features.entries()) {
      const b = new Baker();
      b.add(tube(0.62, 0.5, 'y', 26, 0.55), i % 2 ? this.red : paint(PALETTE.teal, { wear: 0.4, dirt: 0.3, dirtTop: 0 }), [0, 0.12, 0]);
      b.add(new THREE.TorusGeometry(0.6, 0.09, 10, 30), this.dark, [0, 0, 0], [Math.PI / 2, 0, 0]);
      for (const s of [-1, 1]) b.add(tube(0.045, 1.8, 'y', 8), this.dark, [s * 0.24, 1.15, 0], [0, 0, s * 0.12]);
      b.add(new THREE.SphereGeometry(0.13, 16, 12), this.glow, [0, 2.95, 0]);
      b.add(rbox(0.1, 0.4, 0.1, 0.02), this.dark, [0, 2.7, 0]);
      const w = Math.max(f.name.length * 0.215 + 0.5, 2);
      b.add(rbox(w, 0.72, 0.09, 0.03), this.white, [0, 2.1, 0]);
      const root = b.build();
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.05, 0.66), new THREE.MeshStandardMaterial({ map: lettering(f.name.toUpperCase(), w - 0.05, 0.66, PALETTE.cream, PALETTE.ink, { border: true, wear: 0.35 }), roughness: 0.6 }));
      face.position.set(0, 2.1, 0.052);
      root.add(face);
      this.float(root, f.x, -4.9, 0.7);
    }
    const d = this.route.delivery;
    // Where to stop: a flag at each end of the berth.
    const ends = d ? [d.bay.from, d.bay.to] : [this.route.finishX];
    for (const x of ends) {
      const b = new Baker();
      b.add(new THREE.SphereGeometry(0.42, 24, 18), paint(PALETTE.mustard, { wear: 0.3, dirt: 0.3, dirtTop: 0 }), [0, 0.05, 0]);
      b.add(tube(0.035, 2.6, 'y', 8), this.dark, [0, 1.4, 0]);
      b.add(rbox(0.85, 0.5, 0.03, 0.01), d ? this.red : this.dark, [0.44, 2.4, 0]);
      this.float(b.build(), x, 2.9, 0.9);
    }
  }

  /** Painted posts beside every sandbar, so the tide can be read. */
  private gauges(): void {
    if (!this.info.tide) return;
    const b = new Baker();
    for (const f of this.route.features) {
      const x = f.x - 1.5;
      const bottom = this.route.heightAt(x) - 1;
      const top = 1.4;
      b.add(rbox(0.34, top - bottom, 0.2, 0.03), this.white, [x, (top + bottom) / 2, -2.75]);
      for (let y = -2.4; y < top; y += 0.4) b.add(rbox(0.36, 0.2, 0.21, 0.01), y < this.info.level - 0.05 ? this.red : this.dark, [x, y, -2.75]);
    }
    this.group.add(b.build());
  }

  /** Coral, weed and fish, for looking at while you should be watching the waves. */
  private underwater(): void {
    const [from, to] = this.info.quay;
    const { deep } = this;
    const spots: { x: number; z: number; k: number }[] = [];
    for (let i = 0; i * 1.15 < to - from - 12; i++) {
      const x = from + 5 + i * 1.15 + hash(i) * 1.4;
      const top = this.info.level - this.route.heightAt(x);
      // Thick on the reefs, thin on open sand, none on the bars you cross.
      const reef = this.route.id === 'reef-road' && top < 4.8;
      if (!reef && (hash(i + 0.7) > 0.5 || (this.info.tide && top < 2.5))) continue;
      for (let k = 0; k < (reef ? 4 : 1); k++) {
        // Nothing tall where the hull goes by.
        const z = top < 3 ? (hash(i * 3 + k) > 0.5 ? 2.5 + hash(i + k) * 0.7 : -2.6 - hash(i * 5 + k) * 8) : 2.8 - hash(i * 3 + k) * 13;
        spots.push({ x: x + hash(i * 9 + k) * 1.1, z, k: Math.floor(hash(i * 7 + k * 3) * 4) });
      }
    }
    const fan = mergeGeometries([0, 1, 2, 3, 4, 5, 6].map((i) => tube(0.05, 0.9 + hash(i) * 0.5, 'y', 6, 0.03).translate(0, 0.5, 0).rotateZ((i - 3) * 0.3).rotateY(hash(i) * 1.2)))!;
    const brain = new THREE.SphereGeometry(0.42, 18, 12, 0, Math.PI * 2, 0, Math.PI / 1.7);
    const table = mergeGeometries([tube(0.09, 0.5, 'y', 8).translate(0, 0.25, 0), tube(0.65, 0.1, 'y', 18, 0.55).translate(0, 0.52, 0), tube(0.4, 0.08, 'y', 16, 0.34).translate(0.2, 0.75, 0.1)])!;
    const weed = mergeGeometries([0, 1, 2, 3, 4].map((i) => {
      const g = new THREE.PlaneGeometry(0.11, 1.5 + hash(i) * 0.9, 1, 7);
      return g.translate((hash(i + 0.4) - 0.5) * 0.5, 0.8 + hash(i) * 0.45, (hash(i + 0.8) - 0.5) * 0.4).rotateY(hash(i) * 3);
    }))!;
    const colours = this.stormy ? [['#6f5a4c', '#5a5e4a'], ['#676a58', '#53604f'], ['#655a4e', '#6a6250'], ['#39512f', '#46602f', '#2f452c']] : [['#e8644c', '#f08a5a', '#d64a78'], ['#d8a03c', '#c86a9a', '#8fae4a'], ['#4aa8a0', '#e0785a', '#b06ac0'], ['#4f8a3a', '#6f9c3a', '#3d7a48']];
    [fan, brain, table, weed].forEach((g, k) => {
      const mine = spots.filter((s) => s.k === k);
      if (!mine.length) return;
      const m = drowned(new THREE.MeshStandardMaterial({ roughness: 0.9, side: k === 3 ? THREE.DoubleSide : THREE.FrontSide }), deep, EDGE, k === 3 ? 0.11 : 0.0);
      const places = mine.map((s, i) => {
        const size = 0.6 + hash(i * 1.9 + k) * 0.8;
        return { matrix: new THREE.Matrix4().compose(new THREE.Vector3(s.x, this.route.heightAt(s.x) - Math.min(Math.max(-s.z - 6, 0) * 0.16, 5) - 0.06, s.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash(i) * 6, 0)), new THREE.Vector3(size, size, size)), colour: new THREE.Color(colours[k]![i % colours[k]!.length]) };
      });
      for (const mesh of scatter(g, m, places)) this.group.add(mesh);
    });
    // Fish swim in small shoals through the shallows.
    const body = new THREE.SphereGeometry(0.16, 12, 8).scale(1.5, 0.8, 0.4);
    const tail = new THREE.ConeGeometry(0.11, 0.18, 4).rotateZ(-Math.PI / 2).scale(1, 1, 0.3).translate(-0.28, 0, 0);
    const shape = mergeGeometries([body, tail])!;
    for (let k = 0; k * 34 < to - from - 30; k++) {
      const x = from + 18 + k * 34 + hash(k) * 12;
      const bottom = this.route.heightAt(x);
      if (this.info.level - bottom < 3.4) continue;
      const m = drowned(new THREE.MeshStandardMaterial({ color: this.stormy ? '#8b9aa0' : ['#f2b33a', '#e8603c', '#58b6d8'][k % 3], roughness: 0.4 }), deep, EDGE);
      const mesh = new THREE.InstancedMesh(shape, m, 9);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.fish.push({ mesh, x, y: bottom + 1 + hash(k + 0.4), z: 2.2 - hash(k + 0.7) * 4.5, way: k % 2 ? 1 : -1 });
    }
  }

  private driftwood(): void {
    const bark = plain('#7d6248', 1);
    const cut = plain('#c9a878', 0.95);
    for (const d of this.info.drift) {
      const b = new Baker();
      const def = DRIFT[d.kind];
      if (d.kind === 'timber') {
        b.add(tube(0.27, 3.36, 'x', 18, 0.24), bark);
        for (const s of [-1, 1]) b.add(tube(0.22, 0.04, 'x', 18), cut, [s * 1.69, 0, 0]);
        for (const [x, a] of [[-0.9, 0.7], [0.5, -0.9], [1.1, 0.4]] as const) b.add(tube(0.06, 0.45, 'y', 8, 0.035), bark, [x, 0.3, 0.05], [a, 0, a * 0.5]);
      } else if (d.kind === 'keg') {
        b.add(tube(def.radius, 0.95, 'z', 26), paint(PALETTE.mustard, { wear: 0.7, dirt: 0.4, scale: 2 }));
        for (const z of [-0.44, -0.15, 0.15, 0.44]) b.add(new THREE.TorusGeometry(def.radius, 0.025, 8, 30), this.dark, [0, 0, z]);
      } else {
        b.add(rbox(1.04, 0.94, 1.04, 0.03), this.wood);
        for (const s of [-1, 1]) for (const o of [-0.42, 0, 0.42]) b.add(rbox(1.1, 0.13, 0.05, 0.015), cut, [0, o, s * 0.53]);
      }
      const g = b.build();
      this.drift.push(g);
      this.group.add(g);
    }
  }

  update(sea: Sea, drifters: readonly Drifter[], time: number, alpha: number, dt: number, eye: THREE.Vector3): void {
    for (const f of this.floaters) {
      f.root.visible = Math.abs(f.x - eye.x) < 90;
      if (!f.root.visible) continue;
      // The same slant the water is drawn with.
      const x = f.x + f.z * 0.2;
      f.root.position.y = sea.waveAt(x) + f.lift;
      f.root.rotation.z = Math.atan(sea.slopeAt(x, 1.4)) * f.lean + Math.sin(time * 0.9 + f.x) * 0.03;
      f.root.rotation.x = Math.sin(time * 1.1 + f.x * 2) * 0.04;
    }
    drifters.forEach((d, i) => {
      const g = this.drift[i];
      if (!g) return;
      const p = d.tracked.pose(alpha);
      const side = d.aside ? 2.8 : 0;
      g.position.set(p.x, p.y, g.position.z + (side - g.position.z) * (1 - Math.exp(-3 * dt)));
      g.rotation.z = p.angle;
    });
    this.beams.forEach((b, i) => (b.rotation.y = time * 0.7 + i));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (const f of this.fish) {
      f.mesh.visible = Math.abs(f.x - eye.x) < 60;
      if (!f.mesh.visible) continue;
      const loop = time * 0.22 + f.x;
      const cx = f.x + Math.sin(loop) * 7;
      const way = Math.cos(loop) > 0 ? 0 : Math.PI;
      for (let i = 0; i < 9; i++) {
        q.setFromEuler(new THREE.Euler(0, way + Math.sin(time * 9 + i * 1.9) * 0.22, 0));
        m.compose(new THREE.Vector3(cx + (hash(i) - 0.5) * 3.4, f.y + (hash(i + 0.3) - 0.5) * 1.2 + Math.sin(time + i) * 0.08, f.z + (hash(i + 0.6) - 0.5) * 1.6), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.8 + hash(i + 0.9) * 0.6));
        f.mesh.setMatrixAt(i, m);
      }
      f.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
