import * as THREE from 'three';
import type { Route } from '../sim/Route';
import { CROSSING_TIME, SLAB_DEPTH, type Crossing, type Hazards } from '../sim/Hazards';
import { Baker, hash, rbox, slabOf, tube } from './Baker';
import { PALETTE } from './palette';
import { chrome, glass, lamp, paint, plain } from './shading';
import { canvasTexture, lettering } from './textures';
import { earth } from './world/ground';
import { EDGE, ROAD_FAR, ROAD_NEAR, type Land } from './world/Land';

/** Metres a second. The train is as long as the crossing stays shut. */
const TRAIN_SPEED = 17;
const CARS = 6;
const CAR = (CROSSING_TIME.train * TRAIN_SPEED) / CARS;

interface CrossingView {
  readonly at: number;
  readonly arms: THREE.Group[];
  readonly train: THREE.Group;
  readonly red: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  lift: number;
}

/** Tunnels, rocks, slabs and trains: the scenery that wants a word with you. */
export class HazardView {
  readonly group = new THREE.Group();
  private readonly baker = new Baker(45);
  private readonly rocks: { mesh: THREE.Mesh; z: number }[] = [];
  private readonly slabs: THREE.Object3D[] = [];
  private readonly crossings: CrossingView[] = [];
  private readonly wood = plain('#8d7355', 0.95);
  private readonly dark = plain('#2f3032', 0.8);
  private readonly white = paint('#efe6d2', { wear: 0.4, dirt: 0.3, dirtTop: -9 });
  private readonly red = paint(PALETTE.paint, { wear: 0.35, dirt: 0.3, dirtTop: -9 });

  constructor(private readonly land: Land) {
    const { route } = land;
    for (const z of route.zones) if (z.kind === 'tunnel') this.tunnel(z.from, z.to, z.clearance);
    this.buildRocks(route);
    this.buildSlabs(route);
    for (const x of route.crossings) this.crossing(x);
    this.warnings(route);
    this.group.add(this.baker.build());
  }

