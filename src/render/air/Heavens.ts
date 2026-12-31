import * as THREE from 'three';
import { BOLT_EVERY, type AirInfo } from '../../sim/Air';
import type { Skies } from '../../sim/Skies';
import type { Route } from '../../sim/Route';
import { Baker, hash, rbox, slabOf, tube } from '../Baker';
import type { Mood } from '../mood';
import { PALETTE } from '../palette';
import { lamp, paint, plain, shared } from '../shading';
import { Weather } from '../sea/Weather';
import { canvasTexture, lettering } from '../textures';
import { type Land, ROAD_FAR, ROAD_NEAR } from '../world/Land';
import { TrafficView } from './Traffic';

const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

interface Puff {
  readonly at: readonly [number, number, number];
  readonly size: number;
  readonly alpha: number;
  /** 0 fair, 1 storm. Below 0 is ice. */
  readonly kind: number;
  /** 0 at the bottom of its cloud, 1 at the top. */
  readonly rise: number;
}

/** Everything a route's sky is made of: clouds you fly through, wind you can see, both airfields. */
export class Heavens {
  readonly group = new THREE.Group();
  readonly weather = new Weather(2.4);
  private readonly traffic = new TrafficView();
  private readonly clouds: THREE.ShaderMaterial;
  private readonly streaks: THREE.ShaderMaterial;
  private readonly socks: THREE.Group[] = [];
  private readonly net = new THREE.Group();
  private amount = 1;
  /** 0 to 1: how dark the storm makes it. */
  gloom = 0;
  flash = 0;

