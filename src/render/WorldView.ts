import * as THREE from 'three';
import type { Route } from '../sim/Route';
import type { Crane } from '../sim/Crane';
import type { Mood } from './mood';
import type { Quality } from './quality';
import { Heavens } from './air/Heavens';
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
  /** The sky, on flights. */
  readonly heavens: Heavens | null;
  private readonly plants: Plants;
  private readonly sky: Sky;

  constructor(private readonly route: Route, look: BaseLook) {
    const land = new Land(route);
    const base = route.heights.reduce((a, b) => a + b, 0) / route.heights.length;
    this.sky = new Sky(route.startX, route.endX, route.air ? base - 6 : base, route.delivery?.biome ?? 'valley');
    this.plants = new Plants(land);
    this.props = new Props(land);
    this.hazards = new HazardView(land);
    this.group.add(this.sky.group, buildGround(land), this.plants.group, this.props.group, this.hazards.group);
    this.heavens = route.air ? new Heavens(land, route, route.air) : null;
    if (this.heavens) this.group.add(this.heavens.group);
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
    this.heavens?.setAmount(q.particles);
  }

  update(mood: Mood, time: number, eye: THREE.Vector3, crane: Crane | null, alpha: number): void {
    this.sky.veil = this.heavens?.gloom ?? 0;
    this.sky.update(mood, time, eye);
    this.props.update(time);
    this.yard?.update(crane, alpha);
  }
}
