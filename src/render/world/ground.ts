import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { texture } from '../assets';
import { Baker, hash, rbox, scatter, tube } from '../Baker';
import { NOISE, paint, patch, plain } from '../shading';
import { EDGE, LANE_Z, ROAD_FAR, ROAD_NEAR, type Land } from './Land';

const WORLD_VERTEX = (extra = ''): ((s: string) => string) => (s) =>
  s
    .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;${extra ? '\nattribute float depth; varying float vDepth;' : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWorld = position;${extra ? '\nvDepth = depth;' : ''}`);

function grid(xs: number[], zs: number[], height: (x: number, z: number) => number): THREE.BufferGeometry {
  const position = new Float32Array(xs.length * zs.length * 3);
  const index: number[] = [];
  zs.forEach((z, r) =>
    xs.forEach((x, i) => {
      position.set([x, height(x, z), z], (r * xs.length + i) * 3);
      if (!r || !i) return;
      const a = (r - 1) * xs.length + i - 1;
      const b = a + xs.length;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }),
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Meadow near the road, a patchwork of fields further off. */
function meadow(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, color: '#ffffff' });
  return patch(m, 'cec-meadow', (s) => {
    s.uniforms.uDetail = { value: texture('leafy_grass_diff') };
    s.vertexShader = WORLD_VERTEX()(s.vertexShader);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; uniform sampler2D uDetail;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec2 g = vWorld.xz;
        float big = cecFbm(vec3(g * 0.045, 1.0)), small = cecFbm(vec3(g * 0.42, 4.0));
        vec3 lush = vec3(0.205, 0.300, 0.062), dry = vec3(0.47, 0.42, 0.13), deep = vec3(0.105, 0.205, 0.062);
        vec3 turf = mix(lush, dry, smoothstep(0.42, 0.72, big) * 0.75);
        turf = mix(turf, deep, smoothstep(0.55, 0.3, small) * 0.45);
        float detail = 0.4;
        if (vWorld.z > -64.0) {
        detail = dot(texture2D(uDetail, g * 0.24).rgb, vec3(0.4, 0.5, 0.1));
        float broad = dot(texture2D(uDetail, g * 0.061 + 0.3).rgb, vec3(0.4, 0.5, 0.1));
        turf *= mix(1.0, 0.22 + detail * 1.7 + broad * 1.35, smoothstep(-64.0, -14.0, vWorld.z));
        // Clumps, daisies and mowing left by sheep.
        float clump = cecNoise(vec3(g.x * 1.6, g.y * 2.4, 3.0));
        turf *= 1.0 - smoothstep(0.62, 0.8, clump) * 0.3;
        float daisy = smoothstep(0.9, 0.93, cecNoise(vec3(g * 7.0, 8.0))) * smoothstep(0.5, 0.7, big);
        turf = mix(turf, vec3(0.9, 0.86, 0.7), daisy * smoothstep(-40.0, -10.0, vWorld.z));
        }

        if (vWorld.z < -39.0) {
        // Fields: warped cells, each with its own crop and its own furrows.
        vec2 f = g + vec2(cecNoise(vec3(g * 0.02, 2.0)), cecNoise(vec3(g * 0.02, 9.0))) * 16.0;
        f = mat2(0.94, 0.34, -0.34, 0.94) * f;
        vec2 cell = vec2(floor(f.x / 38.0), 0.0); float shift = cecHash(vec3(cell.x, 3.0, 1.0)) * 20.0;
        cell.y = floor((f.y + shift) / 27.0);
        float pick = cecHash(vec3(cell * 1.7, 5.0));
        vec3 crop = pick < 0.24 ? vec3(0.60, 0.44, 0.12) : pick < 0.44 ? vec3(0.21, 0.33, 0.085) : pick < 0.6 ? vec3(0.70, 0.55, 0.07)
          : pick < 0.74 ? vec3(0.30, 0.19, 0.10) : pick < 0.88 ? vec3(0.32, 0.40, 0.12) : vec3(0.13, 0.25, 0.09);
        float turn = cecHash(vec3(cell, 8.0)) * 3.14;
        crop *= 0.93 + 0.1 * sin(dot(f, vec2(cos(turn), sin(turn))) * 2.4) * smoothstep(-190.0, -70.0, vWorld.z);
        vec2 e = abs(fract(vec2(f.x / 38.0, (f.y + shift) / 27.0)) - 0.5);
        float hedge = smoothstep(0.468, 0.482, max(e.x, e.y * 1.0));
        crop = mix(crop, vec3(0.055, 0.115, 0.045), hedge * 0.9);
        float farther = smoothstep(-44.0, -58.0, vWorld.z + (small - 0.5) * 8.0);
        turf = mix(turf, crop, farther);
        }

        // The lane that distant traffic uses.
        float lane = abs(vWorld.z - (${LANE_Z.toFixed(1)}));
        turf = mix(turf, vec3(0.50, 0.44, 0.34), smoothstep(2.0, 1.5, lane));
        // Worn verge beside the tarmac.
        float verge = smoothstep(0.9, 0.0, abs(vWorld.z - (vWorld.z > 0.0 ? ${(ROAD_NEAR + 0.1).toFixed(1)} : ${(ROAD_FAR - 0.1).toFixed(1)})) - 0.15 - small * 0.5);
        turf = mix(turf, vec3(0.40, 0.31, 0.19) * (0.7 + detail), verge * 0.8);
        diffuseColor.rgb = turf;`,
      );
  });
}

