import * as THREE from 'three';
import type { Baker } from './Baker';
import { NOISE, patch } from './shading';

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
export const recipes = new Map<THREE.Material, (u: ItemUniforms) => THREE.Material>();

export function surface(color: string, f: Finish = {}): THREE.Material {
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

/** How an item is acting, when that changes how it looks. */
export type Look = '' | 'awake' | 'popped' | 'nap' | 'paw';
export type Build = (b: Baker, stage: Stage, look: Look) => void;
