import * as THREE from 'three';
import type { CargoKind } from '../config/cargo';
import { Baker, hash, rbox, slabOf, tube } from './Baker';
import { PALETTE } from './palette';
import { NOISE, patch } from './shading';
import { canvasTexture, lettering } from './textures';

/** 0 is fine, 1 is knocked about, 2 is a problem for the insurers. */
export type Stage = 0 | 1 | 2;
export const stageOf = (condition: number): Stage => (condition >= 85 ? 0 : condition >= 45 ? 1 : 2);

/** Values that belong to one item, shared by all of its materials. */
export interface ItemUniforms {
  readonly uHurt: { value: number };
  readonly uGlow: { value: number };
}
export const itemUniforms = (): ItemUniforms => ({ uHurt: { value: 0 }, uGlow: { value: 0 } });

interface Finish {
  readonly rough?: number;
  readonly metal?: number;
  readonly coat?: number;
  /** Wood grain strength. */
  readonly grain?: number;
  /** Woven cloth strength. */
  readonly weave?: number;
  /** Colour that shows through when it cracks or chips. */
  readonly under?: string;
  readonly scale?: number;
  readonly map?: THREE.Texture;
  readonly sheen?: number;
}

/** A material recipe. Models are built with a stand-in, then every item gets its own copy. */
const recipes = new Map<THREE.Material, (u: ItemUniforms) => THREE.Material>();

function surface(color: string, f: Finish = {}): THREE.Material {
  const make = (u: ItemUniforms): THREE.Material => {
    const m = new THREE.MeshPhysicalMaterial({
      color, map: f.map ?? null, roughness: f.rough ?? 0.7, metalness: f.metal ?? 0, clearcoat: f.coat ?? 0, clearcoatRoughness: 0.15,
      sheen: f.sheen ?? 0, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffe3b0'),
    });
    const own = {
      uGrain: { value: f.grain ?? 0 }, uWeave: { value: f.weave ?? 0 }, uUnder: { value: new THREE.Color(f.under ?? '#2a1c14') }, uScale: { value: f.scale ?? 1 },
    };
    return patch(m, 'cec-cargo', (s) => {
      Object.assign(s.uniforms, own, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCec;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCec = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vCec; uniform float uHurt, uGlow, uGrain, uWeave, uScale; uniform vec3 uUnder; float cecBare;\n${NOISE}`)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          vec3 cp = vCec * uScale;
          diffuseColor.rgb *= 0.92 + cecFbm(cp * 3.0) * 0.16;
          if (uGrain > 0.0) {
            float rings = cecNoise(vec3(cp.x * 3.0, cp.y * 34.0, cp.z * 34.0)) * 0.6 + cecNoise(vec3(cp.x * 9.0, cp.y * 90.0, cp.z * 90.0)) * 0.4;
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.55, 0.48) + rings * vec3(0.72, 0.78, 0.82), uGrain);
          }
          if (uWeave > 0.0) {
            float weave = sin(cp.x * 210.0) * sin(cp.y * 210.0 + cp.z * 210.0);
            diffuseColor.rgb *= 1.0 + weave * 0.09 * uWeave;
          }
          // Cracks follow the zero lines of the noise and spread as the item suffers.
          float line = abs(cecNoise(cp * 5.0 + 3.0) - 0.5) + abs(cecNoise(cp * 13.0) - 0.5) * 0.09;
          float reach = smoothstep(1.0 - uHurt * 1.05, 1.12 - uHurt * 1.05, cecFbm(cp * 1.9 + 11.0) + 0.22);
          float crack = smoothstep(0.014 + uHurt * 0.014, 0.004, line) * reach;
          float chip = smoothstep(0.93 - uHurt * 0.17, 0.95 - uHurt * 0.17, cecNoise(cp * 15.0) * 0.5 + cecNoise(cp * 37.0) * 0.5);
          float grime = smoothstep(0.35, 0.75, cecFbm(cp * 2.4 + 5.0)) * uHurt * 0.55;
          cecBare = max(crack, chip * step(0.02, uHurt));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.11, 0.075), grime);
          diffuseColor.rgb = mix(diffuseColor.rgb, uUnder, cecBare);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.9, max(cecBare, uHurt * 0.35));')
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.6);
          totalEmissiveRadiance += vec3(1.0, 0.66, 0.24) * uGlow * (0.16 + rim * 1.3);`);
    });
  };
  const m = make(itemUniforms());
  recipes.set(m, make);
  return m;
}

type Build = (b: Baker, stage: Stage) => void;

function crate(): Build {
  const wood = surface('#d3a566', { grain: 0.9, rough: 0.85, under: '#5e3f22' });
  const trim = surface('#b27f45', { grain: 0.9, rough: 0.85, under: '#5e3f22' });
  const inside = surface('#4a321e', { rough: 1 });
  const straw = surface('#d9b45e', { rough: 1 });
  const iron = surface('#6c6a66', { rough: 0.45, metal: 0.8 });
  const stencil = surface('#ffffff', { map: lettering('FRAGILE-ISH', 0.62, 0.16, '#c99a5b', '#3a2516', { wear: 0.7, resolution: 420 }), rough: 0.9 });
  return (b, stage) => {
    b.add(rbox(0.8, 0.8, 0.8, 0.01), inside);
    for (let i = 0; i < 4; i++) {
      const y = -0.3 + i * 0.2;
      for (const face of [0, 1]) {
        if (face === 0 && stage === 2 && i === 2) {
          // Snapped plank with straw showing
          b.add(rbox(0.36, 0.185, 0.03, 0.01), wood, [-0.24, y + 0.02, 0.43], [0, 0.12, -0.2]);
          b.add(rbox(0.26, 0.185, 0.03, 0.01), wood, [0.28, y - 0.03, 0.43], [0, -0.14, 0.26]);
          for (let k = 0; k < 40; k++) b.add(tube(0.006, 0.16 + hash(k) * 0.14, 'x', 4), straw, [(hash(k + 0.1) - 0.5) * 0.3, y + (hash(k + 0.2) - 0.5) * 0.15, 0.41], [0, (hash(k + 0.3) - 0.5) * 0.7, (hash(k + 0.4) - 0.5) * 2.6]);
          continue;
        }
        const tilt = stage > 0 && i === 1 && face === 0 ? 0.055 : 0;
        b.add(rbox(0.88, 0.185, 0.87, 0.012), wood, [0, y, 0], [0, face ? Math.PI / 2 : 0, 0], [face ? 0.985 : 1, 1, 1]);
        if (tilt) b.add(rbox(0.78, 0.17, 0.02, 0.008), wood, [0, y, 0.44], [0, 0, tilt]);
      }
    }
    for (const s of [-1, 1]) {
      b.add(rbox(0.9, 0.11, 0.9, 0.014), trim, [0, s * 0.393, 0]);
      for (const z of [-1, 1]) b.add(rbox(0.115, 0.9, 0.05, 0.014), trim, [s * 0.392, 0, z * 0.424], [0, 0, stage === 2 && s > 0 && z > 0 ? 0.035 : 0]);
      for (const y of [-0.39, 0.39]) for (const o of [-0.025, 0.025]) b.add(new THREE.SphereGeometry(0.011, 8, 6), iron, [s * 0.392 + o, y, 0.45]);
      for (const y of [-1, 1]) b.add(rbox(0.16, 0.16, 0.012, 0.004), iron, [s * 0.375, y * 0.375, 0.447], [0, 0, 0], [0.9, 0.9, 1]);
    }
    if (stage < 2) b.add(rbox(0.93, 0.1, 0.03, 0.01), trim, [0, 0, 0.435], [0, 0, 0.77]);
    b.add(new THREE.PlaneGeometry(0.46, 0.12), stencil, [0.06, -0.24, 0.452], [0, 0, stage ? 0.05 : 0]);
  };
}

