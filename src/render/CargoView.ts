import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CargoKind } from '../config/cargo';
import type { CargoItem } from '../sim/Cargo';
import type { Pose } from '../physics/PhysicsWorld';
import { canvasTexture } from './textures';

type Part = [THREE.BufferGeometry, string, number?, number?, number?, number?];

const box = (w: number, h: number, d: number, r = 0.03): THREE.BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const rod = (r: number, length: number, segments = 32): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(r, r, length, segments).rotateX(Math.PI / 2);

function crate(): Part[] {
  const wood = '#c79a5e';
  const trim = '#a87a43';
  const parts: Part[] = [[box(0.84, 0.84, 0.84, 0.01), '#8d6535']];
  for (let i = 0; i < 4; i++) parts.push([box(0.84, 0.185, 0.88, 0.012), wood, 0, -0.3 + i * 0.2, 0]);
  for (const s of [-1, 1]) {
    parts.push([box(0.9, 0.12, 0.9, 0.012), trim, 0, s * 0.39, 0]);
    parts.push([box(0.12, 0.9, 0.9, 0.012), trim, s * 0.39, 0, 0]);
  }
  const brace = box(0.92, 0.1, 0.02, 0.008).rotateZ(Math.PI / 4);
  parts.push([brace, trim, 0, 0, 0.445]);
  return parts;
}

/** Lying on its side, end towards the camera, because that's the way it rolls. */
function barrel(): Part[] {
  const parts: Part[] = [[rod(0.335, 1.05, 48), '#3f7480']];
  for (const z of [-0.5, -0.17, 0.17, 0.5]) parts.push([rod(0.36, 0.06, 48), '#356370', 0, 0, z]);
  parts.push([rod(0.3, 0.02, 48), '#4c8794', 0, 0, 0.525]);
  parts.push([rod(0.05, 0.03, 20), '#efe5d0', 0.17, 0.1, 0.54]);
  parts.push([rod(0.03, 0.03, 20), '#2b2c2e', -0.2, -0.04, 0.54]);
  parts.push([box(0.34, 0.09, 0.01, 0.004), '#efe5d0', 0, -0.13, 0.538]);
  return parts;
}

function sofa(): Part[] {
  const cloth = '#d9a441';
  const seat = '#e4b658';
  const parts: Part[] = [
    [box(1.9, 0.3, 0.84, 0.06), cloth, 0, -0.18, 0],
    [box(1.78, 0.62, 0.22, 0.09), cloth, 0, 0.08, -0.36],
  ];
  for (const s of [-1, 1]) {
    parts.push([box(0.27, 0.66, 0.86, 0.11), cloth, s * 0.815, 0.06, 0]);
    parts.push([box(0.67, 0.17, 0.66, 0.07), seat, s * 0.34, -0.01, 0.1]);
    parts.push([box(0.62, 0.36, 0.16, 0.07), seat, s * 0.34, 0.2, -0.23]);
    for (const z of [-0.3, 0.3]) parts.push([new THREE.CylinderGeometry(0.035, 0.025, 0.09, 12), '#5b3d28', s * 0.78, -0.345, z]);
  }
  return parts;
}

function tyres(): Part[] {
  const parts: Part[] = [];
  for (let i = 0; i < 3; i++) {
    const y = -0.25 + i * 0.25;
    parts.push([new THREE.TorusGeometry(0.29, 0.125, 18, 48).rotateX(Math.PI / 2), i === 1 ? '#34363a' : '#2a2c2f', 0, y, 0]);
    parts.push([new THREE.TorusGeometry(0.412, 0.012, 8, 48).rotateX(Math.PI / 2), '#e9e0cc', 0, y, 0]);
  }
  return parts;
}

function fridge(): Part[] {
  const mint = '#a9cdb9';
  return [
    [box(0.78, 1.52, 0.7, 0.1), mint, 0, 0.04, -0.03],
    [box(0.74, 0.4, 0.1, 0.045), '#b8d9c6', 0, 0.57, 0.33],
    [box(0.74, 1.04, 0.1, 0.045), '#b8d9c6', 0, -0.17, 0.33],
    [box(0.035, 0.22, 0.05, 0.015), '#d8dadb', -0.27, 0.53, 0.41, 1],
    [box(0.035, 0.42, 0.05, 0.015), '#d8dadb', -0.27, 0.08, 0.41, 1],
    [box(0.2, 0.05, 0.02, 0.008), '#c8452c', 0.16, 0.66, 0.385],
    [box(0.7, 0.1, 0.6, 0.02), '#4a4f50', 0, -0.75, -0.02],
  ];
}

