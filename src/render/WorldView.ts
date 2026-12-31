import * as THREE from 'three';
import type { Route } from '../sim/Route';
import type { Crane } from '../sim/Crane';
import type { Mood } from './mood';
import type { Quality } from './quality';
import { buildGround } from './world/ground';
import { Land } from './world/Land';
import { Plants } from './world/plants';
import { Props } from './world/props';
import { Sky } from './world/sky';
import { YardView } from './YardView';

/** Green Valley: everything on a route apart from the truck and its cargo. */
export class WorldView {
  readonly group = new THREE.Group();
  readonly yard: YardView | null;
  readonly props: Props;
  private readonly plants: Plants;
  private readonly sky: Sky;

  constructor(route: Route) {
    const land = new Land(route);
    const base = route.heights.reduce((a, b) => a + b, 0) / route.heights.length;
    this.sky = new Sky(route.startX, route.endX, base);
    this.plants = new Plants(land);
    this.props = new Props(land);
    this.yard = route.delivery ? new YardView(route, route.delivery) : null;
    this.group.add(this.sky.group, buildGround(land), this.plants.group, this.props.group);
    if (this.yard) this.group.add(this.yard.group);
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
    this.group.traverse((o) => {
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
}
