import * as THREE from 'three';
import { OFFROAD, type Tuning } from '../config/tuning';
import { standsFor, type VehicleId, VEHICLES, type VehicleSpec } from '../config/vehicles';
import type { CargoItem } from '../sim/Cargo';
import type { Route } from '../sim/Route';
import type { LandingEvent, Simulation } from '../sim/Simulation';
import { setAnisotropy, SkyLight } from './assets';
import { CameraRig, LOOK_LIFT } from './CameraRig';
import { DEBRIS } from './cargoModels';
import { PAINTS, type PaintId, type TrinketId } from '../company/style';
import type { OddEvent } from '../sim/Oddities';
import { Murk } from './Murk';
import { trinket, wiggle } from './trinkets';
import { CargoView } from './CargoView';
import { Chunks } from './Chunks';
import { ContactShadows, SkidMarks } from './GroundMarks';
import { Mood } from './mood';
import { Particles } from './Particles';
import { Post } from './Post';
import { PALETTE } from './palette';
import { QUALITY, type Quality, type QualityName } from './quality';
import { installGrade, shared } from './shading';
import type { HazardEvent } from '../sim/Hazards';
import { HeavyView } from './HeavyView';
import { TruckView, type VehicleView } from './TruckView';
import { disposeAll } from './dispose';
import type { AirEvent } from '../sim/Skies';
import { PlaneView } from './air/PlaneView';
import { BoatView } from './sea/BoatView';
import { SeaWorld } from './sea/SeaWorld';
import { MIRROR } from './sea/Water';
import { WorldView } from './WorldView';
import type { SeaEvent } from '../sim/Waters';
import type { BaseLook } from './YardView';
import type { Upgrades } from '../company/upgrades';

const FOV = 30;
const SHADOW_SPAN = 30;
/** Planes are watched from further back. */
const AIR_SPAN = 48;

/** Where the roof is, and how big a thing looks right on it. */
function roofOf(v: VehicleSpec): { readonly top: number; readonly at: number; readonly size: number } {
  const cab = v.cab[1] ?? [];
  const top = Math.max(...cab.map((p) => p[1]));
  const xs = cab.filter((p) => p[1] > top - 0.12).map((p) => p[0]);
  return { top: top + (v.hull ? 0.06 : 0.02), at: (Math.min(...xs) + Math.max(...xs)) / 2, size: v.nose - v.rear > 14 && !v.trailer ? 1.6 : 1.15 };
}

