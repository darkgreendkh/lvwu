import * as THREE from 'three';
import type { SeatSpec } from './Seat';

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);

export type Rests = 'chair' | 'sofa' | 'side' | 'bed' | 'lounge' | 'ground' | 'edge' | 'lean' | 'row' | 'squat' | 'bend';
/** A way to rest, told from the seat: its place is the origin, and one faces -z there. */
export interface Posture {
  readonly kind: Rests;
  /** How far the hips are turned from the way the seat faces. */
  readonly yaw: number;
  /** Between the hip joints; between the eyes. */
  readonly hips: V3; readonly eye: V3;
  /** Left and right ankle; how far the toes point up, and out. */
  readonly feet: readonly [V3, V3]; readonly pitch: number; readonly out: number;
  /** The same for the right foot, where it is not like the left one. */
  readonly pitchR?: number;
  /** Lying on the back, 0..1. */
  readonly lie: number;
  /** Where the shoes stand meanwhile, and which way they point, when they are taken off. */
  readonly off?: { readonly at: V3; readonly yaw: number };
  /** The feet hang down to the lake. */
  readonly dips?: boolean;
}

/** Over the ground: an ankle whose foot lies flat. Over what one sits on: the hip joints. */
const ANKLE = 0.075; const HIP = 0.085;
const RAD = Math.PI / 180;
/** How far the eyes are above and ahead of the hip joints. */
const EYES: Record<Rests, readonly [up: number, ahead: number]> = { chair: [0.642, 0.14], sofa: [0.63, -0.01], side: [0.64, 0.18], bed: [0.325, -0.512], lounge: [0.463, -0.41], ground: [0.61, 0.29], edge: [0.637, 0.21], lean: [0.585, 0.37], row: [0.63, 0.24], squat: [0.45, 0.525], bend: [0.445, 0.535] };

export function posture(kind: Rests, hips: V3, feet: readonly [V3, V3], o: { yaw?: number; pitch?: number; pitchR?: number; out?: number; lie?: number; off?: Posture['off']; dips?: boolean } = {}): Posture {
  const yaw = o.yaw ?? 0; const [up, ahead] = EYES[kind]; return { kind, yaw, hips, eye: V(hips.x - Math.sin(yaw) * ahead, hips.y + up, hips.z - Math.cos(yaw) * ahead), feet, pitch: (o.pitch ?? 0) * RAD, pitchR: o.pitchR === undefined ? undefined : o.pitchR * RAD, out: (o.out ?? 8) * RAD, lie: o.lie ?? 0, off: o.off, dips: o.dips };
}