  /** Solid rock from the roof up, sliced open at the front like the ground is. */
  private tunnel(from: number, to: number, clearance: number): void {
    const { route } = this.land;
    const roof: [number, number][] = [];
    const n = Math.ceil((to - from) / 1);
    for (let i = 0; i <= n; i++) {
      const x = from + (i / n) * (to - from);
      roof.push([x, route.heightAt(x) + clearance]);
    }
    const crest = (x: number): number => {
      const t = (x - from) / (to - from);
      return route.heightAt(x) + clearance + 0.9 + Math.sin(Math.min(Math.max(t, 0), 1) * Math.PI) ** 0.55 * (3.6 + Math.sin(x * 0.42) * 0.35 + Math.sin(x * 1.1) * 0.14);
    };
    const rows = 7;
    const position: number[] = [];
    const depth: number[] = [];
    const index: number[] = [];
    for (let r = 0; r <= rows; r++) roof.forEach(([x, y], i) => {
      const h = crest(x);
      position.push(x, h + (y - h) * (r / rows), EDGE);
      depth.push(((h - y) * r) / rows);
      if (!r || !i) return;
      const a = (r - 1) * roof.length + i - 1;
      const b = a + roof.length;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    });
    const face = new THREE.BufferGeometry();
    face.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    face.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
    face.setIndex(index);
    face.computeVertexNormals();
    const add = (g: THREE.BufferGeometry, m: THREE.Material): void => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    add(face, earth(this.land.biome));
    // Top, back wall and ceiling
    const strip = (row: (i: number) => [number[], number[]], flip = false): THREE.BufferGeometry => {
      const p: number[] = [];
      const d: number[] = [];
      const ix: number[] = [];
      roof.forEach((_, i) => {
        const [a, b] = row(i);
        p.push(...a, ...b);
        d.push(3.4, 3.4);
        if (!i) return;
        const q = i * 2 - 2;
        if (flip) ix.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
        else ix.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('depth', new THREE.Float32BufferAttribute(d, 1));
      g.setIndex(ix);
      g.computeVertexNormals();
      return g;
    };
    const x = (i: number): number => roof[i]?.[0] ?? 0;
    const y = (i: number): number => roof[i]?.[1] ?? 0;
    const cap = { valley: '#6f8a35', desert: '#b57850', frost: '#dfe8f2' }[this.land.biome];
    add(strip((i) => [[x(i), crest(x(i)) + 0.02, EDGE + 0.06], [x(i), crest(x(i)) + 0.02, -7.5]]), plain(cap, 1));
    const rock = earth(this.land.biome);
    rock.side = THREE.DoubleSide;
    add(strip((i) => [[x(i), y(i), EDGE], [x(i), y(i), ROAD_FAR - 1.5]]), rock);
    add(strip((i) => [[x(i), y(i) + 0.1, ROAD_FAR - 1.3], [x(i), route.heightAt(x(i)) - 0.1, ROAD_FAR - 1.3]]), rock);
    // Dressed stone at both mouths, props and a row of lamps inside
    const stone = plain({ valley: '#b9ab92', desert: '#d8a878', frost: '#aab4c0' }[this.land.biome], 0.9);
    const bulb = lamp('#fff2d2', '#ffc878', 9, 1.6);
    for (const [ex, side] of [[from, -1], [to, 1]] as const) {
      const ry = route.heightAt(ex) + clearance;
      const top = crest(ex) + 0.5;
      this.baker.add(rbox(0.7, top - ry, 6.6, 0.06), stone, [ex + side * 0.12, (top + ry) / 2 + 0.02, -0.35]);
      this.baker.add(rbox(0.95, 0.22, 6.9, 0.05), stone, [ex + side * 0.12, top + 0.08, -0.35]);
      this.baker.add(rbox(0.6, clearance + 0.4, 0.7, 0.05), stone, [ex + side * 0.1, ry - clearance / 2, ROAD_FAR - 1.05]);
      // Hazard stripes along the lintel, for all the good they do.
      for (let k = 0; k < 14; k++) this.baker.add(rbox(0.06, 0.2, 0.44, 0.01), k % 2 ? this.dark : plain(PALETTE.mustard, 0.6), [ex + side * 0.49, ry + 0.14, -3 + k * 0.46]);
      const map = lettering(`${clearance.toFixed(2)} m`, 1.5, 0.52, PALETTE.cream, PALETTE.paint, { border: true, wear: 0.25, resolution: 300 });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.52), new THREE.MeshStandardMaterial({ map, roughness: 0.5 }));
      sign.position.set(ex + (side < 0 ? 0.95 : -0.95), ry + 0.52, EDGE + 0.05);
      this.group.add(sign);
    }
    for (let lx = from + 4; lx < to - 2; lx += 6) {
      const ly = route.heightAt(lx) + clearance;
      this.baker.add(tube(0.1, 0.09, 'y', 14), this.dark, [lx, ly - 0.05, -2.6]);
      this.baker.add(new THREE.SphereGeometry(0.1, 14, 10), bulb, [lx, ly - 0.14, -2.6]);
      for (const px of [lx - 2.2]) this.baker.add(rbox(0.2, clearance, 0.22, 0.02), this.wood, [px, ly - clearance / 2, ROAD_FAR - 1.1]);
    }
  }