function vase(): Part[] {
  const profile = [
    [0, -0.36], [0.115, -0.36], [0.13, -0.335], [0.17, -0.2], [0.215, -0.05], [0.205, 0.08],
    [0.13, 0.2], [0.095, 0.26], [0.11, 0.32], [0.14, 0.355], [0.13, 0.36], [0.09, 0.3], [0.09, 0.2],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return [
    [new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(60), 40), '#f3efe4'],
    [new THREE.TorusGeometry(0.214, 0.012, 8, 40).rotateX(Math.PI / 2), '#2f5f9c', 0, -0.04, 0],
    [new THREE.TorusGeometry(0.196, 0.012, 8, 40).rotateX(Math.PI / 2), '#2f5f9c', 0, -0.12, 0],
    [new THREE.TorusGeometry(0.1, 0.012, 8, 40).rotateX(Math.PI / 2), '#2f5f9c', 0, 0.25, 0],
  ];
}

function piano(): Part[] {
  const wood = '#5a3324';
  const dark = '#42241a';
  const parts: Part[] = [
    [box(1.5, 1.18, 0.5, 0.025), wood, 0, -0.01, -0.2],
    [box(1.5, 0.06, 0.6, 0.02), dark, 0, 0.59, -0.18],
    [box(1.5, 0.09, 0.42, 0.02), dark, 0, 0.0, 0.2],
    [box(1.3, 0.35, 0.03, 0.012), '#6b3f2c', 0, 0.35, 0.06],
    [box(1.3, 0.42, 0.03, 0.012), '#6b3f2c', 0, -0.31, 0.06],
    [box(1.5, 0.07, 0.66, 0.015), dark, 0, -0.585, 0.0],
    [box(1.32, 0.05, 0.24, 0.008), '#f6f0e0', 0, 0.055, 0.27],
    [box(0.5, 0.03, 0.03, 0.01), '#c9a04e', 0, 0.2, 0.09, 1],
  ];
  for (const s of [-1, 1]) parts.push([box(0.09, 0.55, 0.12, 0.02), dark, s * 0.69, -0.3, 0.33]);
  for (let i = 0; i < 18; i++) {
    if (i % 7 !== 2 && i % 7 !== 6) parts.push([box(0.035, 0.03, 0.14, 0.006), '#1d1a19', -0.6 + i * 0.0705, 0.088, 0.23]);
  }
  return parts;
}

function melon(): THREE.Mesh {
  const map = canvasTexture(512, 128, (c) => {
    c.fillStyle = '#5d9442';
    c.fillRect(0, 0, 512, 128);
    c.fillStyle = '#2f5c2e';
    for (let i = 0; i < 9; i++) {
      c.beginPath();
      for (let y = 0; y <= 128; y += 4) c.lineTo(i * 57 + Math.sin(y * 0.22 + i * 2) * 5, y);
      for (let y = 128; y >= 0; y -= 4) c.lineTo(i * 57 + 21 + Math.sin(y * 0.25 + i * 3) * 6, y);
      c.fill();
    }
  });
  // Poles point along the long side, like a real melon.
  const g = new THREE.SphereGeometry(1, 40, 28).rotateZ(Math.PI / 2).scale(0.275, 0.215, 0.215);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.4 }));
}

const BUILD: Record<Exclude<CargoKind, 'watermelon'>, () => Part[]> = { crate, barrel, sofa, tyres, fridge, vase, piano };
const ROUGHNESS: Partial<Record<CargoKind, number>> = { sofa: 0.95, tyres: 0.9, fridge: 0.25, vase: 0.15, piano: 0.3, barrel: 0.45 };

/** Each kind is modelled once. Items share geometry and own their materials. */
const templates = new Map<CargoKind, THREE.Group>();

