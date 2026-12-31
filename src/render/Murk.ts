import * as THREE from 'three';
import type { Mood } from './mood';
import { NOISE, shared } from './shading';

/** Fog, or the dark, closing in around whatever is being driven. One flat sheet between the road and the camera. */
export class Murk {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private amount = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uNoise: shared.noise, uTime: shared.time, uColour: { value: new THREE.Color() }, uAt: { value: new THREE.Vector3() }, uClear: { value: new THREE.Vector4() }, uAmount: { value: 0 }, uDark: { value: 0 } },
        vertexShader: 'varying vec2 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: /* glsl */ `
          ${NOISE}
          uniform vec3 uColour, uAt; uniform vec4 uClear; uniform float uTime, uAmount, uDark; varying vec2 vAt;
          void main() {
            vec2 d = vAt - uAt.xy;
            float n = cecNoise(vec3(vAt.x * 0.16 - uTime * 0.12, vAt.y * 0.3, uTime * 0.07)) * 0.65 + cecNoise(vec3(vAt.x * 0.5 + uTime * 0.1, vAt.y * 0.8, uTime * 0.1)) * 0.35;
            // Clear further ahead than behind, and further still down the beam.
            float reach = d.x > 0.0 ? length(vec2(d.x / uClear.x, d.y / uClear.z)) : length(vec2(d.x / uClear.y, d.y / uClear.z));
            float beam = uDark * smoothstep(0.42, 0.1, abs(atan(d.y + 0.8, max(d.x, 0.01)) + 0.04 - uAt.z)) * step(0.0, d.x);
            reach *= 1.0 - beam * 0.42;
            float a = smoothstep(0.55, 1.35, reach + (n - 0.5) * mix(0.55, 0.1, uDark));
            a *= mix(0.72 + n * 0.3, 0.9, uDark);
            gl_FragColor = vec4(uColour, min(a, 0.97) * uAmount);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.position.z = 2.9;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  /** Straight to full strength or none, for a new trip. */
  settle(amount: number): void {
    this.amount = amount;
  }

  update(kind: 'fog' | 'night' | null, amount: number, mood: Mood, at: { readonly x: number; readonly y: number; readonly angle: number }, long: number, eye: THREE.Vector3, dt: number): void {
    this.amount += ((kind ? amount : 0) - this.amount) * (1 - Math.exp(-1.2 * dt));
    const { mesh } = this;
    mesh.visible = this.amount > 0.01;
    if (!mesh.visible) return;
    mesh.position.x = eye.x;
    mesh.position.y = eye.y;
    mesh.scale.set(eye.z * 3.6, eye.z * 1.8, 1);
    const u = mesh.material.uniforms as Record<string, { value: unknown }>;
    const dark = kind === 'night' ? 1 : 0;
    u.uAmount!.value = this.amount;
    u.uDark!.value = dark;
    (u.uAt!.value as THREE.Vector3).set(at.x, at.y + 0.6, at.angle);
    (u.uClear!.value as THREE.Vector4).set(long * 0.5 + (dark ? 9 : 8.5), long * 0.5 + 4.5, dark ? 5.5 : 6, 0);
    const c = u.uColour!.value as THREE.Color;
    if (dark) c.copy(mood.haze).multiplyScalar(0.12);
    else c.copy(mood.haze).lerp(WHITE, 0.35);
  }
}
const WHITE = new THREE.Color('#e4e6e2');
