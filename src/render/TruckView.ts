import * as THREE from 'three';
import { PICKUP } from '../config/tuning';
import type { Truck } from '../sim/Truck';
import { PALETTE } from './palette';

const HALF_WIDTH = 0.92;
const ARCH = 0.53;
const ARCH_Y = -0.38;

function extrude(shape: THREE.Shape, depth: number, bevel = 0.05): THREE.ExtrudeGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 4,
    curveSegments: 24,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}

/** Greybox pickup built to the exact size of its colliders. Final model comes in Phase 3. */
export class TruckView {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly wheels: [THREE.Group, THREE.Group];
  private readonly brakeLight = new THREE.MeshStandardMaterial({
    color: '#7a1c14',
    emissive: '#ff3a20',
    emissiveIntensity: 0,
    roughness: 0.4,
  });

  constructor() {
    this.buildBody();
    this.wheels = [this.buildAxle(), this.buildAxle()];
    this.group.add(this.body, ...this.wheels);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  private buildBody(): void {
    const p = PICKUP;
    const mat = (color: string, roughness = 0.55, metalness = 0): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const paint = mat(PALETTE.paint, 0.45);
    const cream = mat(PALETTE.cream, 0.5);
    const metal = mat(PALETTE.metal, 0.4, 0.5);
    const dark = mat(PALETTE.dark, 0.9);
    const glass = mat(PALETTE.glass, 0.15, 0.3);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      this.body.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number): THREE.BufferGeometry => {
      const s = new THREE.Shape();
      s.moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath();
      return extrude(s, d, Math.min(w, h, d) * 0.18);
    };
    const sill = p.frameBottom + 0.05;

    // Bed: two walls with wheel arches, a floor and a tailgate.
    const wall = new THREE.Shape();
    const dx = Math.sqrt(ARCH * ARCH - (sill - ARCH_Y) ** 2);
    const a = Math.atan2(sill - ARCH_Y, dx);
    wall.moveTo(p.rear, p.bedWall).lineTo(p.rear, sill).lineTo(p.rearAxleX - dx, sill);
    wall.absarc(p.rearAxleX, ARCH_Y, ARCH, Math.PI - a, a, true);
    wall.lineTo(p.cabRear, sill).lineTo(p.cabRear, p.bedWall).closePath();
    const wallGeometry = extrude(wall, 0.1, 0.035);
    add(wallGeometry, paint, 0, 0, HALF_WIDTH - 0.05);
    add(wallGeometry, paint, 0, 0, -HALF_WIDTH + 0.05);
    const bedLength = p.cabRear - p.rear;
    const bedMid = (p.cabRear + p.rear) / 2;
    add(box(bedLength - 0.1, 0.1, HALF_WIDTH * 2 - 0.2), dark, bedMid, p.bedFloor - 0.05, 0);
    add(box(0.1, p.bedWall + 0.2, HALF_WIDTH * 2 - 0.16), paint, p.rear + 0.06, p.bedWall / 2 - 0.1, 0);
    for (const side of [-1, 1]) {
      // Wheel housings close the arches off from the bed.
      add(box(1.12, 0.2, 0.26), paint, p.rearAxleX, 0.09, side * (HALF_WIDTH - 0.2));
      add(box(bedLength - 0.06, 0.06, 0.13), cream, bedMid, p.bedWall + 0.01, side * (HALF_WIDTH - 0.05));
    }

    // Cab base, bonnet and front arches in one piece.
    const nose = new THREE.Shape();
    nose.moveTo(p.cabRear, sill).lineTo(p.frontAxleX - dx, sill);
    nose.absarc(p.frontAxleX, ARCH_Y, ARCH, Math.PI - a, a, true);
    nose.lineTo(p.nose - 0.05, sill + 0.03).lineTo(p.nose, 0.12);
    nose.quadraticCurveTo(p.nose, p.hoodFront, p.nose - 0.2, p.hoodFront + 0.02);
    nose.quadraticCurveTo(1.6, p.hoodRear, p.cabFront, p.hoodRear).lineTo(p.cabRear, p.hoodRear).closePath();
    add(extrude(nose, HALF_WIDTH * 2, 0.07), paint);

    // Greenhouse: painted pillars and roof with dark glass set into the sides.
    const cab = new THREE.Shape();
    cab.moveTo(p.cabRear, p.hoodRear - 0.05).lineTo(p.cabFront - 0.02, p.hoodRear - 0.05);
    cab.lineTo(p.cabFront - 0.36, p.roof - 0.12).quadraticCurveTo(p.cabFront - 0.42, p.roof, p.cabFront - 0.58, p.roof);
    cab.lineTo(p.cabRear + 0.14, p.roof).quadraticCurveTo(p.cabRear, p.roof, p.cabRear, p.roof - 0.14).closePath();
    add(extrude(cab, HALF_WIDTH * 2 - 0.2, 0.06), cream);
    const window = new THREE.Shape();
    window.moveTo(p.cabRear + 0.14, p.hoodRear + 0.06).lineTo(p.cabFront - 0.17, p.hoodRear + 0.06);
    window.lineTo(p.cabFront - 0.44, p.roof - 0.13).lineTo(p.cabRear + 0.14, p.roof - 0.13).closePath();
    add(extrude(window, HALF_WIDTH * 2 - 0.17, 0.02), glass);
    const screen = add(box(0.03, 0.6, HALF_WIDTH * 2 - 0.42), glass, p.cabFront - 0.19, 0.76, 0);
    screen.rotation.z = Math.atan2(0.34, 0.62);

    // Trim, bumpers and lights.
    for (const side of [-1, 1]) {
      add(box(1.1, 0.05, 0.03), cream, 0.42, 0.17, side * (HALF_WIDTH + 0.005));
      add(box(0.16, 0.035, 0.05), metal, 0.05, 0.3, side * (HALF_WIDTH + 0.01));
      const lamp = add(
        new THREE.CylinderGeometry(0.13, 0.13, 0.07, 24),
        new THREE.MeshStandardMaterial({ color: '#fff3d0', emissive: '#ffe2a0', emissiveIntensity: 0.5 }),
        p.nose - 0.01,
        0.08,
        side * 0.62,
      );
      lamp.rotation.z = Math.PI / 2;
      add(box(0.06, 0.22, 0.14), this.brakeLight, p.rear, 0.14, side * (HALF_WIDTH - 0.1));
    }
    add(box(0.14, 0.15, HALF_WIDTH * 2 + 0.04), metal, p.nose + 0.02, -0.2, 0);
    add(box(0.14, 0.13, HALF_WIDTH * 2 + 0.04), metal, p.rear - 0.02, -0.22, 0);
    add(box(p.nose - p.rear - 0.4, 0.14, 1.1), dark, -0.1, p.frameBottom + 0.07, 0);
    const exhaust = add(new THREE.CylinderGeometry(0.045, 0.045, 0.4, 12), metal, p.rear - 0.02, -0.33, 0.5);
    exhaust.rotation.z = Math.PI / 2;
  }

