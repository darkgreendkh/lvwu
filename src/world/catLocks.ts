import * as THREE from 'three';

/** The cat's long hair, lock by lock, as blender/cat.py left it in cat-locks.bin. */
export interface Locks { asleep: THREE.BufferGeometry; awake: THREE.BufferGeometry; map: THREE.Texture }

/** Places along a lock from root to tip; how it widens and narrows there. */
const STEPS = 4; const WIDTHS = Array.from({ length: STEPS }, (_, i) => 0.75 + 0.35 * Math.sin(i / (STEPS - 1) * 3.1));

/** Makes a bent strip of each lock. The first part of them, however small, is spread over the whole cat. */
function strips(b: ArrayBuffer, from: number): { geometry: THREE.BufferGeometry; end: number } {
  const n = new DataView(b).getUint32(from, true); let at = from + 4; const take = (k: number, size: number): number => { const was = at; at += n * k * size; return was; };
  const line = new Int16Array(b.slice(take(STEPS * 3, 2), at)); const shape = new Int16Array(b.slice(take(2, 2), at)); const face = new Int8Array(b, take(3, 1), n * 3); const tint = new Uint8Array(b, take(3, 1), n * 3); const cut = new Uint8Array(b, take(1, 1), n); const bones = new Uint8Array(b, take(4, 1), n * 4); const pull = new Uint8Array(b, take(4, 1), n * 4);
  const corners = n * STEPS * 2; const position = new Float32Array(corners * 3); const normal = new Int8Array(corners * 4); const uv = new Float32Array(corners * 2); const color = new Uint16Array(corners * 4); const skinIndex = new Uint8Array(corners * 4); const skinWeight = new Uint8Array(corners * 4); const index = new Uint32Array(n * (STEPS - 1) * 6);
  const p = Array.from({ length: STEPS }, () => new THREE.Vector3()); const up = new THREE.Vector3(); const way = new THREE.Vector3(); const side = new THREE.Vector3(); const lean = new THREE.Vector3(); let v = 0; let t = 0;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < STEPS; k++) p[k].fromArray(line, (i * STEPS + k) * 3).multiplyScalar(1 / 32767);
    up.fromArray(face, i * 3).normalize(); const wide = shape[i * 2] * 1e-6; const roll = shape[i * 2 + 1] / 8000; const first = v; const left = ((cut[i] & 3) + 0.03) / 4; const right = ((cut[i] & 3) + 0.97) / 4; const turned = cut[i] > 3;
    for (let k = 0; k < STEPS; k++) {
      way.subVectors(p[Math.min(STEPS - 1, k + 1)], p[Math.max(0, k - 1)]).normalize(); side.crossVectors(way, up).normalize().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll)).normalize();
      for (const s of [-1, 1]) {
        p[k].toArray(position, v * 3); for (let c = 0; c < 3; c++) position[v * 3 + c] += side.getComponent(c) * s * wide * WIDTHS[k] / 2;
        lean.copy(up).addScaledVector(side, 0.35 * s).normalize(); for (let c = 0; c < 3; c++) { normal[v * 4 + c] = Math.round(lean.getComponent(c) * 127); color[v * 4 + c] = Math.round((tint[i * 3 + c] / 255) ** 2 * 65535); } color[v * 4 + 3] = 65535;
        uv[v * 2] = (s < 0) === turned ? right : left; uv[v * 2 + 1] = k / (STEPS - 1); for (let c = 0; c < 4; c++) { skinIndex[v * 4 + c] = bones[i * 4 + c]; skinWeight[v * 4 + c] = pull[i * 4 + c]; } v++;
      }
    }
    for (let k = 0; k < STEPS - 1; k++) { const a = first + k * 2; index.set([a, a + 1, a + 3, a, a + 3, a + 2], t); t += 6; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(color, 4, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4, true)); g.setIndex(new THREE.BufferAttribute(index, 1));
  return { geometry: g, end: at };
}

export function catLocks(b: ArrayBuffer, map: THREE.Texture): Locks {
  map.flipY = false; map.anisotropy = 8; const asleep = strips(b, 0); const awake = strips(b, asleep.end); return { asleep: asleep.geometry, awake: awake.geometry, map };
}
