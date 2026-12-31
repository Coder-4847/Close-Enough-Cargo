import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash, scatter, tube } from '../Baker';
import type { Quality } from '../quality';
import { patch, plain, shared } from '../shading';
import { canvasTexture } from '../textures';
import { EDGE, ROAD_FAR, ROAD_NEAR, type Land } from './Land';

/** Keeps our own soft normals on both sides of a leaf or blade. */
const ONE_SIDED = (s: string): string =>
  s.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - 1\.0/, '1.0'));

function sway(m: THREE.Material, key: string, code: string): void {
  patch(m, key, (s) => {
    s.uniforms.uTime = shared.time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n${code}`);
    s.fragmentShader = ONE_SIDED(s.fragmentShader);
  });
}

function leafTexture(): THREE.Texture {
  const t = canvasTexture(256, 256, (c) => {
    for (let i = 0; i < 74; i++) {
      const a = hash(i) * Math.PI * 2;
      const r = Math.sqrt(hash(i + 0.31)) * 98;
      const v = 165 + hash(i + 0.62) * 90;
      c.save();
      c.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      c.rotate(hash(i + 0.93) * 6.3);
      c.fillStyle = `rgb(${v},${v},${v * 0.93})`;
      c.beginPath();
      c.moveTo(-17, 0);
      c.quadraticCurveTo(0, -12, 19, 0);
      c.quadraticCurveTo(0, 12, -17, 0);
      c.fill();
      c.restore();
    }
  });
  t.anisotropy = 4;
  return t;
}

/** A sphere with shared corners, so it shades smoothly instead of in facets. */
function smoothBlob(detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return mergeVertices(g);
}

interface Species {
  readonly blobs: readonly (readonly [number, number, number, number])[];
  readonly leaves: number;
  readonly size: number;
  readonly trunk: number;
  readonly trunkTop: number;
  readonly bark: string;
  readonly tints: readonly string[];
  readonly share: number;
}

const SPECIES: readonly Species[] = [
  {
    // Oak
    blobs: [[0, 4.3, 0, 1.55], [-1.35, 3.6, 0.3, 1.2], [1.4, 3.7, -0.1, 1.25], [0.45, 3.5, 1.0, 1.1], [-0.5, 5.4, 0, 1.05], [0.8, 4.9, -0.7, 1.0]],
    leaves: 250, size: 1.12, trunk: 0.27, trunkTop: 3.6, bark: '#5b4634', tints: ['#6f8f34', '#7f9a3a', '#5f8436', '#8fa13f'], share: 0.44,
  },
  {
    // Round lime
    blobs: [[0, 3.6, 0, 1.3], [0.4, 4.5, 0.1, 1.0], [-0.5, 4.1, 0.3, 0.95], [0.1, 2.8, 0.4, 0.95]],
    leaves: 170, size: 0.95, trunk: 0.17, trunkTop: 2.9, bark: '#6a5643', tints: ['#94a83f', '#a3ad45', '#86a040'], share: 0.24,
  },
  {
    // Poplar
    blobs: [[0, 2.2, 0, 0.6], [0.06, 2.9, 0, 0.72], [-0.05, 3.6, 0, 0.8], [0.05, 4.3, 0.05, 0.8], [-0.04, 5.0, 0, 0.74], [0.03, 5.7, 0, 0.64], [0, 6.4, 0, 0.52], [0, 7.0, 0, 0.4], [0, 7.6, 0, 0.26]],
    leaves: 260, size: 0.66, trunk: 0.16, trunkTop: 3, bark: '#6d5b48', tints: ['#5d7f38', '#6b8a3c'], share: 0.2,
  },
  {
    // Copper beech, used sparingly
    blobs: [[0, 4.0, 0, 1.45], [-1.0, 3.4, 0.4, 1.05], [1.05, 3.5, 0.2, 1.1], [0.1, 5.1, 0, 1.05]],
    leaves: 210, size: 1.05, trunk: 0.24, trunkTop: 3.3, bark: '#54402f', tints: ['#a5682f', '#b9833a', '#8f5a33'], share: 0.12,
  },
];

function crown(s: Species, seed: number): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const total = s.blobs.reduce((a, b) => a + b[3] ** 2, 0);
  const lowest = Math.min(...s.blobs.map((b) => b[1] - b[3]));
  const highest = Math.max(...s.blobs.map((b) => b[1] + b[3]));
  const out = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < s.leaves; i++) {
    // Bigger blobs get more leaves. Order is random, so drawing fewer thins evenly.
    let pick = hash(seed + i * 1.37) * total;
    let blob = s.blobs[0]!;
    for (const b of s.blobs) {
      blob = b;
      pick -= b[3] ** 2;
      if (pick <= 0) break;
    }
    const a = hash(seed + i * 2.11) * Math.PI * 2;
    const h = hash(seed + i * 3.73) * 2 - 1;
    const flat = Math.sqrt(1 - h * h);
    out.set(Math.cos(a) * flat, h, Math.sin(a) * flat);
    const r = blob[3] * (0.72 + hash(seed + i * 5.3) * 0.32);
    const c = [blob[0] + out.x * r, blob[1] + out.y * r * 0.92, blob[2] + out.z * r] as const;
    // Lean each card towards the camera, or it would vanish edge-on.
    const face = new THREE.Vector3(out.x * 0.6 + (hash(seed + i * 7.1) - 0.5) * 0.8, out.y * 0.6 + (hash(seed + i * 8.3) - 0.5) * 0.8, Math.abs(out.z) * 0.4 + 0.55).normalize();
    u.set(0, 1, 0).cross(face).normalize().applyAxisAngle(face, hash(seed + i * 9.7) * 6.3);
    v.crossVectors(face, u);
    const half = (s.size * (0.75 + hash(seed + i * 4.9) * 0.5)) / 2;
    const high = (c[1] - lowest) / (highest - lowest);
    const shade = (0.42 + 0.58 * high) * (0.72 + 0.28 * Math.max(out.y * 0.5 + 0.5, 0)) * (0.9 + hash(seed + i) * 0.2);
    const n = out.clone().multiplyScalar(0.85).add(new THREE.Vector3(0, 0.35, 0.15)).normalize();
    const at = position.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      position.push(c[0] + (u.x * x + v.x * y) * half, c[1] + (u.y * x + v.y * y) * half, c[2] + (u.z * x + v.z * y) * half);
      normal.push(n.x, n.y, n.z);
      uv.push((x + 1) / 2, (y + 1) / 2);
      colour.push(shade, shade, shade * 0.94);
    }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  return g;
}

/** Bakes a tint into a part, so one instanced mesh can carry several colours. */
function tinted(g: THREE.BufferGeometry, colour: (x: number, y: number, z: number) => string): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const p = flat.attributes.position as THREE.BufferAttribute;
  const out = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) c.set(colour(p.getX(i), p.getY(i), p.getZ(i))).toArray(out, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(out, 3));
  flat.deleteAttribute('uv');
  return flat;
}

/** Drooping tiers of needles, each with a lid of snow. */
function pine(seed: number): THREE.BufferGeometry {
  const parts = [tinted(tube(0.2, 1.8, 'y', 8, 0.12).translate(0, 0.6, 0), () => '#5a4332')];
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = 1.75 * (1 - t) + 0.28;
    const h = 1.25 - t * 0.25;
    const y = 1.35 + i * 0.83;
    const g = new THREE.ConeGeometry(r, h, 18, 3, true);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const a = Math.atan2(p.getZ(k), p.getX(k));
      const low = 0.5 - p.getY(k) / h;
      const jag = 1 + low * (0.16 * Math.sin(a * 9 + seed + i * 2) + 0.07 * Math.sin(a * 4 + i));
      p.setXYZ(k, p.getX(k) * jag, p.getY(k) - low * low * 0.16 * (1 + Math.sin(a * 9 + seed + i * 2)), p.getZ(k) * jag);
    }
    g.computeVertexNormals();
    const base = y - h / 2;
    parts.push(tinted(g.translate(0, y, 0), (x, py, z) => {
      const low = 1 - (py - base) / h;
      const patch = Math.sin(Math.atan2(z, x) * 5 + i * 1.9 + seed);
      return low < 0.42 + patch * 0.22 ? '#e6edf5' : low > 0.8 ? '#1f3f38' : '#2f5a4c';
    }));
  }
  return mergeGeometries(parts) ?? (parts[0] as THREE.BufferGeometry);
}

/** Saguaro: ribbed, armed, unbothered. */
function saguaro(seed: number): THREE.BufferGeometry {
  const green = (x: number, y: number, z: number): string => (Math.sin(Math.atan2(z, x) * 12) > 0.35 ? '#8fa565' : Math.sin(y * 9) > 0.9 ? '#7c9457' : '#5f7d46');
  const limb = (points: readonly (readonly [number, number, number])[], r: number): THREE.BufferGeometry => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    return new THREE.TubeGeometry(curve, 20, r, 14);
  };
  const h = 3.6 + (seed % 2) * 0.9;
  const parts = [limb([[0, -0.4, 0], [0.03, h * 0.5, 0], [0, h, 0]], 0.3), new THREE.SphereGeometry(0.3, 14, 10).translate(0, h, 0)];
  const arm = (side: number, y: number, up: number): void => {
    parts.push(limb([[0, y, 0], [side * 0.55, y - 0.02, 0.05], [side * 0.88, y + 0.28, 0.08], [side * 0.9, y + up, 0.08]], 0.19));
    parts.push(new THREE.SphereGeometry(0.19, 12, 8).translate(side * 0.9, y + up, 0.08));
  };
  arm(1, h * 0.42, 1.5);
  if (seed !== 1) arm(-1, h * 0.55, 1.15);
  return mergeGeometries(parts.map((g) => tinted(g, green))) ?? (parts[0] as THREE.BufferGeometry);
}

function trunk(s: Species): THREE.BufferGeometry {
  const parts = [tube(s.trunk * 1.25, s.trunkTop + 0.8, 'y', 10, s.trunk * 0.6).translate(0, (s.trunkTop - 0.8) / 2, 0)];
  s.blobs.slice(1, 4).forEach(([x, y, z]) => {
    const from = new THREE.Vector3(0, s.trunkTop * 0.55, 0);
    const to = new THREE.Vector3(x * 0.85, y, z * 0.85);
    const d = to.clone().sub(from);
    const g = tube(s.trunk * 0.45, d.length(), 'y', 7, s.trunk * 0.18);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    parts.push(g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2));
  });
  return mergeGeometries(parts) ?? parts[0]!;
}

/** Trees, bushes, grass and flowers. */
export class Plants {
  readonly group = new THREE.Group();
  private readonly crowns: { geometry: THREE.BufferGeometry; quads: number }[] = [];
  private readonly tufts: { mesh: THREE.InstancedMesh; full: number }[] = [];

  constructor(private readonly land: Land) {
    if (land.biome === 'valley') this.trees(leafTexture());
    else this.outcrops(land.biome);
    this.farTrees();
    this.grass();
  }

  setQuality(q: Quality): void {
    for (const c of this.crowns) c.geometry.setDrawRange(0, Math.round(c.quads * q.leaves) * 6);
    for (const t of this.tufts) t.mesh.count = Math.max(1, Math.round(t.full * q.grass));
  }

  private trees(leaf: THREE.Texture): void {
    const { route } = this.land;
    const spots: { x: number; z: number; s: number; kind: number }[] = [];
    const add = (x: number, z: number, s: number, kind: number): void => {
      if (this.land.clear(x, z, 4)) spots.push({ x, z, s, kind });
    };
    const kindOf = (r: number): number => {
      let at = 0;
      let sum = 0;
      for (const [i, s] of SPECIES.entries()) {
        at = i;
        sum += s.share;
        if (r < sum) break;
      }
      return at;
    };
    const length = route.endX - route.startX + 90;
    const start = route.startX - 45;
    // Groves with gaps between them, so the hills keep showing through.
    for (let g = 0; g * 21 < length; g++) {
      const cx = start + g * 21 + hash(g + 0.1) * 12;
      const cz = -19 - hash(g + 0.5) * 30;
      const kind = kindOf(hash(g + 0.8));
      const n = 2 + Math.floor(hash(g + 0.3) * 5);
      for (let i = 0; i < n; i++) {
        const other = hash(g * 9 + i) > 0.74 ? kindOf(hash(g * 5 + i + 0.2)) : kind;
        add(cx + (hash(g * 13 + i) - 0.5) * 13, cz + (hash(g * 17 + i) - 0.5) * 9, 0.85 + hash(g * 19 + i) * 0.6, other);
      }
    }
    // A few single trees close to the road.
    for (let i = 0; i * 43 < length; i++) add(start + i * 43 + hash(i + 0.7) * 24, -8.8 - hash(i + 0.4) * 3, 0.8 + hash(i + 0.6) * 0.3, hash(i + 0.9) > 0.5 ? 0 : 1);
    // One neat poplar avenue.
    for (let i = 0; i < 9; i++) add(route.startX + length * 0.56 + i * 5.2, -31 - i * 0.7, 0.95 + hash(i) * 0.15, 2);

    SPECIES.forEach((s, k) => {
      const mine = spots.filter((p) => p.kind === k);
      if (!mine.length) return;
      const geometry = crown(s, k * 100 + 7);
      this.crowns.push({ geometry, quads: s.leaves });
      const material = new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.42, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, emissive: '#5d6b1e', emissiveIntensity: 0.05 });
      sway(material, 'cec-leaf', `
        float gust = sin(uTime * 0.9 + root.x * 0.08) * 0.6 + sin(uTime * 2.3 + root.x * 0.3) * 0.25;
        transformed.x += gust * 0.028 * position.y;
        transformed.xy += vec2(sin(uTime * 3.1 + position.y * 4.0 + position.z * 7.0), cos(uTime * 2.7 + position.x * 5.0)) * 0.035;`);
      const places = mine.map((p, i) => ({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(p.x, this.land.at(p.x, p.z) - 0.1, p.z),
          // Small turns only: the leaf cards are built to face the camera side.
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (hash(i + k) - 0.5) * 1.1),
          new THREE.Vector3(p.s * (hash(i + 0.4) > 0.5 ? 1 : 1.12), p.s * (0.92 + hash(i + 0.2) * 0.22), p.s),
        ),
        colour: new THREE.Color(s.tints[Math.floor(hash(i + k * 3) * s.tints.length)] ?? s.tints[0]),
      }));
      const wood = scatter(trunk(s), plain('#ffffff', 0.95), places.map((p) => ({ matrix: p.matrix, colour: new THREE.Color(s.bark) })));
      for (const mesh of [...scatter(geometry, material, places), ...wood]) {
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
      }
    });
  }

  /** What grows where trees won't, or won't without a coat of snow. */
  private outcrops(biome: 'desert' | 'frost'): void {
    const { land } = this;
    const { route } = land;
    const length = route.endX - route.startX + 90;
    const start = route.startX - 45;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const forms = biome === 'desert' ? [saguaro(0), saguaro(1), saguaro(2)] : [pine(1), pine(4), pine(7)];
    const lists: { matrix: THREE.Matrix4; colour: THREE.Color }[][] = forms.map(() => []);
    const at = (share: number): number => route.startX + (route.endX - route.startX) * share;
    const sites = biome === 'desert' ? [[at(0.3), 11]] : [[at(0.22), 7], [at(0.245) + 13, 6], [at(0.66), 8], [at(0.85), 5]] as const;
    const put = (x: number, z: number, s: number, k: number): void => {
      if (!land.clear(x, z, biome === 'desert' ? 2 : 3)) return;
      // Leave the buildings in view.
      if (z > -40 && sites.some(([at, wide]) => Math.abs(x - at) < wide)) return;
      lists[k % 3]?.push({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(x, land.at(x, z) - 0.1, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash(x + z) * 6.3, (hash(x * 1.7) - 0.5) * 0.07)),
          new THREE.Vector3(s, s * (0.9 + hash(x * 2.3) * 0.25), s),
        ),
        colour: new THREE.Color('#ffffff').multiplyScalar(0.84 + hash(x * 3.7) * 0.2),
      });
    };
    if (biome === 'desert') {
      for (let i = 0; i * 9 < length; i++) put(start + i * 9 + hash(i + 0.1) * 8, -7.6 - hash(i + 0.4) ** 1.6 * 38, 0.7 + hash(i + 0.7) * 0.65, i);
    } else {
      // Dense stands with clearings, thinning out towards the road.
      for (let g = 0; g * 13 < length; g++) {
        const cx = start + g * 13 + hash(g + 0.1) * 9;
        const cz = -14 - hash(g + 0.5) * 38;
        for (let i = 0; i < 3 + hash(g + 0.3) * 6; i++) put(cx + (hash(g * 13 + i) - 0.5) * 12, cz + (hash(g * 17 + i) - 0.5) * 11, 0.7 + hash(g * 19 + i) * 0.75, g + i);
      }
      for (let i = 0; i * 37 < length; i++) put(start + i * 37 + hash(i + 0.7) * 22, -8.4 - hash(i + 0.4) * 2.5, 0.55 + hash(i + 0.6) * 0.3, i);
    }
    // Loose boulders, and scrub in the desert
    const stone = smoothBlob(2);
    const p = stone.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const k = 1 + 0.18 * Math.sin(v.x * 3.1 + 1) * Math.sin(v.y * 2.7) + 0.1 * Math.sin(v.z * 5 + v.x * 2);
      p.setXYZ(i, v.x * k, v.y * k * 0.75, v.z * k);
    }
    stone.computeVertexNormals();
    const tints = biome === 'desert' ? ['#a8694a', '#ba8058', '#94583c'] : ['#8a94a0', '#dfe7f0', '#737d89'];
    const boulders = Array.from({ length: Math.round(length / 5) }, (_, i) => {
      const x = start + hash(i + 0.21) * length;
      const z = -5.6 - hash(i + 0.61) ** 2 * 34;
      const s = land.clear(x, z, 2) ? 0.18 + hash(i + 0.91) ** 3 * 1.3 : 0;
      return { matrix: new THREE.Matrix4().makeRotationY(hash(i) * 6).scale(new THREE.Vector3(s * 1.3, s, s)).setPosition(x, land.at(x, z) + s * 0.2, z), colour: new THREE.Color(tints[i % 3]) };
    });
    for (const mesh of [...forms.flatMap((g, k) => (lists[k]?.length ? scatter(g, material, lists[k] ?? []) : [])), ...scatter(stone, plain('#ffffff', 0.95), boulders)]) {
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** Soft round copses on the distant fields. */
  private farTrees(): void {
    const { route } = this.land;
    const blob = smoothBlob(3);
    const p = blob.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 1 + 0.13 * Math.sin(v.x * 5 + v.z * 3) * Math.cos(v.y * 6 + v.x * 4) + 0.05 * Math.sin(v.x * 13 + 2) * Math.sin(v.y * 12 + v.z * 9);
      p.setXYZ(i, v.x * k, v.y * k + 0.55, v.z * k);
    }
    blob.computeVertexNormals();
    const { biome } = this.land;
    const far = { valley: '#56783a', desert: '#7d7a45', frost: '#3f6a62' }[biome];
    const n = Math.round((biome === 'desert' ? 260 : 560) * Math.max((route.endX - route.startX) / 900, 1));
    const from = route.startX - 150;
    const span = route.endX - route.startX + 300;
    const places = Array.from({ length: n }, (_, i) => {
      const grove = Math.floor(i / 7);
      const x = from + hash(grove + 0.15) * span + (hash(i + 0.5) - 0.5) * 17;
      const z = -76 - hash(grove + 0.65) * 92 + (hash(i + 0.25) - 0.5) * 6;
      const s = (1.5 + hash(i + 0.85) * 1.7) * (biome === 'desert' ? 0.4 : 1);
      return {
        matrix: new THREE.Matrix4().makeScale(s, s * (0.85 + hash(i) * 0.5) * (biome === 'frost' ? 1.9 : 1), s).setPosition(x, this.land.at(x, z), z),
        colour: new THREE.Color(hash(grove) > 0.86 ? { valley: '#a8763a', desert: '#a39152', frost: '#c9d6e2' }[biome] : far).offsetHSL(0, 0, (hash(i + 0.4) - 0.5) * 0.07),
      };
    });
    if (biome === 'frost') {
      // Same copses, but pointed.
      const cone = new THREE.ConeGeometry(0.75, 2, 9);
      cone.translate(0, 0.8, 0);
      this.group.add(...scatter(cone, plain('#ffffff', 1), places, 70));
    } else this.group.add(...scatter(blob, plain('#ffffff', 1), places, 70));
  }

  private grass(): void {
    const { route } = this.land;
    // One tuft: seven curved, tapering blades.
    const position: number[] = [];
    const normal: number[] = [];
    const colour: number[] = [];
    const index: number[] = [];
    for (let b = 0; b < 7; b++) {
      const a = hash(b + 0.1) * Math.PI * 2;
      const lean = 0.1 + hash(b + 0.2) * 0.2;
      const h = 0.26 + hash(b + 0.3) * 0.26;
      const w = 0.017 + hash(b + 0.4) * 0.011;
      const ox = (hash(b + 0.5) - 0.5) * 0.2;
      const oz = (hash(b + 0.6) - 0.5) * 0.16;
      const at = position.length / 3;
      for (let k = 0; k <= 3; k++) {
        const t = k / 3;
        const half = w * (1 - t * t);
        const x = ox + Math.cos(a) * lean * t * t;
        const z = oz + Math.sin(a) * lean * t * t;
        position.push(x - half, h * t, z, x + half, h * t, z);
        const l = 0.42 + t * 0.75;
        for (let e = 0; e < 2; e++) {
          normal.push(Math.cos(a) * 0.25, 0.93, 0.27);
          colour.push(l, l, l * 0.9);
        }
        if (k) index.push(at + k * 2 - 2, at + k * 2 - 1, at + k * 2, at + k * 2, at + k * 2 - 1, at + k * 2 + 1);
      }
    }
    const blades = new THREE.BufferGeometry();
    blades.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    blades.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    blades.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    blades.setIndex(index);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const WIND = `
      float bend = (sin(uTime * 1.7 + root.x * 0.55 + root.z * 0.4) * 0.6 + sin(uTime * 3.9 + root.x * 1.7) * 0.25 + 0.25) * 0.13;
      transformed.x += bend * position.y * 2.2;`;
    sway(material, 'cec-grass', WIND);

    // Flower heads on thin stems.
    const head = mergeGeometries([
      new THREE.CircleGeometry(0.05, 8).rotateX(-0.5).translate(0, 0.42, 0.01),
      new THREE.CircleGeometry(0.043, 8).rotateX(-0.2).translate(0.13, 0.33, 0.03),
      new THREE.CircleGeometry(0.046, 8).rotateX(-0.7).translate(-0.1, 0.36, -0.05),
      new THREE.PlaneGeometry(0.008, 0.42).translate(0, 0.21, 0),
    ])!;
    const bloom = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
    sway(bloom, 'cec-flower', WIND);

    const chunk = 14;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const { biome } = this.land;
    const turfTints = { valley: ['#6d8f2c', '#7e9a34', '#93a03c', '#5c8130', '#b3a34d'], desert: ['#c9a75c', '#b8934c', '#a58a4e', '#d6b870', '#8d8a4a'], frost: ['#c9bd93', '#b5aa84', '#dfe4e6', '#a79d78', '#cfd8dd'] }[biome];
    const flowerTints = biome === 'desert' ? ['#d8452e', '#e08fb0', '#e9b13b', '#f3e3b8'] : ['#d8452e', '#f3e3b8', '#e9b13b', '#8f7fc0'];
    // Desert grass grows in tufts with bare sand between. In the snow only the tallest show.
    const sparse = { valley: 0, desert: 0.72, frost: 0.86 }[biome];
    const euler = new THREE.Euler();
    const q = new THREE.Quaternion();
    const place = (mesh: THREE.InstancedMesh, i: number, x: number, z: number, s: number): void => {
      euler.set(0, hash(x * 3.1 + z) * 6.3, 0);
      const y = this.land.at(x, z) - (z < -6.2 && z > -7 ? 0.05 : 0.01);
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(euler), new THREE.Vector3(s, s, s)));
    };
    const paved = (x: number): boolean => !route.air && !this.land.clear(x, -3, 0.2);
    for (let x0 = route.startX + 2, k = 0; x0 < route.endX; x0 += chunk, k++) {
      // Nobody can see grass from up there.
      if (route.air && !this.land.airfield(x0, 60)) continue;
      const n = biome === 'valley' ? 1150 : 700;
      const mesh = new THREE.InstancedMesh(blades, material, n);
      const nf = biome === 'valley' ? 70 : biome === 'desert' ? 14 : 1;
      const flowers = new THREE.InstancedMesh(head, bloom, nf);
      for (let i = 0; i < n + nf; i++) {
        const r = k * 1700 + i;
        const x = x0 + hash(r + 0.1) * chunk;
        // Two in five go on the front lip, where the camera sees them best.
        const front = hash(r + 0.2) < 0.4;
        const t = hash(r + 0.3);
        const z = front ? ROAD_NEAR + 0.22 + t * (EDGE - ROAD_NEAR - 0.2) : ROAD_FAR - 0.25 - t ** 1.35 * 9.5;
        const bare = hash(Math.floor(x * 1.3) + Math.floor(z * 1.7) * 31) < sparse || (biome === 'frost' && i >= n);
        const s = (bare ? 0 : 1) * (front ? 0.5 + t * 0.55 : 0.75 + t * 0.75) * (0.7 + hash(r + 0.4) * 0.6);
        if (i < n) {
          place(mesh, i, x, z, paved(x) && z > -12 ? 0 : s);
          mesh.setColorAt(i, c.set(turfTints[Math.floor(hash(r + 0.6) ** 1.3 * turfTints.length)] ?? '#7e9a34'));
        } else {
          // Drifts of one colour at a time.
          const drift = Math.floor(hash(k * 3 + 0.5) * flowerTints.length + (hash(r + 0.8) > 0.8 ? 1 : 0)) % flowerTints.length;
          place(flowers, i - n, x, z, paved(x) && z > -12 ? 0 : s * 1.05);
          flowers.setColorAt(i - n, c.set(flowerTints[drift] ?? '#fff'));
        }
      }
      for (const [o, full] of [[mesh, n], [flowers, nf]] as const) {
        o.receiveShadow = true;
        o.computeBoundingSphere();
        this.tufts.push({ mesh: o, full });
        this.group.add(o);
      }
    }
  }
}