/** Lying on its side, end towards the camera, because that's the way it rolls. */
function barrel(): Build {
  const blue = surface('#3f7f8c', { rough: 0.4, coat: 0.35, under: '#7a4022', scale: 1.5 });
  const lid = surface('#4d919d', { rough: 0.38, coat: 0.35, under: '#7a4022', scale: 1.5 });
  const steel = surface('#c4c2ba', { rough: 0.28, metal: 0.95 });
  const label = surface('#ffffff', { map: lettering('PROBABLY OIL', 0.42, 0.12, PALETTE.cream, PALETTE.ink, { wear: 0.6, resolution: 500 }), rough: 0.7, under: '#3f7f8c' });
  const oil = surface('#17110d', { rough: 0.08, coat: 1 });
  return (b, stage) => {
    const body = new THREE.CylinderGeometry(0.335, 0.335, 1.03, 64, 30, true).rotateX(Math.PI / 2);
    const p = body.attributes.position as THREE.BufferAttribute;
    const dents = [[0.6, 0.25, 0.1], [2.5, -0.1, 0.13], [4.2, 0.3, 0.12], [5.3, -0.25, 0.09]] as const;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2);
      let k = 1 + 0.03 * Math.exp(-(((Math.abs(z) - 0.17) / 0.028) ** 2));
      for (const [da, dz, depth] of dents.slice(0, stage * 2)) {
        const d = Math.hypot((a - da) * 0.34, z - dz) / 0.24;
        k -= depth * stage * 0.5 * Math.exp(-d * d * 2.5);
      }
      p.setXYZ(i, x * k, y * k, z);
    }
    body.computeVertexNormals();
    b.add(body, blue);
    for (const z of [-0.5, 0.5]) b.add(new THREE.TorusGeometry(0.338, 0.021, 14, 64), blue, [0, 0, z]);
    b.add(tube(0.325, 0.02, 'z', 48), lid, [0, 0, 0.485]);
    b.add(tube(0.325, 0.02, 'z', 48), lid, [0, 0, -0.485]);
    b.add(new THREE.TorusGeometry(0.27, 0.01, 10, 56), lid, [0, 0, 0.496]);
    b.add(tube(0.055, 0.035, 'z', 6), steel, [0.2, 0.0, 0.505]);
    b.add(tube(0.03, 0.03, 'z', 6), steel, [0, -0.215, 0.503]);
    b.add(new THREE.PlaneGeometry(0.4, 0.115), label, [-0.045, 0.1, 0.4965], [0, 0, stage ? 0.1 : 0]);
    if (stage === 2) for (const [x, w, h] of [[0.2, 0.03, 0.2], [0.17, 0.016, 0.13], [0.225, 0.014, 0.24]] as const) b.add(rbox(w, h, 0.006, 0.003), oil, [x, -h / 2, 0.499]);
  };
}

function sofa(): Build {
  const cloth = surface('#d39a35', { weave: 1, rough: 0.95, sheen: 0.5, under: '#8a5f1d' });
  const seat = surface('#e0ad49', { weave: 1, rough: 0.95, sheen: 0.5, under: '#8a5f1d' });
  const piping = surface('#8f5f1c', { rough: 0.9 });
  const leg = surface('#5b3a24', { grain: 0.8, rough: 0.5, coat: 0.4 });
  const fluff = surface('#f4ecd8', { rough: 1 });
  const steel = surface('#c9c7c0', { rough: 0.3, metal: 0.95 });
  return (b, stage) => {
    b.add(rbox(1.86, 0.25, 0.8, 0.05), cloth, [0, -0.2, 0]);
    b.add(rbox(1.74, 0.64, 0.24, 0.1, 5), cloth, [0, 0.07, -0.33], [-0.05, 0, 0]);
    for (const s of [-1, 1]) {
      // Scroll arms
      b.add(rbox(0.2, 0.5, 0.82, 0.06), cloth, [s * 0.835, -0.05, 0]);
      b.add(tube(0.13, 0.84, 'z', 32), cloth, [s * 0.82, 0.26, 0]);
      b.add(new THREE.TorusGeometry(0.124, 0.011, 8, 32), piping, [s * 0.82, 0.26, 0.42]);
      b.add(new THREE.SphereGeometry(0.026, 14, 10), piping, [s * 0.82, 0.26, 0.42], [0, 0, 0], [1, 1, 0.5]);
      const sag = stage === 2 && s > 0;
      b.add(rbox(0.7, 0.17, 0.66, 0.065, 5), seat, [s * 0.35, sag ? 0.0 : -0.005, 0.09], [0, 0, sag ? -0.09 : 0]);
      b.add(rbox(0.68, 0.36, 0.17, 0.075, 5), seat, [s * 0.345, 0.2, -0.17], [-0.16, 0, stage > 0 && s < 0 ? 0.08 : 0]);
      b.add(rbox(0.67, 0.012, 0.012, 0.005), piping, [s * 0.35, 0.05, 0.425]);
      for (const x of [-0.17, 0.17]) b.add(new THREE.SphereGeometry(0.019, 12, 8), piping, [s * 0.345 + x, 0.22, -0.082], [0, 0, 0], [1, 1, 0.5]);
      for (const z of [-0.3, 0.3]) if (!(stage === 2 && s < 0 && z > 0)) b.add(tube(0.02, 0.085, 'y', 14, 0.036), leg, [s * 0.76, -0.347, z]);
    }
    for (let x = -0.85; x <= 0.85; x += 0.085) b.add(new THREE.SphereGeometry(0.009, 8, 6), piping, [x, -0.3, 0.402]);
    if (stage > 0) for (let i = 0; i < 10; i++) b.add(new THREE.SphereGeometry(0.035 + hash(i) * 0.035, 12, 9), fluff, [-0.5 + hash(i + 0.3) * 0.2, -0.16 + (hash(i + 0.5) - 0.5) * 0.1, 0.4]);
    if (stage === 2) {
      for (let i = 0; i < 16; i++) b.add(new THREE.SphereGeometry(0.04 + hash(i + 2) * 0.04, 12, 9), fluff, [0.32 + (hash(i + 0.7) - 0.5) * 0.3, 0.1 + hash(i + 0.1) * 0.04, 0.12 + (hash(i + 0.9) - 0.5) * 0.3]);
      const coil = new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.6) * 0.045 + i * 0.0012, i * 0.0042, Math.sin(i * 0.6) * 0.045)));
      for (const [x, z, t] of [[0.27, 0.16, 0.25], [0.44, 0.1, -0.3]] as const) b.add(new THREE.TubeGeometry(coil, 160, 0.006, 6), steel, [x, 0.08, z], [0, 0, t]);
    }
  };
}

