import * as THREE from 'three';
import type { Route } from '../sim/Route';
import { PALETTE } from './palette';
import { canvasTexture } from './textures';
import { YardView } from './YardView';

const ROAD_NEAR = 1.9;
const ROAD_FAR = -2.3;
const EDGE = 3.6;

/** Deterministic noise, so the scenery is the same on every visit. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

/** Everything that doesn't move: ground, road, signs, trees and distant hills. */
export class WorldView {
  readonly group = new THREE.Group();
  readonly yard: YardView | null;
  private readonly far: number[];

  constructor(
    private readonly route: Route,
    private readonly anisotropy: number,
  ) {
    this.far = this.smoothed(60);
    this.group.add(this.buildGround(), this.buildRoad());
    this.buildSigns();
    this.buildTrees();
    this.buildHills();
    this.yard = route.delivery ? new YardView(route, route.delivery) : null;
    if (this.yard) this.group.add(this.yard.group);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
        m.map?.dispose();
        m.dispose();
      }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
  }

  static sky(): THREE.Texture {
    return canvasTexture(4, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, PALETTE.skyTop);
      g.addColorStop(0.45, PALETTE.skyMid);
      g.addColorStop(0.75, PALETTE.skyLow);
      g.addColorStop(1, PALETTE.haze);
      c.fillStyle = g;
      c.fillRect(0, 0, 4, 512);
    });
  }

  /** Heights averaged over a window, for land that sits away from the road. */
  private smoothed(window: number): number[] {
    const h = this.route.heights;
    const n = Math.round(window / this.route.spacing);
    const sums = [0];
    for (const v of h) sums.push((sums[sums.length - 1] ?? 0) + v);
    return h.map((_, i) => {
      const a = Math.max(0, i - n);
      const b = Math.min(h.length, i + n + 1);
      return ((sums[b] ?? 0) - (sums[a] ?? 0)) / (b - a);
    });
  }

  private landHeight(i: number, blend: number): number {
    const near = this.route.heights[i] ?? 0;
    return near + ((this.far[i] ?? near) - near) * blend;
  }

  private buildGround(): THREE.Mesh {
    const { route } = this;
    // Front to back: a cut face like a slice of cake, then turf rolling away.
    const rows: { z: number; dy: number; blend: number; colour: string }[] = [
      { z: EDGE, dy: -40, blend: 0, colour: PALETTE.soilDeep },
      { z: EDGE, dy: -3.2, blend: 0, colour: PALETTE.soilDeep },
      { z: EDGE, dy: -0.4, blend: 0, colour: PALETTE.soilTop },
      { z: EDGE, dy: -0.38, blend: 0, colour: PALETTE.grassEdge },
      { z: EDGE + 0.06, dy: -0.06, blend: 0, colour: PALETTE.grassEdge },
      { z: EDGE - 0.1, dy: 0, blend: 0, colour: PALETTE.grass },
      { z: ROAD_FAR - 1.5, dy: 0, blend: 0, colour: PALETTE.grass },
      { z: -10, dy: 0.5, blend: 0.35, colour: PALETTE.grass },
      { z: -26, dy: 1.2, blend: 0.8, colour: PALETTE.grassFar },
      { z: -60, dy: 0.5, blend: 1, colour: PALETTE.grassFar },
    ];
    const cols = route.heights.length;
    const position = new Float32Array(cols * rows.length * 3);
    const colour = new Float32Array(cols * rows.length * 3);
    const index: number[] = [];
    const c = new THREE.Color();
    rows.forEach((row, r) => {
      c.set(row.colour);
      for (let i = 0; i < cols; i++) {
        const k = (r * cols + i) * 3;
        const x = route.startX + i * route.spacing;
        const roll = row.blend > 0 ? (Math.sin(x * 0.07 + r * 2) + Math.sin(x * 0.031 + r)) * row.blend : 0;
        position.set([x, this.landHeight(i, row.blend) + row.dy + roll, row.z], k);
        colour.set([c.r, c.g, c.b], k);
        if (r > 0 && i > 0) {
          const a = (r - 1) * cols + i - 1;
          const b = r * cols + i - 1;
          index.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }),
    );
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildRoad(): THREE.Mesh {
    const { route } = this;
    const cols = route.heights.length;
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    let along = 0;
    for (let i = 0; i < cols; i++) {
      const y = route.heights[i] ?? 0;
      if (i > 0) along += Math.hypot(route.spacing, y - (route.heights[i - 1] ?? y));
      const x = route.startX + i * route.spacing;
      position.push(x, y + 0.012, ROAD_NEAR, x, y + 0.012, ROAD_FAR);
      uv.push(along / 8, 0, along / 8, 1);
      // Leave ledges bare instead of smearing tarmac down them.
      if (i > 0 && Math.abs(y - (route.heights[i - 1] ?? y)) < 1) {
        const a = (i - 1) * 2;
        index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const map = canvasTexture(1024, 512, (g) => {
      g.fillStyle = PALETTE.road;
      g.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 9000; i++) {
        const v = hash(i + 0.5) > 0.5 ? 255 : 0;
        g.fillStyle = `rgba(${v},${v},${v},0.06)`;
        g.fillRect(hash(i) * 1024, hash(i + 7777) * 512, 3, 3);
      }
      // One-metre ticks give the eye something to judge speed by.
      g.fillStyle = 'rgba(0,0,0,0.10)';
      for (let i = 0; i < 8; i++) g.fillRect(i * 128, 0, 3, 512);
      g.fillStyle = PALETTE.cream;
      g.fillRect(0, 236, 420, 26);
      g.globalAlpha = 0.75;
      g.fillRect(0, 14, 1024, 12);
      g.fillRect(0, 486, 1024, 12);
    });
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = this.anisotropy;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
    mesh.receiveShadow = true;
    return mesh;
  }

  private sign(text: string, x: number, w: number, h: number, lift: number, accent: boolean): void {
    const texture = canvasTexture(Math.round(w * 160), Math.round(h * 160), (g) => {
      const { width, height } = g.canvas;
      g.fillStyle = accent ? PALETTE.paint : PALETTE.cream;
      g.fillRect(0, 0, width, height);
      g.strokeStyle = accent ? PALETTE.cream : PALETTE.ink;
      g.lineWidth = 6;
      g.strokeRect(12, 12, width - 24, height - 24);
      g.fillStyle = accent ? PALETTE.cream : PALETTE.ink;
      g.font = `700 ${Math.round(height * 0.46)}px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(accent ? text.toUpperCase() : text, width / 2, height / 2 + 4, width - 44);
    });
    texture.anisotropy = this.anisotropy;
    const y = this.route.heightAt(x);
    const z = ROAD_FAR - 1.1;
    const side = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.8 });
    const face = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), [side, side, side, side, face, side]);
    board.position.set(x, y + lift + h / 2, z);
    board.castShadow = true;
    this.group.add(board);
    const post = new THREE.MeshStandardMaterial({ color: PALETTE.metal, roughness: 0.7 });
    for (const px of w > 1.5 ? [-w * 0.35, w * 0.35] : [0]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, lift + 0.5, 8), post);
      leg.position.set(x + px, y + (lift - 0.5) / 2, z - 0.06);
      leg.castShadow = true;
      this.group.add(leg);
    }
  }

  private buildSigns(): void {
    const { route } = this;
    for (let m = 50; m < route.finishX - 14; m += 50) this.sign(`${m} m`, m, 1.3, 0.6, 0.9, false);
    for (const f of route.features) this.sign(f.name, f.x + 3, 3.6, 0.95, 1.7, true);

    if (!route.delivery) this.buildFinish();
    this.buildBarriers();
  }

  private buildFinish(): void {
    const { route } = this;
    // Finish gate, with one leg on each side of the road.
    const y = route.heightAt(route.finishX);
    const postMaterial = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.7 });
    for (const z of [ROAD_NEAR + 0.6, ROAD_FAR - 0.6]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 5.4, 16), postMaterial);
      post.position.set(route.finishX, y + 2.7, z);
      post.castShadow = true;
      this.group.add(post);
    }
    const chequer = canvasTexture(256, 64, (g) => {
      for (let i = 0; i < 16; i++) {
        for (let j = 0; j < 4; j++) {
          g.fillStyle = (i + j) % 2 ? PALETTE.cream : PALETTE.ink;
          g.fillRect(i * 16, j * 16, 16, 16);
        }
      }
    });
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.8, ROAD_NEAR - ROAD_FAR + 1.6),
      new THREE.MeshStandardMaterial({ map: chequer, roughness: 0.8 }),
    );
    beam.position.set(route.finishX, y + 5.1, (ROAD_NEAR + ROAD_FAR) / 2);
    beam.castShadow = true;
    this.group.add(beam);
    this.sign('Finish', route.finishX - 4, 3.6, 0.95, 1.7, true);

  }

  private buildBarriers(): void {
    const { route } = this;
    // Striped barriers where the invisible walls stand.
    for (const x of [route.startX + 7.7, route.endX - 7.7]) {
      const stripes = canvasTexture(256, 64, (g) => {
        g.fillStyle = PALETTE.cream;
        g.fillRect(0, 0, 256, 64);
        g.fillStyle = PALETTE.paint;
        for (let i = -1; i < 5; i++) {
          g.beginPath();
          g.moveTo(i * 64, 64);
          g.lineTo(i * 64 + 32, 64);
          g.lineTo(i * 64 + 80, 0);
          g.lineTo(i * 64 + 48, 0);
          g.fill();
        }
      });
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 1.5, 4.4),
        new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.8 }),
      );
      wall.position.set(x, route.heightAt(x) + 0.7, (ROAD_NEAR + ROAD_FAR) / 2);
      wall.castShadow = true;
      this.group.add(wall);
    }
  }

  private buildTrees(): void {
    const { route } = this;
    const spots: { x: number; y: number; z: number; s: number }[] = [];
    for (let n = 0; n < 330; n++) {
      const x = route.startX + hash(n) * (route.endX - route.startX);
      const depth = hash(n + 500);
      const z = -8 - depth * 46;
      // Keep the buildings clear.
      const { delivery } = route;
      const near = (a: number, b: number): boolean => x > a - 3 && x < b + 3 && z > -14;
      if (delivery && (near(delivery.yard.from, delivery.yard.to) || near(delivery.bay.from, delivery.bay.to))) continue;
      const i = Math.min(Math.round((x - route.startX) / route.spacing), route.heights.length - 1);
      // Sink the base a little, so slopes never leave a trunk floating.
      const y = this.landHeight(i, z < -26 ? 0.95 : 0.35 + ((-10 - z) / 16) * 0.45) + (z < -26 ? 0.2 : 0);
      spots.push({ x, y, z, s: 0.75 + hash(n + 900) * 0.8 });
    }
    const crown = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(1, 1.5, 6, 14),
      new THREE.MeshStandardMaterial({ roughness: 1 }),
      spots.length,
    );
    const trunk = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.13, 0.18, 3, 8),
      new THREE.MeshStandardMaterial({ color: '#7a6250', roughness: 1 }),
      spots.length,
    );
    const m = new THREE.Matrix4();
    const colour = new THREE.Color();
    spots.forEach((t, i) => {
      m.makeScale(t.s, t.s, t.s).setPosition(t.x, t.y + 0.7 * t.s, t.z);
      trunk.setMatrixAt(i, m);
      m.makeScale(t.s, t.s, t.s).setPosition(t.x, t.y + 3.4 * t.s, t.z);
      crown.setMatrixAt(i, m);
      crown.setColorAt(i, colour.set('#7f9273').offsetHSL(0, 0, (hash(i + 33) - 0.5) * 0.09));
    });
    crown.castShadow = true;
    trunk.castShadow = true;
    crown.computeBoundingSphere();
    trunk.computeBoundingSphere();
    this.group.add(trunk, crown);
  }

  private buildHills(): void {
    const { route } = this;
    PALETTE.hills.forEach((colour, layer) => {
      const z = -95 - layer * 75;
      const base = 5 + layer * 9;
      const shape = new THREE.Shape();
      const from = route.startX - 260 - layer * 80;
      const to = route.endX + 260 + layer * 80;
      shape.moveTo(from, -90);
      for (let x = from; x <= to; x += 6) {
        const s = 0.6 + layer * 0.35;
        shape.lineTo(
          x,
          base +
            Math.sin((x * 0.021) / s + layer * 4) * 7 * s +
            Math.sin((x * 0.047) / s + layer * 9) * 3.2 * s +
            Math.sin((x * 0.009) / s + layer) * 6 * s,
        );
      }
      shape.lineTo(to, -90);
      // Fog off: haze is baked into the colours so every layer stays distinct.
      const hill = new THREE.Mesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshBasicMaterial({ color: colour, fog: false }),
      );
      hill.position.z = z;
      this.group.add(hill);
    });
  }
}
