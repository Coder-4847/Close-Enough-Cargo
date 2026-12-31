import * as THREE from 'three';
import { hash } from '../Baker';
import { shared } from '../shading';

const DROPS = 520;

/** Slanting rain around the camera, and the odd bolt behind the horizon. */
export class Weather {
  readonly group = new THREE.Group();
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bolt: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private struck = -1;

  /** `wide` stretches the rain for a camera further back. */
  constructor(wide = 1) {
    const position: number[] = [];
    const tip: number[] = [];
    for (let i = 0; i < DROPS; i++) {
      const p = [hash(i) * 44, hash(i + 0.31) * 26, hash(i + 0.62) * 22];
      position.push(...p, ...p);
      tip.push(0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: shared.time, uAt: { value: new THREE.Vector3() }, uStrength: { value: 0 }, uLevel: { value: 0 }, uWide: { value: wide } },
      vertexShader: /* glsl */ `
        attribute float tip; uniform float uTime, uLevel, uWide; uniform vec3 uAt; varying float vTip; varying float vDry;
        void main() {
          vTip = tip;
          vec3 fall = vec3(-13.0, -27.0, 0.0);
          vec3 box = vec3(44.0, 26.0, 22.0) * uWide;
          vec3 p = mod(position * uWide + fall * uTime - uAt, box) - box * 0.5 + uAt;
          p -= normalize(fall) * tip * 1.05 * uWide;
          // None in front of the water's cut face.
          vDry = smoothstep(-0.2, 1.2, p.y - uLevel);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'uniform float uStrength; varying float vTip, vDry; void main() { gl_FragColor = vec4(0.72, 0.8, 0.86, uStrength * 0.34 * (1.0 - vTip * 0.85) * vDry); }',
    }));
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 6;
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.4, 6.5), fog: false, side: THREE.DoubleSide }));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    this.group.add(this.rain, this.bolt);
  }

  private strike(x: number, seed: number): void {
    const v: number[] = [];
    let at = [x, 62];
    for (let i = 0; i < 11; i++) {
      const next = [at[0]! + (hash(seed + i) - 0.5) * 13, at[1]! - 6.2];
      const w = 0.55 * (1 - i / 14);
      v.push(at[0]! - w, at[1]!, 0, at[0]! + w, at[1]!, 0, next[0]!, next[1]!, 0);
      if (hash(seed + i * 3) > 0.62) v.push(next[0]! - 0.2, next[1]!, 0, next[0]! + 0.2, next[1]!, 0, next[0]! + (hash(seed * 2 + i) - 0.5) * 22, next[1]! - 9, 0);
      at = next;
    }
    this.bolt.geometry.dispose();
    this.bolt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    this.bolt.position.z = -260;
  }

  /** `since` is the time from the last bolt. Returns how bright the flash is, 0 to 1. */
  update(eye: THREE.Vector3, target: THREE.Vector3, strength: number, since: number, beat: number, amount: number, level: number): number {
    this.rain.material.uniforms.uLevel!.value = level;
    this.rain.visible = strength > 0.02;
    this.rain.material.uniforms.uStrength!.value = strength;
    this.rain.geometry.setDrawRange(0, Math.round(DROPS * Math.min(amount, 1)) * 2);
    (this.rain.material.uniforms.uAt!.value as THREE.Vector3).set(target.x, target.y + 3, Math.min(eye.z * 0.35, 13));
    const live = strength > 0.3 && since >= 0 && since < 0.42;
    if (live && this.struck !== beat) {
      this.struck = beat;
      this.strike(eye.x + (hash(beat) - 0.3) * 120, beat * 7);
    }
    this.bolt.visible = live && (since < 0.09 || (since > 0.16 && since < 0.24));
    return live ? Math.max(1 - since / 0.42, 0) ** 1.5 * strength : 0;
  }
}
