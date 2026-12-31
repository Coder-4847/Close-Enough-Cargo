import * as THREE from 'three';
import { Baker, hash, rbox, slabOf, tube, type Vec3 } from '../Baker';
import { PALETTE } from '../palette';
import { chrome, glass, lamp, paint, plain } from '../shading';
import { canvasTexture, lettering } from '../textures';
import { buildDesert, buildFrost } from './landmarks';
import { LANE_Z, ROAD_FAR, ROAD_NEAR, type Land } from './Land';

const roofShape = (w: number, h: number, over = 0.35): THREE.Shape => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 - over, -over * (h / (w / 2))).lineTo(0, h).lineTo(w / 2 + over, -over * (h / (w / 2)));
  s.lineTo(w / 2 + over - 0.2, -over * (h / (w / 2)) - 0.12).lineTo(0, h - 0.24).lineTo(-w / 2 - over + 0.2, -over * (h / (w / 2)) - 0.12).closePath();
  return s;
};

/** Everything people have put in the valley, and the little life that moves in it. */
export class Props {
  readonly group = new THREE.Group();
  /** Chimney tops, for smoke. */
  readonly chimneys: THREE.Vector3[] = [];
  /** Anything that turns in the wind. */
  readonly spinners: { readonly root: THREE.Object3D; readonly speed: number }[] = [];
  private sails: THREE.Group | null = null;
  private readonly traffic: { root: THREE.Group; speed: number; offset: number; dir: number }[] = [];
  readonly baker = new Baker(45);
  private readonly cream = paint(PALETTE.cream, { wear: 0.35, dirt: 0.5, dirtTop: -9 });
  private readonly wood = plain('#8d7355', 0.95);
  private readonly oldWood = plain('#a08c70', 0.95);
  private readonly stone = plain('#d3c8b0', 0.9);
  private readonly steel = plain('#8a8d8c', 0.55, 0.6);
  private readonly dark = plain('#2f3032', 0.8);
  readonly window = lamp('#3b5258', '#ffb765', 2.6);

  constructor(readonly land: Land) {
    const { route } = land;
    this.signs();
    if (!route.air) this.poles();
    if (land.biome !== 'desert' && !route.air) this.fences();
    if (!route.air) this.verge();
    if (!route.delivery && !route.air) this.finish();
    this.barriers();
    // Landmarks spaced along the route so there is always something to pass.
    const span = route.endX - route.startX;
    const at = (f: number): number => route.startX + span * f;
    if (land.biome === 'desert') buildDesert(this, at);
    else if (land.biome === 'frost') buildFrost(this, at);
    else {
      this.farm(at(0.24), -33, 1);
      this.windmill(at(0.41), -43);
      this.farm(at(0.68), -39, 2);
      if (!route.air) {
        this.church(at(0.86), -92);
        this.tower(at(0.12), -84);
        this.bales();
      }
    }
    this.group.add(this.baker.build());
    if (!route.air) this.buildTraffic();
  }

  y(x: number, z: number): number {
    return this.land.at(x, z);
  }

  board(text: string, x: number, z: number, w: number, h: number, lift: number, back: string, front: string, tilt = 0): void {
    // Never in mid-air or on the tracks.
    for (let i = 0; i < 12 && !this.land.clear(x, -3.2, w / 2 + 0.3) && x > 8; i++) x += 2;
    const y = this.y(x, z);
    const face = new THREE.MeshStandardMaterial({ map: lettering(text, w, h, back, front, { border: true, wear: 0.4 }), roughness: 0.55 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.03, h - 0.03), face);
    mesh.position.set(x, y + lift + h / 2, z + 0.052);
    mesh.rotation.z = tilt;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.baker.add(rbox(w, h, 0.1, 0.035), this.cream, [x, y + lift + h / 2, z], [0, 0, tilt]);
    for (const px of w > 1.5 ? [-w * 0.36, w * 0.36] : [0]) {
      this.baker.add(rbox(0.11, lift + h * 0.6 + 0.6, 0.1, 0.02), this.oldWood, [x + px, y + (lift + h * 0.6 - 0.6) / 2, z - 0.1], [0, 0, (hash(x + px) - 0.5) * 0.03]);
    }
  }

