import * as THREE from 'three';
import type { CargoKind } from '../config/cargo';
import type { CargoItem } from '../sim/Cargo';
import type { Pose } from '../physics/PhysicsWorld';
import { dress, itemUniforms, model, stageOf, type ItemUniforms, type Stage } from './cargoModels';
import { canvasTexture } from './textures';

interface ItemView {
  readonly item: CargoItem;
  readonly root: THREE.Group;
  readonly uniforms: ItemUniforms;
  readonly materials: Map<THREE.Material, THREE.Material>;
  stage: Stage | -1;
}

/** Draws every item at its state of repair, the grab highlight, and the drop ghost. */
export class CargoView {
  readonly group = new THREE.Group();
  private views: ItemView[] = [];
  private ghost: { kind: CargoKind; root: THREE.Group } | null = null;
  private readonly guide: THREE.Mesh;
  private readonly ghostMaterial = new THREE.MeshBasicMaterial({ color: '#fff6de', transparent: true, opacity: 0.42, depthWrite: false });

  constructor() {
    const dashes = canvasTexture(4, 32, (c) => {
      c.clearRect(0, 0, 4, 32);
      c.fillStyle = '#fff';
      c.fillRect(0, 0, 4, 17);
    });
    dashes.wrapT = THREE.RepeatWrapping;
    this.guide = new THREE.Mesh(
      new THREE.PlaneGeometry(0.045, 1),
      new THREE.MeshBasicMaterial({ color: '#fff6de', map: dashes, transparent: true, opacity: 0.85, depthTest: false }),
    );
    this.guide.visible = false;
    this.guide.renderOrder = 5;
    this.group.add(this.guide);
  }

  reset(cargo: readonly CargoItem[]): void {
    for (const v of this.views) {
      this.group.remove(v.root);
      for (const m of v.materials.values()) m.dispose();
    }
    this.views = cargo.map((item) => {
      const root = new THREE.Group();
      this.group.add(root);
      return { item, root, uniforms: itemUniforms(), materials: new Map(), stage: -1 };
    });
    this.showLanding(null, null);
  }

  /** Depth an item is drawn at, so its shadow can follow. */
  depthOf(item: CargoItem): number {
    return this.views.find((v) => v.item === item)?.root.position.z ?? 0;
  }

  update(dt: number, alpha: number, candidate: CargoItem | null): void {
    for (const v of this.views) {
      const { item, root } = v;
      const stage = stageOf(item.condition);
      if (stage !== v.stage) {
        v.stage = stage;
        root.clear();
        root.add(dress(model(item.kind, stage), v.uniforms, v.materials));
      }
      const p = item.tracked.pose(alpha);
      // Spilled items roll off towards the verge, clear of the road.
      const side = item.lost ? 2.75 : 0;
      root.position.set(p.x, p.y, root.position.z + (side - root.position.z) * (1 - Math.exp(-5 * dt)));
      root.rotation.z = p.angle;
      v.uniforms.uHurt.value = Math.min((1 - item.condition / 100) * 1.15, 1);
      const glow = item === candidate ? 1 : 0;
      v.uniforms.uGlow.value += (glow - v.uniforms.uGlow.value) * (1 - Math.exp(-16 * dt));
    }
  }

  showLanding(item: CargoItem | null, landing: Pose | null, alpha = 1): void {
    const on = item !== null && landing !== null;
    this.guide.visible = on;
    if (this.ghost && (!on || this.ghost.kind !== item.kind)) {
      this.group.remove(this.ghost.root);
      this.ghost = null;
    }
    if (!on) return;
    if (!this.ghost) {
      const root = model(item.kind, 0).clone(true);
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = this.ghostMaterial;
        o.castShadow = o.receiveShadow = false;
      });
      this.ghost = { kind: item.kind, root };
      this.group.add(root);
    }
    const p = item.tracked.pose(alpha);
    this.ghost.root.position.set(p.x, landing.y, 0);
    this.ghost.root.rotation.z = landing.angle;
    const length = p.y - landing.y;
    this.ghost.root.visible = length > 0.06;
    this.guide.visible = length > 0.3;
    this.guide.position.set(p.x, landing.y + length / 2, 1.05);
    this.guide.scale.y = Math.max(length, 0.01);
    ((this.guide.material as THREE.MeshBasicMaterial).map as THREE.Texture).repeat.y = Math.max(length * 3.2, 1);
  }
}
