import * as THREE from 'three';
import { PICKUP, type Tuning } from '../config/tuning';
import type { Route } from '../sim/Route';
import type { LandingEvent, Simulation } from '../sim/Simulation';
import { CameraRig, LOOK_LIFT } from './CameraRig';
import { CargoView } from './CargoView';
import { Dust } from './Dust';
import { PALETTE } from './palette';
import { TruckView } from './TruckView';
import { WorldView } from './WorldView';

const FOV = 30;

/** Reads the simulation and draws it. Never writes to it. */
export class GameRenderer {
  readonly rig: CameraRig;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 700);
  private readonly sun = new THREE.DirectionalLight('#fff0d2', 3);
  private readonly truck = new TruckView();
  private readonly dust = new Dust();
  private readonly cargo = new CargoView();
  private world: WorldView | null = null;
  private route: Route | null = null;
  /** Share of the view width to slide the truck right, clear of the menu card. */
  menuShift = 0;
  private shift = 0;
  private colliders: THREE.LineSegments | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tuning: Tuning,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene.background = WorldView.sky();
    this.scene.fog = new THREE.Fog(PALETTE.haze, 45, 190);
    this.scene.add(this.truck.group, this.dust.points, this.cargo.group);
    this.scene.add(new THREE.HemisphereLight('#dfeaf0', '#a39473', 1.5));

    const small = Math.min(window.screen.width, window.screen.height) < 600;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 1, far: 140 });
    this.scene.add(this.sun, this.sun.target);
    this.rig = new CameraRig(tuning, (FOV * Math.PI) / 360);
    this.resize();
  }

  /** Skip the slide, for the first frame. */
  settleShift(): void {
    this.shift = this.menuShift;
  }

  resize(): void {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.rig.aspect = w / h;
    this.rig.screenHeight = h;
    this.camera.updateProjectionMatrix();
  }

  /** Swaps the scenery if the route changed. */
  private showRoute(route: Route): void {
    if (this.route === route) return;
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.dispose();
    }
    this.route = route;
    this.world = new WorldView(route, Math.min(this.renderer.capabilities.getMaxAnisotropy(), 16));
    this.scene.add(this.world.group);
  }

  /** Screen pixels to the flat plane the game is played on. */
  toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const ray = new THREE.Vector3((clientX / window.innerWidth) * 2 - 1, 1 - (clientY / window.innerHeight) * 2, 0.5)
      .unproject(this.camera)
      .sub(this.camera.position);
    const k = -this.camera.position.z / ray.z;
    return { x: this.camera.position.x + ray.x * k, y: this.camera.position.y + ray.y * k };
  }

  toScreen(x: number, y: number): { x: number; y: number } {
    const p = new THREE.Vector3(x, y, 0).project(this.camera);
    return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight };
  }

  /** A puff where cargo was hurt or hit the road. */
  bump(x: number, y: number, power: number): void {
    this.dust.burst(x, y, Math.min(power, 1) * 0.5);
  }

  restart(sim: Simulation): void {
    this.showRoute(sim.route);
    this.cargo.reset(sim.cargo);
    this.rig.snap(sim);
    this.dust.clear();
  }

  landing(e: LandingEvent, sim: Simulation): void {
    this.rig.land(e.impact);
    const power = Math.min(e.impact / 12, 1);
    if (power < 0.12) return;
    for (const axle of sim.truck.axles) {
      const p = axle.tracked.body.getPosition();
      this.dust.burst(p.x, sim.route.heightAt(p.x), power * 0.7);
    }
  }

  /** Per physics step, so the amount of dust doesn't depend on frame rate. */
  step(sim: Simulation): void {
    this.rig.step(sim);
    if (sim.phase === 'loading') return;
    for (const axle of sim.truck.axles) {
      const slip = Math.abs(axle.slip);
      if (!axle.grounded || slip < 1.5 || Math.random() > Math.min(slip / 25, 0.35)) continue;
      const p = axle.tracked.body.getPosition();
      const v = -Math.sign(axle.slip) * Math.min(slip * 0.3, 3);
      this.dust.puff(p.x, p.y - PICKUP.wheelRadius + 0.05, v, 0.4 + Math.random(), 0.8, 0.45);
    }
  }

  render(sim: Simulation, alpha: number, dt: number): void {
    this.truck.update(sim.truck, alpha);
    const crane = sim.phase === 'loading' ? sim.crane : null;
    this.world?.yard?.update(crane, alpha);
    this.cargo.update(dt, alpha, crane?.candidate ?? null);
    this.cargo.showLanding(crane?.held ?? null, crane?.landing ?? null, alpha);
    const view = this.rig.view(alpha);
    // Narrow screens pull back so the same stretch of road stays visible.
    const fit = sim.phase === 'loading' ? 1 : Math.max(1, 1.55 / this.camera.aspect);
    const distance = view.distance * fit;
    const width = 2 * distance * Math.tan((FOV * Math.PI) / 360) * this.camera.aspect;
    this.shift += (this.menuShift - this.shift) * (1 - Math.exp(-6 * dt));
    const lookX = view.x - this.shift * width;
    const lookY = view.y + LOOK_LIFT + view.dip;
    this.camera.position.set(lookX, lookY + this.tuning.camera.height, distance);
    this.camera.lookAt(lookX, lookY, 0);
    this.placeSun(view.x, view.y);
    const pixels = this.renderer.domElement.height / (2 * Math.tan((FOV * Math.PI) / 360));
    this.dust.update(dt, pixels);
    if (this.colliders) this.updateColliders(sim, this.colliders);
    this.renderer.render(this.scene, this.camera);
  }

  /** Moves the sun with the camera in whole shadow texels, so edges don't crawl. */
  private placeSun(x: number, y: number): void {
    const offset = new THREE.Vector3(-26, 46, 30);
    const basis = new THREE.Matrix4().lookAt(offset, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    const texel = 60 / this.sun.shadow.mapSize.x;
    const p = new THREE.Vector3(x, y, -4).applyMatrix4(basis.clone().transpose());
    p.x = Math.round(p.x / texel) * texel;
    p.y = Math.round(p.y / texel) * texel;
    p.applyMatrix4(basis);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).add(offset);
  }

  setCollidersVisible(on: boolean): void {
    if (on && !this.colliders) {
      this.colliders = new THREE.LineSegments(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color: '#00d0ff', depthTest: false }),
      );
      this.colliders.frustumCulled = false;
      this.colliders.renderOrder = 10;
      this.scene.add(this.colliders);
    } else if (!on && this.colliders) {
      this.scene.remove(this.colliders);
      this.colliders.geometry.dispose();
      this.colliders = null;
    }
  }

  private updateColliders(sim: Simulation, lines: THREE.LineSegments): void {
    const out: number[] = [];
    for (let b = sim.physics.world.getBodyList(); b; b = b.getNext()) {
      if (!b.isDynamic()) continue;
      for (let f = b.getFixtureList(); f; f = f.getNext()) {
        const shape = f.getShape() as unknown as { m_vertices?: { x: number; y: number }[]; m_radius: number };
        const vertices =
          shape.m_vertices ??
          Array.from({ length: 24 }, (_, i) => ({
            x: Math.cos((i / 24) * Math.PI * 2) * shape.m_radius,
            y: Math.sin((i / 24) * Math.PI * 2) * shape.m_radius,
          }));
        vertices.forEach((v, i) => {
          const w = vertices[(i + 1) % vertices.length] ?? v;
          const p = b.getWorldPoint(v);
          const q = b.getWorldPoint(w);
          out.push(p.x, p.y, 1, q.x, q.y, 1);
        });
      }
    }
    lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  }

  onContextLost(handler: () => void): void {
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      handler();
    });
  }
}
