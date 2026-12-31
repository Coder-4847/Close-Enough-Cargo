import * as THREE from 'three';
import type { Boat } from '../../sim/Boat';
import type { Route } from '../../sim/Route';
import type { Sea } from '../../sim/Sea';
import type { Mood } from '../mood';
import { NOISE, shared } from '../shading';
import { EDGE } from '../world/Land';

const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
/** Samples of the surface around the camera, and metres between them. */
const TEXELS = 1024;
const GAP = 0.25;
const SPAN = TEXELS * GAP;
/** Things the mirror shows. */
export const MIRROR = 1;
const CELL = 0.5;
const WHIRLS = 4;

/** Reads the simulation's own wave heights, so the water drawn is the water that floats the boat. */
const LINE = /* glsl */ `
uniform sampler2D uLine; uniform float uLeft, uTime, uLevel; uniform vec4 uWhirl[${WHIRLS}];
vec4 lineAt(float x) {
  float f = clamp((x - uLeft) / ${GAP.toFixed(2)}, 0.0, ${(TEXELS - 1.01).toFixed(2)});
  int i = int(f);
  return mix(texelFetch(uLine, ivec2(i, 0), 0), texelFetch(uLine, ivec2(i + 1, 0), 0), fract(f));
}
float dipAt(vec2 p) {
  float d = 0.0;
  for (int i = 0; i < ${WHIRLS}; i++) {
    if (uWhirl[i].y <= 0.0) continue;
    vec2 u = (p - vec2(uWhirl[i].x, 0.0)) / uWhirl[i].y;
    d += uWhirl[i].z * exp(-dot(u, u) * 2.2);
  }
  return d;
}
/** Crests run at a slight angle to the view, and lose their shape far away. Exact where the boat is. */
float waveAt(vec2 p) {
  float back = max(-p.y - 4.0, 0.0);
  float h = lineAt(p.x + p.y * 0.2 + sin(back * 0.11) * min(back * 0.12, 3.0)).r - uLevel;
  return uLevel + h * mix(1.0, 0.35, smoothstep(0.0, 90.0, back)) - dipAt(p);
}
`;

export interface Palette {
  readonly deep: string;
  readonly shallow: string;
  readonly glow: string;
  readonly foam: string;
}

/** The surface, the cut face at the front, and the trail the boat leaves. */
export class Water {
  readonly group = new THREE.Group();
  private readonly line = new Float32Array(TEXELS * 4);
  private readonly map: THREE.DataTexture;
  private readonly surface: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly face: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly uniforms: Record<string, THREE.IUniform>;
  /** Foam left behind, per half metre of route, and how long ago. */
  private readonly foam: Float32Array;
  private readonly age: Float32Array;
  private readonly mirror: THREE.WebGLRenderTarget;
  private readonly eye = new THREE.PerspectiveCamera();
  private mirrored = false;

