import { glasshouseDistance } from './glasshouse';
import { PORCH, inGate, wallDistance, wayDistance } from './porch';
import { GROUNDS, WATER_Y, groundHeight, houseDistance, pathMask, shoreDistance, shorePoint, smoothstep } from './grounds';
import { HILL, TEMPLE, hillSolids } from './hill';
import { OUTER } from './house';
import { blossoming, chance, treeSpots, type TreeSpot } from './trees';

const [PX, PZ] = GROUNDS.play.center;
const CELL = 8;

/** Trees by square of ground, so that asking about a spot stays cheap. */
function sorted(trees: TreeSpot[]): Map<string, TreeSpot[]> {
  const out = new Map<string, TreeSpot[]>();
  for (const t of trees) {
    const key = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
    if (!out.has(key)) out.set(key, []);
    out.get(key)!.push(t);
  }
  return out;
}

const known: { leaves?: Map<string, TreeSpot[]>; petals?: Map<string, TreeSpot[]> } = {};

/** 0..1: how much falls at (x, z) from the crowns around, `reach` metres past a tree's own size. */
function fall(cells: Map<string, TreeSpot[]>, x: number, z: number, reach: number): number {
  let most = 0; let sum = 0;
  const i = Math.floor(x / CELL); const j = Math.floor(z / CELL);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of cells.get(`${i + a},${j + b}`) ?? []) {
    const v = 1 - smoothstep(0.12 * t.height, 0.30 * t.height + reach, Math.hypot(t.x - x, t.z - z));
    most = Math.max(most, v); sum += v;
  }
  return Math.min(1, 0.7 * most + 0.3 * Math.min(1, sum));
}

/** How thick autumn leaves lie: under the broadleaf trees and a little downwind of them. */
export function leafFall(x: number, z: number): number {
  known.leaves ??= sorted(treeSpots().filter((t) => !t.conifer));
  return fall(known.leaves, x - 0.5, z - 0.3, 3);
}

/** How thick petals lie under the wild cherries in spring. */
export function petalFall(x: number, z: number): number {
  known.petals ??= sorted([...blossoming(treeSpots())]);
  return fall(known.petals, x - 0.4, z - 0.25, 1.6);
}

export interface Fallen { x: number; y: number; z: number; yaw: number; /** Radians out of level. */ tilt: number; scale: number; /** 0..3: the quarter of the tile. */ kind: number }

/** Boards under the open sky: on `min`..`max` at height `y`. */
const BOARDS = GROUNDS.platforms.filter((p) => !p.id.startsWith('porch'));
/** How far the flagstones stand out of the ground: what lands on them lies flat. */
const FLAG = 0.045;
const onWall = (x: number, z: number): boolean => wallDistance(x, z) < 0.05 || ((g) => Math.abs(g[0]) < 0.95 && Math.abs(g[1]) < 0.12)(inGate(x, z));

function onBoards(x: number, z: number, room = 0.12): boolean {
  return GROUNDS.platforms.some((p) => x > p.min[0] - room && x < p.max[0] + room && z > p.min[2] - room && z < p.max[2] + room);
}

/** Leaves that lie on the grass and on the path's edges, in reach of the player. */
export function fallenLeaves(): Fallen[] {
  const out: Fallen[] = [];
  const reach = GROUNDS.play.radius + 4;
  for (let i = 0; i < 76000; i++) {
    const x = PX + (2 * chance(i, 1, 21) - 1) * reach; const z = PZ + (2 * chance(i, 2, 21) - 1) * reach;
    const d = shoreDistance(x, z);
    if (Math.hypot(x - PX, z - PZ) > reach || d < 0.15 || houseDistance(x, z) < 0.2 || glasshouseDistance(x, z) < 0.12 || onBoards(x, z) || onWall(x, z)) continue;
    const flag = wayDistance(x, z) < 0; const path = flag ? 1 : pathMask(x, z);
    // The wind carries a few everywhere and sweeps most of them off the gravel to its edges.
    const thick = (0.34 + 0.66 * leafFall(x, z)) * (path > 0.9 ? 0.5 : path > 0 ? 2 : 1) * (0.55 + 0.45 * Math.sin(x * 1.3 + 2 * Math.sin(z * 0.9)));
    if (chance(i, 3, 21) > thick) continue;
    out.push({ x, y: groundHeight(x, z) + (flag ? FLAG : path > 0.5 ? 0.006 : 0.02 + 0.09 * chance(i, 4, 21)), z, yaw: chance(i, 5, 21) * 6.283, tilt: (chance(i, 6, 21) - 0.5) * (path > 0.5 ? 0.3 : 0.9), scale: 0.62 + 0.6 * chance(i, 7, 21), kind: Math.floor(chance(i, 8, 21) * 4) });
  }
  return out;
}