/** On a chair: the seat this high above the floor. */
export const onChair = (h: number): Posture => posture('chair', V(0, HIP, 0.05), [V(-0.11, ANKLE - h, -0.32), V(0.12, ANKLE - h, -0.38)]);
/** `deep`: how much farther ahead than in an armchair one has to sit for the knees to clear the front. */
export const onSofa = (h: number, deep = 0): Posture => posture('sofa', V(0, HIP - 0.015, 0.10 - deep), [V(-0.12, ANKLE - h, -0.35 - deep), V(0.13, ANKLE - h, -0.26 - deep)], { out: 10 });
/** On the edge of a bed or a lounger, facing away from it. `side`: 1 right, -1 left of whoever lies there; `half`: half its width. */
export const onSide = (h: number, half: number, side: number, along: number): Posture => {
  const x = side * (half - 0.16); const f = side * (half + 0.24); return posture('side', V(x, HIP, along), side > 0 ? [V(f, ANKLE - h, along - 0.11), V(f + 0.05, ANKLE - h, along + 0.12)] : [V(f, ANKLE - h, along + 0.11), V(f - 0.05, ANKLE - h, along - 0.12)], { yaw: -side * Math.PI / 2 });
};
/** On the back in a bed, the head on the pillows. `x`: how far to the right; `side`: how one sat on its edge before, where the shoes stay. */
export const inBed = (x: number, side?: Posture): Posture => posture('bed', V(x, 0.095, 0.13), [V(x - 0.11, 0.075, 0.13 - 0.74), V(x + 0.13, 0.075, 0.13 - 0.74)], { pitch: 62, out: 22, lie: 1, off: side && { at: side.feet[0].clone().add(side.feet[1]).multiplyScalar(0.5).setY(side.feet[0].y - ANKLE), yaw: side.yaw } });
export const onLounger = (): Posture => posture('lounge', V(0, 0.09, 0.09), [V(-0.09, 0.075, -0.65), V(0.11, 0.075, -0.645)], { pitch: 64, out: 20, lie: 0.75 });
/** On the ground, knees drawn up. The feet stay where they are. */
export const onGround = (): Posture => posture('ground', V(0, 0.09, 0.40), [V(-0.10, ANKLE, -0.04), V(0.10, ANKLE, 0.0)]);
/** On an edge, legs over it. The edge is at z = 0; the ground beneath is `drop` lower. `lake`: it is the lake; then the shoes stand to the right (1) or to the left (-1). */
export const onEdge = (drop: number, over = 0, lake?: 1 | -1): Posture => {
  const hang = drop + over > 0.44; const y = hang ? over - 0.335 : ANKLE - drop; const z = hang ? -0.13 : -0.07 - Math.sqrt(Math.max(0, 0.37 ** 2 - (over + 0.06 - y) ** 2)) * 0.9;
  return posture('edge', V(0, over + HIP, 0.27), [V(-0.10, y, z), V(0.11, y - (hang ? 0.012 : 0), z - 0.03)], { pitch: hang ? -24 : 0, out: 6, dips: lake !== undefined, off: lake && { at: V(lake * 0.44, 0, 0.32), yaw: -0.14 * lake } });
};
/** The same way of resting somewhere else. */
export const moved = (p: Posture, by: V3): Posture => { const at = (v: V3): V3 => v.clone().add(by); return { ...p, hips: at(p.hips), eye: at(p.eye), feet: [at(p.feet[0]), at(p.feet[1])], off: p.off && { at: at(p.off.at), yaw: p.off.yaw } }; };
/** Forearms on a rail. The feet stand at the origin, the rail is 0.40 ahead. */
export const atRail = (): Posture => posture('lean', V(0, 0.835, 0.03), [V(-0.10, ANKLE, 0.05), V(0.11, ANKLE, -0.04)]);
/** Down on the right knee, or bent over, to get at something in front. */
export const squatting = (): Posture => posture('squat', V(0, 0.43, 0.10), [V(-0.13, ANKLE, -0.17), V(0.11, 0.115, 0.44)], { out: 6, pitchR: -66 });
export const bending = (): Posture => posture('bend', V(0, 0.755, 0.13), [V(-0.11, ANKLE, -0.10), V(0.12, ANKLE, 0.10)]);
/** On the thwart of the boat, feet against its ribs. */
export const inBoat = (): Posture => posture('row', V(0, HIP, -0.06), [V(-0.13, -0.13, -0.60), V(0.13, -0.13, -0.60)], { pitch: 28 });

/** Where one stands before sitting down there, and how one rests. */
export interface Place { readonly stand: V3; readonly rests: readonly Posture[] }

/** How a stretch of sitting down has gone, 0..1: over to the seat, and down onto it. */
export const over = (u: number): number => THREE.MathUtils.smoothstep(u, 0, 0.95);
export const down = (u: number): number => THREE.MathUtils.smoothstep(u, 0.14, 1);

/** From the seat's own terms to the world's. */
export function outOf(seat: Pick<SeatSpec, 'position' | 'yaw'>, p: V3, out: V3): V3 { const c = Math.cos(seat.yaw); const s = Math.sin(seat.yaw); return out.set(seat.position.x + c * p.x + s * p.z, seat.position.y + p.y, seat.position.z - s * p.x + c * p.z); }
export function into(seat: Pick<SeatSpec, 'position' | 'yaw'>, p: V3, out: V3): V3 { const c = Math.cos(seat.yaw); const s = Math.sin(seat.yaw); const x = p.x - seat.position.x; const z = p.z - seat.position.z; return out.set(c * x - s * z, p.y - seat.position.y, s * x + c * z); }

/** Where the shoes stand while one has them off, in the world; null while they are worn. `boots`: it is winter, and nobody takes them off for the lake. */
export function barefoot({ seat, from, to, u }: { seat: Pick<SeatSpec, 'position' | 'yaw'>; from: Posture | null; to: Posture; u: number }, boots: boolean): { at: V3; yaw: number } | null {
  const has = (p: Posture | null): boolean => !!p?.off && !(boots && p.dips); const before = has(from); const after = has(to); const off = after && (before || u > (from ? 0.06 : 0.5)) ? to.off! : before && !after && u < 0.5 ? from!.off! : null;
  return off && { at: outOf(seat, off.at, new THREE.Vector3()), yaw: seat.yaw + off.yaw };
}