  constructor(private readonly route: Route, palette: Palette) {
    this.map = new THREE.DataTexture(this.line, TEXELS, 1, THREE.RGBAFormat, THREE.FloatType);
    this.map.needsUpdate = true;
    const cells = Math.ceil((route.endX - route.startX) / CELL) + 2;
    this.foam = new Float32Array(cells);
    this.age = new Float32Array(cells);
    this.mirror = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
    this.eye.layers.set(MIRROR);
    const colour = (c: string): THREE.IUniform => ({ value: new THREE.Color(c) });
    this.uniforms = {
      uLine: { value: this.map }, uLeft: { value: 0 }, uTime: { value: 0 }, uLevel: { value: 0 }, uNoise: shared.noise,
      uWhirl: { value: Array.from({ length: WHIRLS }, () => new THREE.Vector4(0, 0, 0, 0)) },
      deep: colour(palette.deep), shallow: colour(palette.shallow), glow: colour(palette.glow), foamColour: colour(palette.foam),
      skyTop: colour('#fff'), skyMid: colour('#fff'), skyLow: colour('#fff'), haze: colour('#fff'), sunColour: colour('#fff'),
      sun: { value: new THREE.Vector3(0, 1, 0) }, sunPower: { value: 1 }, uBoat: { value: new THREE.Vector4(0, 1, 1, 0) }, uChop: { value: 0 },
      uMirror: { value: this.mirror.texture }, uMirrorOn: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) }, uPose: { value: new THREE.Vector4(0, 0, 1, 0) }, uHull: { value: new THREE.Vector4(-1, 1, 1, 1) }, uQuay: { value: new THREE.Vector2(...(route.sea?.quay ?? [0, 0])) },
      uFlash: { value: 0 },
    };
    this.surface = new THREE.Mesh(this.sheet(), this.surfaceMaterial());
    this.face = new THREE.Mesh(this.strip(), this.faceMaterial());
    for (const m of [this.surface, this.face]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.face.renderOrder = 3;
  }

  /** Fine near the boat, coarse towards the horizon. */
  private sheet(): THREE.BufferGeometry {
    const zs: number[] = [];
    for (let z = EDGE, step = 0.4; z > -420; z -= step, step = z > -6 ? 0.45 : step * 1.16) zs.push(z);
    zs.push(-420);
    const n = 440;
    const position = new Float32Array((n + 1) * zs.length * 3);
    const index: number[] = [];
    zs.forEach((z, r) => {
      // Rows spread out with distance, like the view does.
      const wide = 0.32 * (1 + Math.max(-z - 8, 0) * 0.022);
      for (let i = 0; i <= n; i++) {
        position.set([(i - n / 2) * wide, 0, z], (r * (n + 1) + i) * 3);
        if (!r || !i) continue;
        const a = (r - 1) * (n + 1) + i - 1;
        const b = a + n + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setIndex(index);
    return g;
  }

  /** x, share of the depth, z. */
  private strip(): THREE.BufferGeometry {
    const n = 440;
    const position: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= n; i++) {
      position.push((i - n / 2) * 0.32, 1, EDGE, (i - n / 2) * 0.32, 0, EDGE);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    return g;
  }

  private surfaceMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        ${LINE}
        varying vec3 vAt; varying float vBack;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          w.y = waveAt(w.xz);
          vAt = w.xyz; vBack = -(viewMatrix * w).z;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${LINE}
        ${NOISE}
        uniform vec3 deep, shallow, glow, foamColour, skyTop, skyMid, skyLow, haze, sunColour, sun; uniform float sunPower, uChop, uMirrorOn, uFlash;
        uniform vec4 uBoat, uPose, uHull; uniform sampler2D uMirror; uniform vec2 uSize, uQuay;
        varying vec3 vAt; varying float vBack;
        float ripple(vec2 p) {
          return cecNoise(vec3(p * vec2(0.9, 1.5) + vec2(uTime * 0.9, uTime * 0.25), uTime * 0.35)) * 0.6
            + cecNoise(vec3(p * vec2(2.3, 3.4) + vec2(uTime * 1.3, -uTime * 0.5), uTime * 0.5 + 9.0)) * 0.3
            + cecNoise(vec3(p * vec2(6.1, 8.0) + vec2(uTime * 1.7, uTime * 0.8), 3.0)) * 0.12;
        }
        vec3 skyAt(vec3 d) {
          float h = clamp(d.y * 1.7 + 0.1, 0.0, 1.0);
          vec3 c = mix(skyLow, skyMid, smoothstep(0.0, 0.42, h));
          return mix(c, skyTop, smoothstep(0.32, 1.0, h));
        }
        void main() {
          vec2 p = vAt.xz;
          // No sea inside the boat, until it comes over the side.
          vec2 from = vAt.xy - uPose.xy;
          vec2 own = vec2(dot(from, uPose.zw), dot(from, vec2(-uPose.w, uPose.z)));
          float bow = clamp((own.x - mix(uHull.x, uHull.y, 0.7)) / ((uHull.y - uHull.x) * 0.3), 0.0, 1.0);
          if (own.x > uHull.x + 0.05 && own.x < uHull.y - 0.05 && own.y < uHull.w + bow * bow * 0.7 && own.y > -1.4 && abs(p.y) < uHull.z * sqrt(1.0 - bow * bow) - 0.06) discard;
          vec3 view = normalize(cameraPosition - vAt);
          float near = exp(-max(-p.y, 0.0) * 0.016);
          // Big shape from the simulation, small shape from noise.
          float e = 0.35 + (1.0 - near) * 2.0;
          vec2 big = vec2(waveAt(p + vec2(e, 0.0)) - waveAt(p - vec2(e, 0.0)), waveAt(p + vec2(0.0, e)) - waveAt(p - vec2(0.0, e))) / (2.0 * e);
          float r0 = ripple(p), s = 0.12 + (1.0 - near) * 0.5;
          vec2 small = vec2(ripple(p + vec2(s, 0.0)) - r0, ripple(p + vec2(0.0, s)) - r0) / s;
          vec4 line = lineAt(p.x);
          vec2 slope = big + small * (0.16 + uChop * 0.16) * (0.35 + 0.65 * near);
          vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
          float facing = max(dot(n, view), 0.0);
          float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 4.0);
          fresnel = min(fresnel, 0.72);

          // Colour of the water itself: pale over sand, dark over the deep.
          float rise = vAt.y - uLevel;
          float bottom = max(vAt.y - line.a + max(-p.y - 6.0, 0.0) * 0.16, 0.0);
          vec3 body = mix(shallow, deep, smoothstep(0.4, 9.0, bottom));
          body *= 0.82 + 0.36 * cecFbm(vec3(p * 0.05, 2.0));
          // Light comes through thin crests.
          float thin = smoothstep(0.0, 1.6, rise) * (0.35 + 0.65 * smoothstep(0.1, 0.5, abs(big.x)));
          body += glow * thin * (0.25 + sunPower * 0.08);
          body *= 0.42 + sunPower * 0.105;

          vec3 bounce = reflect(-view, n); bounce.y = abs(bounce.y);
          vec3 sky = skyAt(bounce);
          if (uMirrorOn > 0.5) {
            // The mirror picture is upside down.
            vec2 uv = gl_FragCoord.xy / uSize;
            uv = vec2(uv.x + slope.x * 0.035, 1.0 - uv.y + abs(slope.y) * 0.04 + rise * 0.012);
            vec4 m = texture2D(uMirror, clamp(uv, 0.002, 0.998));
            sky = mix(sky, m.rgb / max(m.a, 0.001), m.a);
          }
          vec3 c = mix(body, sky, fresnel);

          // A path of sun, broken up by the ripples.
          // The boat shades the water beside it.
          c *= 1.0 - 0.42 * smoothstep(1.0, -1.0, abs(p.x - uBoat.x - 0.5) - uBoat.y * abs(uPose.z)) * smoothstep(uBoat.z + 1.9, uBoat.z, abs(p.y + 0.5));
          vec3 h = normalize(view + normalize(vec3(-0.24, 0.24, -1.0)));
          float spark = pow(max(dot(normalize(vec3(-slope.x * 1.4, 1.0, -slope.y * 1.4)), h), 0.0), 220.0);
          c += sunColour * spark * sunPower * 0.75;
          float glitter = smoothstep(0.80, 0.9, cecNoise(vec3(p * vec2(3.0, 7.0) + uTime * 0.7, uTime * 1.4))) * smoothstep(0.0, 0.25, -slope.y + 0.12);
          c += sunColour * glitter * near * sunPower * 0.05;

          // Foam: tips of steep crests, the trail astern, around the hull, at the walls and over shallow ground.
          float lace = cecNoise(vec3(p * vec2(1.3, 2.2) + vec2(uTime * 0.35, 0.0), uTime * 0.25)) * 0.55 + cecNoise(vec3(p * vec2(4.0, 6.0), uTime * 0.4 + 5.0)) * 0.45;
          float white = smoothstep(0.55, 1.5, rise + abs(big.x) * 1.4 + (lace - 0.5) * 1.3) * uChop * 0.95;
          float trail = line.g * smoothstep(line.b, line.b * 0.45, abs(p.y));
          trail += line.g * smoothstep(0.5, 0.0, abs(abs(p.y) - line.b)) * 0.8;
          float along = smoothstep(0.7, -0.6, abs(p.x - uBoat.x) - uBoat.y * abs(uPose.z));
          float hull = along * smoothstep(0.55, 0.0, abs(abs(p.y) - uBoat.z)) * (0.35 + uBoat.w * 0.8);
          float walls = p.x < uQuay.x + 26.0 || p.x > uQuay.y - 38.0 ? smoothstep(0.5, 0.0, abs(p.y + 3.15)) * 0.7 : 0.0;
          float shoal = smoothstep(1.0, 0.1, vAt.y - line.a) * step(abs(p.y), 12.0);
          float swirl = 0.0;
          for (int i = 0; i < ${WHIRLS}; i++) {
            if (uWhirl[i].y <= 0.0) continue;
            vec2 u = (p - vec2(uWhirl[i].x, 0.0)) / uWhirl[i].y;
            float r = length(u);
            float arms = sin(atan(u.y, u.x) * 3.0 + 9.0 * log(r + 0.12) + uTime * (1.0 + uWhirl[i].w * 4.0));
            swirl += smoothstep(1.6, 0.2, r) * smoothstep(0.15, 0.95, arms * 0.6 + lace * 0.7) * (0.3 + uWhirl[i].w * 0.7);
            c *= 1.0 - smoothstep(0.75, 0.0, r) * 0.55;
          }
          float foam = clamp(max(max(white, trail), max(max(hull, walls), max(shoal, swirl))), 0.0, 1.0);
          // Torn into streaks, so a breaking crest never turns into a plain white sheet.
          float torn = cecNoise(vec3(p.x * 0.55 + uTime * 0.5, p.y * 2.6, uTime * 0.3)) * 0.5 + lace * 0.5;
          foam *= smoothstep(0.40, 0.64, torn + foam * 0.2);
          vec3 lit = foamColour * mix(vec3(1.0), sunColour, 0.4) * (0.26 + sunPower * 0.125);
          lit *= 0.66 + 0.55 * torn;
          c = mix(c, lit, clamp(foam, 0.0, 1.0) * 0.92);
          c += uFlash * 0.35 * (0.3 + fresnel);
          c = mix(c, mix(haze, skyLow, 0.35), smoothstep(60.0, 400.0, vBack) * 0.92);
          gl_FragColor = vec4(c, 1.0);
          ${TONE}
        }`,
    });
  }

  private faceMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        ${LINE}
        varying vec3 vAt; varying float vTop;
        void main() {
          vec4 w = modelMatrix * vec4(position.x, 0.0, position.z, 1.0);
          float top = waveAt(w.xz), bed = lineAt(w.x).a;
          w.y = mix(min(bed, top), top, position.y);
          vAt = w.xyz; vTop = top;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${LINE}
        ${NOISE}
        uniform vec3 deep, shallow, glow, foamColour, sunColour; uniform float sunPower, uChop, uFlash; uniform vec2 uQuay;
        varying vec3 vAt; varying float vTop;
        void main() {
          if (vAt.x < uQuay.x || vAt.x > uQuay.y) discard;
          float d = vTop - vAt.y;
          float light = 0.42 + sunPower * 0.105;
          vec3 c = mix(shallow * 1.15 + glow * 0.12, deep * 0.72, smoothstep(0.0, 6.5, d)) * light;
          // Shafts of light, bending with the waves above them.
          float shaft = cecNoise(vec3((vAt.x + d * 0.55) * 0.62 + uTime * 0.12, uTime * 0.22, 1.0)) * cecNoise(vec3((vAt.x + d * 0.4) * 1.7 - uTime * 0.2, uTime * 0.3, 4.0));
          c += (glow * 0.5 + sunColour * 0.12) * smoothstep(0.24, 0.62, shaft) * exp(-d * 0.34) * sunPower * 0.085;
          float a = mix(0.5, 0.84, smoothstep(0.0, 5.5, d));
          // The skin of the water: a bright line with bubbles hanging under it.
          float froth = cecNoise(vec3(vAt.x * 2.6 + uTime * 0.4, d * 5.0 - uTime * 0.5, uTime * 0.2)) * 0.6 + cecNoise(vec3(vAt.xy * 9.0, uTime * 0.5)) * 0.4;
          vec4 line = lineAt(vAt.x);
          float reach = 0.05 + uChop * 0.2 * smoothstep(0.2, 1.4, vTop - uLevel) + line.g * 0.3 * smoothstep(2.2, 3.6, line.b);
          float skin = smoothstep(reach + 0.06, 0.0, d - froth * reach);
          float bubbles = smoothstep(0.66, 0.8, froth) * exp(-d * 1.7) * (0.25 + uChop + line.g);
          vec3 lit = foamColour * (0.3 + sunPower * 0.12);
          c = mix(c, lit, clamp(skin * 0.85 + bubbles * 0.5, 0.0, 0.95));
          a = max(a, skin * 0.95);
          c += uFlash * 0.1;
          gl_FragColor = vec4(c, a);
          ${TONE}
        }`,
    });
  }

  /** Foam in the water at this spot, 0 to 1. */
  churn(x: number, power: number): void {
    const i = Math.round((x - this.route.startX) / CELL);
    if (i < 0 || i >= this.foam.length) return;
    if (power < (this.foam[i] ?? 0) * 0.8) return;
    this.foam[i] = Math.min(Math.max(power, this.foam[i] ?? 0), 1);
    this.age[i] = 0;
  }

  calm(): void {
    this.foam.fill(0);
  }

  update(sea: Sea, boat: Boat, mood: Mood, time: number, alpha: number, eye: THREE.Vector3, dt: number, flash: number): void {
    const beam = boat.spec.hull?.beam ?? 1.5;
    const u = this.uniforms;
    const left = Math.round(eye.x) - SPAN / 2;
    const { foam, age, line, route } = this;
    for (let i = 0; i < foam.length; i++) {
      if ((foam[i] ?? 0) <= 0.004) continue;
      foam[i] = (foam[i] ?? 0) * Math.exp(-dt / 4.5);
      age[i] = (age[i] ?? 0) + dt;
    }
    for (let i = 0; i < TEXELS; i++) {
      const x = left + i * GAP;
      const f = Math.min(Math.max((x - route.startX) / CELL, 0), foam.length - 1.01);
      const k = Math.floor(f);
      const t = f - k;
      const mix = (a: Float32Array): number => (a[k] ?? 0) * (1 - t) + (a[k + 1] ?? 0) * t;
      line[i * 4] = sea.waveAt(x);
      line[i * 4 + 1] = mix(foam);
      line[i * 4 + 2] = Math.min(beam * 0.7 + mix(age) * 0.75, 6);
      line[i * 4 + 3] = route.heightAt(x);
    }
    this.map.needsUpdate = true;
    u.uLeft!.value = left;
    u.uTime!.value = time;
    u.uLevel!.value = sea.level;
    sea.info.whirls.slice(0, WHIRLS).forEach((w, i) => {
      const awake = sea.awake(w);
      (u.uWhirl!.value as THREE.Vector4[])[i]?.set(w.x, w.radius, w.depth * (0.25 + 0.75 * awake), awake);
    });
    for (const k of ['skyTop', 'skyMid', 'skyLow', 'haze', 'sunColour'] as const) (u[k]!.value as THREE.Color).copy(mood[k]);
    u.sunPower!.value = mood.sunPower;
    u.uFlash!.value = flash;
    const p = boat.chassis.pose(alpha);
    (u.uPose!.value as THREE.Vector4).set(p.x, p.y, Math.cos(p.angle), Math.sin(p.angle));
    (u.uHull!.value as THREE.Vector4).set(boat.spec.rear, boat.spec.nose, beam, boat.gunwale);
    const { rear, nose } = boat.spec;
    (u.uBoat!.value as THREE.Vector4).set(p.x + (rear + nose) / 2, (nose - rear) / 2, beam, Math.min(Math.abs(boat.forwardSpeed) / 8, 1));
    u.uChop!.value = Math.min(sea.roughAt(eye.x) * (sea.info.trains[0]?.height ?? 0) * 0.85, 1) + sea.squallAt(eye.x) * 0.35;
    // Snapped, so vertices don't swim along the waves.
    this.surface.position.x = this.face.position.x = Math.round(eye.x / 0.32) * 0.32;
  }

  /** Draws the world upside down for the reflections. `size` is the picture in pixels, or 0 to go without. */
  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, level: number, w: number, h: number): void {
    const u = this.uniforms;
    this.mirrored = w > 0;
    u.uMirrorOn!.value = this.mirrored ? 1 : 0;
    if (!this.mirrored) return;
    renderer.getDrawingBufferSize(u.uSize!.value as THREE.Vector2);
    if (this.mirror.width !== w || this.mirror.height !== h) this.mirror.setSize(w, h);
    // The camera, below the water and looking up. Rows are flipped to undo the turned-over picture.
    const { eye } = this;
    eye.matrixAutoUpdate = false;
    eye.matrixWorldAutoUpdate = false;
    const flip = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * level, 0, 0, 1, 0, 0, 0, 0, 1);
    const upright = new THREE.Matrix4().makeScale(1, -1, 1);
    eye.matrixWorld.copy(camera.matrixWorld).premultiply(flip).multiply(upright);
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    // Slice off everything under the surface.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level + 0.05).applyMatrix4(eye.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = eye.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + m[8]!) / m[0]!, (Math.sign(clip.y) + m[9]!) / m[5]!, -1, (1 + m[10]!) / m[14]!);
    clip.multiplyScalar(2 / clip.dot(q));
    m[2] = clip.x;
    m[6] = clip.y;
    m[10] = clip.z + 1;
    m[14] = clip.w;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    const before = { target: renderer.getRenderTarget(), shadows: renderer.shadowMap.autoUpdate, alpha: renderer.getClearAlpha(), colour: renderer.getClearColor(new THREE.Color()) };
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.mirror);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, eye);
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.colour, before.alpha);
    renderer.shadowMap.autoUpdate = before.shadows;
  }

  dispose(): void {
    this.map.dispose();
    this.mirror.dispose();
  }
}