function tyres(): Build {
  const rubber = surface('#26282a', { rough: 0.88, under: '#6d675d', scale: 1.4 });
  const wall = surface('#e9dfc8', { rough: 0.85, under: '#3a3835' });
  const rope = surface('#c89b52', { rough: 1, scale: 4 });
  return (b, stage) => {
    for (let i = 0; i < 3; i++) {
      const y = -0.25 + i * 0.25;
      const flat = stage === 2 && i === 1 ? 0.82 : 1;
      const lean = stage ? (i - 1) * 0.045 * stage : 0;
      const profile = [[0.19, -0.075], [0.225, -0.11], [0.35, -0.122], [0.4, -0.1], [0.412, -0.05], [0.412, 0.05], [0.4, 0.1], [0.35, 0.122], [0.225, 0.11], [0.19, 0.075], [0.21, 0]].map(([r, h]) => new THREE.Vector2(r, h! * flat));
      profile.push(profile[0]!.clone());
      b.add(new THREE.LatheGeometry(profile, 56), rubber, [lean * 0.4, y, 0], [0, i * 0.4, lean * 0.5]);
      for (let k = 0; k < 44; k++) for (const row of [-1, 1]) {
        const a = ((k + (row > 0 ? 0.5 : 0)) / 44) * Math.PI * 2;
        b.add(new THREE.BoxGeometry(0.02, 0.085, 0.034), rubber, [lean * 0.4 + Math.cos(a) * 0.41, y + row * 0.047 * flat, Math.sin(a) * 0.41], [row * 0.35, -a, 0]);
      }
      b.add(new THREE.TorusGeometry(0.3, 0.012, 6, 56), wall, [lean * 0.4, y + 0.115 * flat, 0], [Math.PI / 2, 0, 0]);
    }
    if (stage < 2) for (const a of [0.5, 2.6, 4.7]) {
      b.add(tube(0.016, 0.76, 'y', 10), rope, [Math.cos(a) * 0.424, 0, Math.sin(a) * 0.424]);
      b.add(tube(0.016, 0.24, 'x', 10), rope, [Math.cos(a) * 0.31, 0.372, Math.sin(a) * 0.31], [0, -a, 0]);
    }
  };
}

function fridge(): Build {
  const mint = surface('#9ccab2', { rough: 0.22, coat: 0.8, under: '#6b6f6c' });
  const door = surface('#aed9c1', { rough: 0.2, coat: 0.9, under: '#6b6f6c' });
  const steel = surface('#e6e4dd', { rough: 0.15, metal: 1 });
  const dark = surface('#2c2f30', { rough: 0.9 });
  const inside = surface('#f1eee2', { rough: 0.5 });
  const badge = surface('#ffffff', { map: lettering('Chilly', 0.2, 0.09, '#aed9c1', PALETTE.paint, { wear: 0, resolution: 700 }), rough: 0.3 });
  const milk = surface('#f7f5ec', { rough: 0.3 });
  const paper = surface('#f3d36a', { rough: 1 });
  const red = surface(PALETTE.paint, { rough: 0.4 });
  return (b, stage) => {
    // Body with a hollow behind the main door
    b.add(rbox(0.76, 1.5, 0.6, 0.09, 5), mint, [0, 0.045, -0.08]);
    b.add(rbox(0.68, 0.96, 0.05, 0.01), inside, [0, -0.17, 0.2]);
    b.add(rbox(0.735, 0.4, 0.13, 0.055, 5), door, [0, 0.575, 0.285]);
    const ajar = stage === 2 ? 0.95 : stage === 1 ? 0.07 : 0;
    // Hinge on the right
    const w = 0.735;
    const at = (x: number, y: number, z: number): [number, number, number] => {
      const dx = x - w / 2;
      const dz = z - 0.22;
      return [w / 2 + dx * Math.cos(ajar) + dz * Math.sin(ajar), y, 0.22 - dx * Math.sin(ajar) + dz * Math.cos(ajar)];
    };
    const turn: [number, number, number] = [0, ajar, 0];
    b.add(rbox(w, 1.05, 0.13, 0.055, 5), door, at(0, -0.17, 0.285), turn);
    for (const [y, h] of [[0.52, 0.2], [0.1, 0.36]] as const) {
      const put = (x: number, py: number, z: number): [number, number, number] => (y > 0.3 ? [x, py, z] : at(x, py, z));
      b.add(rbox(0.036, h, 0.036, 0.017), steel, put(-0.27, y, 0.41), y > 0.3 ? [0, 0, 0] : turn);
      for (const s of [-1, 1]) b.add(rbox(0.036, 0.036, 0.06, 0.014), steel, put(-0.27, y + s * h * 0.42, 0.375), y > 0.3 ? [0, 0, 0] : turn);
    }
    b.add(new THREE.PlaneGeometry(0.19, 0.085), badge, [0.17, 0.66, 0.3515]);
    b.add(rbox(0.62, 0.014, 0.012, 0.005), steel, at(0, 0.27, 0.352), turn);
    b.add(rbox(0.15, 0.15, 0.006, 0.002), paper, at(0.14, 0.02, 0.354), [0, ajar, 0.08]);
    b.add(new THREE.SphereGeometry(0.018, 12, 8), red, at(0.14, 0.08, 0.36));
    b.add(rbox(0.68, 0.08, 0.5, 0.02), dark, [0, -0.735, -0.06]);
    for (let i = 0; i < 6; i++) b.add(rbox(0.6, 0.008, 0.01, 0.003), steel, [0, -0.765 + i * 0.012, 0.19]);
    for (const x of [-0.3, 0.3]) for (const z of [-0.3, 0.16]) b.add(tube(0.03, 0.04, 'y', 12), dark, [x, -0.78, z]);
    if (stage === 2) {
      for (const y of [-0.42, -0.08]) b.add(rbox(0.66, 0.02, 0.1, 0.006), steel, [0, y, 0.25]);
      for (let i = 0; i < 4; i++) b.add(tube(0.032, 0.17, 'y', 16, 0.024), i % 3 ? milk : red, [-0.24 + i * 0.12, -0.32, 0.25], [0, 0, i === 2 ? 0.5 : 0]);
    }
  };
}

function vase(): Build {
  const map = canvasTexture(1024, 512, (c) => {
    c.fillStyle = '#f6f2e6';
    c.fillRect(0, 0, 1024, 512);
    c.strokeStyle = c.fillStyle = '#2a5596';
    c.lineWidth = 7;
    for (const y of [92, 106, 206, 414, 432]) c.strokeRect(-20, y, 1064, 0.1);
    for (let i = 0; i < 8; i++) {
      const x = 64 + i * 128;
      // Painted flower, leaves and a band of petals
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        c.beginPath();
        c.ellipse(x + Math.cos(a) * 24, 312 + Math.sin(a) * 26, 17, 11, a, 0, 7);
        c.fill();
      }
      c.fillStyle = '#f6f2e6';
      c.beginPath();
      c.arc(x, 312, 9, 0, 7);
      c.fill();
      c.fillStyle = '#2a5596';
      c.beginPath();
      c.moveTo(x + 64, 268);
      c.quadraticCurveTo(x + 40, 312, x + 64, 362);
      c.quadraticCurveTo(x + 88, 312, x + 64, 268);
      c.stroke();
      c.beginPath();
      c.arc(x, 134, 34, 0, Math.PI);
      c.stroke();
      c.beginPath();
      c.arc(x + 64, 460, 30, Math.PI, 0);
      c.stroke();
    }
  });
  map.wrapS = THREE.RepeatWrapping;
  const china = surface('#ffffff', { map, rough: 0.12, coat: 1, under: '#6d5b49', scale: 1.7 });
  const white = surface('#f3ecdc', { rough: 0.6 });
  const inside = surface('#57483a', { rough: 1 });
  return (b, stage) => {
    const profile = new THREE.SplineCurve([[0.1, -0.36], [0.122, -0.35], [0.135, -0.31], [0.18, -0.19], [0.215, -0.05], [0.2, 0.08], [0.13, 0.2], [0.096, 0.265], [0.11, 0.32], [0.138, 0.355]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40);
    const cut = stage === 2 ? 0.17 : 9;
    const g = new THREE.LatheGeometry(profile, 72);
    if (stage > 0) {
      // Pull a jagged rim down where the neck used to be, or nick the lip.
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const jag = Math.abs(((a * 3.2 + 9) % 1) - 0.5) * 0.17 + Math.abs(((a * 1.27 + 9) % 1) - 0.5) * 0.1;
        const limit = stage === 2 ? cut - 0.1 + jag : 0.36 - (Math.abs(a - 1.2) < 0.55 ? 0.11 * (1 - Math.abs(a - 1.2) / 0.55) : 0);
        if (p.getY(i) <= limit) continue;
        const r = Math.hypot(p.getX(i), p.getZ(i)) || 1;
        // Slide the vertex down the wall, not straight through it.
        const near = profile.reduce((best, q) => (Math.abs(q.y - limit) < Math.abs(best.y - limit) ? q : best));
        p.setXYZ(i, (p.getX(i) / r) * near.x, limit, (p.getZ(i) / r) * near.x);
      }
      g.computeVertexNormals();
    }
    b.add(g, china);
    b.add(tube(0.1, 0.012, 'y', 32), white, [0, -0.354, 0]);
    b.add(tube(stage === 2 ? 0.155 : 0.088, 0.01, 'y', 32), inside, [0, stage === 2 ? 0.02 : 0.24, 0]);
  };
}

