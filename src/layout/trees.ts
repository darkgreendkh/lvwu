import { roomByCourt } from './court';
import { HILL, onTemple, roomForTree } from './hill';
import { GROUNDS, groundHeight, houseDistance, pathDistance, rectDistance, shoreDistance } from './grounds';

const [PX, PZ] = GROUNDS.play.center;

/** Numbers in 0..1, the same row for the same seed. */
export function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Species = 'oak' | 'beech' | 'birch' | 'spruce' | 'pine';
export interface TreeSpot { x: number; z: number; height: number; conifer: boolean; species: Species; variant: 0 | 1 | 2 }

/** A fixed pseudo-random number in 0..1 for a place, independent of the order things are made in. */
export function chance(x: number, z: number, salt: number): number {
  return Math.abs(Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453) % 1;
}

/** Like grows with like: species come in groves. */
export function speciesAt(x: number, z: number, conifer: boolean): { species: Species; variant: 0 | 1 | 2 } {
  const grove = 0.5 + 0.35 * Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11 + 2) + 0.2 * Math.sin((x + z) * 0.07);
  const c = 0.6 * grove + 0.4 * chance(x, z, 1);
  const species = conifer ? (c > 0.52 ? 'spruce' : 'pine') : c > 0.58 ? 'birch' : c > 0.42 ? 'beech' : 'oak';
  return { species, variant: Math.floor(chance(x, z, 2) * 3) as 0 | 1 | 2 };
}

/** The wood grew round an earlier, almost round lake. Its trees stay where they stood, or the light on the house would no longer be true. */
function earlierShore(x: number, z: number): number {
  const a = Math.atan2(z - 34, x);
  return Math.hypot(x, z - 34) - 18 - 0.8 * Math.sin(2 * a + 1.1) - 0.45 * Math.sin(3 * a + 4.0) - 0.25 * Math.sin(5 * a + 2.2);
}

/** Set out by hand: by the pond, round the spring, in the temple's court and behind its hall. */
const PLANTED: readonly TreeSpot[] = HILL.trees.map(([species, variant, x, z, height]) => ({ species: species as Species, variant: variant as 0 | 1 | 2, x: x as number, z: z as number, height: height as number, conifer: species === 'pine' || species === 'spruce' }));
/** Whether the hills' trees beyond may stand there. */
export const clearOfTemple = (x: number, z: number): boolean => !onTemple(x, z, 3.2);

/** Seeded tree positions: none on paths, by the house, or in the view from the house over the lake. */
export function treeSpots(): TreeSpot[] {
  const rng = random(GROUNDS.seed);
  const out: TreeSpot[] = [];
  const blocked = (x: number, z: number, r: number): boolean =>
    rectDistance(GROUNDS.clearing, x, z) < 6.5 || earlierShore(x, z) < 5.2 || (Math.abs(x) < 13 && z > 0 && z < 17)
    || out.some((t) => Math.hypot(t.x - x, t.z - z) < (r < 45 ? 2.8 : 3.6));
  for (let i = 0; i < 9000 && out.length < 1100; i++) {
    const r = 12 + 118 * Math.pow(rng(), 0.7);
    const a = rng() * Math.PI * 2;
    const x = PX + Math.cos(a) * r;
    const z = PZ + Math.sin(a) * r;
    const keep = rng();
    if (blocked(x, z, r) || (r < 34 && keep > 0.45)) continue;
    const conifer = rng() < 0.35;
    out.push({ x, z, conifer, height: (conifer ? 9 : 7) + rng() * 5, ...speciesAt(x, z, conifer) });
  }
  // The house reaches a little farther now, and so does the lake: the trees in their way are gone, and those on the path. A few stand on the headland.
  // Behind the gate the clearings are bare, and what stands before the temple stays low enough to look over.
  return [...out.filter((t) => houseDistance(t.x, t.z) > 5.4 && shoreDistance(t.x, t.z) > 1 && pathDistance(t.x, t.z) > GROUNDS.loop.halfWidth + 0.45 && roomByCourt(t.x, t.z))
    .flatMap((t) => { const room = roomForTree(t.x, t.z, groundHeight(t.x, t.z)); return room > 0 ? [room < t.height ? { ...t, height: room } : t] : []; }),
    ...PLANTED,
    ...GROUNDS.headlandTrees.map((t) => ({ ...t, ...speciesAt(t.x, t.z, t.conifer) }))];
}

/** The few wild cherries: broadleaf trees near the house or the shore, well apart. White in spring, like the others for the rest of the year. */
export function blossoming(trees: TreeSpot[]): Set<TreeSpot> {
  const out: TreeSpot[] = [];
  const near = trees.filter((t) => !t.conifer && t.species !== 'birch' && Math.min(houseDistance(t.x, t.z), shoreDistance(t.x, t.z)) < 10.5 && Math.hypot(t.x - PX, t.z - PZ) < 45);
  for (const t of near.sort((a, b) => houseDistance(a.x, a.z) - houseDistance(b.x, b.z))) if (out.length < 8 && out.every((o) => Math.hypot(o.x - t.x, o.z - t.z) > 10)) out.push(t);
  return new Set(out);
}