  private buildAxle(): THREE.Group {
    const axle = new THREE.Group();
    const r = PICKUP.wheelRadius;
    const rubber = new THREE.MeshStandardMaterial({ color: PALETTE.rubber, roughness: 0.95 });
    const rim = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.45 });
    const cap = new THREE.MeshStandardMaterial({ color: PALETTE.metal, roughness: 0.35, metalness: 0.5 });
    const profile = [
      [0.24, -0.13], [r - 0.06, -0.14], [r - 0.015, -0.11], [r, -0.05],
      [r, 0.05], [r - 0.015, 0.11], [r - 0.06, 0.14], [0.24, 0.13],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const tyre = new THREE.LatheGeometry(profile, 48);
    tyre.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.z = side * 0.76;
      wheel.add(new THREE.Mesh(tyre, rubber));
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.18, 32), rim);
      disc.rotation.x = Math.PI / 2;
      wheel.add(disc);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.26, 20), cap);
      hub.rotation.x = Math.PI / 2;
      wheel.add(hub);
      // Dark slots make the spin readable from the side.
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const slot = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.19, 12), rubber);
        slot.rotation.x = Math.PI / 2;
        slot.position.set(Math.cos(angle) * 0.165, Math.sin(angle) * 0.165, 0);
        wheel.add(slot);
      }
      axle.add(wheel);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 12), rubber);
    beam.rotation.x = Math.PI / 2;
    axle.add(beam);
    return axle;
  }

  update(truck: Truck, alpha: number): void {
    const pose = truck.chassis.pose(alpha);
    this.body.position.set(pose.x, pose.y, 0);
    this.body.rotation.z = pose.angle;
    truck.axles.forEach((axle, i) => {
      const wheel = this.wheels[i];
      if (!wheel) return;
      const p = axle.tracked.pose(alpha);
      wheel.position.set(p.x, p.y, 0);
      wheel.rotation.z = p.angle;
    });
    this.brakeLight.emissiveIntensity = truck.braking ? 2.2 : 0;
  }
}