function piano(): Build {
  const wood = surface('#5e3020', { grain: 0.75, rough: 0.25, coat: 0.9, under: '#c89a68' });
  const panel = surface('#74402b', { grain: 0.8, rough: 0.25, coat: 0.9, under: '#c89a68' });
  const dark = surface('#3a1d14', { grain: 0.5, rough: 0.28, coat: 0.8, under: '#c89a68' });
  const ivory = surface('#f7f0dc', { rough: 0.25, coat: 0.6, under: '#b9a27a' });
  const ebony = surface('#141213', { rough: 0.25, coat: 0.6 });
  const brass = surface('#d8a94c', { rough: 0.22, metal: 1, under: '#8a6426' });
  const felt = surface('#8c2f28', { rough: 1 });
  const paper = surface('#f5edd8', { rough: 1 });
  return (b, stage) => {
    b.add(rbox(1.42, 1.12, 0.44, 0.02), wood, [0, 0, -0.23]);
    for (const s of [-1, 1]) {
      b.add(rbox(0.075, 1.17, 0.52, 0.02), dark, [s * 0.71, -0.02, -0.2]);
      b.add(rbox(0.07, 0.16, 0.46, 0.05), dark, [s * 0.71, 0.09, 0.18]);
      const leg = [[0.028, -0.27], [0.045, -0.24], [0.03, -0.2], [0.05, -0.02], [0.036, 0.1], [0.055, 0.14], [0.055, 0.2]].map(([r, y]) => new THREE.Vector2(r, y));
      b.add(new THREE.LatheGeometry(leg, 24), dark, [s * 0.67, -0.27, 0.33]);
    }
    const lidTilt = stage === 2 ? 0.05 : 0;
    b.add(rbox(1.5, 0.055, 0.58, 0.02), dark, [0, 0.592 - lidTilt * 0.4, -0.19], [0, 0, lidTilt * 0.6]);
    // Upper panel with an inlaid frame
    const drop = stage === 2 ? -0.07 : 0;
    b.add(rbox(1.3, 0.34, 0.03, 0.01), panel, [0, 0.36, 0.0], [0, 0, drop]);
    for (const s of [-1, 1]) {
      b.add(rbox(0.5, 0.012, 0.012, 0.004), brass, [s * 0.36, 0.36 + 0.12, 0.018], [0, 0, drop]);
      b.add(rbox(0.5, 0.012, 0.012, 0.004), brass, [s * 0.36, 0.36 - 0.12, 0.018], [0, 0, drop]);
      b.add(rbox(0.012, 0.24, 0.012, 0.004), brass, [s * 0.61, 0.36, 0.018], [0, 0, drop]);
      b.add(rbox(0.012, 0.24, 0.012, 0.004), brass, [s * 0.11, 0.36, 0.018], [0, 0, drop]);
      // Candle holders
      if (!(stage === 2 && s > 0)) {
        b.add(tube(0.008, 0.12, 'z', 10), brass, [s * 0.36, 0.33, 0.07]);
        b.add(tube(0.035, 0.012, 'y', 20), brass, [s * 0.36, 0.345, 0.13]);
        b.add(tube(0.014, 0.09, 'y', 14), ivory, [s * 0.36, 0.395, 0.13]);
      }
    }
    b.add(rbox(0.3, 0.2, 0.008, 0.002), paper, [0.01, 0.31, 0.045], [-0.15, 0, stage ? 0.12 : 0]);
    for (let i = 0; i < 5; i++) b.add(rbox(0.24, 0.004, 0.004, 0.001), ebony, [0.01, 0.25 + i * 0.03, 0.055 - i * 0.004], [-0.15, 0, stage ? 0.12 : 0]);
    b.add(rbox(1.3, 0.44, 0.03, 0.01), panel, [0, -0.33, 0.0]);
    b.add(rbox(1.16, 0.32, 0.012, 0.004), wood, [0, -0.33, 0.017]);
    b.add(rbox(1.36, 0.07, 0.4, 0.02), dark, [0, 0.0, 0.19]);
    b.add(rbox(1.34, 0.02, 0.015, 0.005), felt, [0, 0.075, 0.115]);
    // Keys. Some go missing, some stay down.
    for (let i = 0; i < 28; i++) {
      const gone = (stage === 2 && [4, 5, 12, 17, 18, 19].includes(i)) || (stage === 1 && i === 17);
      if (gone) continue;
      const loose = stage && hash(i * 3.3) > 1 - stage * 0.16;
      b.add(rbox(0.0452, 0.028, 0.21, 0.005, 2), ivory, [-0.635 + i * 0.047, 0.05 + (loose ? 0.018 : 0), 0.265], [loose ? 0.12 : 0, 0, loose ? 0.1 : 0]);
      if (i % 7 !== 2 && i % 7 !== 6) b.add(rbox(0.026, 0.026, 0.125, 0.005, 2), ebony, [-0.6115 + i * 0.047, 0.075, 0.225]);
    }
    b.add(rbox(1.36, 0.045, 0.02, 0.008), dark, [0, 0.02, 0.385]);
    b.add(rbox(1.5, 0.07, 0.62, 0.015), dark, [0, -0.578, -0.01]);
    for (const x of [-0.07, 0.07]) b.add(rbox(0.045, 0.016, 0.13, 0.007), brass, [x, -0.51, 0.07], [0.1, 0, 0]);
    for (const s of [-1, 1]) b.add(tube(0.035, 0.03, 'z', 18), brass, [s * 0.67, -0.585, 0.3]);
    if (stage === 2) for (let i = 0; i < 6; i++) {
      const wire = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.2 + i * 0.07, 0.55, 0), new THREE.Vector3(-0.1 + i * 0.09, 0.6 + 0.02 * i, 0.12), new THREE.Vector3(-0.02 + i * 0.1, 0.42 + hash(i) * 0.12, 0.17));
      b.add(new THREE.TubeGeometry(wire, 20, 0.003, 5), brass);
    }
  };
}