function template(kind: CargoKind): THREE.Group {
  const ready = templates.get(kind);
  if (ready) return ready;
  const group = new THREE.Group();
  if (kind === 'watermelon') group.add(melon());
  else {
    for (const [g, color, x = 0, y = 0, z = 0, metal = 0] of BUILD[kind]()) {
      const m = new THREE.MeshStandardMaterial({ color, roughness: metal ? 0.3 : (ROUGHNESS[kind] ?? 0.8), metalness: metal * 0.6 });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      group.add(mesh);
    }
  }
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });
  templates.set(kind, group);
  return group;
}

export function buildCargo(kind: CargoKind): THREE.Group {
  const copy = template(kind).clone(true);
  copy.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = (o.material as THREE.Material).clone();
  });
  return copy;
}

const GLOW = new THREE.Color('#ffcf7a');

/** Draws every item, the grab highlight, and the ghost that shows where a drop will land. */
export class CargoView {
  readonly group = new THREE.Group();
  private views: { item: CargoItem; root: THREE.Group; glow: number }[] = [];
  private ghost: { kind: CargoKind; root: THREE.Group } | null = null;
  private readonly guide: THREE.Mesh;
  private readonly ghostMaterial = new THREE.MeshBasicMaterial({
    color: '#fff6de', transparent: true, opacity: 0.5, depthWrite: false,
  });

  constructor() {
    const dashes = canvasTexture(4, 32, (c) => {
      c.clearRect(0, 0, 4, 32);
      c.fillStyle = '#fff';
      c.fillRect(0, 0, 4, 17);
    });
    dashes.wrapT = THREE.RepeatWrapping;
    this.guide = new THREE.Mesh(
      new THREE.PlaneGeometry(0.045, 1),
      new THREE.MeshBasicMaterial({ color: '#fff6de', map: dashes, transparent: true, opacity: 0.8, depthTest: false }),
    );
    this.guide.visible = false;
    this.guide.renderOrder = 5;
    this.group.add(this.guide);
  }

  reset(cargo: readonly CargoItem[]): void {
    for (const v of this.views) {
      this.group.remove(v.root);
      v.root.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose();
      });
    }
    this.views = cargo.map((item) => {
      const root = buildCargo(item.kind);
      this.group.add(root);
      return { item, root, glow: 0 };
    });
    this.showLanding(null, null);
  }

  update(dt: number, alpha: number, candidate: CargoItem | null): void {
    for (const v of this.views) {
      const p = v.item.tracked.pose(alpha);
      // Spilled items roll off towards the verge, clear of the road.
      const side = v.item.lost ? 2.75 : 0;
      const z = v.root.position.z + (side - v.root.position.z) * (1 - Math.exp(-5 * dt));
      v.root.position.set(p.x, p.y, z);
      v.root.rotation.z = p.angle;
      const glow = v.item === candidate ? 1 : 0;
      if (glow === v.glow) continue;
      v.glow = glow;
      v.root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const m = o.material as THREE.MeshStandardMaterial;
        m.emissive.copy(GLOW);
        m.emissiveIntensity = glow * 0.38;
      });
    }
  }

  showLanding(item: CargoItem | null, landing: Pose | null, alpha = 1): void {
    const on = item !== null && landing !== null;
    this.guide.visible = on;
    if (this.ghost && (!on || this.ghost.kind !== item.kind)) {
      this.group.remove(this.ghost.root);
      this.ghost = null;
    }
    if (!on) return;
    if (!this.ghost) {
      const root = template(item.kind).clone(true);
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = this.ghostMaterial;
        o.castShadow = o.receiveShadow = false;
      });
      this.ghost = { kind: item.kind, root };
      this.group.add(root);
    }
    const p = item.tracked.pose(alpha);
    const x = p.x;
    this.ghost.root.position.set(x, landing.y, 0);
    this.ghost.root.rotation.z = landing.angle;
    const length = p.y - landing.y;
    this.ghost.root.visible = length > 0.06;
    this.guide.visible = length > 0.3;
    this.guide.position.set(x, landing.y + length / 2, 1.05);
    this.guide.scale.y = Math.max(length, 0.01);
    ((this.guide.material as THREE.MeshBasicMaterial).map as THREE.Texture).repeat.y = Math.max(length * 3.2, 1);
  }
}
