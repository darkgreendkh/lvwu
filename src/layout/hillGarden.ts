import type { BedPlant } from './border';
import { groundHeight } from './grounds';
import { POND, TEMPLE, HILL } from './hill';
import { chance } from './trees';

const spot = (kind: BedPlant['kind'], size: number, list: readonly (readonly [number, number])[], y?: number): BedPlant[] => list.map(([x, z], i) => ({ kind, x, z, y: y ?? groundHeight(x, z), size: size * (0.85 + 0.3 * chance(x, z, 3)), turn: (i * 2.4) % (2 * Math.PI) }));
let planted: readonly BedPlant[] | undefined;
/** What somebody has planted up there: hydrangeas and hostas about the tea house, lilies on its pond, the monk's vegetables, pots and tubs in the court. */
export function hillGarden(): readonly BedPlant[] {
  if (planted) return planted;
  const { bed: [x0, z0, x1, z1], hallZ } = HILL.temple; const out: BedPlant[] = [
    ...spot('hydrangea', 1.05, [[1.9, -32.2], [12.7, -33], [5.6, -27.6], [3, -36.8], [12.4, -37.5], [4.2, -38.8]]),
    ...spot('hosta', 0.95, [[1.4, -31.3], [3.6, -34.2], [10.6, -28.1], [13, -35], [2.6, -33.2]]),
    ...spot('hosta', 0.75, [[-8.9, -77.4], [-3.1, -77.4]], TEMPLE.y + 0.28), ...spot('bush', 0.62, [[-10.6, hallZ + 5.1], [-1.4, hallZ + 5.1]], TEMPLE.y + 0.38),
  ];
  // Lilies in three loose patches, away from the veranda.
  for (let i = 0; i < 64; i++) { const [cx, cz, r] = [[-2.0, 0.55, 1.1], [1.7, 0.9, 1.0], [0.6, -0.75, 0.75]][i % 3]; const a = chance(i, 1, 41) * Math.PI * 2; const d = r * Math.sqrt(chance(i, 2, 41)); const x = POND.at[0] + cx + d * Math.cos(a); const z = POND.at[1] + cz + 0.7 * d * Math.sin(a); if (out.every((p) => p.kind !== 'lily' || Math.hypot(p.x - x, p.z - z) > 0.16)) out.push({ kind: 'lily', x, z, y: POND.y, size: 0.7 + 0.6 * chance(i, 3, 41), turn: a }); }
  for (let i = 0; i < 5; i++) for (let j = 0; j < 10; j++) { const x = x0 + (x1 - x0) * (i + 0.5) / 5; const z = z0 + (z1 - z0) * (j + 0.5) / 10; out.push({ kind: 'cabbage', x: x + 0.08 * (chance(i, j, 42) - 0.5), z: z + 0.08 * (chance(i, j, 43) - 0.5), y: TEMPLE.y + 0.20, size: 0.75 + 0.45 * chance(i, j, 44), turn: 6.28 * chance(i, j, 45) }); }
  return planted = out;
}