function watermelon(): Build {
  const map = canvasTexture(1024, 256, (c) => {
    c.fillStyle = '#6f9c3d';
    c.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 700; i++) {
      c.fillStyle = `rgba(${i % 2 ? '190,205,110' : '50,90,40'},0.13)`;
      c.fillRect(hash(i) * 1024, hash(i + 0.5) * 256, 3, 14);
    }
    c.fillStyle = '#27512a';
    for (let i = 0; i < 11; i++) {
      c.beginPath();
      for (let y = 0; y <= 256; y += 3) c.lineTo(i * 93 + Math.sin(y * 0.11 + i * 2) * 9 + Math.sin(y * 0.37 + i) * 6, y);
      for (let y = 256; y >= 0; y -= 3) c.lineTo(i * 93 + 36 + Math.sin(y * 0.13 + i * 3) * 10 + Math.sin(y * 0.43 + i * 5) * 7, y);
      c.fill();
    }
  });
  const skin = surface('#ffffff', { map, rough: 0.32, coat: 0.4, under: '#d8433a', scale: 1.6 });
  const flesh = surface('#dd3f38', { rough: 0.35, coat: 0.5 });
  const rind = surface('#dfe6b4', { rough: 0.6 });
  const pip = surface('#1d1512', { rough: 0.3 });
  const stalk = surface('#7a6335', { rough: 0.95 });
  return (b, stage) => {
    // Poles point along the long side, like a real melon.
    if (stage < 2) {
      b.add(new THREE.SphereGeometry(1, 48, 32), skin, [0, 0, 0], [0, 0, Math.PI / 2], [0.213, 0.27, 0.213]);
    } else {
      // Split open: the front wedge is gone.
      const open = new THREE.SphereGeometry(1, 48, 32, Math.PI * 0.86, Math.PI * 1.36);
      b.add(open, skin, [0, 0, 0], [0, 0, Math.PI / 2], [0.213, 0.27, 0.213]);
      b.add(new THREE.SphereGeometry(0.985, 40, 28), rind, [0, 0, -0.012], [0, 0, Math.PI / 2], [0.2, 0.258, 0.196]);
      b.add(new THREE.SphereGeometry(0.985, 40, 28), flesh, [0, 0.0, 0.006], [0, 0, Math.PI / 2], [0.186, 0.245, 0.192]);
      for (let i = 0; i < 20; i++) {
        const a = (hash(i) - 0.5) * 2;
        const c = (hash(i + 0.5) - 0.5) * 1.5;
        b.add(new THREE.SphereGeometry(0.011, 8, 6), pip, [Math.sin(a) * 0.235 * Math.cos(c), Math.sin(c) * 0.18, 0.008 + Math.cos(a) * Math.cos(c) * 0.192], [0, 0, a * 3], [0.7, 1.4, 0.7]);
      }
    }
    if (stage === 1) b.add(rbox(0.2, 0.013, 0.02, 0.006), flesh, [0.02, 0.06, 0.2], [0, 0, 0.35]);
    b.add(tube(0.012, 0.05, 'x', 8, 0.007), stalk, [-0.275, 0.01, 0], [0, 0, 0.5]);
  };
}

function log(): Build {
  const bark = surface('#6b4a30', { rough: 1, grain: 0.5, under: '#c79a62', scale: 0.7 });
  const cut = surface('#ffffff', {
    rough: 0.9,
    map: canvasTexture(256, 256, (c) => {
      c.fillStyle = '#d9b27a';
      c.fillRect(0, 0, 256, 256);
      for (let r = 126; r > 4; r -= 7 + hash(r) * 5) {
        c.strokeStyle = hash(r + 0.5) > 0.5 ? '#b98a52' : '#a87843';
        c.lineWidth = 2 + hash(r + 0.2) * 2;
        c.beginPath();
        c.ellipse(128 + r * 0.05, 128, r, r * 0.96, 0, 0, 7);
        c.stroke();
      }
    }),
  });
  const moss = surface('#6d8a3a', { rough: 1 });
  const pale = surface('#d9b27a', { rough: 0.9, grain: 0.7 });
  return (b, stage) => {
    const g = tube(0.255, 4.36, 'x', 28);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getY(i));
      const k = 1 + 0.03 * Math.sin(a * 9) + 0.02 * Math.sin(a * 4 + p.getX(i));
      p.setXYZ(i, p.getX(i), p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    b.add(g, bark);
    // Two more behind it: each item is a bundle three deep.
    for (const z of [-0.52, 0.52]) b.add(g, bark, [z * 0.12, -0.004, z], [z * 2, 0, 0]);
    for (const z of [-0.52, 0, 0.52]) for (const s of [-1, 1]) b.add(new THREE.CircleGeometry(0.245, 32), cut, [s * 2.182 + z * 0.12, 0, z], [0, (s * Math.PI) / 2, z]);
    for (const [x, a] of [[-1.3, 0.3], [0.4, -0.5], [1.5, 0.7]] as const) b.add(tube(0.05, 0.12, 'z', 10, 0.035), bark, [x, 0.03, 0.8], [a, 0, 0]);
    if (stage < 2) for (let i = 0; i < 6; i++) b.add(new THREE.SphereGeometry(0.07 + hash(i) * 0.06, 10, 8), moss, [-1.7 + hash(i + 0.4) * 3.4, 0.21, 0.55 + hash(i + 0.8) * 0.12], [0, 0, 0], [1.9, 0.3, 0.8]);
    if (stage > 0) for (let i = 0; i < stage * 4; i++) b.add(rbox(0.5 + hash(i) * 0.7, 0.1, 0.02, 0.008), pale, [-1.7 + hash(i + 0.3) * 3.4, (hash(i + 0.6) - 0.5) * 0.2, 0.775], [0, 0, (hash(i + 0.9) - 0.5) * 0.1]);
  };
}

/** Seen end-on, because that's the way it rolls. */
function pipe(): Build {
  const skin = surface('#c9b59a', { rough: 0.75, under: '#8a6a4a', scale: 1.2 });
  const lip = surface('#b39c7e', { rough: 0.7, under: '#8a6a4a' });
  const inside = surface('#5b4c3d', { rough: 1 });
  const stamp = surface('#ffffff', { map: lettering('MAIN DRAIN', 0.62, 0.1, '#b39c7e', PALETTE.ink, { wear: 0.6, resolution: 420 }), rough: 0.8 });
  return (b, stage) => {
    const chip = stage === 2 ? 0.5 : stage === 1 ? 0.2 : 0;
    b.add(new THREE.CylinderGeometry(0.56, 0.56, 1.9, 56, 1, true).rotateX(Math.PI / 2), skin);
    b.add(new THREE.CylinderGeometry(0.44, 0.44, 1.92, 48, 1, true).rotateX(Math.PI / 2).scale(1, 1, -1), inside);
    b.add(tube(0.43, 0.02, 'z', 48), inside, [0, 0, -0.9]);
    for (const [z, d] of [[0.86, 0.22], [-0.86, 0.22]] as const) {
      const ring = new THREE.Shape();
      ring.absarc(0, 0, 0.62, chip, Math.PI * 2 - chip * 0.3, false);
      ring.absarc(0, 0, 0.44, Math.PI * 2 - chip * 0.3, chip, true);
      b.add(slabOf(ring, d, 0.02, 48), lip, [0, 0, z], [0, 0, 0.6]);
    }
    b.add(new THREE.PlaneGeometry(0.5, 0.085), stamp, [0, -0.53, 0.975]);
  };
}

