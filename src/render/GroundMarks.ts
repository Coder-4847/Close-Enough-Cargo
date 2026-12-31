import * as THREE from 'three';
import type { Route } from '../sim/Route';
import { canvasTexture } from './textures';

const QUADS = 700;
const WIDTH = 0.24;

/** Black rubber left on the road. A ring buffer, so old marks make way for new ones. */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly position = new Float32Array(QUADS * 12);
  private readonly dark = new Float32Array(QUADS * 4);
  private readonly last: (number | null)[] = [null, null];
  private next = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    g.setAttribute('dark', new THREE.BufferAttribute(this.dark, 1));
    const index: number[] = [];
    for (let i = 0; i < QUADS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    g.setIndex(index);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
        vertexShader: 'attribute float dark; varying float v; varying vec3 p; void main() { v = dark; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying float v; varying vec3 p;
          void main() { float tread = 0.7 + 0.3 * step(0.35, fract(p.z * 17.0)); gl_FragColor = vec4(vec3(0.012), v * tread); }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  clear(): void {
    this.dark.fill(0);
    this.last.fill(null);
    this.mesh.geometry.attributes.dark!.needsUpdate = true;
  }

  /** `strength` of 0 lifts the pen. */
  draw(axle: number, x: number, strength: number, route: Route): void {
    if (strength <= 0) {
      this.last[axle] = null;
      return;
    }
    const from = this.last[axle];
    if (from === null || from === undefined || Math.abs(x - from) > 2) {
      this.last[axle] = x;
      return;
    }
    if (Math.abs(x - from) < 0.16) return;
    this.last[axle] = x;
    const a = route.heightAt(from) + 0.02;
    const b = route.heightAt(x) + 0.02;
    // Spanning a ledge would hang rubber in the air.
    if (Math.abs(a - b) > 0.6) return;
    for (const z of [-0.76, 0.76]) {
      const i = this.next;
      this.next = (this.next + 1) % QUADS;
      this.position.set([from, a, z + WIDTH / 2, from, a, z - WIDTH / 2, x, b, z + WIDTH / 2, x, b, z - WIDTH / 2], i * 12);
      this.dark.fill(Math.min(strength, 1) * 0.6, i * 4, i * 4 + 4);
    }
    this.mesh.geometry.attributes.position!.needsUpdate = true;
    this.mesh.geometry.attributes.dark!.needsUpdate = true;
  }
}

/** Soft dark patches where things meet the ground, finer than the sun's shadow map can manage. */
export class ContactShadows {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly strength: THREE.InstancedBufferAttribute;
  private count = 0;

  constructor(private readonly max = 24) {
    const map = canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    });
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    g.setAttribute('strength', this.strength);
    this.mesh = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
        uniforms: { map: { value: map } },
        vertexShader: 'attribute float strength; varying vec2 vUv; varying float s; void main() { vUv = uv; s = strength; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying float s; void main() { gl_FragColor = vec4(0.02, 0.018, 0.03, texture2D(map, vUv).a * s); }',
      }),
      max,
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  begin(): void {
    this.count = 0;
  }

  add(route: Route, x: number, bottom: number, z: number, w: number, d: number, strength: number): void {
    const y = route.heightAt(x);
    const s = strength * Math.max(1 - (bottom - y) / 1.1, 0);
    if (s <= 0.01 || this.count >= this.max) return;
    const m = new THREE.Matrix4().makeRotationZ(route.angleAt(x, Math.max(w * 0.7, 0.5)));
    m.scale(new THREE.Vector3(w, 1, d)).setPosition(x, y + 0.03, z);
    this.mesh.setMatrixAt(this.count, m);
    this.strength.setX(this.count++, s);
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }
}
