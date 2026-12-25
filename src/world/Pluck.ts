import * as THREE from 'three';

/** One piece of a merged mesh: which of its triangles, and how it lies in the frame asked for. */
interface Piece { mesh: THREE.Mesh; tris: number[]; box: THREE.Box3; color: string }
/** Something taken out of the furniture, which is all one mesh: its triangles can be made to vanish and come back. */
export interface Plucked { /** In the frame asked for. */ box: THREE.Box3; color: THREE.Color; hide(): void; restore(): void }

const TINT_MAX = 1.5;

/** The triangles under `root` that lie wholly within `reach`, a box in the frame `to` (world -> frame), piece by piece as they hang together. */
function pieces(root: THREE.Object3D, to: THREE.Matrix4, reach: THREE.Box3): Piece[] {
  const all: Piece[] = []; const v = new THREE.Vector3(); const m = new THREE.Matrix4(); const box = new THREE.Box3(); root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh; const g = mesh.geometry; if (!mesh.isMesh || !g.index) return;
    if (!g.boundingBox) g.computeBoundingBox(); m.multiplyMatrices(to, mesh.matrixWorld); if (!box.copy(g.boundingBox!).applyMatrix4(m).intersectsBox(reach)) return;
    const p = g.getAttribute('position'); const { index } = g; const tint = g.getAttribute('tint'); const near = new Map<number, THREE.Vector3 | null>();
    const at = (i: number): THREE.Vector3 | null => { let q = near.get(i); if (q === undefined) { v.fromBufferAttribute(p, i).applyMatrix4(m); q = reach.containsPoint(v) ? v.clone() : null; near.set(i, q); } return q; };
    // Corners at the same place belong together, whatever triangle they are listed for.
    const parent = new Map<string, string>(); const root_ = (k: string): string => { let r = k; while (parent.get(r) !== r) r = parent.get(r)!; let c = k; while (parent.get(c) !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; } return r; };
    const key = (q: THREE.Vector3): string => { const k = `${Math.round(q.x * 2e4)},${Math.round(q.y * 2e4)},${Math.round(q.z * 2e4)}`; if (!parent.has(k)) parent.set(k, k); return k; };
    const found: [number, string][] = [];
    for (let t = 0; t < index.count; t += 3) {
      const a = at(index.getX(t)); if (!a) continue; const b = at(index.getX(t + 1)); const c = b && at(index.getX(t + 2)); if (!c) continue;
      const ka = root_(key(a)); parent.set(root_(key(b!)), ka); parent.set(root_(key(c)), ka); found.push([t, ka]);
    }
    const groups = new Map<string, Piece>();
    for (const [t, k] of found) {
      const r = root_(k); let one = groups.get(r);
      if (!one) { const i = index.getX(t); groups.set(r, one = { mesh, tris: [], box: new THREE.Box3(), color: tint ? [tint.getX(i), tint.getY(i), tint.getZ(i)].map((c) => c.toFixed(4)).join() : '' }); }
      one.tris.push(t); for (let j = 0; j < 3; j++) one.box.expandByPoint(near.get(index.getX(t + j))!);
    }
    all.push(...groups.values());
  });
  return all;
}

function pluck(list: Piece[]): Plucked {
  const box = new THREE.Box3(); for (const p of list) box.union(p.box);
  const [r, g, b] = (list[0]?.color || '0.2,0.05,0.04').split(',').map((c) => Number(c) * TINT_MAX); const kept: { index: THREE.BufferAttribute; t: number; was: number[] }[] = [];
  return {
    box, color: new THREE.Color(r, g, b),
    hide() { if (kept.length) return; for (const { mesh, tris } of list) { const index = mesh.geometry.index!; for (const t of tris) { const was = [index.getX(t), index.getX(t + 1), index.getX(t + 2)]; kept.push({ index, t, was }); index.setXYZ(t, was[0], was[0], was[0]); index.addUpdateRange(t, 3); } index.needsUpdate = true; } },
    restore() { for (const { index, t, was } of kept) { index.setXYZ(t, was[0], was[1], was[2]); index.addUpdateRange(t, 3); index.needsUpdate = true; } kept.length = 0; },
  };
}

