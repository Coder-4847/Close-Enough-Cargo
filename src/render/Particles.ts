import * as THREE from 'three';
import type { Mood } from './mood';

const MAX = 700;
const WHITE = new THREE.Color('#ffffff');
export type PuffKind = 'dust' | 'smoke' | 'haze' | 'spark' | 'mud' | 'spray' | 'mist';
interface Look {
  readonly colour: string;
  readonly gravity: number;
  readonly drag: number;
  readonly grow: number;
  readonly life: number;
  readonly glow: number;
}
const LOOKS: Record<PuffKind, Look> = {
  dust: { colour: '#c9b99f', gravity: 0.2, drag: 2.2, grow: 3.2, life: 1.05, glow: 0 },
  smoke: { colour: '#8f8a84', gravity: 0.9, drag: 1.7, grow: 3.2, life: 1.1, glow: 0 },
  mud: { colour: '#5a3a22', gravity: -9.5, drag: 0.3, grow: 0.5, life: 0.75, glow: 0 },
  spray: { colour: '#f2fbff', gravity: -10.5, drag: 0.35, grow: 0.9, life: 0.85, glow: 0 },
  mist: { colour: '#e4f2f4', gravity: -0.9, drag: 1.5, grow: 2.6, life: 1.1, glow: 0 },
  haze: { colour: '#f1e8da', gravity: 0.35, drag: 0.3, grow: 3.4, life: 6, glow: 0 },
  spark: { colour: '#ffb648', gravity: -12, drag: 0.4, grow: -0.7, life: 0.5, glow: 7 },
};

/** Pooled soft particles for dust, exhaust, chimney smoke and sparks. */
export class Particles {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Quality setting: multiplies how many are made. */
  amount = 1;
  private readonly position = new Float32Array(MAX * 3);
  private readonly velocity = new Float32Array(MAX * 3);
  private readonly colour = new Float32Array(MAX * 3);
  /** Size, opacity, glow, seed. */
  private readonly look = new Float32Array(MAX * 4);
  private readonly life = new Float32Array(MAX);
  private readonly span = new Float32Array(MAX).fill(1);
  private readonly size = new Float32Array(MAX);
  private readonly strength = new Float32Array(MAX);
  private readonly kind: PuffKind[] = new Array<PuffKind>(MAX).fill('dust');
  private readonly tint = new THREE.Color();
  private next = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(this.colour, 3));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 4));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { scale: { value: 1 }, sunColour: { value: new THREE.Color() }, shade: { value: new THREE.Color() } },
        vertexShader: `
          attribute vec4 look; attribute vec3 tint; uniform float scale; varying vec4 vLook; varying vec3 vTint;
          void main() {
            vLook = look; vTint = tint;
            vec4 p = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = min(look.x * scale / -p.z, 300.0);
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 sunColour, shade; varying vec4 vLook; varying vec3 vTint;
          float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float n(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float d = length(p);
            if (vLook.z > 0.0) {
              float a = smoothstep(1.0, 0.1, d) * vLook.y;
              gl_FragColor = vec4(vTint * vLook.z * a, a * 0.4);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            } else {
              float cloud = n(p * 1.8 + vLook.w * 40.0) * 0.65 + n(p * 4.2 + vLook.w * 17.0) * 0.35;
              float a = smoothstep(1.0, 0.25, d + (cloud - 0.5) * 0.75) * vLook.y;
              float lit = clamp(0.55 - p.x * 0.28 - p.y * 0.42 + (cloud - 0.5) * 0.4, 0.0, 1.0);
              gl_FragColor = vec4(vTint * mix(shade, sunColour, lit), 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
              // Fade after toning, or thin dust turns a burnt orange.
              gl_FragColor *= a;
            }
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  puff(kind: PuffKind, x: number, y: number, vx: number, vy: number, size: number, strength: number, z?: number): void {
    const i = this.next;
    const l = LOOKS[kind];
    this.next = (this.next + 1) % MAX;
    this.kind[i] = kind;
    this.position.set([x, y, z ?? 0.95 - Math.random() * 1.9], i * 3);
    this.velocity.set([vx, vy, (Math.random() - 0.5) * (kind === 'spark' ? 3 : 0.8)], i * 3);
    this.tint.set(l.colour).toArray(this.colour, i * 3);
    this.span[i] = this.life[i] = l.life * (0.6 + Math.random() * 0.7);
    this.size[i] = size * (0.7 + Math.random() * 0.6);
    this.strength[i] = strength;
    this.look[i * 4 + 2] = l.glow;
    this.look[i * 4 + 3] = Math.random();
  }

  burst(x: number, y: number, power: number, z?: number): void {
    const n = Math.round((6 + power * 22) * this.amount);
    for (let i = 0; i < n; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.puff('dust', x + side * Math.random() * 0.8, y + 0.1, side * (1 + Math.random() * 5 * power), Math.random() * 2.4 * power, 0.5 + power * 0.6, 0.5, z);
    }
  }

  sparks(x: number, y: number, vx: number, n: number, z = 0.9): void {
    for (let i = 0; i < n * this.amount; i++) this.puff('spark', x, y, vx + (Math.random() - 0.5) * 5, 1 + Math.random() * 4, 0.05, 1, z);
  }

  /** Water thrown up from the surface. `power` runs from a slap at 0.2 to a wall of it at 1. */
  splash(x: number, y: number, power: number, vx = 0, wide = 0.7): void {
    const n = Math.round((5 + power * 26) * this.amount);
    for (let i = 0; i < n; i++) {
      const side = (Math.random() - 0.5) * 2;
      this.puff('spray', x + side * wide, y + 0.05, vx + side * (1 + power * 3.4), (1.4 + Math.random() * 5.2) * (0.35 + power * 0.8), 0.16 + power * 0.26, 0.85);
      if (i % 4 === 0) this.puff('mist', x + side * wide, y + 0.3, vx + side * 1.2, 1 + Math.random() * 2.4 * power, 0.5 + power * 0.8, 0.3);
    }
  }

  clear(): void {
    this.life.fill(0);
  }

  update(dt: number, pixelsPerUnit: number, mood: Mood): void {
    for (let i = 0; i < MAX; i++) {
      const before = this.life[i] ?? 0;
      if (before <= 0) {
        this.look[i * 4 + 1] = 0;
        continue;
      }
      const l = LOOKS[this.kind[i] ?? 'dust'];
      const life = Math.max(before - dt, 0);
      this.life[i] = life;
      const t = life / (this.span[i] ?? 1);
      const drag = Math.exp(-l.drag * dt);
      this.velocity[i * 3 + 1] = (this.velocity[i * 3 + 1] ?? 0) + l.gravity * dt;
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        this.velocity[j] = (this.velocity[j] ?? 0) * drag;
        this.position[j] = (this.position[j] ?? 0) + (this.velocity[j] ?? 0) * dt;
      }
      this.look[i * 4] = (this.size[i] ?? 0) * (1 + l.grow * (1 - t));
      this.look[i * 4 + 1] = (this.strength[i] ?? 0) * Math.min(t * 1.6, 1) * Math.min((1 - t) * 9 + 0.25, 1);
    }
    const u = this.points.material.uniforms;
    u.scale!.value = pixelsPerUnit;
    u.sunColour!.value.copy(mood.sunColour).lerp(WHITE, 0.55).multiplyScalar(0.4 + mood.sunPower * 0.13);
    u.shade!.value.copy(mood.skyMid).multiplyScalar(0.55);
    for (const a of ['position', 'look', 'tint']) this.points.geometry.attributes[a]!.needsUpdate = true;
  }
}
