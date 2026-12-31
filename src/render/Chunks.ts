import * as THREE from 'three';
import type { Simulation } from '../sim/Simulation';
import type { Debris } from './cargoModels';

const MAX = 160;

interface Chunk {
  readonly p: THREE.Vector3;
  readonly v: THREE.Vector3;
  readonly turn: THREE.Euler;
  readonly spin: THREE.Vector3;
  readonly size: THREE.Vector3;
  life: number;
}

/** Splinters, shards and stuffing. For show only: they never touch the physics. */
export class Chunks {
  readonly mesh: THREE.InstancedMesh;
  private readonly chunks: Chunk[] = Array.from({ length: MAX }, () => ({
    p: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Euler(), spin: new THREE.Vector3(), size: new THREE.Vector3(), life: 0,
  }));
  private next = 0;

  constructor() {
    // An uneven wedge reads as "broken off" from any angle.
    const g = new THREE.BoxGeometry(1, 1, 1, 2, 1, 1);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) if (p.getX(i) > 0.3) p.setXYZ(i, p.getX(i), p.getY(i) * 0.7, p.getZ(i) * 0.35);
    g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.55 }), MAX);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    const c = new THREE.Color('#fff');
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, c);
    this.clear();
  }

  clear(): void {
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    this.chunks.forEach((c, i) => {
      c.life = 0;
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  throw(debris: Debris, x: number, y: number, vx: number, vy: number, n: number): void {
    const colour = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const c = this.chunks[i]!;
      const r = (): number => Math.random() - 0.5;
      c.p.set(x + r() * 0.5, y + r() * 0.4, 0.3 + r() * 0.5);
      c.v.set(vx * 0.8 + r() * 4, Math.max(vy, 0) * 0.5 + 1.2 + Math.random() * 2.8, 0.6 + Math.random() * 2);
      c.turn.set(r() * 6, r() * 6, r() * 6);
      c.spin.set(r() * 22, r() * 22, r() * 22);
      c.size.fromArray(debris.size).multiplyScalar(0.55 + Math.random() * 0.9);
      c.life = 4 + Math.random() * 3;
      this.mesh.setColorAt(i, colour.set(debris.colours[Math.floor(Math.random() * debris.colours.length)] ?? '#fff'));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number, sim: Simulation): void {
    if (dt <= 0) return;
    const { route } = sim;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const size = new THREE.Vector3();
    this.chunks.forEach((c, i) => {
      if (c.life <= 0) return;
      c.life -= dt;
      c.v.y -= 9.8 * dt;
      c.p.addScaledVector(c.v, dt);
      const wet = sim.sea !== null && route.floorAt(c.p.x) < -0.5;
      // Bits land in the water and bob there.
      const floor = (wet ? sim.surfaceAt(c.p.x) : route.floorAt(c.p.x)) + c.size.y * 0.5 + 0.02;
      if (c.p.y < floor && c.p.z < 3.5) {
        c.p.y = floor;
        c.v.set(c.v.x * 0.55, Math.abs(c.v.y) * 0.32, c.v.z * 0.5);
        c.spin.multiplyScalar(0.45);
        if (c.v.y < 0.4) {
          c.v.y = 0;
          c.turn.x *= 0.7;
          c.turn.z = c.turn.z * 0.7 + sim.slopeAt(c.p.x, 1) * 0.3;
        }
      }
      c.turn.set(c.turn.x + c.spin.x * dt, c.turn.y + c.spin.y * dt, c.turn.z + c.spin.z * dt);
      size.copy(c.size).multiplyScalar(Math.min(Math.max(c.life, 0) * 2, 1));
      this.mesh.setMatrixAt(i, m.compose(c.p, q.setFromEuler(c.turn), size));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
