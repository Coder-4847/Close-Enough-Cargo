import * as THREE from 'three';
import { NOISE, patch, shared } from '../shading';

const AT = (s: string): string =>
  s.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vUp;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normalize(mat3(modelMatrix) * normal);');

/** Sand, then turf, then rock where it's too steep for either. `stormy` swaps the holiday colours for wet ones. */
export function shoreMaterial(stormy: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'cec-shore', (s) => {
    s.uniforms.uStormy = { value: stormy ? 1 : 0 };
    s.vertexShader = AT(s.vertexShader);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying vec3 vUp; uniform float uStormy;\n${NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 g = vWorld.xz;
        float big = cecFbm(vec3(g * 0.09, 1.0)), small = cecFbm(vec3(g * 0.8, 4.0)), grain = cecNoise(vec3(g * 7.0, 2.0));
        float up = vWorld.y + (big - 0.5) * 1.6;
        vec3 sand = mix(vec3(0.76, 0.60, 0.38), vec3(0.36, 0.33, 0.28), uStormy) * (0.86 + grain * 0.22);
        sand *= mix(0.55, 1.0, smoothstep(-1.3, -0.35, vWorld.y));
        vec3 turf = mix(mix(vec3(0.16, 0.32, 0.075), vec3(0.42, 0.45, 0.13), small), mix(vec3(0.115, 0.17, 0.085), vec3(0.27, 0.27, 0.14), small), uStormy) * (0.75 + grain * 0.4);
        vec3 c = mix(sand, turf, smoothstep(0.35, 1.1, up));
        float layer = cecNoise(vec3(vWorld.x * 0.2, vWorld.y * 1.3 + small, vWorld.z * 0.2));
        vec3 rock = mix(mix(vec3(0.42, 0.33, 0.25), vec3(0.68, 0.58, 0.44), layer), mix(vec3(0.115, 0.125, 0.14), vec3(0.30, 0.31, 0.33), layer), uStormy);
        rock *= 0.72 + 0.5 * cecFbm(vWorld * vec3(1.4, 3.0, 1.4));
        // Weed and wet stone at the waterline.
        rock *= mix(0.42, 1.0, smoothstep(-1.2, 0.1, vWorld.y + small * 0.4));
        c = mix(c, rock, smoothstep(0.8, 0.58, normalize(vUp).y));
        diffuseColor.rgb = c;`);
  });
}

/** Sea bed: pale sand with ripples and dancing light, sinking into blue the further back it goes. */
export function bedMaterial(stormy: boolean, deep: string, front: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'cec-bed', (s) => {
    s.uniforms.uStormy = { value: stormy ? 1 : 0 };
    s.uniforms.uDeep = { value: new THREE.Color(deep) };
    s.uniforms.uTime = shared.time;
    s.uniforms.uFront = { value: front };
    s.vertexShader = AT(s.vertexShader);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying vec3 vUp; uniform float uStormy, uTime, uFront; uniform vec3 uDeep;\n${NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 g = vWorld.xz;
        float small = cecFbm(vec3(g * 0.7, 4.0));
        vec3 sand = mix(vec3(0.80, 0.66, 0.42), vec3(0.33, 0.34, 0.30), uStormy);
        sand *= 0.86 + 0.1 * sin(g.x * 5.0 + sin(g.y * 1.3) * 1.5 + small * 8.0) + (small - 0.5) * 0.4;
        float net = abs(cecNoise(vec3(g * 0.9 + uTime * 0.16, uTime * 0.32)) - 0.5) + abs(cecNoise(vec3(g * 1.3 - uTime * 0.12, uTime * 0.27 + 7.0)) - 0.5);
        sand *= 1.0 + smoothstep(0.16, 0.02, net) * (0.9 - uStormy * 0.7);
        vec3 c = sand;
        if (vUp.y < 0.35 && vWorld.z > uFront - 0.1) {
          // The cut face: sand over clay over rock.
          float d = -vWorld.y + small * 0.8;
          float band = cecNoise(vec3(g.x * 0.15, vWorld.y * 1.1 + small, 3.0));
          c = mix(sand * 0.62, mix(vec3(0.44, 0.30, 0.18), vec3(0.62, 0.47, 0.29), band) * mix(1.0, 0.5, uStormy), 0.75) * (0.75 + small * 0.4);
          c *= mix(0.9, 0.35, smoothstep(6.0, 15.0, d));
        }
        diffuseColor.rgb = c;`)
      .replace('#include <opaque_fragment>', `float murk = 1.0 - exp(-max(uFront - vWorld.z, 0.0) * 0.075);\noutgoingLight = mix(outgoingLight, uDeep * 0.55, murk);\n#include <opaque_fragment>`);
  });
}

/** Dressed stone for quay walls, green below the tide line. */
export function wallMaterial(level: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  return patch(m, 'cec-quay', (s) => {
    s.uniforms.uLevel = { value: level };
    s.vertexShader = AT(s.vertexShader);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying vec3 vUp; uniform float uLevel;\n${NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 q = abs(vUp.x) > 0.6 ? vWorld.zy : vWorld.xy;
        if (vUp.y > 0.6) q = vWorld.xz;
        float row = floor(q.y / 0.62);
        vec2 cell = vec2(q.x / 1.25 + mod(row, 2.0) * 0.5, q.y / 0.62);
        vec2 f = abs(fract(cell) - 0.5);
        float pick = cecHash(vec3(floor(cell), 2.0));
        vec3 c = mix(vec3(0.40, 0.35, 0.28), vec3(0.60, 0.54, 0.43), pick) * (0.78 + cecFbm(vWorld * 2.3) * 0.45);
        c *= 1.0 - smoothstep(0.455, 0.49, max(f.x, f.y)) * 0.6;
        float wet = smoothstep(uLevel + 0.75, uLevel + 0.1, vWorld.y + (cecNoise(vWorld * 1.7) - 0.5) * 0.5);
        c = mix(c, vec3(0.085, 0.125, 0.06) * (0.7 + pick * 0.6), wet * 0.85);
        diffuseColor.rgb = c;`);
  });
}

/** For anything under water behind the glass: fades into the blue with distance. */
export function drowned<M extends THREE.MeshStandardMaterial>(m: M, deep: string, front: number, sway = 0): M {
  return patch(m, `cec-drowned-${sway}`, (s) => {
    s.uniforms.uDeep = { value: new THREE.Color(deep) };
    s.uniforms.uFront = { value: front };
    s.uniforms.uTime = shared.time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vBackness; uniform float uTime, uFront;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        mat4 cecAt = modelMatrix;
        #ifdef USE_INSTANCING
          cecAt = modelMatrix * instanceMatrix;
        #endif
        ${sway ? `transformed.x += sin(uTime * 1.4 + cecAt[3].x + position.y * 1.6) * position.y * ${sway.toFixed(3)};` : ''}
        vBackness = uFront - (cecAt * vec4(transformed, 1.0)).z;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBackness; uniform vec3 uDeep;')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uDeep * 0.55, 1.0 - exp(-max(vBackness, 0.0) * 0.075));\n#include <opaque_fragment>');
  });
}