  constructor(private readonly land: Land, private readonly route: Route, air: AirInfo) {
    const map = canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.72, 'rgba(255,255,255,1)');
      g.addColorStop(0.88, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    });
    this.clouds = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { map: { value: map }, light: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, uTime: shared.time, uFlash: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 place; attribute vec3 look; uniform float uTime; varying vec2 vUv; varying vec3 vLook; varying float vFar;
        void main() {
          vUv = uv; vLook = look; vFar = smoothstep(-20.0, -140.0, place.z);
          vec3 p = place.xyz + position * place.w;
          p.x += sin(uTime * 0.16 + place.x) * 0.5; p.y += sin(uTime * 0.23 + place.x * 0.7) * 0.25;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec3 light, shade, haze; uniform float uFlash; varying vec2 vUv; varying vec3 vLook; varying float vFar;
        void main() {
          float a = texture2D(map, vUv).a;
          float ice = max(-vLook.y, 0.0);
          a *= mix(1.0, smoothstep(0.55, 0.1, length(vUv - 0.5)), ice);
          float lit = clamp(vLook.z * 0.75 + ((vUv.y - 0.5) * 0.7 - (vUv.x - 0.5) * 0.3) * (1.0 - ice * 0.7) + 0.1, 0.0, 1.0);
          vec3 c = mix(shade, light, smoothstep(0.05, 0.85, lit));
          float storm = max(vLook.y, 0.0);
          c = mix(c, mix(vec3(0.075, 0.1, 0.13), vec3(0.3, 0.35, 0.39), lit), storm * 0.93);
          c = mix(c, c * vec3(0.55, 0.82, 1.05) + vec3(0.03, 0.1, 0.17), ice);
          c = mix(c, haze, vFar * 0.55);
          c += vec3(0.7, 0.78, 1.0) * uFlash * (0.35 + storm);
          gl_FragColor = vec4(c, a * vLook.x);
          ${TONE}
        }`,
    });
    this.streaks = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: shared.time },
      vertexShader: /* glsl */ `
        attribute vec3 from; attribute vec3 run; attribute float seed; uniform float uTime; varying float vA; varying vec2 vUv;
        void main() {
          float t = fract(uTime * run.z + seed);
          vec2 d = normalize(run.xy);
          vec2 n = vec2(-d.y, d.x);
          float wobble = sin(t * 9.0 + seed * 40.0) * 0.35;
          vec2 p = from.xy + run.xy * t + d * position.x * 4.6 + n * (position.y * 0.13 + wobble + sin(position.x * 3.0 + seed * 9.0) * 0.12);
          vA = sin(t * 3.14159); vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, from.z, 1.0);
        }`,
      fragmentShader: `varying float vA; varying vec2 vUv; void main() { gl_FragColor = vec4(1.0, 0.99, 0.95, vA * 0.5 * smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.8, vUv.x)); ${TONE} }`,
    });
    this.fill(air);
    this.wind(air);
    const b = new Baker(60);
    this.airfields(b, air);
    this.group.add(b.build(), this.traffic.group, this.weather.group, this.net);
  }

  private cloud(out: Puff[], x: number, y: number, z: number, w: number, h: number, alpha: number, kind: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const s = x * 3.1 + i * 7.7 + z;
      const u = hash(s) * 2 - 1;
      const arch = Math.sqrt(1 - u * u * 0.9);
      // Flat bottoms, heaped tops
      const v = hash(s + 0.4) ** 1.2 * arch;
      const size = h * (0.55 + hash(s + 0.8) * 0.55) * (0.6 + arch * 0.4);
      out.push({ at: [x + (u * w) / 2, y - h / 2 + size * 0.32 + v * (h - size * 0.45), z + hash(s + 0.2) * 3], size, alpha, kind, rise: v });
    }
  }

  private fill(air: AirInfo): void {
    const back: Puff[] = [];
    const front: Puff[] = [];
    for (const g of air.gusts) {
      for (let x = g.from + 6, i = 0; x < g.to; x += g.storm ? 15 : 34, i++) {
        const top = g.storm ? air.ceiling * (0.36 + hash(x) * 0.5) : air.ceiling * (0.35 + hash(x) * 0.5);
        this.cloud(back, x, this.route.heightAt(x) + top, -9 - hash(i) * 14, g.storm ? 30 : 17, g.storm ? 15 : 7, 0.9, g.storm ? 0.85 + hash(i) * 0.15 : 0.12, g.storm ? 15 : 9);
        if (g.storm) {
          this.cloud(back, x + 8, this.route.heightAt(x) + air.ceiling * 0.92, -5, 34, 13, 0.92, 1, 12);
          this.cloud(back, x + 3, this.route.heightAt(x) + air.ceiling * (0.6 + hash(i) * 0.12), -30, 46, 20, 0.95, 0.75, 12);
        }
      }
    }
    // Icing cloud: thick behind, thin in front, so you can always see yourself freezing.
    for (const c of air.cold) {
      const tall = c.top - c.bottom;
      const rows = Math.max(Math.round(tall / 7), 1);
      for (let x = c.from + 5, i = 0; x < c.to; x += 11, i++) {
        for (let r = 0; r < rows; r++) {
          const y = c.bottom + ((r + 0.5) / rows) * tall;
          this.cloud(back, x + hash(i + r) * 6, y, -7 - r * 1.5, 22, tall / rows + 8, 0.62, -0.85, 6);
          if ((i + r) % 2 === 0) this.cloud(front, x + hash(i + r + 0.5) * 6, y, 3, 14, tall / rows, 0.15, -0.6, 4);
        }
      }
    }
    for (const [list, order] of [[back, -2], [front, 5]] as const) {
      if (!list.length) continue;
      list.sort((a, b) => a.at[2] - b.at[2]);
      const quad = new THREE.PlaneGeometry(1, 1);
      const g = new THREE.InstancedBufferGeometry();
      g.index = quad.index;
      g.setAttribute('position', quad.attributes.position!);
      g.setAttribute('uv', quad.attributes.uv!);
      g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [...p.at, p.size])), 4));
      g.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [p.alpha, p.kind, p.rise])), 3));
      g.instanceCount = list.length;
      const m = new THREE.Mesh(g, this.clouds);
      m.frustumCulled = false;
      m.renderOrder = order;
      this.group.add(m);
    }
  }

  /** Streaks where the air goes up, down or along. */
  private wind(air: AirInfo): void {
    const from: number[] = [];
    const run: number[] = [];
    const seed: number[] = [];
    const add = (x: number, y: number, dx: number, dy: number, speed: number, k: number): void => {
      from.push(x, y, -2.5 + hash(k + 0.7) * 5);
      run.push(dx, dy, speed / Math.hypot(dx, dy));
      seed.push(hash(k + 0.33));
    };
    for (const d of air.drafts) {
      const n = Math.round(d.half * 1.1);
      for (let i = 0; i < n; i++) {
        const x = d.x + (hash(d.x + i) * 2 - 1) * d.half * 0.8;
        const low = this.route.heightAt(x) + 4;
        const tall = air.ceiling - 14 - Math.max(low - this.route.yardY, 0) * 0.5;
        add(x, d.speed > 0 ? low : low + tall, 0, tall * Math.sign(d.speed), Math.abs(d.speed) * 2.4, d.x + i * 3);
      }
    }
    for (const j of air.jets) {
      const n = Math.round((j.to - j.from) / 5);
      for (let i = 0; i < n; i++) {
        const x = j.from + hash(i + j.from) * (j.to - j.from);
        const y = j.above + 2 + hash(i + 0.5 + j.from) * Math.max(air.ceiling - j.above, 14);
        add(x - Math.sign(j.speed) * 35, y, 70 * Math.sign(j.speed), 0, Math.abs(j.speed) * 1.9, j.from + i * 5);
      }
    }
    if (!seed.length) return;
    const quad = new THREE.PlaneGeometry(1, 1, 8, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position!);
    g.setAttribute('uv', quad.attributes.uv!);
    g.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
    g.setAttribute('run', new THREE.InstancedBufferAttribute(new Float32Array(run), 3));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
    g.instanceCount = seed.length;
    const m = new THREE.Mesh(g, this.streaks);
    m.frustumCulled = false;
    m.renderOrder = 3;
    this.group.add(m);
  }

  private flat(geometry: THREE.BufferGeometry, x: number, z: number): THREE.BufferGeometry {
    geometry.rotateX(-Math.PI / 2);
    const p = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + x, this.route.heightAt(p.getX(i) + x) + 0.03, p.getZ(i) + z);
    return geometry;
  }

  private airfields(b: Baker, air: AirInfo): void {
    const white = new THREE.MeshStandardMaterial({ color: '#f3ead6', roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const edge = lamp('#fff2cc', '#ffd890', 7, 0.9);
    const red = lamp('#e0452c', '#ff4a30', 7, 1.3);
    const green = lamp('#4aa870', '#58ff9a', 6, 1);
    const dark = plain('#34332f', 0.75);
    const mid = (ROAD_NEAR + ROAD_FAR) / 2;
    for (const s of [air.runway, air.strip]) {
      for (let x = s.from + 6; x < s.to - 3; x += 14) for (const z of [ROAD_NEAR + 0.75, ROAD_FAR - 0.75]) {
        const y = this.land.at(x, z);
        b.add(tube(0.05, 0.34, 'y', 8), dark, [x, y + 0.12, z]);
        b.add(new THREE.SphereGeometry(0.13, 12, 8), x < s.from + 20 ? green : x > s.to - 28 ? red : edge, [x, y + 0.36, z]);
      }
      // Threshold: piano keys and the runway's number
      const at = s === air.runway ? s.from + 10 : s.from + 4;
      for (let k = 0; k < 6; k++) b.add(this.flat(new THREE.PlaneGeometry(7, 0.36), at + 4, ROAD_FAR + 0.42 + k * 0.67), white);
      for (const z of [-0.95, 0.95]) b.add(this.flat(new THREE.PlaneGeometry(12, 0.55), s.from + 58, mid + z * 1.1), white);
    }
    // Where to touch down: boards that count the runway off
    for (const m of [300, 200, 100]) {
      const x = air.strip.from - m;
      if (this.route.heightAt(x) > this.route.heightAt(air.strip.from) + 14) continue;
      this.board(b, `RUNWAY ${m}`, x, 3.8, 0.9, PALETTE.teal);
    }
    for (const f of air.fields) {
      const x = (f.from + f.to) / 2;
      this.board(b, 'SPARE RUNWAY', x, 4.2, 0.9, PALETTE.mustard, PALETTE.ink);
      for (const e of [f.from + 5, f.to - 5]) for (const z of [ROAD_NEAR, ROAD_FAR]) {
        b.add(new THREE.ConeGeometry(0.42, 0.85, 20), paint(PALETTE.mustard, { wear: 0.3 }), [e, this.route.heightAt(e) + 0.4, z]);
        b.add(tube(0.2, 0.16, 'y', 18, 0.14), plain(PALETTE.cream, 0.8), [e, this.route.heightAt(e) + 0.52, z]);
      }
      this.sock(b, f.from + 12);
    }
    this.sock(b, air.runway.from + 34);
    this.sock(b, air.strip.from + 26);
    this.tower(b, air.strip.to - (this.route.delivery ? this.route.delivery.bay.to - this.route.delivery.bay.from : 40) - 14);
    this.catcher(b, air.strip.to + 1.5);
    this.beacons(b, red);
  }

  private board(b: Baker, text: string, x: number, w: number, h: number, back: string, ink: string = PALETTE.cream): void {
    const z = ROAD_FAR - 2.2;
    const y = this.land.at(x, z);
    b.add(rbox(w + 0.14, h + 0.14, 0.1, 0.03), plain(PALETTE.cream, 0.8), [x, y + 1.6, z]);
    for (const s of [-w * 0.36, w * 0.36]) b.add(rbox(0.12, 1.6, 0.1, 0.02), plain('#8d7355', 0.95), [x + s, y + 0.6, z - 0.08]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: lettering(text, w, h, back, ink, { wear: 0.35, border: true }), roughness: 0.6 }));
    m.position.set(x, y + 1.6, z + 0.056);
    this.group.add(m);
  }

  private sock(b: Baker, x: number): void {
    const z = -7.4;
    const y = this.land.at(x, z);
    b.add(tube(0.09, 7, 'y', 12, 0.06), plain(PALETTE.cream, 0.7), [x, y + 3.5, z]);
    const g = new THREE.Group();
    const c = new Baker();
    for (let i = 0; i < 5; i++) c.add(new THREE.CylinderGeometry(0.42 - i * 0.055, 0.475 - i * 0.055, 0.62, 20, 1, true).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: i % 2 ? PALETTE.cream : '#d8582c', side: THREE.DoubleSide, roughness: 0.9 }), [0.4 + i * 0.61, 0, 0]);
    c.add(new THREE.TorusGeometry(0.475, 0.03, 8, 24), plain('#34332f'), [0.1, 0, 0], [0, Math.PI / 2, 0]);
    g.add(c.build());
    g.position.set(x, y + 6.8, z);
    g.userData.x = x;
    this.socks.push(g);
    this.group.add(g);
  }

  private tower(b: Baker, x: number): void {
    const z = -20;
    const y = this.land.at(x, z);
    const wall = paint('#e2cfa6', { wear: 0, dirt: 0.4, dirtTop: y + 1.4, roughness: 0.85, scale: 0.6 });
    const cream = plain(PALETTE.cream, 0.75);
    b.add(rbox(7.6, 3.4, 5, 0.06), wall, [x - 3.2, y + 1.5, z]);
    b.add(rbox(8, 0.3, 5.4, 0.06), paint(PALETTE.teal, { wear: 0.3, dirt: 0 }), [x - 3.2, y + 3.3, z]);
    b.add(rbox(3.6, 9, 3.6, 0.08), wall, [x + 1.6, y + 4.3, z]);
    b.add(rbox(5, 0.3, 5, 0.06), cream, [x + 1.6, y + 8.9, z]);
    b.add(rbox(3.9, 1.9, 3.9, 0.05), lamp('#5a7c84', '#ffce8c', 2.4, 0.05), [x + 1.6, y + 10, z]);
    for (const dx of [-1.95, -0.65, 0.65, 1.95]) for (const dz of [-1.95, 1.95]) b.add(rbox(0.12, 1.95, 0.12, 0.02), cream, [x + 1.6 + dx, y + 10, z + dz]);
    b.add(rbox(4.7, 0.32, 4.7, 0.08), paint(PALETTE.paint, { wear: 0.3, dirt: 0 }), [x + 1.6, y + 11.1, z]);
    b.add(tube(0.05, 3.2, 'y', 8), plain('#34332f'), [x + 1.6, y + 12.7, z]);
    b.add(new THREE.SphereGeometry(0.2, 14, 10), lamp('#e0452c', '#ff4a30', 7, 1.4), [x + 1.6, y + 14.3, z]);
    for (let i = 0; i < 7; i++) b.add(rbox(4.82, 0.06, 0.06, 0.01), cream, [x + 1.6, y + 9.25 + (i % 2) * 0.35, z + 2.5]);
    for (const wy of [2.4, 5, 7]) b.add(rbox(0.9, 1, 0.1, 0.02), lamp('#3b5258', '#ffb765', 2.6), [x + 1.6, y + wy, z + 1.82]);
    for (let i = 0; i < 4; i++) b.add(rbox(1, 1, 0.1, 0.02), lamp('#3b5258', '#ffb765', 2.6), [x - 6 + i * 1.6, y + 1.9, z + 2.52]);
  }

  /** The net past the end of the runway. Nobody has ever needed it, says the sign writer, twice. */
  private catcher(b: Baker, x: number): void {
    const y = this.route.heightAt(x);
    const post = paint(PALETTE.mustard, { wear: 0.4, dirt: 0.4, dirtTop: y + 0.7 });
    for (const z of [ROAD_NEAR + 1.1, ROAD_FAR - 1.4]) {
      b.add(tube(0.13, 4.6, 'y', 14), post, [x, y + 2.2, z]);
      b.add(tube(0.07, 3.4, 'y', 10), post, [x + 1.3, y + 1.5, z], [0, 0, 0.85]);
    }
    const lines: number[] = [];
    const [far, near] = [ROAD_FAR - 1.4, ROAD_NEAR + 1.1];
    for (let i = 0; i <= 10; i++) {
      const v = 0.3 + (i / 10) * 3.9;
      for (let k = 0; k < 10; k++) for (const t of [k / 10, (k + 1) / 10]) lines.push(x - Math.sin(t * Math.PI) * 0.5, y + v - Math.sin(t * Math.PI) * 0.25, far + (near - far) * t);
      const z = far + ((near - far) * i) / 10;
      const bow = Math.sin((i / 10) * Math.PI);
      lines.push(x - bow * 0.5, y + 0.1, z, x - bow * 0.5, y + 4.2 - bow * 0.25, z);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.net.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#d8582c' })));
  }

  /** A red light on anything worth not flying into. */
  private beacons(b: Baker, red: THREE.Material): void {
    const { startX, endX } = this.route;
    for (let x = startX + 30; x < endX - 30; x += 4) {
      const y = this.route.heightAt(x);
      const near = [-60, -40, -20, -8, 8, 20, 40, 60].map((d) => this.route.heightAt(x + d));
      if (y < Math.max(...near) || y - Math.min(...near) < 7) continue;
      const z = ROAD_FAR - 0.4;
      b.add(tube(0.08, 3.4, 'y', 10, 0.05), plain(PALETTE.cream, 0.7), [x, y + 1.6, z]);
      const s = new THREE.Shape();
      s.absarc(0, 0, 0.26, 0, 7);
      b.add(slabOf(s, 0.4, 0.05), red, [x, y + 3.4, z]);
      x += 40;
    }
  }

  setAmount(n: number): void {
    this.amount = n;
  }

  reset(): void {
    this.traffic.reset();
    this.gloom = this.flash = 0;
  }

  update(skies: Skies, mood: Mood, time: number, dt: number, eye: THREE.Vector3, target: THREE.Vector3): void {
    const { air } = skies;
    const storm = air.stormAt(target.x);
    this.gloom += (storm - this.gloom) * (1 - Math.exp(-1.5 * dt));
    this.flash = this.weather.update(eye, target, this.gloom, air.sinceBolt, Math.floor(air.time / BOLT_EVERY), this.amount, this.route.heightAt(target.x));
    this.clouds.uniforms.light!.value.copy(mood.cloud);
    this.clouds.uniforms.shade!.value.copy(mood.cloudShade);
    this.clouds.uniforms.haze!.value.copy(mood.haze);
    this.clouds.uniforms.uFlash!.value = this.flash;
    this.traffic.update(skies, time, dt);
    for (const s of this.socks) {
      const x = s.userData.x as number;
      const wind = air.windAt(x, s.position.y + 14);
      const blow = Math.min(Math.abs(wind.x) / 9 + air.roughAt(x) / 10 + 0.35, 1);
      s.rotation.z = -(1 - blow) * 1.1 + Math.sin(time * 5 + x) * 0.05 * (1 + blow);
      s.rotation.y = (wind.x < 0 ? Math.PI : 0) + Math.sin(time * 0.8 + x) * 0.3 - 0.3;
    }
  }
}
