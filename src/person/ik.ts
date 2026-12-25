import * as THREE from 'three';

type V3 = THREE.Vector3;
const d = new THREE.Vector3(); const n = new THREE.Vector3();

/** Within this share of its length a limb eases into being straight instead of snapping there. */
const EASE = 0.012;

/** Bends a limb of two pieces so that its end gets to `to`: where knee or elbow go (`mid`, on the side of `toward`) and where the end gets (`end`, short of `to` when that is too far). Returns how far that is. */
export function reach(from: V3, long: number, short: number, to: V3, toward: V3, mid: V3, end: V3): number {
  d.copy(to).sub(from); let far = d.length(); if (far < 1e-6) { d.set(0, -1, 0); far = 1e-6; } else d.divideScalar(far);
  const all = long + short; const soft = all * EASE; const most = all * 0.9995; let r = Math.max(far, Math.abs(long - short) * 1.02 + 1e-4);
  if (r > most - soft) r = most - soft * Math.exp(-(r - (most - soft)) / soft);
  n.copy(toward).addScaledVector(d, -toward.dot(d)); if (n.lengthSq() < 1e-10) n.set(Math.abs(d.x) < 0.9 ? 1 : 0, 0, Math.abs(d.x) < 0.9 ? 0 : 1).addScaledVector(d, -(Math.abs(d.x) < 0.9 ? d.x : d.z)); n.normalize();
  const c = THREE.MathUtils.clamp((long * long + r * r - short * short) / (2 * long * r), -1, 1);
  mid.copy(from).addScaledVector(d, long * c).addScaledVector(n, long * Math.sqrt(1 - c * c)); end.copy(from).addScaledVector(d, r); return Math.abs(far - r);
}