/** Country tarmac: worn paint, wheel tracks, patches and cracks. Slippery roads look it: damp patches, or loose gravel. */
function tarmac(surface: string): THREE.MeshStandardMaterial {
  const map = texture('asphalt_02_diff');
  const m = new THREE.MeshStandardMaterial({ map, normalMap: texture('asphalt_02_nor_gl'), roughness: 0.88 });
  m.normalScale.set(0.8, 0.8);
  return patch(m, 'cec-tarmac', (s) => {
    s.uniforms.uGravel = { value: surface === 'Loose gravel' ? 1 : 0 };
    s.uniforms.uDamp = { value: surface === 'Damp tarmac' ? 1 : 0 };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLane = uv * 3.4;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vLane; uniform float uGravel, uDamp;\n${NOISE}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        float across = vLane.y, along = vLane.x;
        float mottle = cecFbm(vec3(vLane * 0.6, 2.0));
        diffuseColor.rgb = diffuseColor.rgb * vec3(1.95, 1.85, 1.72) + 0.02;
        diffuseColor.rgb *= 0.84 + mottle * 0.34;
        // Darker, polished wheel tracks.
        float tracks = smoothstep(0.42, 0.1, min(abs(across - 1.35), abs(across - 2.87)));
        diffuseColor.rgb *= 1.0 - tracks * 0.17;
        // Square repair patches.
        vec2 pc = vec2(floor(along / 9.0), floor(across / 2.1));
        vec2 pf = vec2(fract(along / 9.0), fract(across / 2.1));
        float patchy = step(0.8, cecHash(vec3(pc, 3.0))) * smoothstep(0.0, 0.015, pf.x - 0.2) * smoothstep(0.0, 0.015, 0.5 - pf.x) * smoothstep(0.0, 0.03, pf.y - 0.12) * smoothstep(0.0, 0.03, 0.86 - pf.y);
        diffuseColor.rgb *= 1.0 - patchy * 0.3;
        // Paint
        float wear = smoothstep(0.30, 0.52, cecNoise(vec3(vLane * 9.0, 1.0)) * 0.6 + mottle * 0.5);
        float centre = step(abs(across - 2.1), 0.065) * step(fract(along / 6.0), 0.5);
        float edges = step(abs(across - 0.2), 0.05) + step(abs(across - 4.0), 0.05);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83, 0.77, 0.62), clamp(centre + edges, 0.0, 1.0) * wear * 0.9 * (1.0 - uGravel));
        // Rain that never quite dries: darker, and shiny in the hollows.
        float pool = uDamp * smoothstep(0.44, 0.6, cecFbm(vec3(vLane * vec2(0.22, 0.7), 11.0)));
        diffuseColor.rgb *= 1.0 - uDamp * 0.28 - pool * 0.3;
        if (uGravel > 0.5) {
          float stone = cecNoise(vec3(vLane * 15.0, 4.0)), chip = cecNoise(vec3(vLane * 34.0, 7.0));
          vec3 grit = mix(vec3(0.42, 0.335, 0.235), vec3(0.74, 0.665, 0.54), smoothstep(0.25, 0.8, stone * 0.6 + chip * 0.4));
          grit *= 0.8 + mottle * 0.4;
          // Two ruts worn down to earth, loose stones heaped between and beside them.
          float rut = smoothstep(0.62, 0.15, min(abs(across - 1.35), abs(across - 2.87)) + (mottle - 0.5) * 0.35);
          grit = mix(grit, vec3(0.36, 0.265, 0.17) * (0.85 + chip * 0.3), rut * 0.75);
          float tuft = smoothstep(0.5, 0.15, abs(across - 2.1)) * smoothstep(0.52, 0.66, cecNoise(vec3(vLane * vec2(1.3, 3.0), 9.0)));
          diffuseColor.rgb = mix(grit, vec3(0.2, 0.25, 0.07) * (0.7 + chip * 0.6), tuft * 0.85);
        }
        // Crumbling edge
        float edge = min(across, 4.2 - across);
        diffuseColor.rgb = mix(vec3(0.33, 0.26, 0.17), diffuseColor.rgb, smoothstep(0.0, 0.13, edge - cecNoise(vec3(vLane * 2.6, 6.0)) * 0.12));`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - uDamp * 0.22, 0.16, pool);');
  });
}

/** Earth layers with grit, getting darker towards the bottom. */
function soil(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, normalMap: null });
  return patch(m, 'cec-soil', (s) => {
    s.uniforms.uMud = { value: texture('brown_mud_02_diff') };
    s.vertexShader = WORLD_VERTEX('depth')(s.vertexShader);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying float vDepth; uniform sampler2D uMud;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec2 q = vWorld.xy;
        float wob = (cecFbm(vec3(q * 0.32, 1.0)) - 0.5) * 1.1 + (cecNoise(vec3(q * 2.2, 5.0)) - 0.5) * 0.16;
        float d = vDepth + wob * smoothstep(0.1, 1.2, vDepth);
        vec3 top = vec3(0.115, 0.066, 0.036), loam = vec3(0.265, 0.140, 0.068), clay = vec3(0.440, 0.225, 0.100), sand = vec3(0.52, 0.355, 0.185), rock = vec3(0.215, 0.155, 0.125);
        vec3 c = mix(top, loam, smoothstep(0.35, 0.6, d));
        c = mix(c, clay, smoothstep(1.35, 1.5, d));
        c = mix(c, sand, smoothstep(2.5, 2.58, d) * smoothstep(3.12, 3.0, d));
        c = mix(c, rock, smoothstep(3.6, 3.9, d));
        c *= 0.62 + texture2D(uMud, q * 0.3).r * 1.75;
        c *= 0.88 + 0.24 * cecNoise(vec3(q.x * 0.7, d * 9.0, 2.0));
        // Fine roots hang from the turf.
        float root = smoothstep(0.80, 0.9, cecNoise(vec3(q.x * 16.0 + sin(q.y * 5.0), q.y * 1.4, 3.0))) * smoothstep(1.0, 0.15, vDepth);
        c = mix(c, vec3(0.42, 0.33, 0.2), root * 0.55);
        c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, 0.74) * mix(0.92, 0.26, smoothstep(1.5, 8.0, vDepth));
        diffuseColor.rgb = c;`,
      );
  });
}