/** Whatever lies within a box in the frame `frame` (frame -> world). */
export function pluckBox(root: THREE.Object3D, frame: THREE.Matrix4, box: THREE.Box3): Plucked { return pluck(pieces(root, frame.clone().invert(), box)); }

/** The book on the shelves nearest to where `ray` meets them: covers and spine of one colour, all of whose triangles are in reach, and the pages between them. The frame: x along the shelf, y up, spines toward -z. */
export function pluckBook(root: THREE.Object3D, frame: THREE.Matrix4, ray: THREE.Ray, front: number, half: number): Plucked | null {
  const to = frame.clone().invert(); const eye = ray.origin.clone().applyMatrix4(to); const way = ray.direction.clone().transformDirection(to); if (Math.abs(way.z) < 1e-3) return null;
  const at = eye.addScaledVector(way, (front - eye.z) / way.z); at.x = THREE.MathUtils.clamp(at.x, -half + 0.1, half - 0.1); at.y = THREE.MathUtils.clamp(at.y, 0.5, 2.0);
  const near = pieces(root, to, new THREE.Box3(at.clone().sub(new THREE.Vector3(0.34, 0.34, 0.05)), at.clone().add(new THREE.Vector3(0.34, 0.34, 0.30)))); const size = new THREE.Vector3(); const mid = new THREE.Vector3(); const books: { list: Piece[]; off: number }[] = [];
  const paper = near.filter((p) => p.tris.length <= 14);
  for (const color of new Set(near.map((p) => p.color))) {
    const own = near.filter((p) => p.color === color); if (own.reduce((n, p) => n + p.tris.length, 0) < 30) continue;
    const box = new THREE.Box3(); for (const p of own) box.union(p.box); box.getSize(size); if (size.y < 0.15 || size.x > 0.05 || size.x < 0.012 || size.z < 0.11 || size.z > 0.2) continue;
    const pages = paper.filter((p) => p.color !== color && box.clone().expandByScalar(0.001).containsBox(p.box)); if (pages.length !== 1) continue;
    box.getCenter(mid); books.push({ list: [...own, ...pages], off: Math.max(0, Math.abs(mid.x - at.x) - size.x / 2) + Math.max(0, Math.abs(mid.y - at.y) - size.y / 2) });
  }
  books.sort((a, b) => a.off - b.off); return books.length ? pluck(books[0].list) : null;
}

/** How high whatever is to be seen there reaches, within `half` of `at` and no farther up or down than `span`; null: nothing. */
export function tallest(root: THREE.Object3D, at: THREE.Vector3, half: number, span: number): number | null {
  const reach = new THREE.Box3(new THREE.Vector3(at.x - half, at.y - 0.03, at.z - half), new THREE.Vector3(at.x + half, at.y + span, at.z + half)); const box = new THREE.Box3(); const c = [0, 1, 2].map(() => new THREE.Vector3()); let top = -Infinity; root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh; const g = mesh.geometry; if (!mesh.isMesh || !g.index) return; if (!g.boundingBox) g.computeBoundingBox(); if (!box.copy(g.boundingBox!).applyMatrix4(mesh.matrixWorld).intersectsBox(reach)) return;
    const p = g.getAttribute('position'); const { index } = g;
    for (let t = 0; t < index.count; t += 3) {
      for (let k = 0; k < 3; k++) c[k].fromBufferAttribute(p, index.getX(t + k)).applyMatrix4(mesh.matrixWorld);
      box.setFromPoints(c); if (box.intersectsBox(reach)) { if (box.max.y <= reach.max.y) top = Math.max(top, box.max.y); else top = Math.max(top, reach.max.y); }
    }
  });
  return top === -Infinity ? null : top;
}
