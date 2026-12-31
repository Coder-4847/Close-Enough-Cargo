import * as THREE from 'three';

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
