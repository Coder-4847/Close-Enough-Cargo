import * as THREE from 'three';
import { FLOCK, type Skies, type Traffic } from '../../sim/Skies';
import { Baker, hash, rbox, slabOf, tube } from '../Baker';
import { PALETTE } from '../palette';
import { glass, lamp, paint, plain } from '../shading';

interface Goose {
  readonly root: THREE.Object3D;
  readonly wings: readonly [THREE.Object3D, THREE.Object3D];
  /** Seconds since it had enough of this. */
  left: number;
}

const white = plain('#f4efe2', 0.85);
const ink = plain('#33383a', 0.8);
const beak = plain('#e08a2c', 0.6);

/** A goose, heading left, about twice life size so you can see its expression. */
function goose(): { body: THREE.Group; wing: THREE.Group } {
  const b = new Baker();
  b.add(new THREE.SphereGeometry(0.34, 20, 14), white, [0, 0, 0], [0, 0, 0], [1.75, 0.85, 0.85]);
  b.add(new THREE.ConeGeometry(0.2, 0.55, 14).rotateZ(-Math.PI / 2), ink, [0.72, 0.03, 0]);
  const neck = new THREE.CatmullRomCurve3([[-0.45, 0.05], [-0.75, 0.13], [-1.02, 0.1]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  b.add(new THREE.TubeGeometry(neck, 12, 0.095, 10), ink);
  b.add(new THREE.SphereGeometry(0.15, 16, 12), ink, [-1.06, 0.12, 0]);
  b.add(rbox(0.1, 0.13, 0.31, 0.04), white, [-1, 0.07, 0]);
  b.add(new THREE.ConeGeometry(0.075, 0.24, 12).rotateZ(Math.PI / 2), beak, [-1.27, 0.09, 0]);
  const w = new Baker();
  const s = new THREE.Shape();
  s.moveTo(-0.34, 0).lineTo(-0.3, 0.85).quadraticCurveTo(-0.1, 1.5, 0.35, 1.7).quadraticCurveTo(0.4, 0.8, 0.38, 0).closePath();
  w.add(slabOf(s, 0.05, 0.015), white);
  const tip = new THREE.Shape();
  tip.moveTo(-0.24, 1.02).quadraticCurveTo(-0.08, 1.52, 0.38, 1.74).quadraticCurveTo(0.42, 1.4, 0.41, 1.02).closePath();
  w.add(slabOf(tip, 0.07, 0.015), ink);
  return { body: b.build(), wing: w.build() };
}

/** Someone else's mail plane: a small red biplane coming the other way with its lamp on. */
function biplane(): { root: THREE.Group; screw: THREE.Object3D } {
  const b = new Baker();
  const red = paint(PALETTE.paint, { wear: 0.2, clearcoat: 0.6, dirt: 0, scale: 1 });
  const cream = paint(PALETTE.cream, { wear: 0.2, clearcoat: 0.4, dirt: 0, scale: 1 });
  const s = new THREE.Shape();
  s.moveTo(0.3, -0.45).lineTo(0.3, 0.42).quadraticCurveTo(1.4, 0.62, 2, 0.5).lineTo(2.6, 0.62).quadraticCurveTo(4.4, 0.42, 6.3, 0.3).lineTo(6.3, 0.05).quadraticCurveTo(3.4, -0.52, 0.3, -0.45).closePath();
  b.add(slabOf(s, 0.66, 0.14), red);
  b.add(tube(0.52, 0.4, 'x', 28), cream, [0.25, 0, 0]);
  const fin = new THREE.Shape();
  fin.moveTo(5.3, 0.25).quadraticCurveTo(5.7, 1.3, 6.2, 1.35).quadraticCurveTo(6.6, 1.2, 6.4, 0.1).closePath();
  b.add(slabOf(fin, 0.08, 0.03), cream);
  b.add(rbox(0.8, 0.08, 2.4, 0.03), cream, [5.9, 0.25, 0]);
  for (const [x, y] of [[1.05, 1.15], [1.35, -0.28]] as const) b.add(rbox(1.15, 0.12, 7, 0.05), cream, [x, y, -1]);
  for (const z of [1.6, -3.4]) for (const x of [0.85, 1.55]) b.add(tube(0.035, 1.4, 'y', 8), ink, [x, 0.45, z], [0, 0, 0.12]);
  b.add(rbox(0.06, 0.34, 0.5, 0.02), glass(), [2, 0.72, 0], [0, 0, -0.4]);
  b.add(new THREE.SphereGeometry(0.2, 18, 14), plain('#8a5a34', 0.9), [2.4, 0.86, 0]);
  b.add(rbox(0.1, 0.1, 0.36, 0.03), glass(), [2.24, 0.9, 0]);
  for (const z of [-0.6, 0.6]) {
    b.add(tube(0.3, 0.14, 'z', 24), ink, [1.2, -1.15, z]);
    b.add(tube(0.13, 0.17, 'z', 18), cream, [1.2, -1.15, z]);
    b.add(tube(0.04, 0.8, 'y', 8), ink, [1.3, -0.78, z]);
  }
  b.add(new THREE.SphereGeometry(0.2, 18, 14), lamp('#fff6dc', '#ffe6a0', 6, 3.5), [0.1, -0.38, 0.35]);
  const root = b.build();
  const screw = new Baker();
  for (const a of [0, Math.PI / 2]) screw.add(rbox(0.05, 2.1, 0.17, 0.02), ink, [0, 0, 0], [a, 0.3, 0]);
  screw.add(new THREE.ConeGeometry(0.15, 0.3, 18).rotateZ(Math.PI / 2), red, [-0.12, 0, 0]);
  const spinner = screw.build();
  root.add(spinner);
  return { root, screw: spinner };
}

/** Everything flying the other way. */
export class TrafficView {
  readonly group = new THREE.Group();
  private readonly flock: Goose[] = [];
  private readonly mail = biplane();
  private showing: Traffic | null = null;

  constructor() {
    const { body, wing } = goose();
    for (let i = 0; i < FLOCK.length; i++) {
      const root = new THREE.Group();
      const near = new THREE.Group().add(wing.clone());
      const far = new THREE.Group().add(wing.clone());
      root.add(body.clone(), near, far);
      this.flock.push({ root, wings: [near, far], left: 0 });
      this.group.add(root);
    }
    this.group.add(this.mail.root);
    this.hide();
  }

  private hide(): void {
    for (const g of this.flock) g.root.visible = false;
    this.mail.root.visible = false;
  }

  reset(): void {
    this.showing = null;
    this.hide();
  }

  update(skies: Skies, time: number, dt: number): void {
    const t = skies.traffic.find((c) => c.state === 'coming') ?? null;
    if (t !== this.showing) {
      this.reset();
      this.showing = t;
      for (const g of this.flock) g.left = 0;
    }
    if (!t) return;
    if (t.kind === 'plane') {
      const { root, screw } = this.mail;
      root.visible = true;
      root.position.set(t.x, t.y + Math.sin(time * 1.7) * 0.12, 0);
      // Clipped, it wobbles off home. Nobody is hurt. Everybody is cross.
      root.rotation.set(t.hit >= 0 ? Math.sin(t.hit * 9) * 0.5 : Math.sin(time * 1.1) * 0.05, 0, t.hit >= 0 ? 0.25 : 0);
      screw.rotation.x = time * 31;
      return;
    }
    FLOCK.forEach(([dx, dy], i) => {
      const g = this.flock[i]!;
      const well = t.flying[i];
      if (!well) g.left += dt;
      const s = g.left;
      g.root.visible = s < 2.2;
      g.root.position.set(t.x + dx + s * 5, t.y + dy + s * 3 - s * s * 4.5, (i % 2 ? -1 : 1) * hash(i) * 0.5 + s * 2);
      g.root.rotation.z = well ? Math.sin(time * 6 + i) * 0.04 : -s * 7;
      const flap = Math.sin(time * (well ? 8.5 : 26) + i * 1.3);
      g.wings[0].rotation.x = Math.PI / 2 - flap * 0.75;
      g.wings[1].rotation.x = -Math.PI / 2 + flap * 0.75;
    });
  }
}
