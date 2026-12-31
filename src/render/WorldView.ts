import * as THREE from 'three';
import type { Route } from '../sim/Route';
import type { Crane } from '../sim/Crane';
import type { Mood } from './mood';
import type { Quality } from './quality';
import { HazardView } from './HazardView';
import { buildGround } from './world/ground';
import { Land } from './world/Land';
import { Plants } from './world/plants';
import { Props } from './world/props';
import { Sky } from './world/sky';
import { YardView, type BaseLook } from './YardView';

/** What the renderer needs from any scenery. */
export interface Scenery {
  readonly group: THREE.Group;
  readonly yard: YardView | null;
  readonly chimneys: readonly THREE.Vector3[];
  rebuildYard(look: BaseLook): THREE.Object3D | null;
  setQuality(q: Quality): void;
  update(mood: Mood, time: number, eye: THREE.Vector3, crane: Crane | null, alpha: number): void;
}

/** Everything on a road apart from the truck and its cargo. */
export class WorldView implements Scenery {
  readonly group = new THREE.Group();
  yard: YardView | null = null;
  readonly props: Props;
  readonly hazards: HazardView;
  private readonly plants: Plants;
  private readonly sky: Sky;

  constructor(private readonly route: Route, look: BaseLook) {
    const land = new Land(route);
    const base = route.heights.reduce((a, b) => a + b, 0) / route.heights.length;
    this.sky = new Sky(route.startX, route.endX, base, land.biome);
    this.plants = new Plants(land);
    this.props = new Props(land);
    this.hazards = new HazardView(land);
    this.group.add(this.sky.group, buildGround(land), this.plants.group, this.props.group, this.hazards.group);
    this.rebuildYard(look);
  }

  get chimneys(): readonly THREE.Vector3[] {
    return this.props.chimneys;
  }

  /** Puts up the base as it stands now. Returns the old one, to be thrown away once the new one is drawn. */
  rebuildYard(look: BaseLook): THREE.Object3D | null {
    if (!this.route.delivery) return null;
    const old = this.yard?.group ?? null;
    if (old) this.group.remove(old);
    this.yard = new YardView(this.route, this.route.delivery, look);
    this.group.add(this.yard.group);
    return old;
  }

  setQuality(q: Quality): void {
    this.plants.setQuality(q);
  }

  update(mood: Mood, time: number, eye: THREE.Vector3, crane: Crane | null, alpha: number): void {
    this.sky.update(mood, time, eye);
    this.props.update(time);
    this.yard?.update(crane, alpha);
  }
}