function range(a: number, b: number, step: number): number[] {
  const out: number[] = [];
  for (let v = a; v < b; v += step) out.push(v);
  out.push(b);
  return out;
}

export function buildGround(land: Land): THREE.Group {
  const { route } = land;
  const group = new THREE.Group();
  const near = Array.from({ length: route.heights.length }, (_, i) => route.startX + i * route.spacing);
  const turf = meadow();
  const add = (g: THREE.BufferGeometry, m: THREE.Material): void => {
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(grid(near, [EDGE - 0.02, ROAD_NEAR, ROAD_FAR, -3.8, -5, -6.4], (x, z) => land.at(x, z)), turf);
  add(
    grid(range(route.startX - 190, route.endX + 190, 2), [-6.2, -8, -10, -13, -16, -20, -24, -29, -35, -42, -50, -57, -63.5, -68.5, -76, -86, -98, -112, -128, -146, -166, -190], (x, z) => land.at(x, z) - (z > -7 ? 0.05 : 0)),
    turf,
  );

  // Road. Ledges stay bare rather than smearing tarmac down them.
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  let along = 0;
  near.forEach((x, i) => {
    const y = route.heights[i] ?? 0;
    const before = route.heights[i - 1] ?? y;
    if (i) along += Math.hypot(route.spacing, y - before);
    position.push(x, y + 0.012, ROAD_NEAR, x, y + 0.012, ROAD_FAR);
    uv.push(along / 3.4, 0, along / 3.4, 4.2 / 3.4);
    if (i && Math.abs(y - before) < 1) {
      const a = (i - 1) * 2;
      index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  });
  const road = new THREE.BufferGeometry();
  road.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  road.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  road.setIndex(index);
  road.computeVertexNormals();
  add(road, tarmac(route.delivery?.surface.name ?? ''));

  // Cut face
  const depths = [0, 0.3, 1.5, 4, 40];
  const facePosition: number[] = [];
  const faceDepth: number[] = [];
  const faceIndex: number[] = [];
  depths.forEach((d, r) =>
    near.forEach((x, i) => {
      facePosition.push(x, (route.heights[i] ?? 0) - d, EDGE);
      faceDepth.push(d);
      if (!r || !i) return;
      const a = (r - 1) * near.length + i - 1;
      const b = a + near.length;
      faceIndex.push(a, b, a + 1, a + 1, b, b + 1);
    }),
  );
  const face = new THREE.BufferGeometry();
  face.setAttribute('position', new THREE.Float32BufferAttribute(facePosition, 3));
  face.setAttribute('depth', new THREE.Float32BufferAttribute(faceDepth, 1));
  face.setIndex(faceIndex);
  face.computeVertexNormals();
  add(face, soil());

  group.add(...buildStones(land), buildBuried(land));
  return group;
}

/** Stones half sunk in the cut face. */
function buildStones(land: Land): THREE.InstancedMesh[] {
  const { route } = land;
  const n = Math.round((route.endX - route.startX) * 3.2);
  const raw = new THREE.IcosahedronGeometry(1, 2);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.16 * Math.sin(v.x * 3.1 + 1) * Math.sin(v.y * 2.7) + 0.1 * Math.sin(v.z * 4 + v.x * 2);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  const tints = ['#8d7a66', '#a58f74', '#6f655c', '#b7a88f', '#7b6a5c'];
  const places = Array.from({ length: n }, (_, i) => {
    const x = route.startX + hash(i) * (route.endX - route.startX);
    const depth = 0.6 + hash(i + 0.3) ** 0.8 * 5.5;
    const s = 0.035 + hash(i + 0.7) ** 4 * 0.3;
    return {
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(x, route.heightAt(x) - depth, EDGE - s * 0.3),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, hash(i + 0.9) * 3)),
        new THREE.Vector3(s * 1.35, s * 0.85, s * 0.7),
      ),
      colour: new THREE.Color(tints[i % tints.length]),
    };
  });
  return scatter(g, plain('#ffffff', 0.85), places);
}

