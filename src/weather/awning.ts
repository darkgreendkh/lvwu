import * as THREE from 'three';
import { expandHouse } from '../layout/house';

/** The frame on the terrace (blender/terrace.py `awning`): the cloth runs under its side beams, falling toward the lake. */
const frame = expandHouse().furniture.find((f) => f.type === 'awning')!;
const [W, H, D] = frame.size;
/** How far the rails fall over the whole depth. */
export const FALL = 0.18;
export const SPAN = {
  x0: frame.base[0] - W / 2 + 0.1, x1: frame.base[0] + W / 2 - 0.1,
  z0: frame.base[2] - D / 2 + 0.09, z1: frame.base[2] + D / 2 - 0.09,
  /** Where the cloth hangs from at its high, northern end. */
  top: frame.base[1] + H - 0.12,
};
const SLOPE = FALL / D;

/** The cloth as every shader sees it. */
export const AWNING = {
  /** Plan rectangle the open cloth covers. */
  area: { value: new THREE.Vector4(SPAN.x0, SPAN.z0, SPAN.x1, SPAN.z1) },
  /** z the cloth reaches right now (SPAN.z0 = pushed together), its height at z0, its slope, and how dry and bare the boards under it have become, 0..1. */
  state: { value: new THREE.Vector4(SPAN.z0, SPAN.top, SLOPE, 0) },
};

/** Height of the cloth's rails above a spot. */
export const clothAt = (z: number): number => SPAN.top - SLOPE * (z - SPAN.z0);

/** Whether the cloth, out as far as it is now, hangs over a point. */
export function underCloth(p: THREE.Vector3Like): boolean {
  return p.x > SPAN.x0 && p.x < SPAN.x1 && p.z > SPAN.z0 && p.z < AWNING.state.value.x && p.y < clothAt(p.z) - 0.05;
}

/** Whether a point lies in the rectangle the open cloth keeps dry. */
export const overBoards = (p: THREE.Vector3Like): boolean => p.x > SPAN.x0 && p.x < SPAN.x1 && p.z > SPAN.z0 && p.z < SPAN.z1 && p.y < SPAN.top && p.y > SPAN.top - 3;

export const AWNING_GLSL = /* glsl */`
uniform vec4 awningArea; uniform vec4 awningState;
/** 0..1 how far inside the cloth's rectangle a spot below it lies, its far edge at \`z1\`, soft over \`blur\` metres. */
float clothOver(vec3 p, float z1, float blur) {
  if (p.y > awningState.y - 0.05 - awningState.z * (p.z - awningArea.y) || p.y < awningState.y - 3.2) return 0.0;
  vec2 lo = smoothstep(vec2(-blur), vec2(blur), p.xz - awningArea.xy); vec2 hi = smoothstep(vec2(-blur), vec2(blur), vec2(awningArea.z, z1) - p.xz);
  return lo.x * lo.y * hi.x * hi.y;
}
/** Dried off or bare of snow, 0..1. */
float clothDry(vec3 p) { return awningState.w * clothOver(p, awningArea.w, 0.12); }
/** Share of the sky's light the open cloth lets through. */
float clothShade(vec3 p) { return awningState.x < awningArea.y + 0.3 ? 1.0 : 1.0 - 0.38 * clothOver(p, awningState.x, 0.55); }`;