/** Leaves the wind has laid on decks and jetty. `open`: whether a spot is under the open sky. */
export function leavesOnBoards(open: (p: { x: number; y: number; z: number }) => boolean): Fallen[] {
  const out: Fallen[] = [];
  BOARDS.forEach((p, k) => {
    const [w, l] = [p.max[0] - p.min[0], p.max[2] - p.min[2]];
    for (let i = 0; i < Math.round(w * l * 9); i++) {
      const x = p.min[0] + w * chance(i, k, 22); const z = p.min[2] + l * chance(i, k, 23);
      const y = p.max[1] + 0.004;
      // They gather in loose drifts, not evenly.
      const drift = 0.5 + 0.5 * Math.sin(x * 2.1 + 1.3 * Math.sin(z * 1.7 + k)) * Math.cos(z * 1.1 + 0.6);
      if (chance(i, k, 24) > drift * drift * 0.85 + 0.05 || !open({ x, y, z })) continue;
      out.push({ x, y, z, yaw: chance(i, k, 25) * 6.283, tilt: (chance(i, k, 26) - 0.5) * 0.12, scale: 0.65 + 0.5 * chance(i, k, 27), kind: Math.floor(chance(i, k, 28) * 4) });
    }
  });
  return out;
}

/** What the creeper has shed: along the foot of the west wall, under the edge of the porch's roof, and on the step before the porch. */
export function belowCreeper(): { ground: Fallen[]; boards: Fallen[] } {
  const step = GROUNDS.platforms.find((p) => p.id === 'porch-step')!; const { x0, z0 } = OUTER;
  const lies = (x: number, y: number, z: number, i: number, tilt: number): Fallen =>
    ({ x, y, z, yaw: chance(i, 5, 61) * 6.283, tilt: (chance(i, 6, 61) - 0.5) * tilt, scale: 0.65 + 0.5 * chance(i, 7, 61), kind: Math.floor(chance(i, 8, 61) * 4) });
  const ground: Fallen[] = [];
  for (let i = 0; i < 46; i++) {
    // Most of them close to the wall, more towards the corner where it grows thickest.
    const off = 0.08 + 0.9 * chance(i, 1, 61) ** 1.8; const along = 5 * chance(i, 2, 61) ** 1.3; const [x, z] = i % 2 ? [x0 + along, PORCH.z0 - 0.02 - off] : [x0 - off, z0 + along];
    if (onBoards(x, z) || glasshouseDistance(x, z) < 0.15 || wayDistance(x, z) < 0.05) continue;
    ground.push(lies(x, groundHeight(x, z) + 0.02 + 0.05 * chance(i, 4, 61), z, i, 0.7));
  }
  const inset = 0.08; const boards = Array.from({ length: 6 }, (_, i) => lies(step.min[0] + inset + (step.max[0] - step.min[0] - 2 * inset) * chance(i, 1, 62) ** 1.4, step.max[1] + 0.004, step.min[2] + inset + (step.max[2] - step.min[2] - 2 * inset) * chance(i, 2, 62), i + 100, 0.12));
  return { ground, boards };
}

const [NX, NZ] = HILL.temple.ginkgo; const [HX, HZ] = HILL.temple.heap;
/** What the old ginkgo has let go: thick about its foot, thin farther out on the flags, and swept together into a heap. */
export function ginkgoFall(): Fallen[] {
  const out: Fallen[] = []; const Y = TEMPLE.y + 0.025; const solid = hillSolids().filter((s) => Math.abs(s.center[0] - NX) < 9 && Math.abs(s.center[2] - NZ) < 9 && s.center[1] + s.size[1] / 2 > TEMPLE.y + 0.1);
  const under = (x: number, z: number): number => Math.max(0, ...solid.filter((s) => Math.abs(x - s.center[0]) < s.size[0] / 2 + 0.03 && Math.abs(z - s.center[2]) < s.size[2] / 2 + 0.03).map((s) => s.center[1] + s.size[1] / 2 - TEMPLE.y));
  const lies = (x: number, y: number, z: number, i: number, tilt: number): void => { out.push({ x, y, z, yaw: chance(i, 5, 71) * 6.283, tilt: (chance(i, 6, 71) - 0.5) * tilt, scale: 0.55 + 0.45 * chance(i, 7, 71), kind: Math.floor(chance(i, 8, 71) * 4) }); };
  for (let i = 0; i < 17000; i++) {
    const r = 7.6 * chance(i, 1, 71) ** 0.8; const a = 6.283 * chance(i, 2, 71); const x = NX + 0.4 + r * Math.cos(a); const z = NZ + r * Math.sin(a); const fromHeap = Math.hypot(x - HX, z - HZ);
    // The part he has already swept, on this side of the heap, is nearly bare.
    const swept = smoothstep(3.4, 2.2, fromHeap) * 0.86; if (x < TEMPLE.west + 0.42 || z > TEMPLE.front - 0.25 || chance(i, 3, 71) > (0.24 + 0.76 * smoothstep(6.5, 1.5, r)) * (1 - swept)) continue;
    const high = under(x, z); if (high > 0.6) continue; lies(x, Y + Math.max(0, high - 0.02) + 0.012 * chance(i, 4, 71), z, i, 0.35);
  }
  for (let i = 0; i < 2000; i++) { const r = 0.66 * Math.sqrt(chance(i, 1, 72)); const a = 6.283 * chance(i, 2, 72); const lump = 1 + 0.18 * Math.sin(3 * a + 1); lies(HX + r * lump * Math.cos(a), Y + 0.19 * (1 - (r / 0.66) ** 2) ** 1.3 * (0.55 + 0.45 * chance(i, 3, 72)), HZ + 0.8 * r * lump * Math.sin(a), i + 9000, 1.1); }
  return out;
}