function car(): Build {
  const body = surface('#e3b23c', { rough: 0.25, coat: 0.95, under: '#7b7d7a', scale: 0.9 });
  const top = surface('#f3ead2', { rough: 0.3, coat: 0.8, under: '#7b7d7a' });
  const steel = surface('#e9e6df', { rough: 0.14, metal: 1 });
  const dark = surface('#232527', { rough: 0.9 });
  const pane = surface('#2f474f', { rough: 0.05, coat: 1, under: '#dfe9ea' });
  const head = surface('#fff2cf', { rough: 0.2, coat: 1 });
  const tail = surface('#a3271c', { rough: 0.3, coat: 0.8 });
  const wallTyre = surface('#ece3cd', { rough: 0.8 });
  const price = surface('#ffffff', { map: lettering('ONE OWNER', 0.7, 0.16, PALETTE.cream, PALETTE.paint, { wear: 0.2, resolution: 380 }), rough: 0.8 });
  return (b, stage) => {
    const side = new THREE.Shape();
    side.moveTo(-1.9, -0.4).lineTo(-1.62, -0.4).absarc(-1.22, -0.36, 0.39, Math.PI, 0, true).lineTo(0.86, -0.4).absarc(1.24, -0.36, 0.39, Math.PI, 0, true);
    side.lineTo(1.88, -0.4).quadraticCurveTo(1.98, -0.36, 1.95, -0.1).quadraticCurveTo(1.9, 0.08, 1.6, 0.11).lineTo(0.95, 0.15).lineTo(-1.35, 0.15).quadraticCurveTo(-1.85, 0.16, -1.94, -0.02).closePath();
    b.add(slabOf(side, 1.62, 0.1, 30), body);
    const lid = stage === 2 ? 0.07 : 0;
    const roof = new THREE.Shape();
    roof.moveTo(-1.32, 0.12).quadraticCurveTo(-1.2, 0.62, -0.8, 0.67 - lid).lineTo(0.18, 0.67 - lid * 2).quadraticCurveTo(0.42, 0.64 - lid, 0.92, 0.12).closePath();
    b.add(slabOf(roof, 1.36, 0.1, 24), top);
    const win = new THREE.Shape();
    win.moveTo(-1.12, 0.19).quadraticCurveTo(-1.02, 0.52, -0.76, 0.56 - lid).lineTo(0.14, 0.56 - lid * 2).quadraticCurveTo(0.34, 0.52, 0.68, 0.19).closePath();
    b.add(slabOf(win, 1.39, 0.005, 20), pane);
    for (const s of [-1, 1]) {
      b.add(rbox(0.05, 0.42, 0.03, 0.01), top, [-0.28, 0.36, s * 0.69]);
      b.add(rbox(3.3, 0.03, 0.02, 0.008), steel, [0, -0.06, s * 0.815]);
      b.add(rbox(0.14, 0.03, 0.03, 0.01), steel, [-0.1, 0.05, s * 0.83]);
      b.add(tube(0.11, 0.08, 'x', 24), steel, [1.92, -0.12, s * 0.6]);
      b.add(new THREE.SphereGeometry(0.095, 20, 14), head, [1.955, -0.12, s * 0.6], [0, 0, 0], [0.45, 1, 1]);
      b.add(rbox(0.06, 0.15, 0.13, 0.03), tail, [-1.93, -0.08, s * 0.66]);
      for (const x of [-1.22, 1.24]) {
        const flat = stage === 2 && x > 0 && s > 0 ? 0.03 : 0;
        const at: [number, number, number] = [x, -0.37 - flat, s * 0.7];
        b.add(tube(0.31, 0.2, 'z', 36), dark, at, [0, 0, 0], [1, 1 - flat * 2, 1]);
        b.add(tube(0.225, 0.212, 'z', 32), wallTyre, at);
        b.add(tube(0.16, 0.225, 'z', 28), steel, at);
      }
    }
    for (const [x, y] of [[1.98, -0.3], [-1.96, -0.3]] as const) b.add(rbox(0.1, 0.1, 1.68, 0.04), steel, [x, y - (stage === 2 && x > 0 ? 0.05 : 0), 0], [stage === 2 && x > 0 ? 0.09 : 0, 0, 0]);
    for (let i = 0; i < 4; i++) b.add(rbox(0.03, 0.018, 0.75, 0.006), steel, [1.965, -0.19 + i * 0.045, 0]);
    b.add(new THREE.PlaneGeometry(0.6, 0.135), price, [0.12, 0.3, 0.703], [0, 0, stage ? 0.1 : -0.03]);
    if (stage === 2) b.add(tube(0.012, 0.5, 'x', 8), dark, [0.5, 0.52, 0.45], [0, 0.4, 0.5]);
  };
}

/** The founder: a big man, on a bigger plinth, pointing at nothing in particular. */
function statue(): Build {
  const bronze = surface('#6f8f78', { rough: 0.5, metal: 0.35, under: '#b8834a', scale: 0.8 });
  const shade = surface('#587563', { rough: 0.55, metal: 0.35, under: '#b8834a' });
  const stone = surface('#cfc4ae', { rough: 0.9, under: '#8e8472' });
  const brass = surface('#ffffff', { map: lettering('OUR FOUNDER', 0.95, 0.2, '#b8903f', PALETTE.ink, { wear: 0.3, resolution: 420 }), rough: 0.35, metal: 0.5 });
  return (b, stage) => {
    b.add(rbox(1.7, 0.16, 1.2, 0.03), stone, [0, -1.62, 0]);
    b.add(rbox(1.5, 0.38, 1.04, 0.03), stone, [0, -1.36, 0]);
    b.add(rbox(1.6, 0.1, 1.12, 0.03), stone, [0, -1.14, 0]);
    b.add(new THREE.PlaneGeometry(0.86, 0.18), brass, [0, -1.36, 0.526], [0, 0, stage ? 0.08 : 0]);
    for (const s of [-1, 1]) {
      b.add(tube(0.17, 0.95, 'y', 24, 0.21), shade, [s * 0.21, -0.62, 0.02]);
      b.add(rbox(0.28, 0.15, 0.46, 0.06), bronze, [s * 0.22, -1.03, 0.1]);
    }
    // Coat, belly, lapels
    const coat = [[0.5, -0.62], [0.53, -0.55], [0.47, -0.2], [0.55, 0.1], [0.5, 0.45], [0.42, 0.72], [0.2, 0.9], [0.12, 0.98]].map(([r, y]) => new THREE.Vector2(r, y));
    b.add(new THREE.LatheGeometry(coat, 40), bronze, [0, 0, 0], [0, 0, 0], [1, 1, 0.74]);
    b.add(new THREE.SphereGeometry(0.4, 32, 20), bronze, [0, 0.12, 0.14], [0, 0, 0], [1, 0.95, 0.8]);
    for (let i = 0; i < 4; i++) b.add(new THREE.SphereGeometry(0.032, 12, 10), shade, [0, -0.1 + i * 0.17, 0.46 - Math.abs(i - 1.3) * 0.03]);
    for (const s of [-1, 1]) b.add(rbox(0.1, 0.5, 0.05, 0.02), shade, [s * 0.15, 0.55, 0.31], [-0.18, 0, s * 0.3]);
    // One arm points the way, the other holds his plans. The pointing arm is the first to go.
    b.add(tube(0.12, 0.62, 'y', 20, 0.14), bronze, [-0.55, 0.38, 0.04], [0, 0, -0.2]);
    b.add(tube(0.1, 0.42, 'x', 18), bronze, [-0.42, 0.05, 0.28], [0, 0.4, 0]);
    b.add(tube(0.07, 0.7, 'x', 16), stone, [-0.2, 0.08, 0.42], [0, 0.2, 0.35]);
    if (stage < 2) {
      b.add(tube(0.13, 0.5, 'y', 20, 0.11), bronze, [0.52, 0.66, 0.05], [0, 0, 0.9]);
      b.add(new THREE.SphereGeometry(0.09, 16, 12), bronze, [0.72, 0.84, 0.05]);
    } else b.add(tube(0.12, 0.08, 'y', 14), surface('#b8834a', { rough: 0.6, metal: 0.6 }), [0.48, 0.62, 0.05], [0, 0, 0.9]);
    // Head, moustache and a hat that has always been too small
    const nod = stage === 0 ? 0 : stage === 1 ? 0.12 : 0.34;
    const hx = -nod * 0.35;
    b.add(new THREE.SphereGeometry(0.25, 32, 24), bronze, [hx, 1.2, 0.03], [0, 0, nod], [0.92, 1.08, 0.95]);
    b.add(new THREE.SphereGeometry(0.055, 14, 10), bronze, [hx, 1.18, 0.29]);
    for (const s of [-1, 1]) {
      b.add(new THREE.SphereGeometry(0.075, 16, 10), shade, [hx + s * 0.08, 1.1, 0.26], [0, 0, s * -0.35 + nod], [1.5, 0.6, 0.6]);
      b.add(new THREE.SphereGeometry(0.028, 10, 8), shade, [hx + s * 0.095, 1.26, 0.245]);
    }
    b.add(tube(0.29, 0.04, 'y', 36), shade, [hx - nod * 0.2, 1.4, 0.02], [0, 0, nod]);
    b.add(tube(0.2, 0.27, 'y', 32, 0.18), shade, [hx - nod * 0.24, 1.55, 0.02], [0, 0, nod]);
    if (stage === 0) {
      // A resident
      const dove = surface('#e9e6df', { rough: 0.9 });
      b.add(new THREE.SphereGeometry(0.06, 14, 10), dove, [0.02, 1.72, 0.02], [0, 0, 0.2], [1.5, 0.8, 0.9]);
    }
  };
}

