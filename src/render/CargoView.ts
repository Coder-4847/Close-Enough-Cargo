import * as THREE from 'three';
import type { CargoKind } from '../config/cargo';
import type { CargoItem } from '../sim/Cargo';
import { rbox } from './Baker';
import { plain } from './shading';
import { HALF, STRAP_COLOUR } from './truckKit';
import type { Craft } from '../sim/Truck';
import { HEAVY_HALF } from './HeavyView';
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

  /** Webbing over each tied item: across the top, then down to the rail on both sides. */
  private readonly straps = new THREE.Group();
  private readonly webbing = plain('#d8902c', 0.8);
  private readonly band = rbox(0.055, 1, 0.012, 0.004, 1);
  /** 0 to 5. */
  strapLevel = 0;

  constructor() {
    this.group.add(this.straps);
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
        root.userData.depth ??= depthOf(item.kind);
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

  /** Draws straps around whatever they still hold. */
  showStraps(truck: Craft, alpha: number): void {
    let used = 0;
    const place = (a: THREE.Vector3, b: THREE.Vector3): void => {
      let m = this.straps.children[used++] as THREE.Mesh | undefined;
      if (!m) {
        m = new THREE.Mesh(this.band, this.webbing);
        m.castShadow = true;
        this.straps.add(m);
      }
      m.visible = true;
      const d = b.clone().sub(a);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.scale.set(this.strapLevel >= 4 ? 1.5 : 1, d.length(), 1);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    const c = truck.deck.pose(alpha);
    const { bed, id } = truck.spec;
    const { hull, wing } = truck.spec;
    const half = wing ? (id === 'heavy' ? 1.36 : 1.02) : hull ? hull.beam - 0.1 : id === 'pickup' ? HALF : HEAVY_HALF;
    const anchor = wing ? 0.02 : hull ? hull.side : id === 'pickup' ? bed.wall : -0.12;
    const cos = Math.cos(c.angle);
    const sin = Math.sin(c.angle);
    for (const { item, root } of this.views) {
      if (!item.strap || item.lost) continue;
      const [w, h] = item.def.size;
      const p = item.tracked.pose(alpha);
      const depth = root.userData.depth as number;
      const up = Math.abs(Math.sin(p.angle)) > 0.7 ? w : h;
      const wide = Math.abs(Math.sin(p.angle)) > 0.7 ? h : w;
      const lean = p.angle - Math.round(p.angle / (Math.PI / 2)) * (Math.PI / 2);
      for (const side of wide > 3 ? [-0.38, 0, 0.38] : wide > 1.2 ? [-0.27, 0.27] : [0]) {
        const o = side * wide;
        const top = (z: number): THREE.Vector3 => new THREE.Vector3(p.x + o * Math.cos(lean) - (up / 2 + 0.01) * Math.sin(lean), p.y + o * Math.sin(lean) + (up / 2 + 0.01) * Math.cos(lean), z);
        // Anchored to the rail nearest the item.
        const localX = (p.x + o - c.x) * cos + (p.y - c.y) * sin;
        const ax = Math.min(Math.max(localX, bed.from + 0.15), bed.to - 0.12);
        const rail = (z: number): THREE.Vector3 => new THREE.Vector3(c.x + ax * cos - anchor * sin, c.y + ax * sin + anchor * cos, z);
        const over = Math.min(depth / 2 + 0.015, half);
        place(top(-over), top(over));
        place(rail(half - 0.02), top(over));
        place(rail(-half + 0.02), top(-over));
      }
    }
    for (let i = used; i < this.straps.children.length; i++) (this.straps.children[i] as THREE.Mesh).visible = false;
    if (used) this.webbing.color.set(STRAP_COLOUR[this.strapLevel] ?? '#d8902c');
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

const depths = new Map<CargoKind, number>();
/** Front-to-back size of an item's model. */
function depthOf(kind: CargoKind): number {
  let d = depths.get(kind);
  if (d === undefined) depths.set(kind, (d = new THREE.Box3().setFromObject(model(kind, 0)).getSize(new THREE.Vector3()).z));
  return d;
}