  private buildRocks(route: Route): void {
    const tint = { valley: '#9a917f', desert: '#b5653a', frost: '#8d97a3' }[this.land.biome];
    const materials = [0, 1, 2].map((i) => {
      const c = new THREE.Color(tint).offsetHSL(0, 0, (i - 1) * 0.05);
      return plain(`#${c.getHexString()}`, 0.95);
    });
    route.rocks.forEach((r, k) => {
      const g = new THREE.IcosahedronGeometry(r.radius * 1.06, 1);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i);
        const s = 0.86 + 0.17 * hash(Math.round(v.x * 90) + Math.round(v.y * 170) * 3 + Math.round(v.z * 130) * 7 + k);
        p.setXYZ(i, v.x * s, v.y * s, v.z * s * 1.25);
      }
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, materials[k % 3]);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.rocks.push({ mesh, z: r.drop > 0 ? -4.3 : 0 });
    });
  }

  private buildSlabs(route: Route): void {
    const spans = route.spans.filter((s) => s.slab > 0);
    if (!spans.length) return;
    const stone = paint('#a8adb2', { wear: 0.15, dirt: 0.5, dirtTop: -0.1, roughness: 0.92, scale: 0.6 });
    const edge = plain('#8b9198', 0.95);
    const depth = ROAD_NEAR - ROAD_FAR + 1.2;
    const z = (ROAD_NEAR + ROAD_FAR) / 2;
    for (const span of spans) {
      const n = Math.round((span.to - span.from) / span.slab);
      const width = (span.to - span.from) / n;
      for (let i = 0; i < n; i++) {
        const b = new Baker();
        b.add(rbox(width - 0.04, SLAB_DEPTH, depth, 0.03), stone, [0, -SLAB_DEPTH / 2, z]);
        for (const s of [-1, 1]) b.add(rbox(width - 0.1, 0.24, 0.2, 0.04), edge, [0, 0.06, z + s * (depth / 2 - 0.05)]);
        // Paint, and cracks nobody has reported.
        if (i % 2) b.add(rbox(width * 0.6, 0.012, 0.09, 0.004), plain('#e6dcc4', 0.9), [0, 0.004, z]);
        for (let c = 0; c < 3; c++) b.add(rbox(0.5 + hash(i * 3 + c) * 0.7, 0.014, 0.03, 0.004), this.dark, [(hash(i + c * 7) - 0.5) * width * 0.6, 0.003, z + (hash(i * 5 + c) - 0.5) * 3], [0, hash(i + c) * 3, 0]);
        const slab = b.build();
        this.group.add(slab);
        this.slabs.push(slab);
        // Piers stand to one side, so the road can fall past them.
        if (i % 2 === 0) {
          const x = span.from + i * width;
          const top = route.heightAt(x) - SLAB_DEPTH;
          const foot = route.groundAt(x) - 1;
          if (i > 0) {
            this.baker.add(rbox(0.8, top - foot, 1.1, 0.06), edge, [x, (top + foot) / 2, ROAD_FAR - 1.1]);
            this.baker.add(rbox(1.2, 0.35, 1.6, 0.05), edge, [x, top - 0.18, ROAD_FAR - 1.1]);
          }
          if (i + 2 <= n) {
            const arch = new THREE.TorusGeometry(width - 0.25, 0.24, 8, 24, Math.PI);
            this.baker.add(arch, edge, [x + width, top - width + 0.1, ROAD_FAR - 1.1], [0, 0, 0], [1, 1, 2]);
          }
        }
      }
    }
  }

  private crossing(x: number): void {
    const { land, baker } = this;
    const y = land.route.heightAt(x);
    const steel = chrome('#9a9c9c', 0.3);
    const sleeper = plain('#5e4a38', 1);
    const ballast = plain({ valley: '#8b8272', desert: '#a8714c', frost: '#b9c4d0' }[land.biome], 1);
    for (const s of [-0.72, 0.72]) {
      baker.add(rbox(0.09, 0.14, 150, 0.02), steel, [x + s, y + 0.0, EDGE - 75]);
      baker.add(rbox(0.05, 0.06, ROAD_NEAR - ROAD_FAR, 0.01), this.dark, [x + s * 0.88, y + 0.02, (ROAD_NEAR + ROAD_FAR) / 2]);
    }
    baker.add(rbox(2.9, 0.12, 146, 0.02), ballast, [x, y - 0.07, ROAD_FAR - 73.5]);
    for (let z = ROAD_FAR - 0.7; z > -110; z -= 0.95) baker.add(rbox(2.3, 0.09, 0.3, 0.015), sleeper, [x, y + 0.0, z]);
    for (const z of [ROAD_NEAR + 0.5, ROAD_NEAR + 1.25]) baker.add(rbox(2.3, 0.09, 0.3, 0.015), sleeper, [x, y, z]);
    // Boards across the road between the rails
    for (let i = 0; i < 5; i++) baker.add(rbox(0.24, 0.05, ROAD_NEAR - ROAD_FAR, 0.01), this.wood, [x - 0.52 + i * 0.26, y + 0.012, (ROAD_NEAR + ROAD_FAR) / 2]);

    const red: CrossingView['red'] = [0, 1].map(() => new THREE.MeshStandardMaterial({ color: '#6e1a12', emissive: '#ff2a12', emissiveIntensity: 0, roughness: 0.3 })) as CrossingView['red'];
    const arms: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const px = x + s * 3.9;
      const pz = ROAD_FAR - 0.75;
      baker.add(tube(0.075, 3.5, 'y', 14), this.white, [px, y + 1.75, pz]);
      baker.add(rbox(0.5, 0.5, 0.5, 0.05), this.red, [px, y + 0.6, pz]);
      baker.add(rbox(1.0, 0.42, 0.1, 0.05), this.dark, [px, y + 2.35, pz + 0.1]);
      for (const [k, o] of [-0.28, 0.28].entries()) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), red[k]);
        l.position.set(px + o, y + 2.35, pz + 0.17);
        l.scale.z = 0.5;
        this.group.add(l);
        baker.add(new THREE.TorusGeometry(0.17, 0.025, 8, 24), this.dark, [px + o, y + 2.35, pz + 0.18]);
      }
      for (const a of [-1, 1]) {
        baker.add(rbox(1.35, 0.2, 0.05, 0.02), this.white, [px, y + 3.2, pz + 0.1], [0, 0, a * 0.62]);
        for (const e of [-1, 1]) baker.add(rbox(0.26, 0.205, 0.055, 0.02), this.red, [px + e * Math.cos(a * 0.62) * 0.55, y + 3.2 + e * Math.sin(a * 0.62) * 0.55, pz + 0.1], [0, 0, a * 0.62]);
      }
      const arm = new Baker();
      for (let k = 0; k < 9; k++) arm.add(rbox(0.09, 0.17, 0.49, 0.015), k % 2 ? this.white : this.red, [0, 0, 0.45 + k * 0.5]);
      arm.add(rbox(0.16, 0.3, 0.7, 0.04), this.dark, [0, 0, -0.45]);
      const pivot = arm.build();
      pivot.position.set(px + s * 0.18, y + 1.05, pz);
      this.group.add(pivot);
      arms.push(pivot);
    }
    const train = this.buildTrain();
    train.visible = false;
    this.group.add(train);
    this.crossings.push({ at: x, arms, train, red, lift: 1 });
  }

  /** Comes out of the hills and is sliced off by the edge of the world, like everything else here. */
  private buildTrain(): THREE.Group {
    const clip = [new THREE.Plane(new THREE.Vector3(0, 0, -1), EDGE)];
    const cut = <M extends THREE.Material>(m: M): M => {
      m.clippingPlanes = clip;
      m.side = THREE.DoubleSide;
      return m;
    };
    const engine = cut(plain('#2f5f5c', 0.45));
    const cream = cut(plain('#efe2c4', 0.5));
    const maroon = cut(plain('#7d2a22', 0.55));
    const roof = cut(plain('#3a3c3e', 0.8));
    const dark = cut(plain('#232425', 0.9));
    const pane = cut(glass());
    const front = cut(lamp('#fff4d6', '#ffe0a0', 9, 3));
    const b = new Baker();
    for (let c = 0; c < CARS; c++) {
      const z = -CAR * (c + 0.5);
      const long = CAR - 0.9;
      const lead = c === 0;
      b.add(rbox(2.7, 2.7, long, 0.16), lead ? engine : maroon, [0, 2.15, z]);
      b.add(rbox(2.76, lead ? 0.35 : 0.85, long - 0.1, 0.05), cream, [0, lead ? 1.7 : 2.6, z]);
      const arch = new THREE.Shape();
      arch.moveTo(-1.38, 0).quadraticCurveTo(-1.2, 0.62, 0, 0.66).quadraticCurveTo(1.2, 0.62, 1.38, 0).closePath();
      b.add(slabOf(arch, long, 0.05), roof, [0, 3.45, z]);
      b.add(rbox(2.3, 0.6, long - 1, 0.05), dark, [0, 0.55, z]);
      for (const s of [-1, 1]) for (const w of [-0.33, 0.33]) for (const d of [-0.6, 0.6]) b.add(tube(0.42, 0.14, 'x', 24), dark, [s * 0.8, 0.42, z + w * long + d]);
      if (c < CARS - 1) b.add(rbox(1.5, 2.2, 1.1, 0.05), dark, [0, 1.9, z - CAR / 2]);
      if (!lead) for (const s of [-1, 1]) for (let w = 0; w < 6; w++) b.add(rbox(0.05, 0.75, 1.15, 0.02), pane, [s * 1.37, 2.6, z - long / 2 + 1.2 + w * 1.75]);
    }
    b.add(rbox(2.3, 0.85, 0.08, 0.1), pane, [0, 2.85, -0.43]);
    b.add(rbox(0.06, 0.85, 0.1, 0.01), cream, [0, 2.85, -0.4]);
    for (const [x, y] of [[-0.85, 1.35], [0.85, 1.35], [0, 3.62]] as const) b.add(tube(0.17, 0.14, 'z', 24), front, [x, y, -0.36]);
    b.add(rbox(2.6, 0.4, 0.2, 0.05), maroon, [0, 0.7, -0.4]);
    return b.build();
  }

  /** Boards before anything you would want to know about. */
  private warnings(route: Route): void {
    const board = (x: number, text: string, sub: string): void => {
      if (!this.land.clear(x, -3.2, 1)) x -= 6;
      const z = ROAD_FAR - 0.95;
      const y = this.land.at(x, z);
      const map = canvasTexture(420, 360, (c) => {
        c.clearRect(0, 0, 420, 360);
        const tri = (inset: number, colour: string): void => {
          c.fillStyle = colour;
          c.beginPath();
          c.moveTo(210, 8 + inset * 1.8);
          c.lineTo(402 - inset * 1.6, 344 - inset);
          c.lineTo(18 + inset * 1.6, 344 - inset);
          c.closePath();
          c.fill();
        };
        tri(0, PALETTE.paint);
        tri(30, PALETTE.cream);
        c.fillStyle = PALETTE.ink;
        c.textAlign = 'center';
        c.font = '800 170px "Arial Narrow", Arial, sans-serif';
        c.fillText(text, 210, 296);
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.07), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.5 }));
      sign.position.set(x, y + 2.25, z + 0.06);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.36), new THREE.MeshStandardMaterial({ map: lettering(sub, 1.7, 0.36, PALETTE.cream, PALETTE.ink, { border: true, wear: 0.25, resolution: 260 }), roughness: 0.6 }));
      plate.position.set(x, y + 1.48, z + 0.06);
      this.group.add(sign, plate);
      this.baker.add(tube(0.045, 2.8, 'y', 12), this.dark, [x, y + 1.2, z]);
    };
    for (const s of route.spans) board(s.from - (s.slab ? 13 : 24), '!', s.slab ? 'WEAK BRIDGE' : 'NO BRIDGE');
    for (const x of route.crossings) board(x - 34, '!', 'TRAINS');
    for (const c of route.cliffs) board(c.from - 11, '!', 'FALLING ROCKS');
    for (const z of route.zones) {
      if (z.kind === 'ice') board(z.from - 9, '!', 'ICE');
      if (z.kind === 'mud') board(z.from - 9, '!', 'DEEP MUD');
    }
  }

  update(h: Hazards, time: number, alpha: number, dt: number): void {
    h.rocks.forEach((r, i) => {
      const view = this.rocks[i];
      if (!view) return;
      const p = r.tracked.pose(alpha);
      view.mesh.visible = !r.gone;
      if (r.loose) view.z += -view.z * (1 - Math.exp(-7 * dt));
      view.mesh.position.set(p.x, p.y, view.z);
      view.mesh.rotation.z = p.angle;
    });
    h.slabs.forEach((s, i) => {
      const view = this.slabs[i];
      if (!view) return;
      const p = s.tracked.pose(alpha);
      // Groans before it goes.
      const shake = s.age > 1.2 && !s.fallen ? (s.age - 1.2) * 0.012 : 0;
      view.position.set(p.x + Math.sin(time * 61 + i) * shake, p.y + Math.sin(time * 73 + i * 2) * shake, 0);
      view.rotation.z = p.angle;
    });
    h.crossings.forEach((c, i) => {
      const view = this.crossings[i];
      if (view) this.moveCrossing(view, c, time, dt);
    });
  }

  private moveCrossing(view: CrossingView, c: Crossing, time: number, dt: number): void {
    const shut = c.state !== 'open';
    view.lift += ((shut ? 0 : 1) - view.lift) * (1 - Math.exp(-(shut ? 2.6 : 2) * dt));
    for (const arm of view.arms) {
      arm.rotation.x = -view.lift * 1.45;
      arm.visible = !c.broken;
    }
    view.red.forEach((m, k) => (m.emissiveIntensity = shut && Math.floor(time * 2.6) % 2 === k ? 9 : 0));
    const clock = c.state === 'bells' ? c.clock - CROSSING_TIME.bells : c.state === 'train' ? c.clock : Number.NaN;
    view.train.visible = !Number.isNaN(clock);
    if (view.train.visible) view.train.position.set(view.at, this.land.route.heightAt(view.at) + 0.05, ROAD_NEAR + clock * TRAIN_SPEED);
  }

  /** Forget where the rocks had got to, for a restart. */
  reset(): void {
    this.land.route.rocks.forEach((r, i) => {
      const view = this.rocks[i];
      if (view) view.z = r.drop > 0 ? -4.3 : 0;
    });
  }
}
