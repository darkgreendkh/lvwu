import data from '../../layout/house.json';
import type { Quality } from '../settings';
import { inGlasshouse } from './glasshouse';
import { groundHeight } from './grounds';
import { OUTDOOR_LIGHTS, OUTER } from './house';
import { PORCH, PORCH_POSTS, porchRoofAt } from './porch';
import { random } from './trees';
import type { LevelId, Vec3 } from './types';

/** The one creeper on the house: where its shoots go and its leaves hang. src/world/Creeper.ts draws it, blender/creeper.py lets it shade the walls in the baked light. */
export type Side = 'west' | 'south' | 'north';
export interface Leaf {
  side: Side; /** Where the blade hangs from. */ at: Vec3; /** Where its stalk leaves the shoot. */ from: Vec3; /** The way it faces, and the way to its tip. */ out: Vec3; down: Vec3; size: number;
  /** 0..1: which colour of the season it takes, and how light that is. */ tone: number; shade: number; /** 0..1: how near the end of its shoot. The last to come out in spring. */ tip: number;
  /** On the porch, not on the wall. */ climbs?: true;
}
export interface Shoot { side: Side; points: Vec3[]; /** Thickest, at its root; a third of that at its end. */ radius: number; /** Which way is off the wood it runs on, where that is not the wall. */ off?: Vec3 }

const { seed, top, roots, hang } = data.creeper as unknown as { seed: number; top: number; roots: Record<Side, [u: number, length: number, lean: number, /** Where it comes onto the wall, if not out of the ground. */ from?: number][]>; hang: Partial<Record<Side, [from: number, to: number, perMetre: number][]>> };

/** Which axis runs along a wall, where its face is, and which way out is. */
export const WALLS: Record<Side, { axis: 0 | 2; plane: number; out: 1 | -1; from: number; to: number }> = {
  // Clear of the arbour's roof; and on the lake side it stays west of the big windows.
  west: { axis: 2, plane: OUTER.x0, out: -1, from: OUTER.z0, to: 0.6 }, south: { axis: 0, plane: OUTER.z1, out: 1, from: OUTER.x0, to: -1.3 }, north: { axis: 0, plane: OUTER.z0, out: -1, from: OUTER.x0, to: OUTER.x1 },
};

type Hole = [u0: number, u1: number, y0: number, y1: number];
const levels = data.levels as Record<LevelId, number>;
const ROOM = 0.07;
/** Places along the walls that stay free: windows and doors with their frames, lamps, switches, the name board, the porch. */
export const HOLES: Record<Side, Hole[]> = (() => {
  const out: Record<Side, Hole[]> = { west: [], south: [], north: [] };
  for (const w of data.walls) for (const side of Object.keys(out) as Side[]) {
    if (w.id.split('-').slice(1).join('-') !== side) continue;
    for (const o of ('openings' in w ? w.openings : undefined) ?? []) {
      const u = w.from[side === 'west' ? 1 : 0] + o.at; const y = levels[w.level as LevelId] + o.sill;
      out[side].push([u - o.width / 2 - ROOM, u + o.width / 2 + ROOM, y - ROOM, y + o.height + ROOM]);
    }
  }
  const round = (x: number, z: number, y: number): void => {
    if (Math.abs(z - OUTER.z1) < 0.05 && x < 0) out.south.push([x - 0.13, x + 0.13, y - 0.15, y + 0.30]);
  };
  for (const g of OUTDOOR_LIGHTS) for (const f of [...g.fixtures, ...g.switches]) if ('level' in f) round(f.at[0], f.at[1], levels[f.level] + f.y);
  // The board with the house's name, and all that is under the roof of the porch.
  out.north.push([-2.08, -1.66, 1.10, 2.20], [PORCH.roof.x0 - 0.05, PORCH.roof.x1 + 0.04, -1, porchRoofAt(PORCH.z1) + 0.05]);
  // East of the corner the lake side is open up to the roof's edge.
  out.south.push([-5.35, 99, -1, 5.8]);
  return out;
})();