  private signs(): void {
    const { route } = this.land;
    const z = ROAD_FAR - 1.15;
    for (let m = 50; m < route.finishX - 14 && !route.air; m += 50) {
      if (!this.land.clear(m, z, 0.6)) continue;
      const y = this.y(m, z);
      // Round-topped milestones.
      const s = new THREE.Shape();
      s.moveTo(-0.27, -0.3).lineTo(-0.27, 0.42).absarc(0, 0.42, 0.27, Math.PI, 0, true).lineTo(0.27, -0.3).closePath();
      this.baker.add(slabOf(s, 0.2, 0.04), this.stone, [m, y, z], [0, 0, (hash(m) - 0.5) * 0.08]);
      const map = lettering(String(m), 0.5, 0.3, '#fff', '#3a322a', { clear: true, wear: 0.5, resolution: 220 });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.27), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.9 }));
      label.position.set(m, y + 0.4, z + 0.105);
      this.group.add(label);
    }
    for (const f of route.features) this.board(f.name.toUpperCase(), f.x + 3, z - 0.3, 3.3, 0.82, 1.5, PALETTE.cream, PALETTE.paint, (hash(f.x) - 0.5) * 0.035);
    if (route.delivery) {
      const { bay } = route.delivery;
      this.board('DELIVERIES 100 m', bay.from - 100, z - 0.3, 3.6, 0.8, 1.6, PALETTE.teal, PALETTE.cream, 0.012);
      this.board(route.air ? (this.land.biome === 'frost' ? 'HIGH PEAKS' : 'CLOUD LINE') : { valley: 'GREEN VALLEY', desert: 'RED DESERT', frost: 'FROST PASS' }[this.land.biome], route.delivery.pad + 13.8, z - 0.6, 3.6, 0.95, 1.1, PALETTE.teal, PALETTE.cream, -0.01);
    }
  }

  /** Telephone poles with sagging wires. */
  private poles(): void {
    const { route } = this.land;
    const z = -13.5;
    const h = 7.2;
    const step = 27;
    const insulator = plain('#d8d3c4', 0.35);
    const tips: THREE.Vector3[][] = [];
    for (let x = route.startX - 30; x < route.endX + 40; x += step) {
      if (route.crossings.some((c) => Math.abs(c - x) < 3) || route.spans.some((s) => x > s.from - 2 && x < s.to + 2)) continue;
      const y = this.y(x, z);
      const lean = (hash(x) - 0.5) * 0.05;
      this.baker.add(tube(0.13, h + 0.8, 'y', 12, 0.085), this.wood, [x, y + h / 2 - 0.4, z], [0, 0, lean]);
      const top = x - Math.sin(lean) * h * 0.5;
      const row: THREE.Vector3[] = [];
      for (const [dy, half] of [[-0.35, 0.95], [-0.95, 0.75]] as const) {
        this.baker.add(rbox(0.1, 0.11, half * 2, 0.02), this.wood, [top + 0.1, y + h + dy, z], [0, 0.5, lean]);
        for (const s of [-1, 1]) {
          const p: Vec3 = [top + 0.1 + Math.sin(0.5) * s * half * 0.88, y + h + dy + 0.13, z + Math.cos(0.5) * s * half * 0.88];
          this.baker.add(tube(0.04, 0.14, 'y', 10, 0.03), insulator, p);
          row.push(new THREE.Vector3(p[0], p[1] + 0.06, p[2]));
        }
      }
      tips.push(row);
    }
    const points: number[] = [];
    for (let i = 1; i < tips.length; i++) {
      for (let w = 0; w < 4; w++) {
        const a = tips[i - 1]![w]!;
        const b = tips[i]![w]!;
        for (let k = 0; k < 14; k++) {
          for (const t of [k / 14, (k + 1) / 14]) {
            points.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - (1 - (t * 2 - 1) ** 2) * (0.55 + w * 0.07), a.z + (b.z - a.z) * t);
          }
        }
      }
    }
    const wire = new THREE.BufferGeometry();
    wire.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const lines = new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: '#3a3835', transparent: true, opacity: 0.6 }));
    this.group.add(lines);
  }

  private fences(): void {
    const { route } = this.land;
    const rail = (x0: number, x1: number, z: number): void => {
      for (let x = x0; x < x1; x += 2.2) {
        if (!this.land.clear(x, z, 3) || !this.land.clear(x + 2.2, z, 3)) continue;
        const a = this.y(x, z);
        const b = this.y(x + 2.2, z);
        this.baker.add(rbox(0.12, 1.35, 0.12, 0.025), this.oldWood, [x, a + 0.42, z], [0, 0, (hash(x) - 0.5) * 0.1]);
        if (hash(x + 0.5) > 0.95) continue;
        for (const h of [0.42, 0.82]) {
          this.baker.add(rbox(Math.hypot(2.2, b - a) + 0.1, 0.1, 0.05, 0.015), this.oldWood, [x + 1.1, (a + b) / 2 + h, z + 0.07], [0, 0, Math.atan2(b - a, 2.2) + (hash(x + h) - 0.5) * 0.03]);
        }
      }
    };
    // Stretches of fence, not a wall: gaps keep the view open.
    for (let x = route.startX + 4, i = 0; x < route.endX - 20; i++) {
      const length = 26 + hash(i) * 30;
      rail(x, Math.min(x + length, route.endX - 2), -6.9 - hash(i + 0.3) * 0.8);
      x += length + 14 + hash(i + 0.6) * 22;
    }
  }

  /** Small things beside the tarmac: reflector posts, letterboxes, crates, stones. */
  private verge(): void {
    const { route } = this.land;
    const red = paint(PALETTE.paint, { wear: 0.5, dirt: 0.4, scale: 3 });
    const white = plain('#ece4d2', 0.7);
    const reflector = lamp('#d8452e', '#ff5a30', 1.6, 0.05);
    for (let x = route.startX + 14; x < route.endX - 8; x += 16) {
      if (!this.land.clear(x, -3, 2)) continue;
      const z = ROAD_FAR - 0.55;
      const y = this.y(x, z);
      const lean = (hash(x + 2) - 0.5) * 0.16;
      this.baker.add(rbox(0.1, 1.0, 0.07, 0.03), white, [x, y + 0.36, z], [0, 0, lean]);
      this.baker.add(rbox(0.102, 0.14, 0.08, 0.02), this.dark, [x - lean * 0.3, y + 0.68, z], [0, 0, lean]);
      this.baker.add(rbox(0.05, 0.09, 0.02, 0.01), reflector, [x - lean * 0.3, y + 0.68, z + 0.045], [0, 0, lean]);
    }
    let i = 0;
    for (let x = route.startX + 63; x < route.endX - 30; x += 71 + hash(i) * 30, i++) {
      if (!this.land.clear(x, -4, 4)) continue;
      const z = -4.6;
      const y = this.y(x, z);
      if (i % 3 === 0) {
        // Letterbox
        this.baker.add(rbox(0.1, 1.15, 0.1, 0.02), this.oldWood, [x, y + 0.5, z]);
        this.baker.add(tube(0.17, 0.55, 'z', 24), red, [x, y + 1.24, z + 0.05]);
        this.baker.add(rbox(0.34, 0.2, 0.55, 0.02), red, [x, y + 1.15, z + 0.05]);
        this.baker.add(rbox(0.03, 0.24, 0.12, 0.01), white, [x + 0.2, y + 1.4, z + 0.1]);
      } else if (i % 3 === 1) {
        // Milk churns on a stand, waiting for someone more reliable.
        this.baker.add(rbox(1.7, 0.12, 0.9, 0.02), this.oldWood, [x, y + 0.5, z]);
        for (const s of [-0.7, 0.7]) this.baker.add(rbox(0.14, 0.9, 0.7, 0.02), this.oldWood, [x + s, y + 0.1, z]);
        for (const s of [-0.45, 0.05, 0.5]) {
          const p = [[0, 0], [0.19, 0], [0.2, 0.05], [0.2, 0.38], [0.12, 0.52], [0.12, 0.58], [0.15, 0.61], [0.15, 0.65], [0, 0.66]].map(([a, b]) => new THREE.Vector2(a, b));
          this.baker.add(new THREE.LatheGeometry(p, 28), this.steel, [x + s, y + 0.56, z + hash(s) * 0.15]);
        }
      } else {
        // A bench with the best view.
        for (const s of [-0.7, 0.7]) this.baker.add(rbox(0.1, 0.5, 0.5, 0.02), this.dark, [x + s, y + 0.22, z]);
        for (let k = 0; k < 3; k++) this.baker.add(rbox(1.8, 0.05, 0.13, 0.015), this.wood, [x, y + 0.49, z - 0.16 + k * 0.16]);
        for (let k = 0; k < 2; k++) this.baker.add(rbox(1.8, 0.13, 0.05, 0.015), this.wood, [x, y + 0.72 + k * 0.2, z - 0.27]);
      }
    }
  }

  private windows(x: number, y: number, z: number, w: number, h: number): void {
    this.baker.add(rbox(w + 0.24, h + 0.24, 0.08, 0.02), this.cream, [x, y, z]);
    this.baker.add(rbox(w, h, 0.08, 0.01), this.window, [x, y, z + 0.02]);
    this.baker.add(rbox(0.06, h, 0.05, 0.01), this.cream, [x, y, z + 0.06]);
    this.baker.add(rbox(w, 0.06, 0.05, 0.01), this.cream, [x, y, z + 0.06]);
    this.baker.add(rbox(w + 0.36, 0.08, 0.18, 0.02), this.cream, [x, y - h / 2 - 0.13, z + 0.05]);
  }

  private farm(x: number, z: number, kind: number): void {
    const y = Math.min(this.y(x - 4, z), this.y(x + 13, z), this.y(x, z + 4)) - 0.1;
    const wall = paint(kind === 1 ? '#efe0c0' : '#d9c39a', { wear: 0, dirt: 0.45, dirtTop: y + 1.1, roughness: 0.9, scale: 0.5 });
    const barn = paint(kind === 1 ? '#a5402a' : '#3f6a68', { wear: 0.6, dirt: 0.5, dirtTop: y + 1.3, roughness: 0.85, scale: 0.6 });
    const tiles = plain('#8b4a34', 0.9);
    const tin = plain('#8d8f88', 0.6, 0.35);
    const b = this.baker;
    // House
    b.add(rbox(7.4, 5, 5, 0.05), wall, [x, y + 2, z]);
    const gable = new THREE.Shape();
    gable.moveTo(-3.7, 0).lineTo(0, 2.6).lineTo(3.7, 0).closePath();
    b.add(slabOf(gable, 4.9, 0.02), wall, [x, y + 4.45, z]);
    b.add(slabOf(roofShape(7.4, 2.75), 5.9, 0.04), tiles, [x, y + 4.5, z]);
    b.add(rbox(0.85, 2.4, 0.85, 0.04), tiles, [x + 2, y + 6.6, z - 0.6]);
    b.add(rbox(1.05, 0.2, 1.05, 0.04), this.cream, [x + 2, y + 7.8, z - 0.6]);
    this.chimneys.push(new THREE.Vector3(x + 2, y + 8, z - 0.6));
    for (const wx of [-2.2, 2.2]) for (const wy of [1.55, 3.5]) this.windows(x + wx, y + wy, z + 2.5, 1.05, 1.1);
    this.windows(x, y + 5.4, z + 2.46, 0.7, 0.75);
    b.add(rbox(1.15, 2.2, 0.12, 0.03), barn, [x, y + 1.05, z + 2.52]);
    // Barn, turned end-on with a hayloft door
    const bx = x + 11.5;
    const bz = z - 2;
    const end = new THREE.Shape();
    end.moveTo(-4.4, -0.5).lineTo(-4.4, 4.2).lineTo(-2.9, 6.4).lineTo(0, 7.7).lineTo(2.9, 6.4).lineTo(4.4, 4.2).lineTo(4.4, -0.5).closePath();
    b.add(slabOf(end, 8, 0.05), barn, [bx, y, bz]);
    const cap = new THREE.Shape();
    cap.moveTo(-4.95, 3.75).lineTo(-3.1, 6.6).lineTo(0, 8).lineTo(3.1, 6.6).lineTo(4.95, 3.75).lineTo(4.75, 3.65).lineTo(2.95, 6.4).lineTo(0, 7.72).lineTo(-2.95, 6.4).lineTo(-4.75, 3.65).closePath();
    b.add(slabOf(cap, 8.8, 0.03), tin, [bx, y, bz]);
    const front = bz + 4.03;
    for (let i = -5; i <= 5; i++) b.add(rbox(0.05, i % 2 ? 5.6 : 5.9, 0.04, 0.01), barn, [bx + i * 0.8, y + 2.6, front]);
    b.add(rbox(3.6, 3.7, 0.1, 0.02), this.cream, [bx, y + 1.75, front]);
    b.add(rbox(3.3, 3.45, 0.12, 0.02), barn, [bx, y + 1.7, front + 0.02]);
    for (const s of [-1, 1]) for (const r of [-1, 1]) b.add(rbox(3.6, 0.16, 0.06, 0.01), this.cream, [bx + s * 0.83, y + 1.7, front + 0.1], [0, 0, r * 1.13], [1, 1, 1]);
    b.add(rbox(0.16, 3.5, 0.08, 0.01), this.cream, [bx, y + 1.7, front + 0.1]);
    b.add(rbox(1.5, 1.4, 0.1, 0.02), this.cream, [bx, y + 5.4, front]);
    b.add(rbox(1.25, 1.15, 0.12, 0.02), this.dark, [bx, y + 5.4, front + 0.02]);
    if (kind === 2) {
      // Silo
      b.add(tube(1.7, 9.5, 'y', 40), plain('#c7bda6', 0.8), [bx + 7, y + 4.2, bz]);
      for (let k = 0; k < 8; k++) b.add(new THREE.TorusGeometry(1.72, 0.045, 8, 40), this.steel, [bx + 7, y + 0.8 + k * 1.1, bz], [Math.PI / 2, 0, 0]);
      b.add(new THREE.SphereGeometry(1.75, 32, 12, 0, 6.3, 0, 1.57), tin, [bx + 7, y + 8.9, bz]);
    }
  }

  private windmill(x: number, z: number): void {
    const y = this.y(x, z) - 0.4;
    const b = this.baker;
    const body = paint('#efe4cb', { wear: 0, dirt: 0.45, dirtTop: y + 2, roughness: 0.9, scale: 0.4 });
    b.add(new THREE.CylinderGeometry(1.95, 3.2, 10.5, 8), body, [x, y + 5.2, z], [0, Math.PI / 8, 0]);
    b.add(new THREE.CylinderGeometry(3.7, 3.7, 0.22, 24), this.oldWood, [x, y + 3.9, z]);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      b.add(rbox(0.07, 0.9, 0.07, 0.01), this.cream, [x + Math.cos(a) * 3.6, y + 4.4, z + Math.sin(a) * 3.6]);
    }
    b.add(new THREE.TorusGeometry(3.6, 0.05, 8, 48), this.cream, [x, y + 4.85, z], [Math.PI / 2, 0, 0]);
    const cap = [[0, 2.1], [0.9, 1.85], [1.75, 1.05], [2.2, 0.1], [2.25, 0]].reverse().map(([r, h]) => new THREE.Vector2(r, h));
    b.add(new THREE.LatheGeometry(cap, 32), plain('#7c4433', 0.85), [x, y + 10.4, z]);
    this.windows(x, y + 7.2, z + 2.36, 0.65, 0.95);
    this.windows(x, y + 2.1, z + 2.78, 0.7, 1);
    b.add(tube(0.22, 1.6, 'z', 16), this.dark, [x, y + 11.1, z + 2.2]);
    const sails = new Baker();
    const lattice = this.oldWood;
    const cloth = plain('#f1e3c2', 0.9);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const put = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number): void => {
        sails.add(g, m, [px * Math.cos(a) - py * Math.sin(a), px * Math.sin(a) + py * Math.cos(a), pz], [0, 0, a]);
      };
      put(rbox(0.2, 7.4, 0.18, 0.03), lattice, 0, 3.7, 0);
      put(rbox(1.35, 5.4, 0.03, 0.01), cloth, 0.78, 4.55, 0.02);
      for (let r = 0; r <= 9; r++) put(rbox(1.55, 0.06, 0.09, 0.01), lattice, 0.75, 1.85 + r * 0.6, 0.05);
      for (const c of [0.5, 1.0, 1.48]) put(rbox(0.05, 5.5, 0.08, 0.01), lattice, c, 4.55, 0.06);
    }
    sails.add(new THREE.SphereGeometry(0.4, 20, 14), this.dark, [0, 0, 0.1]);
    this.sails = sails.build();
    this.sails.position.set(x, y + 11.1, z + 3.0);
    this.group.add(this.sails);
  }

  private church(x: number, z: number): void {
    const y = this.y(x, z) - 1;
    const b = this.baker;
    const stone = plain('#cbbb9b', 0.95);
    const slate = plain('#59646b', 0.8);
    b.add(rbox(12, 6, 6, 0.05), stone, [x + 6, y + 3, z]);
    const side = new THREE.Shape();
    side.moveTo(-3.4, 0).lineTo(0, 3.6).lineTo(3.4, 0).closePath();
    b.add(slabOf(side, 12.4, 0.03), slate, [x + 6, y + 6, z], [0, Math.PI / 2, 0]);
    b.add(rbox(4.4, 11, 4.4, 0.08), stone, [x - 1.6, y + 5.5, z]);
    b.add(new THREE.ConeGeometry(3.1, 8, 4), slate, [x - 1.6, y + 15, z], [0, Math.PI / 4, 0]);
    for (let i = 0; i < 4; i++) b.add(rbox(0.9, 2.4, 0.1, 0.03), this.window, [x + 2.4 + i * 2.6, y + 3.2, z + 3.02]);
    // Two more roofs to make a village of it.
    for (const [dx, dz, c] of [[17, 3, '#e8d5ad'], [23, -2, '#d9b98f'], [-11, 2, '#efe0c4']] as const) {
      const hy = this.y(x + dx, z + dz) - 0.6;
      b.add(rbox(6, 4.6, 5, 0.05), plain(c, 0.9), [x + dx, hy + 2.2, z + dz]);
      b.add(slabOf(roofShape(6, 2.3), 5.6, 0.04), plain('#94513a', 0.9), [x + dx, hy + 4.5, z + dz]);
      for (const s of [-1.5, 1.5]) b.add(rbox(0.9, 1.1, 0.08, 0.02), this.window, [x + dx + s, hy + 2.4, z + dz + 2.52]);
    }
  }

  private tower(x: number, z: number): void {
    const y = this.y(x, z) - 0.5;
    const b = this.baker;
    const tank = paint(PALETTE.teal, { wear: 0.7, dirt: 0, scale: 0.4 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.add(tube(0.16, 10.4, 'y', 10), this.steel, [x + sx * 1.9, y + 5, z + sz * 1.9], [-sz * 0.07, 0, sx * 0.07]);
    for (const h of [3.2, 6.4]) for (const s of [-1, 1]) b.add(rbox(4.4, 0.13, 0.13, 0.02), this.steel, [x, y + h, z + s * 1.9]);
    b.add(tube(2.9, 4.2, 'y', 40), tank, [x, y + 12, z]);
    b.add(new THREE.ConeGeometry(3.2, 1.6, 40), plain('#8a4a36', 0.8), [x, y + 14.9, z]);
    const map = lettering('GREEN VALLEY', 4.4, 1.0, '#fff', PALETTE.cream, { clear: true, wear: 0.8, resolution: 90 });
    const g = new THREE.CylinderGeometry(2.93, 2.93, 1.1, 40, 1, true, -0.8, 1.6);
    const label = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.7 }));
    label.position.set(x, y + 12.1, z);
    this.group.add(label);
  }

  /** Round bales resting on the slope. */
  private bales(): void {
    const { route } = this.land;
    const straw = new THREE.MeshStandardMaterial({
      roughness: 1,
      map: canvasTexture(256, 256, (c) => {
        c.fillStyle = '#cfa24e';
        c.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 1500; i++) {
          c.strokeStyle = ['#e6c477', '#a97c33', '#d9b160', '#8d672b'][i % 4] ?? '#ccc';
          c.lineWidth = 1.6;
          c.beginPath();
          const x = hash(i) * 256;
          const y = hash(i + 0.5) * 256;
          c.moveTo(x, y);
          c.lineTo(x + 6 + hash(i + 0.2) * 24, y + (hash(i + 0.7) - 0.5) * 9);
          c.stroke();
        }
      }),
    });
    const ring = plain('#8d672b', 1);
    for (let f = 0; f < 5; f++) {
      const cx = route.startX + 50 + f * ((route.endX - route.startX - 60) / 5) + hash(f) * 20;
      for (let i = 0; i < 6; i++) {
        const x = cx + (hash(f * 7 + i) - 0.5) * 34;
        const z = -17 - hash(f * 5 + i + 0.4) * 17;
        const y = this.y(x, z);
        const turn = (hash(i + f) - 0.5) * 1.2;
        this.baker.add(tube(0.82, 1.35, 'z', 36), straw, [x, y + 0.74, z], [0, turn, 0]);
        for (const r of [0.28, 0.5, 0.7]) this.baker.add(new THREE.TorusGeometry(r, 0.022, 6, 32), ring, [x + Math.sin(turn) * 0.68, y + 0.74, z + Math.cos(turn) * 0.68], [0, turn, 0]);
      }
    }
  }

  private finish(): void {
    const { route } = this.land;
    const y = route.heightAt(route.finishX);
    for (const z of [ROAD_NEAR + 0.6, ROAD_FAR - 0.6]) this.baker.add(tube(0.13, 5.6, 'y', 20, 0.11), this.cream, [route.finishX, y + 2.6, z]);
    const chequer = canvasTexture(512, 128, (g) => {
      for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? PALETTE.cream : PALETTE.ink;
        g.fillRect(i * 32, j * 32, 32, 32);
      }
    });
    const beam = new THREE.Mesh(rbox(0.22, 0.8, ROAD_NEAR - ROAD_FAR + 1.6, 0.04).clone(), new THREE.MeshStandardMaterial({ map: chequer, roughness: 0.7 }));
    beam.position.set(route.finishX, y + 5.1, (ROAD_NEAR + ROAD_FAR) / 2);
    beam.castShadow = true;
    this.group.add(beam);
    this.board('FINISH', route.finishX - 4, ROAD_FAR - 1.4, 3, 0.85, 1.6, PALETTE.paint, PALETTE.cream);
  }

  /** Road works where the drivable road ends. */
  private barriers(): void {
    const { route } = this.land;
    const stripes = canvasTexture(512, 96, (g) => {
      g.fillStyle = PALETTE.cream;
      g.fillRect(0, 0, 512, 96);
      g.fillStyle = PALETTE.paint;
      for (let i = -1; i < 9; i++) {
        g.beginPath();
        g.moveTo(i * 64, 96);
        g.lineTo(i * 64 + 34, 96);
        g.lineTo(i * 64 + 82, 0);
        g.lineTo(i * 64 + 48, 0);
        g.fill();
      }
    });
    const plank = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 });
    const blink = lamp('#e8902a', '#ff9a30', 5, 0.5);
    for (const [x, face] of [[route.startX + 7.7, 1], [route.endX - 7.7, -1]] as const) {
      const y = route.heightAt(x);
      for (const h of [0.55, 1.05]) this.baker.add(rbox(4.3, 0.3, 0.08, 0.02), plank, [x, y + h, -0.2], [0, (face * Math.PI) / 2, 0]);
      for (const z of [-2, 1.6]) {
        this.baker.add(rbox(0.12, 1.4, 0.12, 0.02), this.oldWood, [x - face * 0.1, y + 0.65, z]);
        this.baker.add(rbox(1.0, 0.1, 0.14, 0.02), this.oldWood, [x - face * 0.1, y + 0.06, z]);
        this.baker.add(tube(0.11, 0.12, 'x', 20), blink, [x, y + 1.42, z]);
        this.baker.add(rbox(0.16, 0.08, 0.16, 0.02), this.dark, [x, y + 1.33, z]);
      }
    }
  }

  /** Little cars pottering along the far lane. */
  private buildTraffic(): void {
    const { route } = this.land;
    const colours = ['#e0b04a', '#4c7f86', '#d8d0bc', '#b7452f', '#7f9a6a'];
    colours.forEach((c, i) => {
      const b = new Baker();
      const body = paint(c, { wear: 0, dirt: 0.3, clearcoat: 0.5, dirtTop: 0.5 });
      const van = i % 2 === 1;
      const s = new THREE.Shape();
      if (van) s.moveTo(-2, 0.35).lineTo(-2, 2).quadraticCurveTo(-2, 2.2, -1.8, 2.2).lineTo(1.1, 2.2).quadraticCurveTo(1.7, 2.1, 1.9, 1.3).lineTo(2.1, 0.9).lineTo(2.1, 0.35).closePath();
      else s.moveTo(-1.9, 0.35).quadraticCurveTo(-2, 0.95, -1.5, 1.0).quadraticCurveTo(-1.1, 1.65, -0.5, 1.65).lineTo(0.2, 1.65).quadraticCurveTo(0.6, 1.6, 0.9, 1.05).quadraticCurveTo(1.9, 1.0, 1.95, 0.7).lineTo(1.95, 0.35).closePath();
      b.add(slabOf(s, 1.7, 0.12), body);
      b.add(rbox(van ? 0.8 : 1.5, van ? 0.55 : 0.38, 1.72, 0.05), glass(), [van ? 1.15 : -0.35, van ? 1.65 : 1.32, 0]);
      for (const x of [-1.2, 1.2]) for (const z of [-0.78, 0.78]) b.add(tube(0.36, 0.2, 'z', 20), this.dark, [x, 0.36, z]);
      for (const z of [-0.8, 0.8]) for (const x of [-1.2, 1.2]) b.add(tube(0.17, 0.22, 'z', 16), chrome(), [x, 0.36, z]);
      b.add(rbox(0.06, 0.2, 1.3, 0.02), lamp('#fff1cf', '#ffe0a0', 7, 0.4), [van ? 2.1 : 1.95, 0.7, 0]);
      b.add(rbox(0.06, 0.14, 1.4, 0.02), lamp('#8c1f16', '#ff3a20', 5, 0.2), [van ? -2 : -1.9, 0.75, 0]);
      const root = b.build();
      root.scale.setScalar(1.15);
      this.group.add(root);
      this.traffic.push({ root, dir: i % 2 ? 1 : -1, speed: 7 + hash(i) * 4, offset: hash(i + 0.4) * (route.endX - route.startX + 200) });
    });
  }

  update(time: number): void {
    if (this.sails) this.sails.rotation.z = -time * 0.42;
    for (const s of this.spinners) s.root.rotation.z = -time * s.speed;
    const { route } = this.land;
    const from = route.startX - 100;
    const span = route.endX - route.startX + 200;
    for (const t of this.traffic) {
      const d = (t.offset + time * t.speed) % span;
      const x = t.dir > 0 ? from + d : from + span - d;
      const z = LANE_Z + (t.dir > 0 ? 0.85 : -0.85);
      // The far road rides over the railway bank instead of climbing its sides.
      const smooth = (at: number): number => [-8, -4, 0, 4, 8].reduce((sum, d) => sum + this.y(at + d, z), 0) / 5;
      const slope = Math.min(Math.max((smooth(x + 1.5) - smooth(x - 1.5)) / 3, -0.25), 0.25);
      t.root.position.set(x, Math.max(smooth(x), this.y(x, z)) + Math.sin(time * 9 + t.offset) * 0.03, z);
      t.root.rotation.set(0, t.dir > 0 ? 0 : Math.PI, Math.atan(slope) * t.dir);
    }
  }
}