/** Leaves (or petals) afloat close to the shore. */
export function afloat(petals: boolean): Fallen[] {
  const out: Fallen[] = [];
  for (let i = 0; i < 5200; i++) {
    const along = chance(i, 1, 31); const off = -3.5 * chance(i, 2, 31) ** 1.6;
    const [x, z] = shorePoint(along, off);
    const d = shoreDistance(x, z);
    if (d > -0.12 || onBoards(x, z, 0)) continue;
    const a = along * Math.PI * 2;
    // Petals drift out from the trees on the bank.
    const thick = petals ? petalFall(...shorePoint(along, off + 4)) : 0.22 * (0.5 + 0.5 * Math.sin(a * 9 + 2 * Math.sin(a * 4))) ** 2;
    if (chance(i, 3, 31) > thick) continue;
    out.push({ x, y: WATER_Y + 0.004, z, yaw: chance(i, 4, 31) * 6.283, tilt: 0, scale: 0.6 + 0.5 * chance(i, 5, 31), kind: Math.floor(chance(i, 6, 31) * (petals ? 3 : 4)) });
  }
  return out;
}

/** Sprinklings of petals under the cherries. */
export function fallenPetals(): Fallen[] {
  const out: Fallen[] = [];
  for (const [k, t] of [...blossoming(treeSpots())].entries()) for (let i = 0; i < 2600; i++) {
    const a = chance(i, k, 41) * Math.PI * 2; const r = (0.34 * t.height + 2.2) * Math.sqrt(chance(i, k, 42));
    const x = t.x + 0.4 + Math.cos(a) * r; const z = t.z + 0.25 + Math.sin(a) * r;
    if (shoreDistance(x, z) < 0.15 || houseDistance(x, z) < 0.2 || glasshouseDistance(x, z) < 0.12 || chance(i, k, 43) > petalFall(x, z) || onBoards(x, z) || onWall(x, z)) continue;
    const flag = wayDistance(x, z) < 0; const path = flag || pathMask(x, z) > 0.5;
    out.push({ x, y: groundHeight(x, z) + (flag ? FLAG : path ? 0.006 : 0.03 + 0.12 * chance(i, k, 44)), z, yaw: chance(i, k, 45) * 6.283, tilt: (chance(i, k, 46) - 0.5) * (path ? 0.1 : 0.5), scale: 0.8 + 0.5 * chance(i, k, 47), kind: Math.floor(chance(i, k, 48) * 3) });
  }
  return out;
}

export interface Falling { x: number; /** Where it lets go, and where it comes to rest. */ from: number; to: number; z: number }

/** Where single leaves or petals come loose: inside the crowns, ending on the ground beneath. */
export function letsGo(petals: boolean): Falling[] {
  const trees = treeSpots();
  const gold: Falling[] = petals ? [] : Array.from({ length: 60 }, (_, i) => { const a = 6.283 * chance(i, 1, 73); const r = 3.6 * Math.sqrt(chance(i, 2, 73)); return { x: NX + r * Math.cos(a), z: NZ + r * Math.sin(a), from: TEMPLE.y + 3 + 4 * chance(i, 3, 73), to: TEMPLE.y + 0.05 }; }).filter((f) => f.x > TEMPLE.west + 0.4 && f.z < TEMPLE.front - 0.3);
  const from = petals ? [...blossoming(trees)] : trees.filter((t) => !t.conifer && Math.hypot(t.x - PX, t.z - PZ) < GROUNDS.play.radius + 8);
  return gold.concat(from.flatMap((t, k) => Array.from({ length: petals ? 150 : 14 }, (_, i) => {
    const a = chance(i, k, 51) * Math.PI * 2; const r = 0.28 * t.height * Math.sqrt(chance(i, k, 52));
    const x = t.x + Math.cos(a) * r; const z = t.z + Math.sin(a) * r;
    return { x, z, from: groundHeight(t.x, t.z) + t.height * (0.35 + 0.5 * chance(i, k, 53)), to: Math.max(WATER_Y, groundHeight(x, z)) + 0.03 };
  })));
}
