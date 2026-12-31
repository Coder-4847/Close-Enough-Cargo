import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Vec3 = readonly [number, number, number];

const boxes = new Map<string, THREE.BufferGeometry>();
/** A box with softened edges. Shared between callers, so clone it before changing it. */
export function rbox(w: number, h: number, d: number, r = 0.03, segments = r < 0.022 ? 1 : 2): THREE.BufferGeometry {
  const key = [w, h, d, r, segments].map((v) => v.toFixed(3)).join();
  let g = boxes.get(key);
  if (!g) boxes.set(key, (g = mergeVertices(new RoundedBoxGeometry(w, h, d, segments, Math.min(r, w / 2.05, h / 2.05, d / 2.05)))));
  return g;
}

/** A cylinder along x, y or z. */
export function tube(r: number, length: number, axis: 'x' | 'y' | 'z' = 'y', segments = 24, r2 = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r2, r, length, segments);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

/** Extrudes a side profile across z, centred, with bevelled edges. */
export function slabOf(shape: THREE.Shape, depth: number, bevel = 0.05, curve = 20): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(depth - bevel * 2, 0.001), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel,
    bevelOffset: -bevel, bevelSegments: 4, curveSegments: curve,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}

/**
 * Collects many small parts and welds them into one mesh per material.
 * Detail stays cheap to draw, and shaders see each part's place in the finished object.
 */
export class Baker {
  private readonly parts = new Map<string, { material: THREE.Material; list: THREE.BufferGeometry[] }>();

  /** With a `section` length, parts are welded per stretch of route, so what's off screen can be skipped. */
  constructor(private readonly section = 0) {}

  add(g: THREE.BufferGeometry, m: THREE.Material, at: Vec3 = [0, 0, 0], turn: Vec3 = [0, 0, 0], scale: Vec3 = [1, 1, 1]): this {
    // Corners stay shared, so each is only worked out once per frame.
    const flat = g.index ? g.clone() : mergeVertices(g);
    for (const name of Object.keys(flat.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') flat.deleteAttribute(name);
    }
    flat.morphAttributes = {};
    flat.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(...scale),
      ),
    );
    const key = this.section ? `${m.id}/${Math.floor(at[0] / this.section)}` : String(m.id);
    const part = this.parts.get(key);
    if (part) part.list.push(flat);
    else this.parts.set(key, { material: m, list: [flat] });
    return this;
  }

  build(shadows = true): THREE.Group {
    const group = new THREE.Group();
    for (const { material, list } of this.parts.values()) {
      const merged = mergeGeometries(list);
      if (!merged) throw new Error('Parts could not be merged');
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = mesh.receiveShadow = shadows;
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    return group;
  }
}

/** Repeatable noise, so scenery is the same on every visit. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Splits instances into stretches of route, so the ones off screen cost nothing. */
export function scatter(
  geometry: THREE.BufferGeometry, material: THREE.Material, places: readonly { readonly matrix: THREE.Matrix4; readonly colour?: THREE.Color }[], section = 45,
): THREE.InstancedMesh[] {
  const sections = new Map<number, (typeof places)[number][]>();
  for (const p of places) {
    const key = Math.floor((p.matrix.elements[12] ?? 0) / section);
    const list = sections.get(key);
    if (list) list.push(p);
    else sections.set(key, [p]);
  }
  return [...sections.values()].map((list) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((p, i) => {
      mesh.setMatrixAt(i, p.matrix);
      if (p.colour) mesh.setColorAt(i, p.colour);
    });
    mesh.computeBoundingSphere();
    return mesh;
  });
}
