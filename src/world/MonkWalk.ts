import { HALL, HILL, TEMPLE, hillSolids } from '../layout/hill';

export type Place = readonly [x: number, z: number];
const T = HILL.temple; const CELL = 0.25; const ROOM = 0.36;
const [X0, Z0, W, D] = [TEMPLE.west, TEMPLE.back, Math.round((2 * TEMPLE.hw) / CELL), Math.round((2 * TEMPLE.hd) / CELL)];
/** The steps up to the hall: foot and head of them. */
const FOOT = HALL.z + 6.24; const HEAD = HALL.z + 4.7;

/** How high he stands, there in the temple. */
export function templeFloor(x: number, z: number): number {
  const court = TEMPLE.y + 0.02; if (Math.abs(x - HALL.x) < 6.2 && z < HEAD) return HALL.y;
  return Math.abs(x - HALL.x) < 1.72 && z < FOOT ? HALL.y + (court - HALL.y) * ((z - HEAD) / (FOOT - HEAD)) : court;
}

/** Where he can walk: the court, the steps and the open front of the hall. Never out of the gate. */
export class MonkWalk {
  private readonly shut = new Uint8Array(W * D);
  constructor() {
    const solids = hillSolids().filter((s) => Math.abs(s.center[0] - TEMPLE.x) < TEMPLE.hw + 4 && Math.abs(s.center[2] - TEMPLE.z) < TEMPLE.hd + 4);
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
      const [x, z] = this.spot(i, j); const y = templeFloor(x, z);
      const blocked = z > T.gateZ - 1.7 || solids.some((s) => s.center[1] + s.size[1] / 2 > y + 0.12 && s.center[1] - s.size[1] / 2 < y + 1.7 && Math.abs(x - s.center[0]) < s.size[0] / 2 + ROOM && Math.abs(z - s.center[2]) < s.size[2] / 2 + ROOM)
        // Not over the edge of the hall's floor, nor of its steps.
        || [[ROOM, 0], [-ROOM, 0], [0, ROOM], [0, -ROOM]].some(([a, b]) => Math.abs(templeFloor(x + a, z + b) - y) > 0.45);
      this.shut[j * W + i] = blocked ? 1 : 0;
    }
  }
  private spot(i: number, j: number): [number, number] { return [X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL]; }
  private cell(x: number, z: number): number { return Math.min(D - 1, Math.max(0, Math.floor((z - Z0) / CELL))) * W + Math.min(W - 1, Math.max(0, Math.floor((x - X0) / CELL))); }
  free(x: number, z: number): boolean { return !this.shut[this.cell(x, z)]; }
  /** The nearest place he can stand at. */
  near(x: number, z: number): Place {
    if (this.free(x, z)) return [x, z]; let best: Place = [T.at[0], -80]; let far = Infinity;
    for (let c = 0; c < W * D; c++) if (!this.shut[c]) { const p = this.spot(c % W, Math.floor(c / W)); const d = Math.hypot(p[0] - x, p[1] - z); if (d < far) { far = d; best = p; } } return best;
  }
  clear(a: Place, b: Place): boolean { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1); for (let i = 0; i <= n; i++) if (!this.free(a[0] + (b[0] - a[0]) * i / Math.max(n, 1), a[1] + (b[1] - a[1]) * i / Math.max(n, 1))) return false; return true; }

  /** The way from one place to another, corners only. The ends may be closer to things than he walks. */
  way(from: Place, to: Place): Place[] {
    const a = this.near(...from); const b = this.near(...to); const start = this.cell(...a); const goal = this.cell(...b); const cost = new Float32Array(W * D).fill(Infinity); const by = new Int32Array(W * D).fill(-1); const open = new Set([start]); cost[start] = 0;
    const left = (c: number): number => Math.hypot(c % W - goal % W, Math.floor(c / W) - Math.floor(goal / W));
    while (open.size) {
      let c = -1; let least = Infinity; for (const o of open) { const f = cost[o] + left(o); if (f < least) { least = f; c = o; } } if (c === goal) break; open.delete(c); const i = c % W; const j = Math.floor(c / W);
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { if (!u && !v) continue; const p = i + u; const q = j + v; if (p < 0 || q < 0 || p >= W || q >= D) continue; const n = q * W + p; if (this.shut[n] || this.shut[j * W + p] || this.shut[q * W + i]) continue; const k = cost[c] + Math.hypot(u, v); if (k < cost[n] - 1e-6) { cost[n] = k; by[n] = c; open.add(n); } }
    }
    if (by[goal] < 0 && goal !== start) return []; const path: Place[] = [b]; for (let c = goal; c !== start && c >= 0; c = by[c]) path.push(this.spot(c % W, Math.floor(c / W))); path.push(a); path.reverse();
    // Straight on wherever one can.
    const out: Place[] = []; let i = 0; while (i < path.length - 1) { let j = path.length - 1; while (j > i + 1 && !this.clear(path[i], path[j])) j--; out.push(path[j]); i = j; }
    if (to[0] !== b[0] || to[1] !== b[1]) out.push(to); return out;
  }
}
