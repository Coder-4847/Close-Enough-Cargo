import * as THREE from 'three';
import type { Crane } from '../../sim/Crane';
import type { Route } from '../../sim/Route';
import type { Simulation } from '../../sim/Simulation';
import type { Mood } from '../mood';
import type { Quality } from '../quality';
import type { Scenery } from '../WorldView';
import { Sky } from '../world/sky';
import { YardView, type BaseLook } from '../YardView';
import { Shore } from './Shore';
import { MIRROR, Water, type Palette } from './Water';
import { Weather } from './Weather';

const PALETTES: Record<'coral' | 'storm', Palette> = {
  coral: { deep: '#04506b', shallow: '#23b3a6', glow: '#58e0c4', foam: '#ffffff' },
  storm: { deep: '#0b2833', shallow: '#2f6b68', glow: '#58a898', foam: '#e8eef0' },
};

/** Everything on a crossing apart from the boat and its cargo. */
export class SeaWorld implements Scenery {
  readonly group = new THREE.Group();
  yard: YardView | null = null;
  readonly water: Water;
  readonly shore: Shore;
  private readonly sky: Sky;
  private readonly weather = new Weather();
  private flash = 0;
  private level = 0;
  private particles = 1;

  constructor(private readonly route: Route, look: BaseLook) {
    const biome = route.delivery?.biome === 'storm' ? 'storm' : 'coral';
    const palette = PALETTES[biome];
    this.sky = new Sky(route.startX, route.endX, route.sea?.level ?? 0, biome);
    this.water = new Water(route, palette);
    this.shore = new Shore(route, palette.deep);
    this.group.add(this.sky.group, this.shore.group, this.water.group, this.weather.group);
    this.show(this.shore.group);
    this.rebuildYard(look);
  }

  /** Lets the mirror see it. */
  private show(root: THREE.Object3D): void {
    root.traverse((o) => o.layers.enable(MIRROR));
  }

  /** `others` are the boat and its cargo. */
  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, others: readonly THREE.Object3D[], share: number): void {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(share).round();
    if (size.x > 0) others.forEach((o) => this.show(o));
    this.water.reflect(renderer, scene, camera, this.level, size.x, size.y);
  }

  get chimneys(): readonly THREE.Vector3[] {
    return this.shore.chimneys;
  }

  /** How bright the lightning is right now. */
  get lightning(): number {
    return this.flash;
  }

  rebuildYard(look: BaseLook): THREE.Object3D | null {
    if (!this.route.delivery) return null;
    const old = this.yard?.group ?? null;
    if (old) this.group.remove(old);
    this.yard = new YardView(this.route, this.route.delivery, look);
    this.show(this.yard.group);
    this.group.add(this.yard.group);
    return old;
  }

  setQuality(q: Quality): void {
    this.particles = q.particles;
  }

  reset(): void {
    this.water.calm();
  }

  live(sim: Simulation, mood: Mood, time: number, alpha: number, dt: number, eye: THREE.Vector3, target: THREE.Vector3): void {
    const { waters, boat } = sim;
    if (!waters || !boat) return;
    const { sea } = waters;
    this.level = sea.level;
    this.flash = this.weather.update(eye, target, sea.squallAt(target.x), sea.sinceBolt, Math.floor(sea.time / 7.3), this.particles, sea.level);
    this.water.update(sea, boat, mood, time, alpha, eye, dt, this.flash);
    this.shore.update(sea, waters.drifters, time, alpha, dt, eye);
  }

  update(mood: Mood, time: number, eye: THREE.Vector3, crane: Crane | null, alpha: number): void {
    this.sky.update(mood, time, eye);
    this.yard?.update(crane, alpha);
  }
}