/** How far the wall's own relief reaches out at height `y`: stone at its foot, battens, the metal edge of the roof. */
const relief = (y: number): number => 0.024 + 0.023 * Math.min(1, Math.max(0, (0.40 - y) / 0.10)) + 0.014 * Math.min(1, Math.max(0, (y - 6.02) / 0.08));

const TURNS = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2];
const STEP = 0.07;

function grow(seed: number): { leaves: Leaf[]; shoots: Shoot[] } {
  const leaves: Leaf[] = []; const shoots: Shoot[] = [];
  (Object.keys(WALLS) as Side[]).forEach((side, w) => {
    const { axis, plane, out, from, to } = WALLS[side];
    const next = random(seed * 1000 + w); const between = (a: number, b: number): number => a + (b - a) * next();
    const bell = (width: number): number => width * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
    /** `d` metres off the wall. */
    const at = (u: number, y: number, d: number): Vec3 => (axis === 0 ? [u, y, plane + out * d] : [plane + out * d, y, u]);
    const barred = (u: number, y: number, room = 0): boolean => HOLES[side].some(([u0, u1, y0, y1]) => u > u0 - room && u < u1 + room && y > y0 - room && y < y1 + room);
    const free = (u: number, y: number, room = 0): boolean => { const [x, , z] = at(u, y, 0.05); return !barred(u, y, room) && !inGlasshouse({ x, y, z }, 0.05 + room); };
    const leaf = (u: number, y: number, d: number, size: number, tip: number, tilt: number, spin: number, from: Vec3): void => {
      // `n`: out of the wall. The leaf hangs down, a little askew, its tip lifted off the wall.
      const n = at(0, 0, 1).map((v, i) => v - at(0, 0, 0)[i]) as Vec3; const across = at(1, 0, 0).map((v, i) => v - at(0, 0, 0)[i]);
      const lean = n.map((v, i) => across[i] * Math.sin(spin) + (i === 1 ? -Math.cos(spin) : 0) + v * tilt * 0.75); const long = Math.hypot(...lean); const down = lean.map((v) => v / long) as Vec3;
      const into = n.reduce((sum, v, i) => sum + v * down[i], 0); const face = n.map((v, i) => v - down[i] * into); const size1 = Math.hypot(...face);
      // Neither where it hangs from nor where most of it lies may be before a window.
      const lies: [number, number] = [u + (axis === 0 ? down[0] : down[2]) * size * 0.6, y + down[1] * size * 0.6];
      if (!free(u, y) || !free(...lies) || side === 'south' && u > -1.25 && u < 4.35) return;
      leaves.push({ side, at: at(u, y, relief(y) + d), from, out: face.map((v) => v / size1) as Vec3, down, size, tone: next(), shade: between(0.8, 1.22), tip });
    };

    const todo = roots[side].map(([u, length, lean, start]) => { const [x, , z] = at(u, 0, 0.05); return { u, y: start ?? groundHeight(x, z), a: ((90 - lean) * Math.PI) / 180, length, radius: 0.013, order: 0 }; });
    const paths: { path: [number, number][]; radius: number }[] = [];
    for (let s = todo.pop(); s; s = todo.pop()) {
      let { u, y, a } = s; const path: [number, number][] = [[u, y]]; const want = a;
      for (let k = 0; k < Math.floor(s.length / STEP); k++) {
        a += bell(0.20) + (want - a) * 0.10;
        if (s.order === 0) a += (Math.PI / 2 - a) * 0.02;
        const turn = TURNS.find((t) => { const nu = u + Math.cos(a + t) * STEP; const ny = y + Math.sin(a + t) * STEP; return nu > from && nu < to && ny > -0.05 && ny < top && free(nu, ny); });
        // Side shoots that have come down to the ground end there, instead of running along the foot of the wall.
        if (turn === undefined || s.order > 0 && y < 0.4 && Math.sin(a + turn) < 0.1) break;
        a += turn; u += Math.cos(a) * STEP; y += Math.sin(a) * STEP; path.push([u, y]);
        const rest = s.length - (k + 1) * STEP;
        if (s.order < 3 && rest > 0.4 && next() < [0.17, 0.10, 0.06][s.order]) {
          const way = next() < 0.5 ? -1 : 1;
          todo.push({ u, y, a: a + (way * between(28, 82) * Math.PI) / 180, length: rest * between(0.35, 0.75), radius: s.radius * 0.62, order: s.order + 1 });
        }
      }
      if (path.length > 3) paths.push({ path, radius: s.radius });
    }
    for (const { path, radius } of paths) {
      const kept = path.filter((_, i) => i % 3 === 0 || i === path.length - 1);
      shoots.push({ side, radius, points: kept.map(([u, y], i) => at(u, y, relief(y) + 0.003 + 0.003 * Math.sin(i * 2.1 + path[0][0] * 9))) });
      path.forEach(([u, y], i) => {
        if (y < 0.25 && next() < 0.6) return;
        const tip = i / path.length;
        // A share of a leaf is a leaf now and then.
        const many = THICK * between(2.1, 4.4) * (1 - 0.55 * tip ** 3); const n = Math.floor(many) + (next() < many % 1 ? 1 : 0);
        for (let k = 0; k < n; k++) leaf(u + bell(0.115), y + bell(0.105), 0.012 + Math.abs(bell(0.035)) + 0.02 * next(), between(0.09, 0.18) * (1 - 0.35 * tip ** 2), tip, between(0.10, 0.75), bell(0.45), at(u, y, relief(y) + 0.004));
      });
    }

    // Over the edge of the roof it hangs in strands of uneven length.
    for (const [a, b, perMetre] of hang[side] ?? []) for (let i = 0; i < Math.floor((b - a) * perMetre); i++) {
      const u = between(a, b); const wave = 0.5 + 0.5 * Math.sin(u * 2.9 + 1.7 * Math.sin(u * 1.3 + w)); const long = 0.48 * (0.25 + 0.75 * wave) * between(0.35, 1); const d = between(0.03, 0.12); const ph = between(0, 6);
      for (let t = 0; t < long; t += 0.045) leaf(u + 0.025 * Math.sin(t * 5 + ph), 6.36 - t + 0.04 * Math.min(1, t * 6), d + 0.02 * Math.sin(t * 4 + ph), between(0.05, 0.085) * (1 - (0.4 * t) / long), t / long, between(0, 1.1), bell(0.8), at(u + 0.025 * Math.sin((t - 0.045) * 5 + ph), 6.41 - t, relief(6.36) + d));
    }
  });
  climb(random(seed * 1000 + 7), leaves, shoots);
  // In such an order that the first half, or quarter, of them is every second or fourth leaf of each shoot.
  const place = leaves.map((_, i) => { let r = 0; for (let k = i, f = 0.5; k; k >>= 1, f /= 2) if (k & 1) r += f; return r; });
  return { leaves: leaves.map((_, i) => i).sort((i, j) => place[i] - place[j]).map((i) => leaves[i]), shoots };
}

