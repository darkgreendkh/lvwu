import { groundHeight } from '../layout/grounds';
import { expandHouse } from '../layout/house';
import type { Ground, Tread } from '../person/Gait';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

/** How far up a foot is set in one step, there where stairs are, and how far down. */
const UP = 0.30; const UP_STAIRS = 0.40; const DOWN = 0.50;
/** Treads up to this much above or below the feet belong to the flight one is on. */
const FLIGHT = 0.62;
/** What share of the snow stays under a shoe. */
const PACKED = 0.55;

interface Step extends Tread { x0: number; x1: number }
export interface Rug { x: number; y: number; z: number; w: number; d: number; /** Its thickness. */ h: number }
/** The study rug, the corridor runner and the bath mat belong to the fixed parts (blender/upstairs.py). */
export const RUGS: readonly Rug[] = [
  ...expandHouse().furniture.filter((f) => f.type === 'rug').map((f) => ({ x: f.base[0], y: f.base[1], z: f.base[2], w: f.size[0], d: f.size[2], h: f.size[1] })),
  { x: 3.7, y: 3.3, z: 2.35, w: 2.9, d: 1.7, h: 0.016 }, { x: 2.8, y: 3.3, z: -0.16, w: 4.4, d: 0.8, h: 0.012 }, { x: 1.35, y: 3.3, z: -3.45, w: 1.1, d: 0.65, h: 0.018 },
];

/** What feet stand on, wherever one walks: floors as the walls and furniture leave them, treads in place of the slope one glides up, rugs, bare ground, snow. */
export class Footing implements Ground {
  /** How deep snow lies at a spot; null when there is none anywhere. */
  snow: ((x: number, y: number, z: number) => number) | null = null;
  private readonly steps: Step[];
  private readonly well: readonly [x0: number, x1: number, z0: number, z1: number];

  constructor(private readonly physics: PhysicsWorld) {
    const { solids } = expandHouse(); const treads = solids.filter((s) => s.kind === 'tread');
    this.steps = treads.map((s) => ({ y: s.center[1] + s.size[1] / 2, x0: s.center[0] - s.size[0] / 2, x1: s.center[0] + s.size[0] / 2, z0: s.center[2] - s.size[2] / 2, z1: s.center[2] + s.size[2] / 2, up: /-a\d+$/.test(s.id) ? -1 : 1 }));
    const edge = (pick: (...n: number[]) => number, k: 'x0' | 'x1' | 'z0' | 'z1'): number => pick(...this.steps.map((s) => s[k])); this.well = [edge(Math.min, 'x0'), edge(Math.max, 'x1'), edge(Math.min, 'z0') - 0.4, edge(Math.max, 'z1') + 0.7];
  }

  private byStairs(x: number, z: number): boolean { const [x0, x1, z0, z1] = this.well; return x > x0 && x < x1 && z > z0 && z < z1; }

  tread(x: number, z: number, near: number): Tread | null {
    if (!this.byStairs(x, z)) return null; let best: Step | null = null; let least = FLIGHT;
    for (const s of this.steps) if (x > s.x0 && x < s.x1 && z >= s.z0 && z < s.z1 && Math.abs(s.y - near) < least) { least = Math.abs(s.y - near); best = s; }
    return best;
  }

  height(x: number, z: number, near: number): number | null {
    const tread = this.tread(x, z, near); if (tread) return tread.y;
    const y = this.physics.castRayDown(x, z, near + 0.45); if (y === null || y > near + (this.byStairs(x, z) ? UP_STAIRS : UP) || y < near - DOWN) return null;
    // The ground one is held up by is coarser than the one that is drawn.
    const bare = groundHeight(x, z); let top = Math.abs(y - bare) < 0.12 ? bare : y;
    for (const r of RUGS) if (Math.abs(y - r.y) < 0.02 && Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2) top = r.y + r.h;
    return this.snow ? top + this.snow(x, top, z) * PACKED : top;
  }

  /** How much higher one stands there than on what holds one up: on a rug, on trodden snow. */
  raised(x: number, y: number, z: number): number { if (this.byStairs(x, z) && this.tread(x, z, y)) return 0; const h = this.height(x, z, y); return h === null || h < y - 0.02 || h > y + 0.08 ? 0 : h - y; }
}
