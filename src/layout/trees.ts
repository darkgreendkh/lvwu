import { GROUNDS, houseDistance, pathMask, shoreDistance } from './grounds';

const [PX, PZ] = GROUNDS.play.center;

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TreeSpot { x: number; z: number; height: number; conifer: boolean }

/** Seeded tree positions: none on paths, by the house, or in the view from the house over the lake. */
export function treeSpots(): TreeSpot[] {
  const rng = random(GROUNDS.seed);
  const out: TreeSpot[] = [];
  const blocked = (x: number, z: number, r: number): boolean =>
    houseDistance(x, z) < 6.5 || shoreDistance(x, z) < 5.2 || pathMask(x, z) > 0 || (Math.abs(x) < 13 && z > 0 && z < 17)
    || out.some((t) => Math.hypot(t.x - x, t.z - z) < (r < 45 ? 2.8 : 3.6));
  for (let i = 0; i < 9000 && out.length < 1100; i++) {
    const r = 12 + 118 * Math.pow(rng(), 0.7);
    const a = rng() * Math.PI * 2;
    const x = PX + Math.cos(a) * r;
    const z = PZ + Math.sin(a) * r;
    const keep = rng();
    if (blocked(x, z, r) || (r < 34 && keep > 0.45)) continue;
    const conifer = rng() < 0.35;
    out.push({ x, z, conifer, height: (conifer ? 9 : 7) + rng() * 5 });
  }
  return out;
}
