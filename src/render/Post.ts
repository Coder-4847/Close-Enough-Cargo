import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from './quality';

/** Bloom, tone, vignette and grain. */
export class Post {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly final: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, quality: Quality) {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.msaa });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    // Lit white paint peaks near 1.3, so only lamps, sparks and sun glints pass the threshold.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 1.75);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(
      new THREE.RawShaderMaterial({
        uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, time: { value: 0 }, aspect: { value: 1 } },
        vertexShader: `precision highp float; attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `precision highp float;
          uniform sampler2D tDiffuse; uniform float time, aspect; varying vec2 vUv;
          #include <tonemapping_pars_fragment>
          #include <colorspace_pars_fragment>
          float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          void main() {
            vec3 c = CustomToneMapping(texture2D(tDiffuse, vUv).rgb);
            vec2 d = (vUv - 0.5) * vec2(mix(1.0, aspect, 0.35), 1.0);
            c *= 1.0 - smoothstep(0.3, 1.05, length(d)) * 0.42;
            c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
            c += (grain(gl_FragCoord.xy + fract(time) * 611.0) - 0.5) * 0.022;
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    this.composer.addPass(this.final);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.final.uniforms.aspect!.value = width / height;
  }

  render(exposure: number, time: number): void {
    this.final.uniforms.toneMappingExposure!.value = exposure;
    this.final.uniforms.time!.value = time;
    this.composer.render();
  }

  dispose(): void {
    this.bloom.dispose();
    this.final.dispose();
    this.composer.dispose();
  }
}
