import * as THREE from 'three';
import { GROUNDS, groundHeight, shoreDistance } from '../layout/grounds';
import { HILL, TEMPLE, inGrove, onTemple } from '../layout/hill';
import { groundCover } from '../outdoors/terrain';

/** From how far off each piece of the hill is drawn, metres; the rest (roofs, walls) always. `above`: also from anywhere higher than this. */
const FAR: Record<string, [upTo: number, above?: number]> = {
  'hill-ways': [55], 'hill-stair': [60], 'hill-tea': [48], 'hill-spring': [46], 'hill-lanterns': [60], 'tea-things': [16],
  'temple-court': [42, 16], 'temple-gate': [75], 'temple-hall': [70], 'temple-bell': [60], 'temple-house': [60], 'temple-things': [40], 'temple-striker': [40],
};

/** All that is built on the hill behind the gate, and what of it is worth drawing. */
export class Uphill {
  private readonly parts: { node: THREE.Object3D; box: THREE.Box3; upTo: number; above: number }[] = [];

  add(roots: THREE.Object3D[]): void {
    for (const root of roots) for (const node of root.children) { const [upTo, above] = FAR[node.name] ?? [0]; if (upTo) this.parts.push({ node, box: new THREE.Box3().setFromObject(node), upTo, above: above ?? 1e9 }); }
  }

  show(eye: THREE.Vector3, looking: boolean): void {
    for (const { node, box, upTo, above } of this.parts) node.visible = !looking || box.distanceToPoint(eye) < upTo || eye.y > above && eye.z < -40;
  }

  /** What the lake need not mirror. */
  get nodes(): THREE.Object3D[] { return this.parts.map((p) => p.node); }
}

/** Deep in the great hall eyes open wide. */
const inHall = (x: number, z: number): number => { const { hallZ } = HILL.temple; const d = Math.min(5.2 - Math.abs(x - TEMPLE.x), z - hallZ + 4, hallZ + 3 - z); return 1.6 * THREE.MathUtils.smoothstep(d, -0.5, 2); };
/** 0..1: how much darker than the open lawn it is round somebody up there: under bamboo and trees, not in the temple's court. By lamplight (`lamps`: how much of it) the hall is the brighter place. */
export const shadeUphill = (p: THREE.Vector3, lamps = 0): number => (onTemple(p.x, p.z) ? inHall(p.x, p.z) * (1 - lamps) - 0.35 * lamps * Math.min(1, inHall(p.x, p.z)) : Math.max(groundCover(p.x, p.z)[0], inGrove(p.x, p.z) ? 1 : 0));

/** 0..1: how far somebody stands within the lamplight of the great hall: all of it from the doorstep on. */
export const byHallLamps = (p: THREE.Vector3, lamps: number): number => (onTemple(p.x, p.z) ? lamps * THREE.MathUtils.smoothstep(Math.min(6.2 - Math.abs(p.x - TEMPLE.x), HILL.temple.hallZ + 6.2 - p.z), 0, 3) : 0);

const last = { at: new THREE.Vector3(1e9, 0, 0), hidden: false };
/** Whether the ground hides the lake from there. */
export function lakeBehindBank(feet: THREE.Vector3): boolean {
  if (feet.z > -14) return false; if (last.at.distanceToSquared(feet) < 0.16) return last.hidden;
  last.at.copy(feet); const [cx, cz] = GROUNDS.lake.center; const y = feet.y + 1.75; const w = GROUNDS.lake.waterY;
  // Along lines of sight to spots all over the water: one that clears the ground is enough.
  const clear = ([-20, -12, -5, 2, 9, 16, 24] as const).some((dx) => [-10, 0, 14].some((dz) => { const x1 = cx + dx; const z1 = cz + dz; for (let i = 1; i < 26; i++) { const t = (i / 26) ** 1.4; const x = feet.x + (x1 - feet.x) * t; const z = feet.z + (z1 - feet.z) * t; if (groundHeight(x, z) > y + (w - y) * t + 0.05 && shoreDistance(x, z) > 0.2) return false; } return true; }));
  return last.hidden = !clear;
}