/** Up the outer post of the porch, along its beam, and by the edge of its roof onto the wall: that is how the creeper on the north wall gets there. */
function climb(next: () => number, leaves: Leaf[], shoots: Shoot[]): void {
  const between = (a: number, b: number): number => a + (b - a) * next();
  const { x, z, size } = PORCH_POSTS; const [px, west, north] = [x[0], x[0] - size / 2, z - size / 2]; const beam = porchRoofAt(z) - 0.265; const edge = PORCH.roof.x0 - 0.03;
  const foot = groundHeight(px - 0.2, z - 0.35);
  // Each a line, which way is off the wood, and how many leaves a metre has. The wood is dressed on two sides; the way in stays open.
  const runs: { line: Vec3[]; off: Vec3; perMetre: number; radius: number }[] = [
    { line: [[px - 0.16, foot, north - 0.24], [px - 0.03, foot + 0.32, north - 0.06], [px + 0.03, 0.8, north], [px - 0.03, 1.4, north], [px + 0.02, 1.95, north], [px + 0.01, beam - 0.02, north + 0.005], [px + 0.5, beam + 0.05, z - 0.07], [px + 1.1, beam - 0.03, z - 0.07], [px + 1.75, beam + 0.04, z - 0.07], [px + 2.25, beam, z - 0.07]], off: [0, 0, -1], perMetre: 62, radius: 0.012 },
    { line: [[west - 0.24, foot, z - 0.14], [west - 0.05, foot + 0.34, z - 0.02], [west, 0.9, z + 0.03], [west, 1.5, z - 0.03], [west, 2.1, z + 0.02], [west - 0.13, beam - 0.02, z + 0.03], [edge, porchRoofAt(z + 0.2) - 0.03, z + 0.2], [edge, porchRoofAt(z + 1) - 0.02, z + 1], [edge, porchRoofAt(z + 1.8) - 0.04, z + 1.8], [edge, porchRoofAt(-5.1) - 0.02, -5.1], [OUTER.x0 - 0.05, porchRoofAt(PORCH.z1) + 0.12, OUTER.z0 - 0.05]], off: [-1, 0, 0], perMetre: 58, radius: 0.012 },
  ];
  for (const { line, off, perMetre, radius } of runs) {
    shoots.push({ side: 'north', points: line, radius, off });
    const run = line.slice(1).map((p, i) => Math.hypot(...p.map((v, k) => v - line[i][k]))); const whole = run.reduce((a, b) => a + b, 0);
    for (let i = 0; i < whole * perMetre; i++) {
      const s = next() * whole; let k = 0; let left = s; while (k < run.length - 1 && left > run[k]) left -= run[k++];
      const from = line[k].map((v, m) => v + (line[k + 1][m] - v) * left / run[k]) as Vec3; const size = between(0.075, 0.15) * (1 - 0.25 * s / whole);
      // Round the wood, never into it.
      const way = [between(-1, 1) + 1.1 * off[0], between(-0.5, 0.7), between(-1, 1) + 1.1 * off[2]]; const long = Math.hypot(...way); const d = between(0.03, 0.12);
      const at = from.map((v, m) => v + way[m] / long * d) as Vec3; const spin = between(-0.5, 0.5); const lift = between(0.1, 0.6);
      const face0 = [way[0] * 0.5 + off[0], 0, way[2] * 0.5 + off[2]]; const wide = Math.hypot(...face0); const n = face0.map((v) => v / wide); const across = [-n[2], 0, n[0]];
      const lean = [0, 1, 2].map((m) => across[m] * Math.sin(spin) + (m === 1 ? -Math.cos(spin) : 0) + n[m] * lift); const l1 = Math.hypot(...lean); const down = lean.map((v) => v / l1) as Vec3;
      const into = n.reduce((sum, v, m) => sum + v * down[m], 0); const flat = n.map((v, m) => v - down[m] * into); const l2 = Math.hypot(...flat);
      // Nothing hangs into one's face beside the post.
      if (Math.hypot(at[0] - px, at[2] - z) > 0.35 && at[1] + down[1] * size < 2.24 && at[1] > 1) continue;
      leaves.push({ side: 'north', climbs: true, at, from, out: flat.map((v) => v / l2) as Vec3, down, size, tone: next(), shade: between(0.8, 1.22), tip: s / whole });
    }
  }
}

/** Leaves at each 7 cm of a shoot, as a share of what was drawn in the first sketches: fewer and larger ones look as dense. */
const THICK = 0.22;

/** `like`: another seed grows another one, just as fit or not (tests/creeper.test.ts says). */
export const creeper = (like = seed): { leaves: Leaf[]; shoots: Shoot[] } => grow(like);

/** The share of the leaves that is drawn, `distance` metres from the house. */
export function leafShare(distance: number, quality: Quality): number {
  const slope = (a: number, b: number): number => Math.min(1, Math.max(0, (distance - a) / (b - a)));
  return (1 - 0.5 * slope(14, 22) - 0.25 * slope(34, 46)) * (quality === 'medium' ? 0.6 : 1);
}
