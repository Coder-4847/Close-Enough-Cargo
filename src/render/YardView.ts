import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Crane } from '../sim/Crane';
import type { DeliveryInfo, Route } from '../sim/Route';
import { PALETTE } from './palette';
import { canvasTexture } from './textures';

const DISPLAY = '"Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
const mat = (color: string, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const box = (w: number, h: number, d: number, r = 0.04): THREE.BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

function lettering(text: string, w: number, h: number, back: string, front: string): THREE.MeshStandardMaterial {
  const map = canvasTexture(Math.round(w * 110), Math.round(h * 110), (c) => {
    const { width, height } = c.canvas;
    c.fillStyle = back;
    c.fillRect(0, 0, width, height);
    c.fillStyle = front;
    c.font = `800 ${Math.round(height * 0.62)}px ${DISPLAY}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, width / 2, height / 2 + height * 0.04, width * 0.92);
  });
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
}

/** Garage, overhead crane and delivery depot. */
export class YardView {
  readonly group = new THREE.Group();
  private readonly trolley = new THREE.Group();
  private readonly hook = new THREE.Group();
  private readonly cable: THREE.Mesh;
  private readonly slings: [THREE.Mesh, THREE.Mesh];
  private readonly railY: number;
  private readonly parkedX: number;

  constructor(route: Route, info: DeliveryInfo) {
    const floor = route.heightAt(route.spawnX);
    this.railY = floor + 6.6;
    this.parkedX = info.yard.from + 3;
    const bayY = route.heightAt(info.bay.from + 2);
    this.buildGarage((info.yard.from + info.yard.to) / 2 - 0.4, floor);
    this.buildRail(info.yard.from - 1.2, 4.2, floor);
    this.slab(info.yard.from - 1.8, 4.6, floor, '#b9b3a6');
    this.slab(info.bay.from, info.bay.to, bayY, '#b9b3a6');
    this.buildBay(info.bay.from, info.bay.to, bayY);

    const rope = new THREE.CylinderGeometry(0.022, 0.022, 1, 8);
    const steel = mat(PALETTE.dark, 0.5, 0.4);
    this.cable = new THREE.Mesh(rope, steel);
    this.slings = [new THREE.Mesh(rope, mat('#d9a441')), new THREE.Mesh(rope, mat('#d9a441'))];
    this.buildTrolley(steel);
    this.group.add(this.cable, ...this.slings, this.trolley, this.hook);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = this.group): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private slab(from: number, to: number, y: number, colour: string): void {
    const w = to - from;
    const map = canvasTexture(1024, 256, (c) => {
      c.fillStyle = colour;
      c.fillRect(0, 0, 1024, 256);
      for (let i = 0; i < 1500; i++) {
        c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '40,30,20'},0.05)`;
        c.fillRect((i * 97.3) % 1024, (i * 41.7) % 256, 4, 4);
      }
      c.fillStyle = 'rgba(60,50,40,0.22)';
      for (let i = 1; i < 6; i++) c.fillRect((i * 1024) / 6, 0, 3, 256);
    });
    this.add(new THREE.BoxGeometry(w, 0.1, 6.6), [mat(colour), mat(colour), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }), mat(colour), mat(colour), mat(colour)], (from + to) / 2, y - 0.025, -0.05);
  }

  private buildGarage(x: number, floor: number): void {
    const wall = mat('#e4d6b8');
    const trim = mat(PALETTE.paint, 0.6);
    const dark = mat('#4b4a46', 0.7);
    const z = -7.2;
    const front = z + 2.5;
    this.add(box(12.4, 4.9, 5, 0.06), wall, x, floor + 2.3, z);
    this.add(box(12.6, 0.7, 5.2, 0.05), mat('#8c7f69'), x, floor + 0.2, z);
    // A gently curved roof, like an old bus depot.
    const roof = new THREE.Shape();
    roof.moveTo(-6.6, 0).quadraticCurveTo(0, 2.5, 6.6, 0).lineTo(6.6, -0.25).lineTo(-6.6, -0.25).closePath();
    this.add(new THREE.ExtrudeGeometry(roof, { depth: 5.6, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, curveSegments: 32 }), trim, x, floor + 4.85, z - 2.8);
    // Roller door
    this.add(box(4.1, 3.5, 0.12), dark, x + 2.9, floor + 1.7, front + 0.02);
    for (let i = 0; i < 11; i++) this.add(box(3.8, 0.26, 0.1, 0.05), mat('#9aa69f', 0.5, 0.2), x + 2.9, floor + 0.2 + i * 0.3, front + 0.08);
    // Windows and office door
    for (const wx of [-4.7, -3.0]) {
      this.add(box(1.35, 1.25, 0.12), mat(PALETTE.cream), x + wx, floor + 2.3, front + 0.02);
      this.add(box(1.15, 1.05, 0.12), mat('#53727b', 0.15, 0.2), x + wx, floor + 2.3, front + 0.05);
      this.add(box(0.06, 1.05, 0.14), mat(PALETTE.cream), x + wx, floor + 2.3, front + 0.06);
    }
    this.add(box(1.05, 2.3, 0.12), trim, x - 0.9, floor + 1.15, front + 0.03);
    this.add(box(0.7, 0.7, 0.12), mat('#53727b', 0.15, 0.2), x - 0.9, floor + 1.6, front + 0.06);
    const board = lettering('CLOSE ENOUGH CARGO', 7.6, 0.85, PALETTE.cream, PALETTE.ink);
    const side = mat(PALETTE.cream);
    this.add(new THREE.BoxGeometry(7.6, 0.85, 0.14), [side, side, side, side, board, side], x, floor + 4.25, front + 0.14);
  }

  private buildRail(from: number, to: number, floor: number): void {
    const yellow = mat('#d9a441', 0.55);
    const mid = (from + to) / 2;
    const w = to - from;
    this.add(box(w, 0.09, 0.4), yellow, mid, this.railY + 0.42, 0);
    this.add(box(w, 0.36, 0.1), yellow, mid, this.railY + 0.24, 0);
    this.add(box(w, 0.09, 0.4), yellow, mid, this.railY + 0.06, 0);
    for (const x of [from + 0.3, to - 0.3]) {
      this.add(box(0.34, 0.34, 6), yellow, x, this.railY + 0.55, 0);
      for (const z of [-2.75, 2.75]) {
        this.add(box(0.26, this.railY + 0.55 - floor, 0.26), yellow, x, floor + (this.railY + 0.55 - floor) / 2, z);
        this.add(box(0.6, 0.22, 0.6), mat('#5c5a55'), x, floor + 0.11, z);
      }
    }
    const plate = lettering('SAFE LOAD: ISH', 2.6, 0.3, '#d9a441', PALETTE.ink);
    this.add(new THREE.PlaneGeometry(2.6, 0.28), plate, mid, this.railY + 0.24, 0.06);
  }

  private buildTrolley(steel: THREE.Material): void {
    const red = mat(PALETTE.paint, 0.5);
    this.add(box(0.9, 0.3, 0.7), red, 0, -0.14, 0, this.trolley);
    for (const x of [-0.3, 0.3]) {
      for (const z of [-0.24, 0.24]) {
        this.add(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 20).rotateX(Math.PI / 2), steel, x, 0.13, z, this.trolley);
      }
    }
    // Hook block, shackle and hook.
    this.add(box(0.26, 0.3, 0.2, 0.05), red, 0, 0.1, 0, this.hook);
    this.add(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 24).rotateX(Math.PI / 2), mat('#d9a441', 0.5), 0, 0.12, 0, this.hook);
    const curl = this.add(new THREE.TorusGeometry(0.11, 0.034, 12, 28, Math.PI * 1.35), steel, 0, -0.18, 0, this.hook);
    curl.rotation.z = Math.PI * 0.9;
    this.add(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 12), steel, 0, -0.06, 0, this.hook);
  }

  private buildBay(from: number, to: number, y: number): void {
    const w = to - from;
    const map = canvasTexture(1024, 256, (c) => {
      c.clearRect(0, 0, 1024, 256);
      c.strokeStyle = '#fff4d8';
      c.lineWidth = 12;
      c.strokeRect(12, 14, 1000, 228);
      c.fillStyle = '#d9a441';
      for (const x0 of [26, 938]) {
        for (let i = 0; i < 6; i++) {
          c.beginPath();
          c.moveTo(x0, 24 + i * 36);
          c.lineTo(x0 + 60, 10 + i * 36 + 14);
          c.lineTo(x0 + 60, 28 + i * 36 + 14);
          c.lineTo(x0, 42 + i * 36);
          c.fill();
        }
      }
      c.fillStyle = '#fff4d8';
      c.font = `800 150px ${DISPLAY}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('STOP HERE', 512, 136, 760);
    });
    map.anisotropy = 16;
    const paint = this.add(
      new THREE.PlaneGeometry(w - 0.4, 4.1),
      new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }),
      from + w / 2, y + 0.03, -0.2,
    );
    paint.rotation.x = -Math.PI / 2;

    // Depot shop behind the bay.
    const x = from + w / 2;
    const z = -6.6;
    const front = z + 2;
    this.add(box(9.4, 3.5, 4, 0.06), mat('#c9d3c4'), x, y + 1.65, z);
    this.add(box(9.8, 0.3, 4.5, 0.08), mat('#4f6f6b'), x, y + 3.5, z);
    this.add(box(3.4, 2.6, 0.12), mat('#4b4a46'), x - 2.3, y + 1.3, front + 0.02);
    for (let i = 0; i < 8; i++) this.add(box(3.1, 0.27, 0.1, 0.05), mat(PALETTE.cream, 0.6), x - 2.3, y + 0.2 + i * 0.31, front + 0.07);
    this.add(box(3.1, 1.3, 0.12), mat(PALETTE.cream), x + 2.2, y + 1.7, front + 0.02);
    this.add(box(2.9, 1.1, 0.12), mat('#53727b', 0.15, 0.2), x + 2.2, y + 1.7, front + 0.05);
    // Striped awning
    for (let i = 0; i < 10; i++) {
      const strip = this.add(box(0.34, 0.05, 1.1, 0.02), mat(i % 2 ? PALETTE.cream : PALETTE.paint), x + 0.67 + i * 0.34, y + 2.62, front + 0.5);
      strip.rotation.x = 0.35;
    }
    const board = lettering('DELIVERIES', 4.6, 0.75, '#4f6f6b', PALETTE.cream);
    const side = mat('#4f6f6b');
    this.add(new THREE.BoxGeometry(4.6, 0.75, 0.12), [side, side, side, side, board, side], x, y + 4.05, front + 0.1);
  }

  private stretch(mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const a = new THREE.Vector3(ax, ay, az);
    const b = new THREE.Vector3(bx, by, bz);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.scale.set(1, a.distanceTo(b), 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  }

  update(crane: Crane | null, alpha: number): void {
    const x = crane ? crane.trolley.pose(alpha).x : this.parkedX;
    const h = crane ? crane.hookPose(alpha) : { x: this.parkedX, y: this.railY - 1.4 };
    this.trolley.position.set(x, this.railY - 0.02, 0);
    this.hook.position.set(h.x, h.y, 0);
    this.stretch(this.cable, x, this.railY - 0.2, 0, h.x, h.y + 0.2, 0);
    const held = crane?.held ?? null;
    this.slings.forEach((s, i) => {
      s.visible = held !== null;
      if (!held) return;
      const p = held.tracked.pose(alpha);
      // Slings run down to whichever sides of the item face up.
      const [w, hgt] = held.def.size;
      const across = Math.abs(Math.cos(p.angle)) * w + Math.abs(Math.sin(p.angle)) * hgt;
      const side = i === 0 ? -1 : 1;
      this.stretch(s, h.x, h.y - 0.24, 0, p.x + side * across * 0.42, p.y, 0.1);
    });
  }
}
