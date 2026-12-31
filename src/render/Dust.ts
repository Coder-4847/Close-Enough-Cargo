import * as THREE from 'three';

const MAX = 260;

/** Pooled soft puffs for wheelspin, skids and landings. */
export class Dust {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly position = new Float32Array(MAX * 3);
  private readonly velocity = new Float32Array(MAX * 3);
  private readonly look = new Float32Array(MAX * 2);
  private readonly life = new Float32Array(MAX);
  private readonly span = new Float32Array(MAX).fill(1);
  private readonly size = new Float32Array(MAX);
  private readonly strength = new Float32Array(MAX);
  private next = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 2));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { scale: { value: 1 }, tint: { value: new THREE.Color('#d9c8a6') } },
        vertexShader: `
          attribute vec2 look; uniform float scale; varying float a;
          void main() {
            a = look.y;
            vec4 p = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = look.x * scale / -p.z;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: `
          uniform vec3 tint; varying float a;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            gl_FragColor = vec4(tint, a * smoothstep(1.0, 0.15, d));
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
  }

  puff(x: number, y: number, vx: number, vy: number, size: number, strength: number): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.position.set([x, y, 0.95 - Math.random() * 1.9], i * 3);
    this.velocity.set([vx, vy, (Math.random() - 0.5) * 0.8], i * 3);
    this.span[i] = this.life[i] = 0.5 + Math.random() * 0.6;
    this.size[i] = size * (0.7 + Math.random() * 0.6);
    this.strength[i] = strength;
  }

  burst(x: number, y: number, power: number): void {
    const n = Math.round(6 + power * 26);
    for (let i = 0; i < n; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.puff(x + side * Math.random(), y + 0.1, side * (1 + Math.random() * 5 * power), Math.random() * 2.6 * power, 0.9 + power, 0.5);
    }
  }

  clear(): void {
    this.life.fill(0);
  }

  update(dt: number, pixelsPerUnit: number): void {
    const drag = Math.exp(-2.4 * dt);
    for (let i = 0; i < MAX; i++) {
      const life = Math.max((this.life[i] ?? 0) - dt, 0);
      this.life[i] = life;
      const t = life / (this.span[i] ?? 1);
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        this.velocity[j] = (this.velocity[j] ?? 0) * drag;
        this.position[j] = (this.position[j] ?? 0) + (this.velocity[j] ?? 0) * dt;
      }
      this.look[i * 2] = (this.size[i] ?? 0) * (1.7 - t);
      this.look[i * 2 + 1] = life > 0 ? (this.strength[i] ?? 0) * t : 0;
    }
    this.points.material.uniforms.scale!.value = pixelsPerUnit;
    this.points.geometry.attributes.position!.needsUpdate = true;
    this.points.geometry.attributes.look!.needsUpdate = true;
  }
}
