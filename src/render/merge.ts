import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Joins every mesh under `group` that shares a material into one, except below the named top nodes. Emptied nodes go. */
export function mergeStatic(group: THREE.Group, keep: ReadonlySet<string>): void {
  group.updateMatrixWorld(true);
  const lots = new Map<string, THREE.Mesh[]>();
  const nodes = group.children.filter((n) => !keep.has(n.name));
  for (const node of nodes) {
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const key = `${(mesh.material as THREE.Material).uuid}/${Object.keys(mesh.geometry.attributes).sort().join()}`;
      lots.set(key, [...(lots.get(key) ?? []), mesh]);
    });
  }
  group.remove(...nodes);
  const back = group.matrixWorld.clone().invert();
  for (const lot of lots.values()) {
    const first = lot[0];
    const geometry = mergeGeometries(lot.map((m) => m.geometry.clone().applyMatrix4(back.clone().multiply(m.matrixWorld))));
    if (!geometry) throw new Error(`cannot join the ${(first.material as THREE.Material).name} parts`);
    const mesh = new THREE.Mesh(geometry, first.material);
    mesh.name = (first.material as THREE.Material).name;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    group.add(mesh);
  }
}
