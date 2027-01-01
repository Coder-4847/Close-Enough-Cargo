import * as THREE from 'three';
import { hash } from '../Baker';
import type { BiomeId } from '../../sim/Route';
import type { Mood } from '../mood';
import { shared } from '../shading';
import { canvasTexture } from '../textures';

const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/** The same four clouds hang over every route, so they are painted once and kept. */
const CLOUDS = new Map<number, THREE.CanvasTexture>();

/** Poster sky, sun, clouds, three ranges of hills and birds. */
export class Sky {
  readonly group = new THREE.Group();
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly hills: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; depth: number }[] = [];
  private readonly clouds: { mesh: THREE.Mesh; speed: number; span: number }[] = [];
  private readonly cloudMaterial: THREE.ShaderMaterial[] = [];
  private readonly birds: THREE.InstancedMesh;
  private readonly flocks: { x: number; y: number; z: number; speed: number }[] = [];

  constructor(private readonly from: number, private readonly to: number, base: number, private readonly biome: BiomeId = 'valley') {
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(620, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false,
        uniforms: {
          top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() },
          sunColour: { value: new THREE.Color() }, disc: { value: new THREE.Vector3() }, glow: { value: 1 }, veil: { value: this.biome === 'storm' ? 1 : 0 },
        },
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 top, mid, low, sunColour, disc; uniform float glow, veil; varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y * 5.2 + 0.1, 0.0, 1.0);
            vec3 c = mix(low, mid, smoothstep(0.0, 0.42, h));
            c = mix(c, top, smoothstep(0.32, 1.0, h));
            float s = max(dot(d, normalize(disc)), 0.0);
            c += sunColour * (pow(s, 90.0) * 0.22 + pow(s, 14.0) * 0.12) * glow;
            // A flat printed sun with a soft edge.
            c = mix(c, sunColour * 1.5 + 0.25, smoothstep(0.99885, 0.99905, s) * (1.0 - veil));
            // Heavy weather: a bright patch where the sun ought to be, and streaks of rain far off.
            c = mix(c, c * 0.62, veil * smoothstep(0.1, 0.9, h));
            c += sunColour * pow(s, 40.0) * 0.14 * veil;
            c *= 1.0 - veil * 0.13 * smoothstep(0.55, 1.0, sin(d.x * 34.0 + d.y * 16.0) * 0.5 + 0.5) * smoothstep(0.75, 0.05, h);
            gl_FragColor = vec4(c, 1.0);
            ${TONE}
          }`,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
    this.buildHills(base);
    this.buildClouds(base);
    if (biome === 'cloud' || biome === 'peaks') this.buildCloudSea(base);
    this.birds = this.buildBirds(base);
    this.group.add(this.birds);
  }

  private buildHills(base: number): void {
    const layers = [
      { z: -215, y: -9, amp: 12, depth: 0.18 },
      { z: -300, y: -9, amp: 21, depth: 0.45 },
      { z: -400, y: -9, amp: 34, depth: 0.7 },
    ];
    layers.forEach((l, k) => {
      const position: number[] = [];
      const index: number[] = [];
      const top: number[] = [];
      let i = 0;
      const reach = 330 + k * 130;
      for (let x = this.from - reach; x <= this.to + reach; x += 3, i++) {
        const u = x / (1 + k * 0.45);
        const ridge = Math.abs(Math.sin(u * 0.0105 + k * 2.1)) ** 1.5 * 1.05 + Math.sin(u * 0.031 + k * 5) * 0.2 + Math.sin(u * 0.083 + k) * 0.055 + Math.sin(u * 0.21) * 0.018 * (k + 1);
        // Mesas have flat tops and steep sides. Peaks have neither.
        const wave = Math.sin(u * 0.021 + k * 2.4) + Math.sin(u * 0.047 + k) * 0.5;
        const mesa = (Math.min(Math.max((wave - 0.15) * 3.4, 0), 1) * 0.95 + Math.min(Math.max((wave - 0.95) * 5, 0), 1) * 0.35) * (0.85 + 0.12 * Math.sin(u * 0.009 + k)) + Math.sin(u * 0.19) * 0.012;
        const tooth = (v: number): number => 1 - Math.abs(((((v % 2) + 2) % 2) - 1) * 1);
        const peak = tooth(u * 0.0135 + k * 0.6) * 0.95 + tooth(u * 0.037 + k) * 0.34 + tooth(u * 0.093) * 0.12;
        const y = base + l.y + (this.biome === 'desert' ? mesa * 0.95 : this.biome === 'frost' ? peak * 1.25 : this.biome === 'peaks' ? peak * 1.75 + 0.1 : this.biome === 'coral' ? Math.max(ridge - 0.42, -0.3) * 1.25 : this.biome === 'storm' ? Math.max(peak * 1.1 - 0.3, -0.2) : ridge) * l.amp;
        position.push(x, y, 0, x, base - 70, 0);
        top.push(0, y - base + 70);
        if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('below', new THREE.Float32BufferAttribute(top, 1));
      g.setIndex(index);
      const mesh = new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          uniforms: { snow: { value: this.biome === 'frost' || this.biome === 'peaks' ? 1 : 0 }, strata: { value: this.biome === 'desert' ? 1 : 0 }, tint: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, rim: { value: new THREE.Color() } },
          vertexShader: 'attribute float below; varying float vBelow; varying float vX; void main() { vBelow = below; vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: /* glsl */ `
            uniform vec3 tint, haze, rim; uniform float snow, strata; varying float vBelow, vX;
            void main() {
              vec3 c = mix(tint, haze, smoothstep(1.0, 26.0, vBelow) * 0.8);
              c = mix(c, rim, smoothstep(7.0, 0.0, vBelow) * 0.16);
              float jag = sin(vX * 0.55) * 1.6 + sin(vX * 1.7) * 0.8 + sin(vX * 0.13) * 1.5;
              c = mix(c, mix(haze, vec3(1.0), 0.55), snow * smoothstep(9.5 + jag, 8.0 + jag, vBelow) * 0.75);
              c *= 1.0 - strata * 0.1 * step(0.5, fract(vBelow * 0.22 + sin(vX * 0.05) * 0.2)) * smoothstep(24.0, 4.0, vBelow);
              gl_FragColor = vec4(c, 1.0);
              ${TONE}
            }`,
        }),
      );
      mesh.position.z = l.z;
      this.group.add(mesh);
      this.hills.push({ mesh, depth: l.depth });
    });
  }

  /** Flat-bottomed heaps of circles, shaded by height like a screen print. */
  private cloudTexture(seed: number): THREE.CanvasTexture {
    const ready = CLOUDS.get(seed);
    if (ready) return ready;
    const painted = canvasTexture(512, 256, (c) => {
      const puffs = Array.from({ length: 17 }, (_, i) => {
        const t = i / 16;
        const arch = Math.sin(t * Math.PI) ** 0.75;
        return { x: 60 + t * 392 + (hash(seed + i) - 0.5) * 26, r: 20 + arch * (34 + hash(seed + i + 40) * 40) };
      });
      const floor = 214;
      const shape = (grow: number): void => {
        c.beginPath();
        for (const p of puffs) {
          c.moveTo(p.x + p.r + grow, floor - p.r * 0.72);
          c.arc(p.x, floor - p.r * 0.72, p.r + grow, 0, 7);
        }
      };
      c.save();
      c.beginPath();
      c.rect(0, 0, 512, floor);
      c.clip();
      c.filter = 'blur(1.5px)';
      c.fillStyle = 'rgb(150,150,150)';
      shape(0);
      c.fill();
      // Each puff gets a lit top left.
      for (const p of puffs) {
        const g = c.createRadialGradient(p.x - p.r * 0.35, floor - p.r * 1.25, 2, p.x, floor - p.r * 0.72, p.r);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.62, 'rgba(235,235,235,0.5)');
        g.addColorStop(1, 'rgba(180,180,180,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(p.x, floor - p.r * 0.72, p.r, 0, 7);
        c.fill();
      }
      c.globalCompositeOperation = 'source-atop';
      const shade = c.createLinearGradient(0, floor - 60, 0, floor);
      shade.addColorStop(0, 'rgba(60,60,60,0)');
      shade.addColorStop(1, 'rgba(60,60,60,0.72)');
      c.fillStyle = shade;
      c.fillRect(0, 0, 512, 256);
      c.restore();
    });
    CLOUDS.set(seed, painted);
    return painted;
  }

  private buildClouds(base: number): void {
    for (let k = 0; k < 4; k++) {
      const map = this.cloudTexture(k * 71 + 3);
      map.colorSpace = THREE.NoColorSpace;
      this.cloudMaterial.push(
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false,
          uniforms: { map: { value: map }, light: { value: new THREE.Color() }, shade: { value: new THREE.Color() } },
          vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `uniform sampler2D map; uniform vec3 light, shade; varying vec2 vUv;
            void main() { vec4 t = texture2D(map, vUv); gl_FragColor = vec4(mix(shade, light, smoothstep(0.25, 0.95, t.r)), t.a * 0.94); ${TONE} }`,
        }),
      );
    }
    const span = this.to - this.from + 800;
    for (let i = 0; i < 30; i++) {
      const far = hash(i + 0.2);
      const s = 46 + hash(i + 0.6) * 74;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.44), this.cloudMaterial[i % 4]);
      mesh.position.set(this.from - 400 + ((i + hash(i)) / 30) * span, base + 16 + far * 42, -430 - far * 60);
      mesh.renderOrder = -5;
      this.group.add(mesh);
      this.clouds.push({ mesh, speed: 0.7 + hash(i + 0.9) * 0.9, span });
    }
  }

  /** A sea of cloud where the land falls away, and bigger ones drifting by closer to. */
  private buildCloudSea(base: number): void {
    const add = (x: number, y: number, z: number, s: number, k: number, squash = 0.44): void => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s, s * squash), this.cloudMaterial[k % 4]);
      mesh.position.set(x, y, z);
      mesh.renderOrder = -4 + (z + 400) / 400;
      this.group.add(mesh);
    };
    for (const [row, z] of [-330, -240, -170, -120, -84].entries()) {
      const s = 150 - row * 16;
      for (let x = this.from - 260 + row * 23, i = 0; x < this.to + 320; x += s * 0.46, i++) add(x + hash(i + row * 9) * 14, base - 17 - row * 2.2 + hash(i * 3 + row) * 7, z, s * (0.85 + hash(i + row) * 0.4), i + row, 0.36);
    }
    for (let x = this.from - 40, i = 0; x < this.to + 120; x += 110 + hash(i) * 90, i++) add(x, base + 34 + hash(i + 0.6) * 34, -60 - hash(i + 0.3) * 50, 34 + hash(i + 0.1) * 26, i);
  }

  private buildBirds(base: number): THREE.InstancedMesh {
    const g = new THREE.BufferGeometry();
    // Two bent wings. The y of the tips is moved in the shader.
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.12, 0, 0, -0.14, 0.42, 0.1, 0, 0.42, 0.1, 0, 0, 0, -0.14, 0.95, 0, -0.12, 0, 0, 0.12, -0.42, 0.1, 0, 0, 0, -0.14, -0.42, 0.1, 0, -0.95, 0, -0.12, 0, 0, -0.14], 3));
    const m = new THREE.MeshBasicMaterial({ color: '#33383a', side: THREE.DoubleSide, fog: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = shared.time;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float id = float(gl_InstanceID);
          float flap = sin(uTime * (7.5 + mod(id, 3.0)) + id * 1.7) * smoothstep(-0.3, 0.5, sin(uTime * 0.6 + id));
          transformed.y += abs(position.x) * (flap * 0.75 + 0.15);`);
    };
    const mesh = new THREE.InstancedMesh(g, m, 27);
    mesh.frustumCulled = false;
    for (let f = 0; f < 3; f++) this.flocks.push({ x: this.from + 60 + f * 190, y: base + 12 + f * 3.5, z: -46 - f * 17, speed: 3.4 + f * 0.7 });
    return mesh;
  }

  /** 0 to 1: heavy weather. */
  set veil(v: number) {
    this.dome.material.uniforms.veil!.value = Math.max(v, this.biome === 'storm' ? 1 : 0);
  }

  update(mood: Mood, time: number, eye: THREE.Vector3): void {
    const u = this.dome.material.uniforms;
    u.top!.value.copy(mood.skyTop);
    u.mid!.value.copy(mood.skyMid);
    u.low!.value.copy(mood.skyLow);
    u.sunColour!.value.copy(mood.sunColour);
    // The drawn sun sits in view behind the hills, lower as the day goes on.
    u.disc!.value.set(-0.24, 0.115 - mood.hour * 0.042, -1);
    u.glow!.value = 0.6 + mood.hour * 0.5;
    this.dome.position.copy(eye);
    for (const { mesh, depth } of this.hills) {
      mesh.material.uniforms.tint!.value.copy(mood.hillTint).lerp(mood.haze, depth * 0.85);
      mesh.material.uniforms.haze!.value.copy(mood.haze);
      mesh.material.uniforms.rim!.value.copy(mood.sunColour);
    }
    for (const m of this.cloudMaterial) {
      m.uniforms.light!.value.copy(mood.cloud);
      m.uniforms.shade!.value.copy(mood.cloudShade);
    }
    const left = this.from - 400;
    for (const c of this.clouds) {
      c.mesh.userData.home ??= c.mesh.position.x - left;
      c.mesh.position.x = left + (((c.mesh.userData.home as number) + time * c.speed) % c.span);
    }
    const m = new THREE.Matrix4();
    const wrap = this.to - this.from + 160;
    this.flocks.forEach((f, k) => {
      const x = this.from - 80 + ((f.x - this.from + time * f.speed) % wrap);
      for (let i = 0; i < 9; i++) {
        const row = Math.ceil(i / 2);
        const side = i % 2 ? 1 : -1;
        m.makeRotationY(-Math.PI / 2 + 0.25).setPosition(x - row * 1.7 + hash(i + k) * 0.6, f.y + Math.sin(time * 0.5 + i) * 0.35 + row * 0.12, f.z + side * row * 1.5);
        this.birds.setMatrixAt(k * 9 + i, m);
      }
    });
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