/** Reads the simulation and draws it. Never writes to it. */
export class GameRenderer {
  readonly rig: CameraRig;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 800);
  private readonly sun = new THREE.DirectionalLight('#ffffff', 3);
  /** Always in the scene, even when off: changing the number of lights rebuilds every shader. */
  private readonly workshop = new THREE.PointLight('#ffb868', 0, 6, 1.8);
  private readonly fog = new THREE.Fog('#ffffff', 40, 400);
  private readonly mood = new Mood();
  private readonly skyLight: SkyLight;
  /** The browser has taken the graphics memory away. */
  lost = false;
  /** Built the first time each is needed. */
  private readonly vehicles = new Map<VehicleId, VehicleView>();
  private truck: VehicleView = new TruckView();
  private driving: VehicleId = 'pickup';
  /** The one headlight beam, moved to whichever vehicle is out. */
  private readonly beam = new THREE.SpotLight('#ffdf9e', 0, 34, 0.42, 0.75, 1.3);
  private readonly particles = new Particles();
  private readonly chunks = new Chunks();
  private readonly skids = new SkidMarks();
  private readonly contact = new ContactShadows();
  private readonly cargo = new CargoView();
  private readonly murk = new Murk();
  private paint: PaintId = 'factory';
  private readonly factory = new WeakMap<THREE.Material, THREE.Color>();
  private ornament: { readonly id: TrinketId; readonly group: THREE.Group } | null = null;
  private quality: Quality = QUALITY.high;
  private post: Post | null = null;
  private world: WorldView | SeaWorld | null = null;
  /** Last route's scenery, kept until the new one is drawn, so shared shaders aren't compiled twice. */
  private readonly retired: THREE.Object3D[] = [];
  private look: BaseLook = { name: 'Close Enough Cargo', level: 1 };
  private route: Route | null = null;
  private time = 0;
  /** Share of the view width to slide the truck right, clear of the menu card. */
  menuShift = 0;
  /** Set to hold one time of day, for the menu. */
  hour: number | null = null;
  /** Extra pixel scale, lowered by the automated playtest. */
  scale = 1;
  private shift = 0;
  private span = SHADOW_SPAN;
  private colliders: THREE.LineSegments | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tuning: Tuning,
    quality: QualityName,
  ) {
    installGrade();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.info.autoReset = false;
    this.scene.fog = this.fog;
    this.skyLight = new SkyLight(this.renderer);
    void this.skyLight.load();
    this.vehicles.set('pickup', this.truck);
    this.aimBeam();
    // Trains are sliced off where the ground is.
    this.renderer.localClippingEnabled = true;
    this.scene.add(this.truck.group, this.particles.points, this.cargo.group, this.chunks.mesh, this.skids.mesh, this.contact.mesh, this.murk.mesh);

    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 2.2;
    Object.assign(this.sun.shadow.camera, { left: -SHADOW_SPAN, right: SHADOW_SPAN, top: SHADOW_SPAN, bottom: -SHADOW_SPAN, near: 1, far: 170 });
    this.scene.add(this.sun, this.sun.target, this.workshop);
    // Reflections need the same lights, or every shader would be built twice.
    for (const l of [this.sun, this.workshop, this.beam]) l.layers.enable(MIRROR);
    this.rig = new CameraRig((FOV * Math.PI) / 360);
    this.setQuality(quality);
  }

  get qualityName(): QualityName {
    return this.quality.name;
  }

  setQuality(name: QualityName): void {
    const q = QUALITY[name];
    this.quality = q;
    this.post?.dispose();
    this.post = q.post ? new Post(this.renderer, this.scene, this.camera, q) : null;
    if (this.sun.shadow.mapSize.x !== q.shadowMap) {
      this.sun.shadow.mapSize.setScalar(Math.min(q.shadowMap, this.renderer.capabilities.maxTextureSize));
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    setAnisotropy(Math.min(q.anisotropy, this.renderer.capabilities.getMaxAnisotropy()));
    this.particles.amount = q.particles;
    this.world?.setQuality(q);
    this.resize();
  }

  /** Skip the slide, for the first frame. */
  settleShift(): void {
    this.shift = this.menuShift;
  }

  resize(): void {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    const ratio = Math.min(window.devicePixelRatio, this.quality.maxPixelRatio) * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.post?.resize(w, h, ratio);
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
      if (this.world instanceof SeaWorld) this.world.water.dispose();
      this.retired.push(this.world.group);
    }
    this.route = route;
    this.world = route.sea ? new SeaWorld(route, this.look) : new WorldView(route, this.look);
    this.world.setQuality(this.quality);
    this.lightWorkshop();
    this.scene.add(this.world.group);
  }

  private aimBeam(): void {
    const { x, y, z } = this.truck.headlight;
    this.beam.position.set(x, y, z);
    this.beam.target.position.set(x + 12, y - 1.55, 0);
    this.truck.mount(this.beam);
    this.truck.mount(this.beam.target);
  }

  private showVehicle(id: VehicleId): void {
    if (id === this.driving) return;
    this.driving = id;
    this.span = VEHICLES[id].wing ? AIR_SPAN : SHADOW_SPAN;
    Object.assign(this.sun.shadow.camera, { left: -this.span, right: this.span, top: this.span, bottom: -this.span });
    this.sun.shadow.camera.updateProjectionMatrix();
    let next = this.vehicles.get(id);
    if (!next) this.vehicles.set(id, (next = VEHICLES[id].wing ? new PlaneView(VEHICLES[id]) : VEHICLES[id].hull ? new BoatView(VEHICLES[id]) : id === 'offroad' ? new TruckView(OFFROAD) : new HeavyView(VEHICLES[id])));
    this.scene.remove(this.truck.group);
    this.truck = next;
    this.scene.add(next.group);
    this.aimBeam();
    this.respray();
    this.bolt();
  }

  /** Paint and a roof ornament, on whatever is being driven. */
  style(paint: PaintId, id: TrinketId): void {
    if (paint !== this.paint) {
      this.paint = paint;
      this.respray();
    }
    if (id === (this.ornament?.id ?? 'none')) return;
    this.ornament?.group.removeFromParent();
    this.ornament?.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    const group = trinket(id);
    this.ornament = group && { id, group };
    this.bolt();
  }

  private respray(): void {
    const colours = PAINTS.find((p) => p.id === this.paint)?.colours;
    this.truck.coats.forEach((m, i) => {
      if (!this.factory.has(m)) this.factory.set(m, m.color.clone());
      if (colours) m.color.set(colours[i] as string);
      else m.color.copy(this.factory.get(m) as THREE.Color);
    });
  }

  private bolt(): void {
    if (!this.ornament) return;
    const { top, at, size } = roofOf(VEHICLES[this.driving]);
    this.ornament.group.position.set(at, top, 0);
    this.ornament.group.scale.setScalar(size);
    this.truck.mount(this.ornament.group);
  }

  private lightWorkshop(): void {
    const yard = this.world?.yard;
    this.workshop.intensity = yard ? 9 : 0;
    if (yard) this.workshop.position.copy(yard.workshop);
  }

  /** Company name, level and truck parts, all as they stand now. */
  dressUp(look: BaseLook, upgrades: Readonly<Upgrades>, vehicle: VehicleId = 'pickup'): void {
    this.showVehicle(vehicle);
    this.truck.equip(upgrades, look.name);
    this.cargo.strapLevel = upgrades.straps;
    if (look.name === this.look.name && look.level === this.look.level) return;
    this.look = look;
    const old = this.world?.rebuildYard(look);
    if (old) this.retired.push(old);
    this.lightWorkshop();
  }

  /** A puff of dust, for when something new turns up. */
  celebrate(points: readonly { readonly x: number; readonly y: number; readonly z?: number }[], power = 0.6): void {
    for (const p of points) this.particles.burst(p.x, p.y, power, p.z ?? 1);
  }

  /** Fingers and sticks move the hook a little at a time, so the view can travel with it. */
  set followHook(on: boolean) {
    this.rig.followHook = on;
  }

  /** 0 stops the camera shaking. 1 is the usual amount. */
  set shake(amount: number) {
    this.rig.shake = amount;
  }

  /** Cuts straight to wherever things are now. `close` moves the camera in for a replay. */
  cut(sim: Simulation, close: boolean): void {
    this.closeness = close ? 0.7 : 1;
    this.rig.snap(sim);
  }
  private closeness = 1;
  /** Menus cut instead of gliding. */
  calm = false;

  /** Share of each half of the screen that thumbs cover. */
  set thumbs(share: number) {
    this.rig.thumbs = share;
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

  /** Cargo took a knock: dust, and bits of whatever it's made of. */
  hurt(item: CargoItem, percent: number): void {
    const p = item.body.getPosition();
    const v = item.body.getLinearVelocity();
    this.particles.burst(p.x, p.y - item.def.size[1] / 2, Math.min(percent / 40, 1) * 0.5);
    this.chunks.throw(DEBRIS[item.kind], p.x, p.y, v.x, v.y, Math.round(Math.min(2 + percent * 0.5, 18) * this.quality.particles));
  }

  /** Something odd just happened to an item. */
  oddEvent(e: OddEvent, item: CargoItem): void {
    const p = item.body.getPosition();
    const v = item.body.getLinearVelocity();
    const many = this.quality.particles;
    if (e === 'popped') this.chunks.throw(DEBRIS.popcorn, p.x, p.y + 0.4, v.x, v.y + 4, Math.round(22 * many));
    if (e === 'burst') this.chunks.throw(DEBRIS.balloons, p.x, p.y + 1.6, v.x, v.y + 2, Math.round(20 * many));
    if (e === 'slide') this.chunks.throw(DEBRIS.cake, p.x, p.y + 0.3, v.x, v.y + 1.5, Math.round(12 * many));
    if (e === 'grab') this.particles.sparks(p.x, p.y, v.x * 0.5, 10);
    if (e === 'wake') this.particles.burst(p.x, p.y - 0.3, 0.3);
  }

  /** An item hit the road and is gone for good. */
  spill(item: CargoItem, sim: Simulation): void {
    const p = item.body.getPosition();
    const v = item.body.getLinearVelocity();
    if (sim.sea) {
      this.particles.splash(p.x, sim.surfaceAt(p.x), Math.min(0.35 + item.def.mass / 900, 1), v.x * 0.3, item.def.size[0] / 2);
      return;
    }
    this.particles.burst(p.x, p.y - 0.3, 0.45);
    if (item.kind === 'barrel' || item.kind === 'fridge') this.particles.sparks(p.x, p.y - 0.3, v.x, 14);
  }

  restart(sim: Simulation): void {
    this.showVehicle(sim.vehicle);
    this.showRoute(sim.route);
    if (this.world instanceof SeaWorld) this.world.reset();
    else {
      this.world?.hazards.reset();
      this.world?.heavens?.reset();
    }
    this.mood.biome = sim.route.delivery?.biome ?? (sim.route.sea ? 'coral' : 'valley');
    this.cargo.reset(sim.cargo);
    this.cut(sim, false);
    this.particles.clear();
    this.chunks.clear();
    this.skids.clear();
    this.mood.night = sim.job?.modifier === 'night' ? 1 : 0;
    this.mood.set(this.hourOf(sim));
    this.murk.settle(this.murkiness(sim));
  }

  landing(e: LandingEvent, sim: Simulation): void {
    this.rig.land(e.impact, sim);
    const power = Math.min(e.impact / 12, 1);
    if (power < 0.12) return;
    if (sim.boat) {
      const p = sim.boat.chassis.body.getPosition();
      for (const x of [sim.boat.spec.nose - 1.2, sim.boat.spec.rear + 0.8]) this.particles.splash(p.x + x, sim.surfaceAt(p.x + x), Math.min(0.3 + power, 1), sim.boat.forwardSpeed * 0.5, 1.3);
      return;
    }
    for (const axle of sim.truck.axles) {
      const p = axle.tracked.body.getPosition();
      this.particles.burst(p.x, sim.route.heightAt(p.x), power * 0.7);
    }
    if (power > 0.6) {
      const p = sim.truck.chassis.body.getPosition();
      const v = sim.truck.chassis.body.getLinearVelocity();
      for (const x of [sim.truck.spec.rear, sim.truck.spec.nose]) this.particles.sparks(p.x + x * 0.9, sim.route.heightAt(p.x + x) + 0.06, v.x * 0.6, power * 9);
    }
  }

  /** Dust, sparks and splinters for whatever the road just did. */
  hazard(e: HazardEvent, x: number, sim: Simulation): void {
    const y = sim.route.floorAt(x);
    if (e === 'rocks') this.particles.burst(x, y + 5, 0.5, -2);
    if (e === 'crumble') {
      this.particles.burst(x, y + 0.2, 0.45);
      this.chunks.throw({ colours: ['#9a8a78', '#b58c6a'], size: [0.12, 0.09, 0.1] }, x, y + 0.3, sim.truck.forwardSpeed * 0.4, 1.5, Math.round(12 * this.quality.particles));
    }
    if (e === 'collapse') this.particles.burst(x, y - 0.4, 0.6);
    if (e === 'fallen') this.particles.burst(x, y, 1);
    if (e === 'trainHit') {
      this.particles.burst(x, y + 0.5, 1);
      this.particles.sparks(x, y + 1.2, 0, 40);
      this.rig.land(14, sim);
    }
    if (e === 'jackknife') this.particles.sparks(x - 4, y + 0.8, sim.truck.forwardSpeed * 0.5, 14);
  }

  /** Spray and splinters for whatever the sea just did. */
  seaEvent(e: SeaEvent, x: number, sim: Simulation): void {
    const { boat } = sim;
    if (!boat) return;
    if (e === 'thump' || e === 'holed') {
      const hard = e === 'holed' ? 1 : Math.min(boat.knock / 2, 0.6);
      this.rig.land(hard * 7, sim);
      const at = x + boat.spec.nose * 0.6;
      this.particles.splash(at, sim.surfaceAt(at), 0.25 + hard * 0.4, boat.forwardSpeed * 0.3);
      if (e === 'holed') this.chunks.throw({ colours: ['#a07d54', '#8f2a1e', '#c9a878'], size: [0.34, 0.06, 0.1] }, at, sim.surfaceAt(at) + 0.2, boat.forwardSpeed * 0.3, 3, Math.round(14 * this.quality.particles));
    }
    if (e === 'capsized' || e === 'sunk') for (const k of [-0.7, 0, 0.7]) this.particles.splash(x + k * boat.spec.nose, sim.surfaceAt(x + k * boat.spec.nose), 0.9, 0, 1.6);
  }

  /** Feathers, sparks and bits for whatever the sky just did. */
  airEvent(e: AirEvent, x: number, y: number, sim: Simulation): void {
    const { plane } = sim;
    if (!plane) return;
    const v = plane.chassis.body.getLinearVelocity();
    const n = this.quality.particles;
    if (e === 'birdHit') {
      this.chunks.throw({ colours: ['#fdf8ea', '#efe6d2', '#33383a'], size: [0.22, 0.03, 0.09] }, x, y, v.x * 0.35, 1.5, Math.round(16 * n));
      this.rig.land(3, sim);
    }
    if (e === 'planeHit') {
      this.particles.sparks(x, y, v.x * 0.4, 40);
      this.particles.burst(x, y, 0.9);
      this.chunks.throw({ colours: [PALETTE.paint, PALETTE.cream, PALETTE.teal], size: [0.4, 0.07, 0.3] }, x, y, v.x * 0.4, 3, Math.round(18 * n));
      this.rig.land(13, sim);
    }
    if (e === 'scrape' || e === 'hard') {
      this.rig.land(e === 'hard' ? 8 : 3, sim);
      const ground = sim.route.heightAt(x);
      for (const k of [plane.spec.rear, plane.spec.nose]) this.particles.sparks(x + k * 0.8, ground + 0.1, v.x * 0.6, 12);
    }
    if (e === 'door') this.chunks.throw({ colours: [PALETTE.paint, PALETTE.teal, '#b9b596'], size: [0.6, 0.06, 0.5] }, x + plane.spec.bed.from, y, v.x * 0.4, 1, Math.round(14 * n));
    if (e === 'engine') this.particles.burst(x + plane.spec.nose, y + 0.6, 1);
    if (e === 'wrecked') for (const k of [-0.6, 0, 0.6]) this.particles.burst(x + k * plane.spec.nose, sim.route.heightAt(x), 1);
  }

  /** Smoke from a sick engine, dust in the propeller wash and rubber on the runway. */
  private stepPlane(sim: Simulation): void {
    const { plane, skies } = sim;
    if (!plane) return;
    const { body } = plane.chassis;
    const amount = this.quality.particles;
    const v = body.getLinearVelocity();
    const p = body.getPosition();
    const sick = Math.min(Math.max((62 - plane.hull) / 50, 0), 1);
    if (sick > 0 && Math.random() < (0.12 + sick * 0.55) * amount) {
      const at = body.getWorldPoint({ x: this.truck.exhaust.x + 0.4, y: this.truck.exhaust.y + 0.9 });
      this.particles.puff('smoke', at.x, at.y, v.x * 0.3, v.y * 0.3 + 0.6, 0.35 + sick * 0.6, 0.35 + sick * 0.45, 0.8);
    }
    if (plane.altitude < 2.5 && plane.throttle > 0.35 && Math.random() < plane.throttle * 0.28 * amount) {
      const x = p.x + plane.spec.rear * (0.3 + Math.random() * 0.8);
      this.particles.puff('dust', x, sim.route.heightAt(x) + 0.1, -5 * plane.throttle, 0.7 + Math.random(), 0.7, 0.22, -2 + Math.random() * 3.5);
    }
    // Vapour off the wing when pulling hard
    if (skies && plane.altitude > 4 && Math.abs(plane.attack) > plane.stallAngle * 0.72 && Math.random() < 0.5 * amount) {
      const at = body.getWorldPoint({ x: plane.wing.at[0] - plane.wing.chord * 0.5, y: plane.wing.at[1] + 0.2 });
      this.particles.puff('mist', at.x, at.y, v.x * 0.5, v.y * 0.5, 0.55, 0.3, 1.5);
    }
  }

  /** Wake, bow spray and water pouring over the sides. */
  private stepBoat(sim: Simulation): void {
    const { boat, waters } = sim;
    if (!boat || !waters || !(this.world instanceof SeaWorld)) return;
    const { water } = this.world;
    const { body } = boat.chassis;
    const amount = this.quality.particles;
    const p = body.getPosition();
    const { rear, nose, hull } = boat.spec;
    const speed = Math.abs(boat.forwardSpeed);
    const wash = boat.throttle * boat.bite;
    if (boat.wet > 0.4) {
      const screw = body.getWorldPoint({ x: hull?.screw[0] ?? rear, y: hull?.screw[1] ?? -1 });
      water.churn(screw.x - 0.5, Math.max(wash * 0.95, Math.min(speed / 9, 0.8)));
      if (wash > 0.25 && Math.random() < wash * 0.35 * amount) this.particles.puff('spray', screw.x - 0.6, sim.surfaceAt(screw.x - 0.6), (boat.reversing ? 2 : -2) * wash, 1 + Math.random() * 1.6 * wash, 0.24, 0.6);
      // The bow wave
      const bow = body.getWorldPoint({ x: nose - 0.9, y: 0 });
      const y = sim.surfaceAt(bow.x);
      if (speed > 2.5 && bow.y - y < 1.1 && Math.random() < Math.min((speed - 2) / 11, 0.7) * amount) this.particles.puff('spray', bow.x + 0.3, y, boat.forwardSpeed * 0.55, 0.8 + Math.random() * speed * 0.24, 0.2 + speed * 0.02, 0.75, (Math.random() < 0.8 ? 1 : -1) * (0.6 + Math.random() * 0.9));
      if (boat.slam > 1.1) {
        const hard = Math.min((boat.slam - 1.1) / 3.4, 1);
        const n = hard * 8 * amount;
        for (let i = 0; i < n; i++) this.particles.puff('spray', bow.x + Math.random() * 1.1, y + 0.1, boat.forwardSpeed * 0.4 + Math.random() * 3 * hard, 2 + Math.random() * 6 * hard, 0.24 + hard * 0.3, 0.9);
        if (Math.random() < hard * amount) this.particles.puff('mist', bow.x + 0.5, y + 0.8, boat.forwardSpeed * 0.2, 2 * hard, 1.1, 0.35);
        water.churn(bow.x, hard);
      }
    }
    // A propeller out of the water throws it everywhere.
    if (boat.throttle > 0.3 && boat.bite < 0.5 && Math.random() < 0.6 * amount) this.particles.puff('spray', p.x + rear, sim.surfaceAt(p.x + rear), -3 - Math.random() * 3, 2 + Math.random() * 3, 0.2, 0.7);
    if (boat.overside > 60 && Math.random() < 0.5 * amount) {
      const at = body.getWorldPoint({ x: boat.oversideX, y: boat.gunwale });
      this.particles.puff('spray', at.x + (Math.random() - 0.5) * 1.6, at.y + 0.1, boat.forwardSpeed * 0.4 - 1, 0.8 + Math.random() * 1.8, 0.4, 0.8, 1.2);
    }
    // Things thrown in, or washed about
    for (const item of sim.cargo) {
      const v = item.body.getLinearVelocity();
      const at = item.body.getPosition();
      if (!item.lost || v.y > -2.4) continue;
      const y = sim.surfaceAt(at.x);
      if (Math.abs(at.y - item.def.size[1] / 2 - y) < 0.12) this.particles.splash(at.x, y, Math.min(-v.y / 9, 0.8), 0, item.def.size[0] / 2);
    }
  }

  /** Per physics step, so the amount of dust doesn't depend on frame rate. */
  step(sim: Simulation): void {
    this.rig.step(sim);
    const { truck } = sim;
    const body = truck.chassis.body;
    const amount = this.quality.particles;
    // Exhaust: a lazy tick-over, thicker when working hard.
    const driving = sim.phase !== 'loading';
    const work = driving ? truck.throttle : 0;
    if (driving && Math.random() < (0.05 + work * 0.16) * amount) {
      const { x, y, z } = this.truck.exhaust;
      const p = body.getWorldPoint({ x, y });
      const v = body.getLinearVelocity();
      const a = body.getAngle();
      this.particles.puff('smoke', p.x, p.y, v.x * 0.55 - Math.cos(a) * (0.8 + work * 1.6), v.y * 0.3 - Math.sin(a) + 0.2, 0.13 + work * 0.14, 0.16 + work * 0.26, z);
    }
    if (sim.boat) this.stepBoat(sim);
    if (sim.plane && driving) this.stepPlane(sim);
    if (!driving) return;
    truck.axles.forEach((axle, i) => {
      const p = axle.tracked.body.getPosition();
      const slip = Math.abs(axle.slip);
      this.skids.draw(i, p.x, axle.grounded && slip > 1.8 && !sim.route.spans.some((s) => p.x > s.from && p.x < s.to) ? Math.min(0.35 + slip / 14, 1) : 0, sim.route);
      if (!axle.grounded) return;
      const ground = p.y - truck.spec.wheelRadius + 0.05;
      const zone = sim.route.zoneAt(p.x)?.kind;
      if (zone === 'mud') {
        const stir = Math.min((Math.abs(truck.forwardSpeed) + slip) / 14, 1);
        if (Math.random() < stir * 0.3 * amount) this.particles.puff('mud', p.x - 0.3, ground, truck.forwardSpeed * 0.2 - Math.sign(axle.slip) * Math.min(slip * 0.35, 3), 1.6 + Math.random() * 2.4, 0.14, 0.9, 1.2);
        return;
      }
      if (zone === 'ice') return;
      if (slip > 1.5 && Math.random() < Math.min(slip / 25, 0.35) * amount) {
        const v = -Math.sign(axle.slip) * Math.min(slip * 0.3, 3);
        this.particles.puff('dust', p.x, ground, v, 0.4 + Math.random(), 0.5, 0.34);
      }
      // Fine road dust trails behind at speed.
      const speed = Math.abs(truck.forwardSpeed);
      if (speed > 7 && Math.random() < Math.min((speed - 7) / 90, 0.12) * amount * ({ 'Loose gravel': 3.5, 'Forest track': 2, 'Sandy tarmac': 2.4, 'Broken tarmac': 2.2, 'Packed snow': 2 }[sim.route.delivery?.surface.name ?? ''] ?? 1)) this.particles.puff('dust', p.x - 0.3, ground, speed * 0.25, 0.35, 0.42, 0.16);
    });
  }

  /** How thick the fog or the dark is. Thin enough in the yard to see what you're lifting. */
  private murkiness(sim: Simulation): number {
    const m = sim.job?.modifier;
    if (m !== 'fog' && m !== 'night') return 0;
    // Pilots need to see birds. There is still a moon.
    return sim.phase === 'loading' || this.hour !== null ? (m === 'fog' ? 0.3 : 0) : sim.plane ? 0.4 : sim.finished ? 0.5 : 1;
  }

  private hourOf(sim: Simulation): number {
    if (this.hour !== null) return this.hour;
    // The day wears on as you drive. Deliveries end in evening sun, the test track at dusk.
    return sim.route.delivery ? 0.12 + sim.progress * 1.1 : 0.6 + sim.progress * 1.5;
  }

  private groundShadows(sim: Simulation, alpha: number): void {
    const { contact } = this;
    contact.begin();
    const add = (x: number, ...rest: [number, number, number, number, number]): void => {
      if (!sim.hazards.gone(x) && (!sim.route.sea || x < sim.route.sea.quay[0])) contact.add(sim.route, x, ...rest);
    };
    const { spec } = sim.truck;
    const heavy = standsFor(spec.id) !== 'pickup';
    const c = sim.truck.chassis.pose(alpha);
    if (sim.plane) {
      // Its shadow on the ground is the best altimeter there is.
      const y = sim.route.heightAt(c.x);
      const k = Math.max(1 - (c.y - y) / 60, 0);
      add(c.x + (spec.rear + spec.nose) / 2, y, 0, (spec.nose - spec.rear) * (1.1 + (1 - k) * 0.3), 4 + (1 - k) * 2, 0.6 * k);
    } else if (!sim.boat) add(c.x + (spec.rear + spec.nose) / 2, c.y - (heavy ? 1.3 : 0.95), 0, (spec.nose - spec.rear) * 1.29, heavy ? 3.6 : 3, 0.62);
    const t = sim.truck.trailer?.pose(alpha);
    if (t) add(t.x + (spec.bed.from + spec.bed.to) / 2 - 0.6, t.y - 1.3, 0, (spec.bed.to - spec.bed.from) * 1.05, 3.6, 0.55);
    for (const axle of sim.truck.axles) {
      const p = axle.tracked.pose(alpha);
      add(p.x, p.y - spec.wheelRadius, 0, spec.wheelRadius * 2.74, heavy ? 3.1 : 2.5, 0.75);
    }
    for (const item of sim.cargo) {
      const p = item.tracked.pose(alpha);
      const [w, h] = item.def.size;
      const cos = Math.abs(Math.cos(p.angle));
      const sin = Math.abs(Math.sin(p.angle));
      add(p.x, p.y - (cos * h + sin * w) / 2, this.cargo.depthOf(item), (cos * w + sin * h) * 1.35, 1.35, 0.7);
    }
    contact.end();
  }

  private light(sim: Simulation, dt: number): void {
    const target = this.hourOf(sim);
    this.mood.set(this.mood.hour + (target - this.mood.hour) * (1 - Math.exp(-1.6 * dt)));
    this.mood.gloom = this.world instanceof WorldView ? (this.world.heavens?.gloom ?? 0) : 0;
    const m = this.mood;
    shared.time.value = this.time;
    shared.lamps.value = m.lamps;
    this.sun.color.copy(m.sunColour);
    this.sun.intensity = m.sunPower;
    this.fog.color.copy(m.haze);
    this.scene.environment = this.skyLight.at(m.hour);
    this.scene.environmentIntensity = m.envPower;
    this.renderer.toneMappingExposure = m.exposure;
  }

  /** Something to look at instead of the truck in play: the whole base, or the truck up close. */
  focus: { readonly x: number; readonly y: number; readonly distance: number } | null = null;
  private lastFocus = { x: 0, y: 0, distance: 20 };
  private focusing = 0;

  /** Jump to the focus instead of gliding. */
  settleFocus(): void {
    this.focusing = this.focus ? 1 : 0;
    if (this.focus) this.lastFocus = { ...this.focus };
  }

  private framed<V extends { x: number; y: number; distance: number }>(view: V, dt: number): V {
    const ease = this.calm ? 1 : 1 - Math.exp(-5 * dt);
    this.focusing += ((this.focus ? 1 : 0) - this.focusing) * ease;
    if (this.focus) for (const k of ['x', 'y', 'distance'] as const) this.lastFocus[k] += (this.focus[k] - this.lastFocus[k]) * ease;
    if (this.focusing < 0.001) return view;
    const k = this.focusing;
    const f = this.lastFocus;
    return { ...view, x: view.x + (f.x - view.x) * k, y: view.y + (f.y - view.y) * k, distance: view.distance + (f.distance - view.distance) * k };
  }

  /** Camera distance that fits this many metres across the screen, or this many up and down. */
  distanceFor(width: number, height: number): number {
    const tan = Math.tan((FOV * Math.PI) / 360);
    return Math.max(width / (2 * tan * this.camera.aspect), height / (2 * tan));
  }

  render(sim: Simulation, alpha: number, dt: number): void {
    if (this.lost) return;
    this.time += dt;
    this.light(sim, dt);
    this.truck.update(sim.truck, alpha, dt, this.mood.lamps);
    this.beam.intensity = this.mood.lamps * 90;
    // A truck parked in another vehicle's yard has no business with its crane.
    const crane = sim.phase === 'loading' && standsFor(sim.vehicle) === sim.route.delivery?.vehicle ? sim.crane : null;
    if (this.world instanceof WorldView) this.world.hazards.update(sim.hazards, this.time, alpha, dt);
    this.cargo.update(dt, alpha, crane?.candidate ?? null, sim.cargo, sim.odd, this.time);
    if (this.ornament) wiggle(this.ornament.group, this.ornament.id, sim.truck.forwardSpeed, sim.truck.chassis.body.getLinearVelocity().y, this.time, dt);
    this.cargo.showLanding(crane?.held ?? null, crane?.landing ?? null, alpha);
    this.cargo.showStraps(sim.truck, alpha);
    this.groundShadows(sim, alpha);
    const view = this.framed(this.rig.view(alpha), dt);
    // Narrow screens pull back so the same stretch of road stays visible.
    const fit = sim.phase === 'loading' ? 1 : Math.max(1, 1.55 / this.camera.aspect);
    const distance = view.distance * fit * this.closeness;
    const width = 2 * distance * Math.tan((FOV * Math.PI) / 360) * this.camera.aspect;
    this.shift += (this.menuShift - this.shift) * (1 - Math.exp(-6 * dt));
    const lookX = view.x - this.shift * width;
    const lookY = view.y + LOOK_LIFT * (this.closeness < 1 ? 0.35 : 1) + view.dip;
    this.camera.position.set(lookX, lookY + this.tuning.camera.height * Math.min(distance / 20, 1), distance);
    this.camera.lookAt(lookX, lookY, 0);
    const kind = sim.job?.modifier;
    const body = sim.truck.chassis.pose(alpha);
    const { spec } = sim.truck;
    this.murk.update(kind === 'fog' || kind === 'night' ? kind : null, this.murkiness(sim), this.mood, { x: body.x + (spec.nose + spec.rear) / 2, y: body.y, angle: body.angle }, spec.nose - spec.rear, this.camera.position, dt);
    this.world?.update(this.mood, this.time, this.camera.position, crane, alpha);
    if (this.world instanceof SeaWorld) this.world.live(sim, this.mood, this.time, alpha, dt, this.camera.position, new THREE.Vector3(lookX, lookY, 0));
    if (this.world instanceof WorldView && this.world.heavens && sim.skies) {
      this.world.heavens.update(sim.skies, this.mood, this.time, dt, this.camera.position, new THREE.Vector3(lookX, lookY, 0));
      this.scene.environmentIntensity *= 1 + this.world.heavens.flash * 2;
    }
    this.placeSun(view.x, view.y);
    for (const c of this.world?.chimneys ?? []) {
      if (Math.abs(c.x - view.x) < 60 && Math.random() < dt * 2.2 * this.quality.particles) this.particles.puff('haze', c.x, c.y, 0.5, 0.75, 0.6, 0.3, c.z);
    }
    const pixels = this.renderer.domElement.height / (2 * Math.tan((FOV * Math.PI) / 360));
    this.particles.update(dt, pixels, this.mood);
    this.chunks.update(dt, sim);
    if (this.colliders) this.updateColliders(sim, this.colliders);
    this.renderer.info.reset();
    if (this.world instanceof SeaWorld) {
      const flash = this.world.lightning;
      this.scene.environmentIntensity = this.mood.envPower * (1 + flash * 2.2);
      this.camera.updateMatrixWorld();
      this.world.reflect(this.renderer, this.scene, this.camera, [this.truck.group, this.cargo.group], this.quality.mirror);
    }
    if (this.post) this.post.render(this.mood.exposure, this.time);
    else this.renderer.render(this.scene, this.camera);
    this.retired.splice(0).forEach(disposeAll);
  }

  /** Moves the sun with the camera in whole shadow texels, so edges don't crawl. */
  private placeSun(x: number, y: number): void {
    const offset = this.mood.sun.clone().multiplyScalar(75);
    const basis = new THREE.Matrix4().lookAt(offset, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    const texel = (this.span * 2) / this.sun.shadow.mapSize.x;
    const p = new THREE.Vector3(x, y, -7).applyMatrix4(basis.clone().transpose());
    p.x = Math.round(p.x / texel) * texel;
    p.y = Math.round(p.y / texel) * texel;
    p.applyMatrix4(basis);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).add(offset);
  }

  /** For the debug panel. */
  get drawCalls(): string {
    const { calls, triangles } = this.renderer.info.render;
    return `${calls} calls, ${(triangles / 1000).toFixed(0)}k triangles`;
  }

  /** What is held on the graphics card. */
  get held(): { geometries: number; textures: number; programs: number } {
    const { memory, programs } = this.renderer.info;
    return { geometries: memory.geometries, textures: memory.textures, programs: programs?.length ?? 0 };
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

  /** Phones take the graphics memory away from tabs in the background. Three uploads meshes and textures again, the rest is done here. */
  onContext(lost: () => void, back: () => void): void {
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      lost();
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.skyLight.relight();
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.setQuality(this.quality.name);
      this.lost = false;
      back();
    });
  }
}
