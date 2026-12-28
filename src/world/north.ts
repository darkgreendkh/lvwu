import * as THREE from 'three';
import { OUTER } from '../layout/house';
import { behindHouse } from './rooms';

/** A round patch of ground: x, z and radius. */
export type Spot = [x: number, z: number, r: number];
/** A mesh that stands wholly north of the house, and the ground it covers. */
export interface Northern { mesh: THREE.Mesh; spots: Spot[] }

const CELL = 0.5; const SPARE = 0.05;

/** Porch, path and gate among `roots`: whatever lies wholly outside the north wall, half a metre at a time, as one mesh often holds parts of all three. */
export function northOf(roots: THREE.Object3D[]): Northern[] {
  const out: Northern[] = []; const p = new THREE.Vector3(); const box = new THREE.Box3();
  for (const root of roots) root.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (!(box.setFromObject(mesh).max.z < OUTER.z0 + 0.06)) return;
    const at = mesh.geometry.getAttribute('position'); const cells = new Map<string, [number, number, number, number]>();
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; const c = cells.get(key);
      if (c) { c[0] = Math.min(c[0], p.x); c[1] = Math.min(c[1], p.z); c[2] = Math.max(c[2], p.x); c[3] = Math.max(c[3], p.z); } else cells.set(key, [p.x, p.z, p.x, p.z]);
    }
    // A long board has corners only: walk its whole box where there are few of them.
    if (at.count < 400) for (let x = box.min.x; x <= box.max.x + CELL; x += CELL) for (let z = box.min.z; z <= box.max.z + CELL; z += CELL) { const a = Math.min(x, box.max.x); const b = Math.min(z, box.max.z); cells.set(`b${a},${b}`, [a, b, a, b]); }
    out.push({ mesh, spots: [...cells.values()].map(([x0, z0, x1, z1]) => [(x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + SPARE]) });
  });
  return out;
}

/** From the lake the house stands before most of it. `looking`: somebody is, rather than a light or a mirror being made ready. */
export function hideNorth(things: Northern[], eye: THREE.Vector3, looking: boolean, shut: boolean): void {
  const may = looking && eye.z > OUTER.z0;
  for (const { mesh, spots } of things) mesh.visible = !(may && spots.every(([x, z, r]) => behindHouse(eye, x, z, r, shut)));
}
