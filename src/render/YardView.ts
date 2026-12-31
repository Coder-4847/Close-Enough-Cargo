import * as THREE from 'three';
import type { Crane } from '../sim/Crane';
import type { DeliveryInfo, Route } from '../sim/Route';
import { texture } from './assets';
import { VEHICLES } from '../config/vehicles';
import { neglect, office, gateGuard, radioMast, roofSign, secondBay, warehouse, type StageTools } from './baseStages';
import { Baker, hash, rbox, slabOf, tube } from './Baker';
import { PALETTE } from './palette';
import { chrome, lamp, NOISE, paint, patch, plain } from './shading';
import { canvasTexture, DISPLAY, lettering } from './textures';

/** Slab concrete with joints, stains and scratches from real use. */
function concrete(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: texture('concrete_floor_worn_001_diff'), roughness: 0.85 });
  return patch(m, 'cec-concrete', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCec;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCec = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCec;\n${NOISE}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec2 p = vCec.xz;
        vec3 c = texture2D(map, p * 0.28).rgb * vec3(5.3, 4.9, 4.25);
        c *= 0.8 + cecFbm(vec3(p * 0.7, 1.0)) * 0.4;
        vec2 j = abs(fract(vec2(p.x / 3.1, (p.y + 0.2) / 3.3)) - 0.5);
        c *= 1.0 - smoothstep(0.492, 0.497, max(j.x, j.y)) * 0.55;
        // Oil and tyre marks
        c *= 1.0 - smoothstep(0.62, 0.8, cecFbm(vec3(p * 0.9, 7.0))) * 0.45;
        diffuseColor.rgb *= c;`);
  });
}

export interface BaseLook {
  readonly name: string;
  /** Company level, 1 to 6. The base grows with it. */
  readonly level: number;
}

/** Garage, overhead crane and delivery depot. */
export class YardView {
  readonly group = new THREE.Group();
  /** Where the workshop bulb shines from. */
  readonly workshop = new THREE.Vector3();
  private readonly trolley: THREE.Group;
  private readonly hook: THREE.Group;
  private readonly cable: THREE.Mesh;
  private readonly slings: [THREE.Mesh, THREE.Mesh];
  private readonly railY: number;
  private readonly parkedX: number;
  /** The boat sits in water, so the crane stands on piles. */
  private readonly afloat: boolean;
  /** Wings swing through here, so the crane stands on its back legs only. */
  private readonly airy: boolean;
  private readonly b = new Baker();
  private readonly cream = paint(PALETTE.cream, { wear: 0.25, dirt: 0.2, dirtTop: -9, scale: 1.4 });
  private readonly red = paint(PALETTE.paint, { wear: 0.45, dirt: 0.25, clearcoat: 0.4, scale: 1.4, dirtTop: -9 });
  private readonly yellow = paint(PALETTE.mustard, { wear: 0.75, dirt: 0.55, dirtTop: 0.9, scale: 1.3 });
  private readonly dark = plain('#34332f', 0.75, 0.2);
  private readonly pane = lamp('#4a666b', '#ffb866', 2.4);
  private readonly bulb = lamp('#fff2d2', '#ffc878', 14, 0.35);
  private readonly concrete = concrete();

  constructor(route: Route, info: DeliveryInfo, private readonly look: BaseLook) {
    const floor = route.yardY;
    this.afloat = route.sea !== null;
    this.airy = route.air !== null;
    this.railY = floor + VEHICLES[info.vehicle].crane.height;
    this.parkedX = info.yard.from + 3;
    const bayY = route.sea ? 0 : route.heightAt(info.bay.from + 2);
    this.slab(info.yard.from - 1.8, route.sea?.quay[0] ?? info.pad, floor);
    if (!route.sea) this.slab(info.bay.from, info.bay.to, bayY);
    // The same spot whatever is being loaded: the rest of the base is built around it.
    this.garage(-10.4, floor);
    this.rail(info.yard.from - 1.2, info.pad - 0.4, floor);
    this.bay(info.bay.from, info.bay.to, bayY);
    this.group.add(this.b.build());

    const rope = new THREE.CylinderGeometry(0.024, 0.024, 1, 10);
    const steel = chrome('#8b8d8c', 0.35);
    this.cable = new THREE.Mesh(rope, steel);
    const strap = plain('#d9a441', 0.8);
    this.slings = [new THREE.Mesh(rope, strap), new THREE.Mesh(rope, strap)];
    for (const m of [this.cable, ...this.slings]) m.castShadow = true;
    this.trolley = this.buildTrolley(steel);
    this.hook = this.buildHook(steel);
    this.group.add(this.cable, ...this.slings, this.trolley, this.hook);
  }

  private face(map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, clear = false): void {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.6, transparent: clear }));
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.group.add(m);
  }

  private slab(from: number, to: number, y: number): void {
    this.b.add(new THREE.BoxGeometry(to - from, 0.3, 6.6), this.concrete, [(from + to) / 2, y - 0.125, -0.05]);
    // Kerb with worn stripes
    for (let x = from + 0.5, i = 0; x < to - 0.3; x += 1, i++) this.b.add(rbox(0.96, 0.1, 0.12, 0.02), i % 2 ? this.yellow : this.dark, [x, y + 0.03, 3.2]);
  }

  /** A swan-neck lamp over a sign or door. */
  private swanNeck(x: number, y: number, z: number): void {
    const arm = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.32, 0.12], [0, 0.42, 0.42], [0, 0.26, 0.62]].map(([a, b, c]) => new THREE.Vector3(a, b, c)));
    this.b.add(new THREE.TubeGeometry(arm, 20, 0.025, 8), this.dark, [x, y, z]);
    this.b.add(new THREE.ConeGeometry(0.21, 0.2, 24, 1, true), this.red, [x, y + 0.2, z + 0.65], [0.25, 0, 0]);
    this.b.add(new THREE.SphereGeometry(0.075, 16, 12), this.bulb, [x, y + 0.12, z + 0.66]);
  }

  private window(x: number, y: number, z: number, w: number, h: number): void {
    const { b } = this;
    b.add(rbox(w + 0.2, h + 0.2, 0.12, 0.03), this.cream, [x, y, z]);
    b.add(rbox(w, h, 0.1, 0.01), this.pane, [x, y, z + 0.03]);
    for (const o of [-w / 6, w / 6]) b.add(rbox(0.045, h, 0.05, 0.01), this.cream, [x + o, y, z + 0.08]);
    for (const o of [-h / 4, h / 4]) b.add(rbox(w, 0.045, 0.05, 0.01), this.cream, [x, y + o, z + 0.08]);
    b.add(rbox(w + 0.34, 0.09, 0.24, 0.02), this.cream, [x, y - h / 2 - 0.1, z + 0.08]);
  }

  private garage(x: number, floor: number): void {
    const { b } = this;
    const { level } = this.look;
    const name = this.look.name.toUpperCase();
    const z = -7.2;
    const front = z + 2.5;
    const y = floor;
    const wall = paint('#e2cfa6', { wear: 0, dirt: 0.5, dirtTop: y + 1.0, roughness: 0.85, scale: 0.7 });
    const brick = plain('#9c5a41', 0.95);
    const trim = plain('#caa978', 0.85);
    // Walls leave the doorway open, so you can see inside.
    const door = { x: x + 2.9, w: 4, h: 3.5 };
    const left = x - 6.2;
    const right = x + 6.2;
    const doorL = door.x - door.w / 2;
    const doorR = door.x + door.w / 2;
    b.add(rbox(doorL - left, 5, 0.3, 0.02), wall, [(left + doorL) / 2, y + 2.35, front - 0.15]);
    b.add(rbox(right - doorR, 5, 0.3, 0.02), wall, [(right + doorR) / 2, y + 2.35, front - 0.15]);
    b.add(rbox(door.w + 0.1, 5 - door.h - 0.12, 0.3, 0.02), wall, [door.x, y + (door.h + 4.85) / 2, front - 0.15]);
    for (const s of [left + 0.15, right - 0.15]) b.add(rbox(0.3, 5, 5, 0.02), wall, [s, y + 2.35, z]);
    b.add(rbox(12.4, 5, 0.2, 0.02), wall, [x, y + 2.35, z - 2.4]);
    // Brick plinth and piers
    for (const [a, w] of [[left, doorL], [doorR, right]] as const) {
      for (let r = 0; r < 4; r++) {
        for (let bx = a + (r % 2 ? 0 : 0.17); bx < w - 0.05; bx += 0.345) b.add(rbox(Math.min(0.33, w - bx), 0.135, 0.12, 0.014, 2), brick, [Math.min(bx + 0.165, w - 0.17), y + 0.1 + r * 0.15, front + 0.03]);
      }
      b.add(rbox(w - a + 0.06, 0.08, 0.2, 0.02), trim, [(a + w) / 2, y + 0.72, front + 0.03]);
    }
    for (const p of [left + 0.2, x - 1.7, doorL - 0.22, doorR + 0.22, right - 0.2]) b.add(rbox(0.34, 4.1, 0.16, 0.03), trim, [p, y + 2.8, front + 0.03]);

    // Curved tin roof with ribs and an old skylight.
    const roof = new THREE.Shape();
    roof.moveTo(-6.65, 0).quadraticCurveTo(0, 2.6, 6.65, 0).lineTo(6.65, -0.22).lineTo(-6.65, -0.22).closePath();
    b.add(slabOf(roof, 5.7, 0.06, 40), this.red, [x, y + 4.85, z]);
    for (let i = 0; i < 9; i++) {
      const rz = z - 2.6 + i * 0.67;
      const rib = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-6.6, 0.02, 0), new THREE.Vector3(0, 2.6, 0), new THREE.Vector3(6.6, 0.02, 0));
      b.add(new THREE.TubeGeometry(rib, 40, 0.045, 6), this.red, [x, y + 4.86, rz]);
    }
    b.add(tube(0.07, 12.9, 'x', 12), this.dark, [x, y + 4.6, front + 0.34]);
    for (const s of [left + 0.42, right - 0.42]) b.add(tube(0.055, 4.4, 'y', 12), this.dark, [s, y + 2.4, front + 0.18]);
    b.add(tube(0.2, 1.0, 'y', 20), this.dark, [x - 4.6, y + 6.1, z - 1]);
    b.add(new THREE.ConeGeometry(0.32, 0.25, 20), this.dark, [x - 4.6, y + 6.75, z - 1]);

    // Inside: workbench, shelves, a tyre rack and one warm bulb.
    const inside = plain('#7c6a4f', 0.95);
    b.add(rbox(door.w + 1.4, 4.6, 0.1, 0.01), inside, [door.x, y + 2.3, z - 1.2]);
    b.add(new THREE.BoxGeometry(door.w + 1, 0.06, 4.2), this.concrete, [door.x, y + 0.04, z + 0.4]);
    b.add(rbox(2.3, 0.1, 0.8, 0.02), plain(PALETTE.wood, 0.9), [door.x - 0.8, y + 0.95, z - 0.7]);
    for (const s of [-1.85, 0.25]) b.add(rbox(0.12, 0.9, 0.6, 0.02), plain(PALETTE.wood, 0.9), [door.x + s, y + 0.45, z - 0.7]);
    b.add(rbox(0.7, 0.42, 0.4, 0.04), this.red, [door.x - 1.3, y + 1.2, z - 0.7]);
    b.add(rbox(1.8, 1.0, 0.04, 0.01), plain('#4f5c55', 0.9), [door.x - 0.8, y + 2.0, z - 1.12]);
    for (let i = 0; i < 7; i++) b.add(rbox(0.06, 0.35 + hash(i) * 0.3, 0.05, 0.02), chrome('#c9c6bc', 0.4), [door.x - 1.5 + i * 0.23, y + 2.05, z - 1.07], [0, 0, (hash(i + 0.5) - 0.5) * 0.3]);
    for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(0.33, 0.13, 14, 32), plain(PALETTE.rubber, 0.95), [door.x + 1.25, y + 0.2 + i * 0.26, z - 0.5], [Math.PI / 2, 0, 0]);
    b.add(tube(0.02, 0.8, 'y', 6), this.dark, [door.x, y + 3.6, z + 0.6]);
    b.add(new THREE.SphereGeometry(0.1, 16, 12), lamp('#fff2d2', '#ffc878', 6, 2.2), [door.x, y + 3.15, z + 0.6]);
    this.workshop.set(door.x, y + 2.9, z + 1);

    // Rolled-up shutter
    b.add(rbox(door.w + 0.3, 0.55, 0.5, 0.08), this.dark, [door.x, y + door.h + 0.05, front - 0.1]);
    const slat = paint('#92a59b', { wear: 0.4, dirt: 0.2, metalness: 0.2, scale: 1.5, dirtTop: -9 });
    for (let i = 0; i < 4; i++) b.add(rbox(door.w - 0.04, 0.2, 0.08, 0.035), slat, [door.x, y + door.h - 0.28 - i * 0.21, front - 0.1]);
    for (const s of [doorL + 0.02, doorR - 0.02]) b.add(rbox(0.1, door.h, 0.16, 0.02), this.dark, [s, y + door.h / 2, front - 0.02]);

    for (const wx of [-5.05, -3.2]) this.window(x + wx, y + 2.35, front + 0.02, 1.4, 1.3);
    // Office door, step and bell
    b.add(rbox(1.2, 2.5, 0.12, 0.03), this.cream, [x - 0.6, y + 1.25, front + 0.04]);
    b.add(rbox(1.0, 2.3, 0.12, 0.03), this.red, [x - 0.6, y + 1.2, front + 0.07]);
    b.add(rbox(0.66, 0.8, 0.12, 0.02), this.pane, [x - 0.6, y + 1.75, front + 0.09]);
    b.add(new THREE.SphereGeometry(0.045, 14, 10), chrome('#d8b25a', 0.25), [x - 0.22, y + 1.1, front + 0.17]);
    b.add(rbox(1.4, 0.14, 0.6, 0.03), trim, [x - 0.6, y + 0.07, front + 0.36]);

    // Big sign
    b.add(rbox(8, 0.98, 0.14, 0.05), this.red, [x, y + 4.18, front + 0.16]);
    this.face(lettering(name, 7.7, 0.78, PALETTE.cream, PALETTE.paintDark, { wear: 0.35 }), 7.7, 0.78, x, y + 4.18, front + 0.236);
    if (level >= 2) for (const s of [-2.9, 0, 2.9]) this.swanNeck(x + s, y + 4.66, front + 0.12);

    // Yard clutter along the wall
    const drum = paint(PALETTE.teal, { wear: 0.8, dirt: 0.4, dirtTop: y + 0.4, scale: 2 });
    for (const [dx, dz] of [[-6.8, 0.75], [-6.15, 0.95]] as const) {
      b.add(tube(0.3, 0.9, 'y', 32), drum, [x + dx, y + 0.47, front + dz]);
      for (const h of [0.05, 0.33, 0.62, 0.89]) b.add(new THREE.TorusGeometry(0.303, 0.018, 8, 32), drum, [x + dx, y + 0.02 + h, front + dz], [Math.PI / 2, 0, 0]);
    }
    const pallet = plain('#a98a60', 0.95);
    // Bay two takes the pallets' spot.
    if (level < 3) for (let i = 0; i < 3; i++) {
      for (let k = 0; k < 5; k++) b.add(rbox(1.2, 0.03, 0.14, 0.008), pallet, [x + 6.9, y + 0.15 + i * 0.16, front + 0.35 + k * 0.2], [0, i * 0.06, 0]);
      for (const s of [-0.5, 0, 0.5]) b.add(rbox(0.1, 0.1, 0.95, 0.01), pallet, [x + 6.9 + s, y + 0.08 + i * 0.16, front + 0.75], [0, i * 0.06, 0]);
    }
    this.extend(x, y, z, front, name);
    if (level < 2) return;
    // Petrol pump. Bay two pushes it along the wall.
    const px = level >= 3 ? x + 12.9 : x + 8.7;
    const pz = front + 0.4;
    b.add(rbox(0.9, 0.16, 0.8, 0.03), trim, [px, y + 0.08, pz]);
    b.add(rbox(0.62, 1.5, 0.46, 0.09), this.red, [px, y + 0.9, pz]);
    b.add(rbox(0.5, 0.42, 0.48, 0.04), this.cream, [px, y + 1.3, pz + 0.01]);
    b.add(tube(0.15, 0.5, 'z', 24), plain('#f3ead6', 0.4), [px, y + 1.3, pz + 0.015]);
    b.add(rbox(0.02, 0.13, 0.01, 0.004), this.dark, [px + 0.03, y + 1.33, pz + 0.27], [0, 0, -0.7]);
    b.add(new THREE.SphereGeometry(0.24, 28, 20), lamp('#f6e6c0', '#ffd28a', 3.2, 0.12), [px, y + 1.9, pz]);
    const hose = new THREE.CatmullRomCurve3([[0.31, 1.05, 0], [0.55, 0.6, 0.1], [0.5, 0.35, 0.15], [0.38, 0.75, 0.12], [0.35, 0.95, 0.1]].map(([a, h, c]) => new THREE.Vector3(px + a!, y + h!, pz + c!)));
    b.add(new THREE.TubeGeometry(hose, 40, 0.028, 10), plain(PALETTE.rubber, 0.8));
  }

  /** Whatever the company has earned so far. */
  private extend(x: number, y: number, z: number, front: number, name: string): void {
    const { level } = this.look;
    const tools: StageTools = {
      b: this.b, cream: this.cream, red: this.red, dark: this.dark, concrete: this.concrete, pane: this.pane, bulb: this.bulb,
      window: (...a) => this.window(...a),
      swanNeck: (...a) => this.swanNeck(...a),
      face: (...a) => this.face(...a),
      lettering: (text, w, h, back, ink) => lettering(text, w, h, back, ink, { wear: 0.3 }),
    };
    if (level < 2) neglect(tools, x, y, front);
    if (level >= 3) secondBay(tools, x + 8.55, y, z);
    if (level >= 4) office(tools, x + 8.55, y, z);
    if (level >= 5) warehouse(tools, x + 21.2, y, -9.4, name);
    if (level >= 6) this.group.add(roofSign(tools, x - 1.4, y + 6.35, z + 0.4, name));
    if (level >= 7) radioMast(tools, x - 8.4, y, -9.6);
    if (level >= 8) gateGuard(tools, x + 14.6, y, -11.5);
  }

  private rail(from: number, to: number, floor: number): void {
    const { b, yellow } = this;
    const mid = (from + to) / 2;
    const w = to - from;
    const y = this.railY;
    b.add(rbox(w, 0.1, 0.42, 0.02), yellow, [mid, y + 0.42, 0]);
    b.add(rbox(w, 0.36, 0.1, 0.01), yellow, [mid, y + 0.24, 0]);
    b.add(rbox(w, 0.1, 0.42, 0.02), yellow, [mid, y + 0.06, 0]);
    // Web stiffeners and bolts
    for (let x = from + 0.8; x < to - 0.5; x += 1.3) {
      if (Math.abs(x - mid) < 1.6) continue;
      b.add(rbox(0.05, 0.3, 0.32, 0.01), yellow, [x, y + 0.24, 0]);
    }
    const ground = floor;
    const rivet = new THREE.SphereGeometry(0.03, 10, 8);
    for (const x of [from + 0.3, to - 0.3]) {
      b.add(rbox(0.34, 0.36, this.airy ? 5 : 6.1, 0.03), yellow, [x, y + 0.6, this.airy ? -2.2 : 0]);
      const inward = x < mid ? 1 : -1;
      // Out over the water the legs run down to the bottom.
      const foot = this.afloat && x > mid ? ground - 9 : ground;
      const legs = y + 0.6 - foot;
      for (const z of this.airy ? [-4.4] : [-2.75, 2.75]) {
        const front = z > 0;
        b.add(rbox(0.3, legs, 0.08, 0.015), yellow, [x, foot + legs / 2, z + 0.11]);
        b.add(rbox(0.3, legs, 0.08, 0.015), yellow, [x, foot + legs / 2, z - 0.11]);
        b.add(rbox(0.08, legs, 0.2, 0.01), yellow, [x, foot + legs / 2, z]);
        b.add(rbox(0.62, 0.08, 0.62, 0.02), this.dark, [x, floor + 0.07, z]);
        for (const bx of [-0.22, 0.22]) b.add(tube(0.035, 0.1, 'y', 6), this.dark, [x + bx, floor + 0.13, z + 0.22]);
        for (const h of [0.12, 0.36]) for (const s of [-0.09, 0.09]) b.add(rivet, yellow, [x + s, y + h - 0.15, z + 0.155]);
        // Knee braces
        b.add(rbox(1.15, 0.13, 0.1, 0.02), yellow, [x + inward * 0.45, y - 0.3, 0], [0, 0, inward * 0.72]);
        if (front) for (let k = 0; k < 4; k++) b.add(rbox(0.305, 0.16, 0.09, 0.01), k % 2 ? yellow : this.dark, [x, floor + 0.35 + k * 0.17, z + 0.115]);
      }
      b.add(rbox(0.12, 0.2, 0.44, 0.03), this.red, [x + inward * 0.3, y - 0.1, 0]);
    }
    this.face(lettering('SAFE LOAD: ISH', 2.8, 0.26, PALETTE.mustard, PALETTE.ink, { wear: 0.5, resolution: 200 }), 2.8, 0.26, mid, y + 0.24, 0.056);
    // Beacon
    b.add(tube(0.1, 0.16, 'y', 20), lamp('#e8902a', '#ff9a30', 5, 0.6), [to - 0.3, y + 0.86, this.airy ? 0 : 2.75]);
  }

  private buildTrolley(steel: THREE.Material): THREE.Group {
    const b = new Baker();
    b.add(rbox(0.96, 0.3, 0.72, 0.05), this.red, [0, -0.16, 0]);
    b.add(tube(0.17, 0.5, 'x', 24), this.dark, [0, -0.38, 0.06]);
    for (let i = 0; i < 7; i++) b.add(new THREE.TorusGeometry(0.175, 0.016, 8, 28), steel, [-0.2 + i * 0.066, -0.38, 0.06], [0, Math.PI / 2, 0]);
    b.add(rbox(0.24, 0.26, 0.26, 0.05), this.yellow, [0.42, -0.36, 0.1]);
    for (const x of [-0.32, 0.32]) for (const z of [-0.25, 0.25]) {
      b.add(rbox(0.12, 0.3, 0.04, 0.01), this.red, [x, 0.02, z * 1.35]);
      b.add(tube(0.1, 0.07, 'z', 24), steel, [x, 0.13, z]);
      b.add(tube(0.035, 0.1, 'z', 12), this.dark, [x, 0.13, z * 1.35]);
    }
    return b.build();
  }

  private buildHook(steel: THREE.Material): THREE.Group {
    const b = new Baker();
    for (const z of [-0.09, 0.09]) b.add(rbox(0.28, 0.36, 0.03, 0.012), this.red, [0, 0.1, z]);
    b.add(tube(0.125, 0.12, 'z', 28), this.yellow, [0, 0.12, 0]);
    b.add(tube(0.04, 0.24, 'z', 14), steel, [0, 0.12, 0]);
    b.add(tube(0.035, 0.14, 'y', 14), steel, [0, -0.1, 0]);
    const curl = new THREE.CatmullRomCurve3([[0, -0.14], [0.02, -0.19], [0.1, -0.26], [0.1, -0.36], [0.01, -0.42], [-0.09, -0.37], [-0.115, -0.28]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
    b.add(new THREE.TubeGeometry(curl, 40, 0.033, 12), steel);
    b.add(new THREE.SphereGeometry(0.034, 12, 10), steel, [-0.115, -0.28, 0]);
    return b.build();
  }

  private bay(from: number, to: number, y: number): void {
    if (!this.afloat) this.marking(from, to, y);
    else {
      const x = (from + to) / 2;
      for (const s of [-1.5, 1.5]) this.b.add(tube(0.06, 1.9, 'y', 10), this.dark, [x + s, y + 0.95, -3.62]);
      this.b.add(rbox(4.2, 0.86, 0.1, 0.03), this.cream, [x, y + 1.62, -3.58]);
      this.face(lettering('STOP HERE', 4.1, 0.78, PALETTE.mustard, PALETTE.ink, { wear: 0.35, border: true }), 4.1, 0.78, x, y + 1.62, -3.52);
    }
    this.shop(from, to, y);
  }

  private marking(from: number, to: number, y: number): void {
    const w = to - from;
    const map = canvasTexture(2048, 512, (c) => {
      c.strokeStyle = '#fff1d0';
      c.lineWidth = 22;
      c.strokeRect(24, 28, 2000, 456);
      c.fillStyle = PALETTE.mustard;
      for (const x0 of [48, 1872]) for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.moveTo(x0, 66 + i * 68);
        c.lineTo(x0 + 128, 36 + i * 68);
        c.lineTo(x0 + 128, 72 + i * 68);
        c.lineTo(x0, 102 + i * 68);
        c.fill();
      }
      c.fillStyle = '#fff1d0';
      c.font = `800 300px ${DISPLAY}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('STOP HERE', 1024, 272, 1500);
      // Scuffs
      c.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 900; i++) {
        c.fillStyle = `rgba(0,0,0,${0.15 + hash(i) * 0.6})`;
        c.beginPath();
        c.ellipse(hash(i + 0.2) * 2048, hash(i + 0.4) * 512, 2 + hash(i + 0.6) ** 3 * 34, 1 + hash(i + 0.8) * 4, 0, 0, 7);
        c.fill();
      }
    });
    map.anisotropy = 16;
    const marking = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.4, 4.1),
      new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    marking.position.set(from + w / 2, y + 0.035, -0.2);
    marking.rotation.x = -Math.PI / 2;
    marking.receiveShadow = true;
    this.group.add(marking);
  }

  /** Country shop behind the bay. */
  private shop(from: number, to: number, y: number): void {
    const { b } = this;
    const x = (from + to) / 2;
    const z = -6.8;
    const front = z + 2;
    const wall = paint('#c4d0b6', { wear: 0, dirt: 0.5, dirtTop: y + 0.9, roughness: 0.85, scale: 0.7 });
    const green = paint(PALETTE.teal, { wear: 0.35, dirt: 0.15, scale: 1.2, dirtTop: -9 });
    const trim = plain('#caa978', 0.85);
    b.add(rbox(9.4, 3.7, 4, 0.05), wall, [x, y + 1.75, z]);
    b.add(rbox(9.55, 0.5, 4.15, 0.04), trim, [x, y + 0.2, z]);
    b.add(rbox(9.9, 0.32, 4.6, 0.08), green, [x, y + 3.68, z]);
    b.add(rbox(9.6, 0.16, 4.3, 0.04), this.cream, [x, y + 3.46, z]);
    for (const s of [-4.6, -0.45, 4.6]) b.add(rbox(0.26, 3.2, 0.14, 0.03), this.cream, [x + s, y + 1.85, front + 0.03]);
    // Goods door
    b.add(rbox(3.4, 2.7, 0.12, 0.03), this.cream, [x - 2.55, y + 1.35, front + 0.02]);
    const slat = paint('#a3503a', { wear: 0.35, dirt: 0.45, dirtTop: y + 0.7, scale: 1.4 });
    for (let i = 0; i < 9; i++) b.add(rbox(3.1, 0.265, 0.1, 0.045), slat, [x - 2.55, y + 0.2 + i * 0.28, front + 0.07]);
    b.add(rbox(3.7, 0.7, 0.35, 0.05), this.dark, [x - 2.55, y + 0.12, front + 0.2], [0, 0, 0], [1, 0.5, 1]);
    // Shop window with goods on show
    b.add(rbox(3.3, 1.6, 0.12, 0.03), this.cream, [x + 2.1, y + 1.75, front + 0.02]);
    b.add(rbox(3.05, 1.35, 0.1, 0.01), this.pane, [x + 2.1, y + 1.75, front + 0.05]);
    for (const s of [-0.5, 0.5]) b.add(rbox(0.05, 1.35, 0.05, 0.01), this.cream, [x + 2.1 + s, y + 1.75, front + 0.11]);
    const goods = [PALETTE.mustard, PALETTE.paint, PALETTE.cream, PALETTE.teal];
    for (let i = 0; i < 9; i++) b.add(i % 2 ? tube(0.09, 0.26 + hash(i) * 0.16, 'y', 16) : rbox(0.2, 0.2 + hash(i) * 0.2, 0.05, 0.02), plain(goods[i % 4] ?? '#ccc', 0.6), [x + 0.8 + i * 0.32, y + 1.26, front + 0.1], [0, 0, 0], [1, 1, 0.5]);
    for (let i = 0; i < 12; i++) b.add(rbox(0.31, 0.045, 1.15, 0.02), i % 2 ? this.cream : this.red, [x + 0.4 + i * 0.31, y + 2.72, front + 0.52], [0.38, 0, 0]);
    for (let i = 0; i < 12; i++) b.add(tube(0.155, 0.05, 'z', 20), i % 2 ? this.cream : this.red, [x + 0.4 + i * 0.31, y + 2.46, front + 1.05]);
    // Fruit boxes
    for (const [k, c] of ['#cf6a2c', '#7f9a35', '#b5322a'].entries()) {
      const fx = x + 1.1 + k * 0.95;
      b.add(rbox(0.8, 0.1, 0.5, 0.02), plain(PALETTE.wood, 0.95), [fx, y + 0.55, front + 0.55], [0.3, 0, 0]);
      b.add(rbox(0.74, 0.55, 0.36, 0.02), plain(PALETTE.wood, 0.95), [fx, y + 0.27, front + 0.5]);
      for (let i = 0; i < 15; i++) b.add(new THREE.SphereGeometry(0.075, 14, 10), plain(c, 0.45), [fx - 0.28 + (i % 5) * 0.14, y + 0.66 - Math.floor(i / 5) * 0.045, front + 0.42 + Math.floor(i / 5) * 0.14]);
    }
    b.add(rbox(4.9, 0.9, 0.14, 0.05), green, [x, y + 4.3, front + 0.12]);
    this.face(lettering('DELIVERIES', 4.65, 0.7, PALETTE.cream, '#28504f', { wear: 0.35 }), 4.65, 0.7, x, y + 4.3, front + 0.195);
    for (const s of [-1.6, 1.6]) this.swanNeck(x + s, y + 4.72, front + 0.1);
    // Lamp post
    const lx = from + 0.9;
    const lz = this.afloat ? -3.8 : -3.4;
    b.add(tube(0.07, 4.6, 'y', 14, 0.05), this.dark, [lx, y + 2.3, lz]);
    b.add(tube(0.14, 0.4, 'y', 16, 0.08), this.dark, [lx, y + 0.2, lz]);
    b.add(new THREE.SphereGeometry(0.2, 24, 18), this.bulb, [lx, y + 4.7, lz]);
    b.add(new THREE.ConeGeometry(0.36, 0.18, 24), green, [lx, y + 4.92, lz]);
  }

  private stretch(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.scale.set(1, a.distanceTo(b), 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  }

  update(crane: Crane | null, alpha: number): void {
    const x = crane ? crane.trolley.pose(alpha).x : this.parkedX;
    const h = crane ? crane.hookPose(alpha) : { x: this.parkedX, y: this.railY - 1.4 };
    this.trolley.position.set(x, this.railY - 0.02, 0);
    this.hook.position.set(h.x, h.y, 0);
    this.stretch(this.cable, new THREE.Vector3(x, this.railY - 0.4, 0), new THREE.Vector3(h.x, h.y + 0.22, 0));
    const held = crane?.held ?? null;
    this.slings.forEach((s, i) => {
      s.visible = held !== null;
      if (!held) return;
      const p = held.tracked.pose(alpha);
      // Slings run down to whichever sides of the item face up.
      const [w, hgt] = held.def.size;
      const across = Math.abs(Math.cos(p.angle)) * w + Math.abs(Math.sin(p.angle)) * hgt;
      const side = i === 0 ? -1 : 1;
      this.stretch(s, new THREE.Vector3(h.x, h.y - 0.4, 0), new THREE.Vector3(p.x + side * across * 0.42, p.y, 0.1));
    });
  }
}