function drum(): Build {
  const wood = surface('#b98f58', { grain: 0.9, rough: 0.85, under: '#5e3f22' });
  const rim = surface('#8b6636', { grain: 0.7, rough: 0.8, under: '#5e3f22' });
  const cable = surface('#2b2d30', { rough: 0.45, coat: 0.3, under: '#c4713a' });
  const iron = surface('#6c6a66', { rough: 0.45, metal: 0.8 });
  const stencil = surface('#ffffff', { map: lettering('LONG DISTANCE', 0.8, 0.12, '#b98f58', '#3a2516', { wear: 0.6, resolution: 420 }), rough: 0.9 });
  return (b, stage) => {
    b.add(tube(0.66, 0.94, 'z', 48), cable);
    for (let i = 0; i < 9; i++) b.add(new THREE.TorusGeometry(0.66, 0.05, 10, 48), cable, [0, 0, -0.4 + i * 0.1]);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const y = -0.76 + i * 0.19;
        const half = Math.sqrt(Math.max(0.85 ** 2 - y * y, 0.02));
        if (stage === 2 && s > 0 && i === 6) continue;
        b.add(rbox(half * 2, 0.182, 0.07, 0.012), wood, [0, y, s * 0.53]);
      }
      b.add(new THREE.TorusGeometry(0.82, 0.04, 10, 64), rim, [0, 0, s * 0.53]);
      b.add(rbox(0.16, 1.5, 0.05, 0.012), rim, [0, 0, s * 0.585]);
      b.add(tube(0.14, 0.06, 'z', 24), iron, [0, 0, s * 0.6]);
      for (let i = 0; i < 6; i++) b.add(tube(0.025, 0.05, 'z', 8), iron, [Math.cos(i * 1.047) * 0.32, Math.sin(i * 1.047) * 0.32, s * 0.585]);
    }
    b.add(new THREE.PlaneGeometry(0.7, 0.105), stencil, [0, -0.42, 0.613]);
    if (stage > 0) {
      const loose = new THREE.CatmullRomCurve3([[0.2, 0.7, 0.2], [0.75, 0.62, 0.35], [0.8, 0.1, 0.5], [0.45, -0.25, 0.68], [0.1 - stage * 0.1, -0.1, 0.7]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      b.add(new THREE.TubeGeometry(loose, 40, 0.035, 10), cable);
    }
  };
}

function container(): Build {
  const steel = surface('#2f7480', { rough: 0.5, coat: 0.2, under: '#7f8f8c', scale: 0.35 });
  const post = surface('#225863', { rough: 0.5, coat: 0.2, under: '#7f8f8c', scale: 0.35 });
  const metal = surface('#8d8f8e', { rough: 0.4, metal: 0.8 });
  const label = surface('#ffffff', { map: lettering('NOTHING TO DECLARE', 2.2, 0.32, '#2f7480', PALETTE.cream, { wear: 0.5, resolution: 260 }), rough: 0.6 });
  return (b, stage) => {
    b.add(rbox(3.06, 1.86, 1.5, 0.02), steel);
    for (let i = 0; i < 17; i++) {
      const x = -1.4 + i * 0.175;
      const dent = stage && Math.abs(i - 11) < 3 ? 0.03 * stage : 0;
      for (const s of [-1, 1]) b.add(rbox(0.085, 1.7, 0.05, 0.02), steel, [x, 0, s * (0.76 - dent)]);
    }
    for (const y of [-0.93, 0.93]) for (const z of [-0.76, 0.76]) b.add(rbox(3.2, 0.14, 0.12, 0.02), post, [0, y, z]);
    for (const x of [-1.54, 1.54]) {
      for (const z of [-0.76, 0.76]) {
        b.add(rbox(0.12, 2, 0.12, 0.02), post, [x, 0, z]);
        for (const y of [-0.93, 0.93]) b.add(rbox(0.17, 0.15, 0.17, 0.02), metal, [x, y, z]);
      }
      for (const y of [-0.93, 0.93]) b.add(rbox(0.12, 0.14, 1.5, 0.02), post, [x, y, 0]);
    }
    for (const z of [-0.45, -0.15, 0.15, 0.45]) b.add(tube(0.025, 1.75, 'y', 10), metal, [-1.6, 0, z]);
    b.add(rbox(2.3, 0.4, 0.02, 0.01), steel, [0.05, 0.42, 0.79]);
    b.add(new THREE.PlaneGeometry(2.2, 0.32), label, [0.05, 0.42, 0.803], [0, 0, stage === 2 ? -0.05 : 0]);
    if (stage === 2) {
      const dark = surface('#1c1a18', { rough: 1 });
      b.add(rbox(0.7, 0.5, 0.02, 0.01), dark, [0.7, -0.35, 0.79], [0, 0, 0.2]);
      b.add(rbox(0.7, 0.18, 0.03, 0.01), steel, [0.72, -0.2, 0.83], [0.5, 0, 0.28]);
    }
  };
}

function girder(): Build {
  const steel = surface('#a3422c', { rough: 0.6, under: '#6d6a66', scale: 0.7 });
  const bolt = surface('#8d8f8e', { rough: 0.4, metal: 0.8 });
  const mark = surface('#ffffff', { map: lettering('THIS WAY UP?', 1.1, 0.16, '#a3422c', PALETTE.cream, { wear: 0.6, resolution: 300 }), rough: 0.7 });
  return (b, stage) => {
    for (const z of [-0.36, 0.36]) {
      for (const y of [-0.21, 0.21]) b.add(rbox(6.2, 0.045, 0.42, 0.01), steel, [0, y, z]);
      b.add(rbox(6.2, 0.4, 0.05, 0.01), steel, [0, 0, z]);
      for (let i = 0; i < 9; i++) b.add(rbox(0.04, 0.38, 0.38, 0.006), steel, [-2.8 + i * 0.7, 0, z], [0, 0, stage === 2 && i > 6 ? 0.2 : 0]);
      for (const x of [-2.95, 2.95]) for (const y of [-0.1, 0, 0.1]) b.add(tube(0.02, 0.08, 'z', 6), bolt, [x, y, z + 0.01]);
    }
    b.add(new THREE.PlaneGeometry(0.62, 0.09), mark, [0.35, 0.02, 0.39]);
  };
}