/** Things people lost, for anyone who looks closely. */
function buildBuried(land: Land): THREE.Group {
  const { route } = land;
  const b = new Baker(60);
  const bone = plain('#e6d9bb', 0.7);
  const rubber = plain('#2b2a2a', 0.95);
  const clay = plain('#b8643c', 0.8);
  const shell = plain('#c9a88a', 0.75);
  const tin = paint('#4f7f86', { wear: 1, dirt: 0.9, dirtTop: 9 });
  let i = 0;
  for (let x = route.startX + 30; x < route.endX - 20; x += 17 + hash(i) * 16, i++) {
    const y = route.heightAt(x) - 1.7 - hash(i + 0.4) * 1.5;
    const z = EDGE;
    const a = hash(i + 0.8) * 2 - 1;
    switch (i % 5) {
      case 0:
        b.add(tube(0.05, 0.6, 'x', 12), bone, [x, y, z], [0, 0, a]);
        for (const s of [-1, 1]) for (const t of [-1, 1]) b.add(new THREE.SphereGeometry(0.085, 16, 12), bone, [x + Math.cos(a) * 0.31 * s - Math.sin(a) * 0.06 * t, y + Math.sin(a) * 0.31 * s + Math.cos(a) * 0.06 * t, z]);
        break;
      case 1:
        b.add(new THREE.TorusGeometry(0.33, 0.13, 14, 36), rubber, [x, y, z - 0.03]);
        break;
      case 2:
        b.add(new THREE.LatheGeometry([[0, -0.3], [0.16, -0.3], [0.27, -0.05], [0.22, 0.14], [0.12, 0.22], [0.17, 0.3]].map(([px, py]) => new THREE.Vector2(px, py)), 24), clay, [x, y, z], [0, 0, a]);
        break;
      case 3: {
        // Ammonite
        const spiral = new THREE.CatmullRomCurve3(Array.from({ length: 44 }, (_, k) => {
          const t = k * 0.36;
          const r = 0.035 + k * 0.0075;
          return new THREE.Vector3(Math.cos(t) * r, Math.sin(t) * r, 0);
        }));
        b.add(new THREE.TubeGeometry(spiral, 120, 0.055, 10), shell, [x, y, z], [0, 0, a]);
        break;
      }
      default:
        b.add(tube(0.17, 0.5, 'x', 24), tin, [x, y, z], [0, 0, a * 0.6]);
        b.add(rbox(0.04, 0.38, 0.38, 0.01), tin, [x + 0.2, y, z - 0.02], [0, 0, a * 0.6]);
    }
  }
  return b.build();
}
