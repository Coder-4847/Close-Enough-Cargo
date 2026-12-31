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

/** Everything on a route apart from the truck and its cargo. */
export class WorldView {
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

  dispose(): void {
    disposeAll(this.group);
  }
}

export function disposeAll(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) && !(o instanceof THREE.LineSegments)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.Material[]) {
      const { map } = m as THREE.MeshStandardMaterial;
      // Downloaded textures are shared, so only pictures drawn in code go.
      if (map instanceof THREE.CanvasTexture) map.dispose();
      m.dispose();
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}
