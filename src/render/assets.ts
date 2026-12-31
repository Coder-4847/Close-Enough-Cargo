import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export type TextureName =
  | 'asphalt_02_diff' | 'asphalt_02_nor_gl' | 'concrete_floor_worn_001_diff' | 'concrete_floor_worn_001_nor_gl'
  | 'painted_plaster_wall_nor_gl' | 'brown_planks_03_diff' | 'brown_planks_03_nor_gl' | 'leafy_grass_diff'
  | 'brown_mud_02_diff' | 'brown_mud_02_nor_gl';

const cache = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();
let anisotropy = 8;

/** Applies to every ground texture, now and later. */
export function setAnisotropy(n: number): void {
  anisotropy = n;
  for (const t of cache.values()) {
    if (t.anisotropy === n) continue;
    t.anisotropy = n;
    if (t.image) t.needsUpdate = true;
  }
}

/** Returns at once. The picture arrives later, and a flat colour stands in until then. */
export function texture(name: TextureName): THREE.Texture {
  let t = cache.get(name);
  if (!t) {
    t = loader.load(`./textures/${name}.webp`, undefined, undefined, () => console.warn(`Texture ${name} did not load`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    if (name.endsWith('_diff')) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(name, t);
  }
  return t;
}

/** Keeps a texture made in code on the same anisotropy setting. */
export function track(name: string, t: THREE.Texture): THREE.Texture {
  t.anisotropy = anisotropy;
  cache.set(name, t);
  return t;
}

const STEP = 0.125;

/**
 * Sky light for reflections and shade. Two captured skies are blended for the time
 * of day, and a painted sky stands in until they have loaded.
 */
export class SkyLight {
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly scene = new THREE.Scene();
  private readonly material: THREE.ShaderMaterial;
  private readonly ready = new Map<number, THREE.WebGLRenderTarget>();

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { day: { value: null }, dusk: { value: null }, mixed: { value: 0 }, loaded: { value: 0 } },
      vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 p; uniform sampler2D day, dusk; uniform float mixed, loaded;
        void main() {
          vec3 d = normalize(p);
          vec2 uv = vec2(atan(d.z, d.x) * 0.1591549 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.3183099 + 0.5);
          vec3 painted = mix(vec3(0.8, 0.78, 0.7), vec3(0.22, 0.42, 0.62), pow(max(d.y, 0.0), 0.5));
          vec3 sky = mix(painted, mix(texture2D(day, uv).rgb * 1.7, texture2D(dusk, uv).rgb * vec3(1.05, 0.8, 0.72), mixed), loaded);
          // The captures are sky only, so grass and road colour the light from below.
          vec3 land = mix(vec3(0.20, 0.19, 0.09), vec3(0.20, 0.13, 0.10), mixed);
          gl_FragColor = vec4(mix(land, sky, smoothstep(-0.06, 0.05, d.y)), 1.0);
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), this.material));
  }

  async load(): Promise<void> {
    const get = (name: string): Promise<THREE.DataTexture> => new HDRLoader().loadAsync(`./env/${name}.hdr`);
    try {
      const [day, dusk] = await Promise.all([get('day'), get('dusk')]);
      const u = this.material.uniforms;
      for (const t of [day, dusk]) {
        t.wrapS = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
      }
      u.day!.value = day;
      u.dusk!.value = dusk;
      u.loaded!.value = 1;
      for (const t of this.ready.values()) t.dispose();
      this.ready.clear();
    } catch {
      console.warn('The sky light did not load, using the painted one');
    }
  }

  at(hour: number): THREE.Texture {
    const step = Math.round(Math.min(Math.max(hour - 0.75, 0), 1.25) / STEP);
    let target = this.ready.get(step);
    if (!target) {
      this.material.uniforms.mixed!.value = (step * STEP) / 1.25;
      target = this.pmrem.fromScene(this.scene, 0, 0.1, 100);
      this.ready.set(step, target);
    }
    return target.texture;
  }
}
