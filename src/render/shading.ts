import * as THREE from 'three';

/**
 * One small random texture stands in for 3D noise: green holds the slice behind red,
 * so a single filtered lookup gives a smooth value. Much cheaper than working it out per pixel.
 */
function noiseTexture(): THREE.DataTexture {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  let seed = 7;
  for (let i = 0; i < n * n; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i * 4] = seed >>> 24;
  }
  // The next slice is this one shifted, matching SLICE in the shader.
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[(y * n + x) * 4 + 1] = data[(((y + 239) % n) * n + ((x + 37) % n)) * 4] ?? 0;
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Uniforms shared by every material that moves or lights up. */
export const shared = {
  time: { value: 0 },
  lamps: { value: 0 },
  noise: { value: noiseTexture() },
};

export const NOISE = /* glsl */ `
float cecHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
uniform sampler2D uNoise;
float cecNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  vec2 rg = texture2D(uNoise, (i.xy + vec2(37.0, 239.0) * i.z + f.xy + 0.5) / 256.0).rg;
  return mix(rg.x, rg.y, f.z);
}
float cecFbm(vec3 p) { return cecNoise(p) * 0.55 + cecNoise(p * 2.1 + 7.0) * 0.3 + cecNoise(p * 4.3 + 3.0) * 0.15; }
`;

/**
 * Filmic curve plus the game's grade: warm highlights, cool shadows, richer colour.
 * Lives inside Three's own tone-mapping hook, so Low (drawn straight to screen)
 * and Ultra (through the post chain) have exactly the same look.
 */
export function installGrade(): void {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes('cecGrade')) return;
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(
    /vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/,
    /* glsl */ `
vec3 cecGrade(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.46);
  vec3 shadow = vec3(0.93, 1.0, 1.09), light = vec3(1.045, 1.0, 0.94);
  c *= mix(shadow, light, smoothstep(0.0, 0.55, l));
  return clamp(pow(max(c, 0.0), vec3(1.17)) * 1.17, 0.0, 1.0);
}
vec3 CustomToneMapping( vec3 color ) { return cecGrade(AgXToneMapping(color)); }`,
  );
  if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes('cecGrade')) throw new Error('Grade hook not found');
}

type Patch = (shader: THREE.WebGLProgramParametersWithUniforms) => void;
export function patch<M extends THREE.Material>(material: M, key: string, apply: Patch): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = shared.noise;
    apply(shader);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

export interface PaintOptions {
  readonly roughness?: number;
  readonly metalness?: number;
  /** 0 to 1: how much paint has chipped to rust. */
  readonly wear?: number;
  /** 0 to 1: mud thrown up from below. */
  readonly dirt?: number;
  /** Object-space height where dirt fades out. */
  readonly dirtTop?: number;
  readonly clearcoat?: number;
  /** Scale of the wear pattern. Small things need a larger number. */
  readonly scale?: number;
  readonly emissive?: string;
}

/** Painted metal with chips, faded patches and dirt, all worked out in the shader. */
export function paint(color: string, o: PaintOptions = {}): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color,
    roughness: o.roughness ?? 0.42,
    metalness: o.metalness ?? 0,
    clearcoat: o.clearcoat ?? 0,
    clearcoatRoughness: 0.22,
    emissive: o.emissive ?? '#000000',
  });
  const u = {
    uWear: { value: o.wear ?? 0.3 },
    uDirt: { value: o.dirt ?? 0.4 },
    uDirtTop: { value: o.dirtTop ?? 0.2 },
    uScale: { value: o.scale ?? 1 },
  };
  return patch(m, 'cec-paint', (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCec;')
      // Baked parts carry their place in the finished object.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCec = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCec; uniform float uWear, uDirt, uDirtTop, uScale; float cecRust, cecMud;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 cp = vCec * uScale;
        float fade = cecFbm(cp * 1.7);
        diffuseColor.rgb *= 0.9 + fade * 0.2;
        float chips = cecNoise(cp * 9.0) * 0.6 + cecNoise(cp * 23.0) * 0.4;
        // Chips gather in patches, with clean paint between them.
        float patchy = smoothstep(0.5, 0.72, cecNoise(cp * 1.3 + 4.0));
        cecRust = smoothstep(0.0, 0.05, chips - 0.93 + (patchy * 0.34) * uWear * 1.25);
        vec3 rust = mix(vec3(0.20, 0.085, 0.045), vec3(0.36, 0.17, 0.08), cecNoise(cp * 40.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, rust, cecRust * step(0.001, uWear));
        float low = 1.0 - smoothstep(uDirtTop - 0.55, uDirtTop, vCec.y + (cecFbm(cp * 4.0) - 0.5) * 0.45);
        cecMud = clamp(low * uDirt * (0.55 + 0.6 * cecNoise(cp * 14.0)), 0.0, 0.92);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.19, 0.12), cecMud);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor + (cecNoise(vCec * uScale * 6.0) - 0.5) * 0.12, 0.92, max(cecRust, cecMud));',
      );
  });
}

export const chrome = (tint = '#e9e6df', roughness = 0.14): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: tint, metalness: 1, roughness });

export const plain = (color: string, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export const glass = (color = '#2a4149'): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.7 });

/** Glows only when the lamps are on. `power` above about 2 is what bloom picks up. */
export function lamp(color: string, glow: string, power: number, day = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: 1, roughness: 0.35 });
  return patch(m, `cec-lamp-${power}-${day}`, (s) => {
    s.uniforms.uLamps = shared.lamps;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLamps;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= ${day.toFixed(2)} + uLamps * ${power.toFixed(2)};`);
  });
}