function boat(): Build {
  const hull = surface('#f1e8d2', { rough: 0.35, coat: 0.6, grain: 0.15, under: '#a9793f', scale: 0.8 });
  const stripe = surface('#2f6f86', { rough: 0.35, coat: 0.6, under: '#a9793f' });
  const wood = surface('#a9793f', { grain: 0.9, rough: 0.4, coat: 0.5, under: '#5e3f22' });
  const rope = surface('#d8b878', { rough: 1, scale: 4 });
  const name = surface('#ffffff', { map: lettering('UNSINKABLE III', 0.95, 0.15, '#f1e8d2', PALETTE.ink, { wear: 0.2, resolution: 420 }), rough: 0.5 });
  return (b, stage) => {
    // Clinker hull: planks swept from bow to stern
    const at = (t: number, k: number): THREE.Vector3 => {
      const taper = Math.sqrt(Math.max(1 - Math.abs(t) ** 2.6, 0));
      const a = (k * Math.PI) / 2;
      return new THREE.Vector3(t * 1.88, -0.4 + (1 - Math.cos(a)) * 0.68 + Math.abs(t) ** 3 * 0.16 * (1 + k * 0.6), Math.sin(a) * 0.68 * taper + 0.02);
    };
    const position: number[] = [];
    const index: number[] = [];
    const n = 40;
    for (let side = 0; side < 2; side++) for (let r = 0; r < 6; r++) {
      const start = position.length / 3;
      for (let i = 0; i <= n; i++) for (const k of [r / 6, (r + 1.12) / 6]) {
        const v = at((i / n) * 2 - 1, Math.min(k, 1));
        position.push(v.x, v.y, (v.z + (k === r / 6 ? 0 : 0.02)) * (side ? -1 : 1));
      }
      for (let i = 0; i < n; i++) {
        if (stage === 2 && side === 0 && r === 3 && i > 21 && i < 28) continue;
        const q = start + i * 2;
        index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3, q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    // Both faces share corners, so point the normals outwards by hand.
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < nrm.count; i++) {
      const v = new THREE.Vector3(position[i * 3]! * 0.12, position[i * 3 + 1]! - 0.35, position[i * 3 + 2]! * 1.4).normalize();
      nrm.setXYZ(i, v.x, v.y, v.z);
    }
    b.add(g, hull);
    for (const s of [-1, 1]) {
      const edge = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => at((i / 23) * 1.99 - 0.995, 1)).map((v) => new THREE.Vector3(v.x, v.y, v.z * s)));
      b.add(new THREE.TubeGeometry(edge, 60, 0.035, 10), wood);
      const band = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => at((i / 23) * 1.98 - 0.99, 0.8)).map((v) => new THREE.Vector3(v.x, v.y, (v.z + 0.02) * s)));
      b.add(new THREE.TubeGeometry(band, 60, 0.03, 8), stripe);
    }
    for (const x of [-0.95, 0, 0.95]) b.add(rbox(0.26, 0.04, 1.14 - Math.abs(x) * 0.18, 0.012), wood, [x, 0.13, 0]);
    b.add(rbox(3.4, 0.07, 0.06, 0.02), wood, [0, -0.4, 0]);
    for (const s of [-1, 1]) {
      if (stage === 2 && s > 0) continue;
      b.add(tube(0.024, 2.3, 'x', 12), wood, [0.05, 0.2, s * 0.22], [0, 0.06, 0.02]);
      b.add(rbox(0.5, 0.03, 0.15, 0.014), stripe, [1.3, 0.23, s * 0.3], [0, 0.06, 0.02]);
    }
    b.add(new THREE.TorusGeometry(0.17, 0.03, 8, 28), rope, [-1.2, 0.16, 0.0], [Math.PI / 2, 0, 0]);
    b.add(new THREE.PlaneGeometry(0.8, 0.126), name, [0.95, 0.03, 0.645], [-0.2, 0.1, 0]);
  };
}

const BUILD: Record<CargoKind, () => Build> = {
  crate, barrel, sofa, tyres, fridge, vase, piano, watermelon, log, pipe, car, statue, drum, container, girder, boat,
};
const builders = new Map<CargoKind, Build>();
const built = new Map<string, THREE.Group>();

/** Shared geometry with stand-in materials. */
export function model(kind: CargoKind, stage: Stage): THREE.Group {
  const key = `${kind}${stage}`;
  let group = built.get(key);
  if (!group) {
    let build = builders.get(kind);
    if (!build) builders.set(kind, (build = BUILD[kind]()));
    const b = new Baker();
    build(b, stage);
    built.set(key, (group = b.build()));
  }
  return group;
}

/** Gives a model its own materials, tied to one item's damage and highlight. */
export function dress(source: THREE.Group, u: ItemUniforms, own: Map<THREE.Material, THREE.Material>): THREE.Group {
  const copy = source.clone(true);
  copy.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const from = o.material as THREE.Material;
    let m = own.get(from);
    if (!m) own.set(from, (m = recipes.get(from)?.(u) ?? from));
    o.material = m;
  });
  return copy;
}

export interface Debris {
  readonly colours: readonly string[];
  readonly size: readonly [number, number, number];
  readonly glossy?: boolean;
}
/** What flies off when it's hit. */
export const DEBRIS: Record<CargoKind, Debris> = {
  crate: { colours: ['#d3a566', '#b27f45', '#8d6535'], size: [0.16, 0.025, 0.035] },
  barrel: { colours: ['#3f7f8c', '#7a4022'], size: [0.05, 0.012, 0.04] },
  sofa: { colours: ['#f4ecd8', '#fff8ea', '#d39a35'], size: [0.06, 0.05, 0.06] },
  watermelon: { colours: ['#dd3f38', '#e8574c', '#4f7c33'], size: [0.055, 0.04, 0.05] },
  tyres: { colours: ['#26282a'], size: [0.04, 0.02, 0.03] },
  fridge: { colours: ['#aed9c1', '#e6e4dd'], size: [0.06, 0.014, 0.045] },
  vase: { colours: ['#f6f2e6', '#f6f2e6', '#2a5596'], size: [0.07, 0.014, 0.055], glossy: true },
  log: { colours: ['#6b4a30', '#d9b27a'], size: [0.16, 0.03, 0.05] },
  pipe: { colours: ['#c9b59a', '#b39c7e'], size: [0.09, 0.05, 0.07] },
  car: { colours: ['#e3b23c', '#e9e6df', '#2f474f'], size: [0.08, 0.02, 0.06], glossy: true },
  statue: { colours: ['#6f8f78', '#b8834a', '#cfc4ae'], size: [0.09, 0.05, 0.07] },
  drum: { colours: ['#b98f58', '#8b6636'], size: [0.18, 0.025, 0.04] },
  container: { colours: ['#2f7480', '#9a5a3a'], size: [0.07, 0.02, 0.05] },
  girder: { colours: ['#a3422c'], size: [0.05, 0.02, 0.04] },
  boat: { colours: ['#f1e8d2', '#a9793f', '#2f6f86'], size: [0.15, 0.02, 0.04] },
  piano: { colours: ['#f7f0dc', '#141213', '#74402b'], size: [0.1, 0.022, 0.035] },
};
