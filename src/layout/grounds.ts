import data from '../../layout/grounds.json';
import house from '../../layout/house.json';
import { HILL_FROM, hillCover, hillHeight, setHillGround } from './hill';
import { courtHeight } from './court';
import type { SeatPlace, Solid, Vec3 } from './types';

export const GROUNDS = data;
export const WATER_Y = data.lake.waterY;

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Side of the squares a curve is sorted into, and how far round it they reach. */
const CELL = 2;
const ROOM = 24;

/** A closed curve on the ground plan. Asking how far away it is stays cheap: each square of ground knows the pieces that can be nearest to it. */
class Ring {
  private readonly x0: number;
  private readonly z0: number;
  private readonly across: number;
  private readonly down: number;
  private readonly cells: { near: number[]; /** Undefined where the curve runs through. */ inside?: boolean }[] = [];

  constructor(readonly points: [number, number][]) {
    const xs = points.map((p) => p[0]); const zs = points.map((p) => p[1]);
    this.x0 = Math.min(...xs) - ROOM; this.z0 = Math.min(...zs) - ROOM;
    this.across = Math.ceil((Math.max(...xs) + ROOM - this.x0) / CELL); this.down = Math.ceil((Math.max(...zs) + ROOM - this.z0) / CELL);
    const half = CELL * Math.SQRT1_2;
    for (let j = 0; j < this.down; j++) for (let i = 0; i < this.across; i++) {
      const x = this.x0 + (i + 0.5) * CELL; const z = this.z0 + (j + 0.5) * CELL;
      const far = points.map((_, k) => this.toPiece(k, x, z));
      const least = far.reduce((a, b) => Math.min(a, b));
      const near = far.flatMap((d, k) => (d <= least + 2 * half ? [k] : []));
      this.cells.push(least > half ? { near, inside: this.holds(x, z) } : { near });
    }
  }

  private toPiece(k: number, x: number, z: number): number {
    const [ax, az] = this.points[k]; const [bx, bz] = this.points[(k + 1) % this.points.length];
    const dx = bx - ax; const dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  }

  private holds(x: number, z: number): boolean {
    let inside = false;
    for (let k = 0, j = this.points.length - 1; k < this.points.length; j = k++) {
      const [ax, az] = this.points[k]; const [bx, bz] = this.points[j];
      if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    }
    return inside;
  }

  /** Metres from the curve, negative inside it. */
  distance(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / CELL); const j = Math.floor((z - this.z0) / CELL);
    let least = Infinity;
    if (i < 0 || j < 0 || i >= this.across || j >= this.down) {
      for (let k = 0; k < this.points.length; k++) least = Math.min(least, this.toPiece(k, x, z));
      return least;
    }
    const cell = this.cells[j * this.across + i];
    for (const k of cell.near) least = Math.min(least, this.toPiece(k, x, z));
    return (cell.inside ?? this.holds(x, z)) ? -least : least;
  }
}

/** A smooth closed curve through the given points, `steps` pieces between each two. */
function smooth(line: number[][], steps: number): [number, number][] {
  return line.flatMap((_, i) => {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => line[(i + k + line.length) % line.length]);
    return Array.from({ length: steps }, (_, s): [number, number] => {
      const t = s / steps;
      const at = (k: number): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - 3 * c[k] + d[k] - a[k]) * t ** 3);
      return [at(0), at(1)];
    });
  });
}

/** A smooth line through the given points that has two ends. */
export function along(line: number[][], steps: number): [number, number][] {
  const out = line.slice(1).flatMap((_, i) => {
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((k) => line[Math.min(line.length - 1, Math.max(0, k))]);
    return Array.from({ length: steps }, (_u, s): [number, number] => {
      const t = s / steps; const at = (k: number): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - 3 * c[k] + d[k] - a[k]) * t ** 3);
      return [at(0), at(1)];
    });
  });
  return [...out, line[line.length - 1] as [number, number]];
}

/** Metres from an open line. */
export function lineDistance(line: readonly (readonly [number, number])[], x: number, z: number): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]; const dx = line[i][0] - ax; const dz = line[i][1] - az; const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    least = Math.min(least, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return least;
}

/** The way out of the curve at point k (the lines run clockwise as seen from above, north up). */
function outward(points: [number, number][], k: number): [number, number] {
  const n = points.length;
  const [ax, az] = points[(k + n - 1) % n]; const [bx, bz] = points[(k + 1) % n];
  const l = Math.hypot(bx - ax, bz - az);
  return [(bz - az) / l, -(bx - ax) / l];
}

/** The drawn line is only the lake's large shape: the water has nibbled small bights into it. */
function nibbled(points: [number, number][]): [number, number][] {
  let s = 0;
  return points.map(([x, z], k) => {
    const [px, pz] = points[(k + 1) % points.length];
    const [nx, nz] = outward(points, k);
    const by = 0.26 * Math.sin(s / 1.55 + 1.2 * Math.sin(s / 6.1)) + 0.17 * Math.sin(s / 0.83 + 2.0);
    s += Math.hypot(px - x, pz - z);
    // Both ends of the line have to meet again.
    const calm = Math.min(1, k / 12, (points.length - k) / 12);
    return [x + nx * by * calm, z + nz * by * calm];
  });
}

const SHORE = new Ring(nibbled(smooth(data.lake.outline, 18)));
const LOOP = new Ring(smooth(data.loop.line, 8));

/** The shoreline and the middle of the path round the lake, as closed lines. */
export const SHORELINE: readonly [number, number][] = SHORE.points;
export const LOOP_LINE: readonly [number, number][] = LOOP.points;

/** Metres outside the shoreline (negative in the lake). */
export const shoreDistance = (x: number, z: number): number => SHORE.distance(x, z);

/** The point `offset` metres outside the shoreline, `along` = 0..1 of the way round. */
export function shorePoint(along: number, offset: number): [number, number] {
  const n = SHORE.points.length;
  const at = (((along % 1) + 1) % 1) * n; const k = Math.floor(at) % n; const t = at - Math.floor(at);
  const [ax, az] = SHORE.points[k]; const [bx, bz] = SHORE.points[(k + 1) % n];
  const [ox, oz] = outward(SHORE.points, k); const [px, pz] = outward(SHORE.points, (k + 1) % n);
  return [ax + (bx - ax) * t + (ox + (px - ox) * t) * offset, az + (bz - az) * t + (oz + (pz - oz) * t) * offset];
}

/** 1 inside a round patch [x, z, radius], fading to 0 at its rim. */
const patch = ([px, pz, r]: number[], x: number, z: number): number => 1 - smoothstep(0.55 * r, r, Math.hypot(x - px, z - pz));

/** What the shore is like near a spot, 0..1 each: pebble beach, or the rocky headland. Elsewhere grass grows down to the water. */
export const beach = (x: number, z: number): number => data.lake.beaches.reduce((m, b) => Math.max(m, patch(b, x, z)), 0);
export const headland = (x: number, z: number): number => patch(data.lake.headland, x, z);

/** Metres from a rectangle [x0, z0, x1, z1]; 0 inside it. */
export function rectDistance([x0, z0, x1, z1]: number[], x: number, z: number): number {
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
}

export const houseDistance = (x: number, z: number): number => rectDistance(data.housePad, x, z);

/** Metres from the middle of the path round the lake. */
export const pathDistance = (x: number, z: number): number => Math.abs(LOOP.distance(x, z));

/** The footpath from the gate past the arbour to the path round the lake. Only `pathMask` knows it: the trees were planted by `pathDistance`, and none of them may move, or no baked light would fit any more. */
export const FOOTPATH: readonly [number, number][] = along(data.footpath.line, 6);
const NEAR_FOOTPATH = ((xs: number[], zs: number[]): number[] => [Math.min(...xs) - 1, Math.min(...zs) - 1, Math.max(...xs) + 1, Math.max(...zs) + 1])(FOOTPATH.map((p) => p[0]), FOOTPATH.map((p) => p[1]));
function onFootpath(x: number, z: number): number {
  if (x < NEAR_FOOTPATH[0] || z < NEAR_FOOTPATH[1] || x > NEAR_FOOTPATH[2] || z > NEAR_FOOTPATH[3]) return 0;
  const { halfWidth } = data.footpath; return 1 - smoothstep(halfWidth - 0.2, halfWidth + 0.15, lineDistance(FOOTPATH, x, z));
}

/** Under the gate's little roof, where no rain falls and no snow: gravel, not grass. */
function byGate(x: number, z: number): number {
  const { at, turn, roof } = house.porch.gate; const [dx, dz] = [x - at[0], z - at[1]]; const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const out = Math.max(Math.abs(dx * c - dz * s) - roof.long / 2, Math.abs(dx * s + dz * c) - roof.wide / 2); return 1 - smoothstep(0.1, 0.4, out);
}

/** 1 on a gravel path, fading to 0 at its edges. */
export function pathMask(x: number, z: number): number {
  const loop = 1 - smoothstep(data.loop.halfWidth - 0.25, data.loop.halfWidth + 0.15, pathDistance(x, z));
  const { from, to, halfWidth } = data.trail;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const t = Math.min(1, Math.max(0, ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz)));
  const d = Math.hypot(x - from[0] - dx * t, z - from[1] - dz * t);
  return Math.max(loop, 1 - smoothstep(halfWidth - 0.25, halfWidth + 0.15, d), onFootpath(x, z), z < HILL_FROM ? Math.max(hillCover(x, z).path, byGate(x, z)) : 0);
}

function roll(x: number, z: number): number {
  return 0.6 * Math.sin(x / 9 + 1.3) * Math.cos(z / 11 + 0.4) + 0.4 * Math.sin((x + z) / 6.3 + 2.1);
}

/** Beaches run out gently, grassy banks drop sooner, the headland is steep, and the hidden arm stays shallow. */
function lakeBed(x: number, z: number, d: number): number {
  const [sand, rock] = [beach(x, z), headland(x, z)];
  const edge = 1.25 + 0.75 * sand - 0.45 * rock;
  // The shelf of shallow water is now wide and now narrow.
  const shelf = 0.5 + 0.28 * Math.sin(x * 0.62 + 1.1) + 0.22 * Math.sin(z * 0.71 + x * 0.33);
  return WATER_Y + 0.15 - 0.7 * smoothstep(0, edge, -d) - 1.8 * (1 - 0.6 * patch(data.lake.shallows, x, z)) * smoothstep(0.75 * edge + 1.3 * shelf * (1 - rock), 7.4 + 2.4 * shelf + sand - 3.5 * rock, -d);
}

/** Bare ground, without decks: flat round the house, down to the lake, up into the woods, then hills; behind the gate the way up to the temple is cut into them. */
export const groundHeight = (x: number, z: number): number => courtHeight(x, z, () => bareHeight(x, z));
/** The same before the court was laid out at the foot of the hill: scripts/shape_court.py starts from it. */
export const bareHeight = (x: number, z: number): number => hillHeight(x, z, wildHeight(x, z));
setHillGround(groundHeight);

function wildHeight(x: number, z: number): number {
  const d = shoreDistance(x, z);
  if (d < 0) return lakeBed(x, z, d);
  const wild = smoothstep(2, 14, houseDistance(x, z));
  const r = Math.hypot(x - data.play.center[0], z - data.play.center[1]);
  let y = -0.85 * (1 - smoothstep(0, 9, d));
  y += wild * smoothstep(4, 12, d) * (0.3 * roll(x, z) + 1.8 * smoothstep(5, 20, d));
  y += 4.5 * smoothstep(data.play.radius - 3, data.play.radius + 10, r);
  const far = smoothstep(55, 170, r);
  if (far > 0) y += far * (22 + 9 * Math.sin(x / 47 + 0.7) * Math.cos(z / 39 + 2.0) + 5 * Math.sin((x - z) / 23));
  return y;
}

export function groundSolids(): Solid[] {
  return data.platforms.map((p) => ({
    id: p.id, kind: 'deck', collide: true, rotY: 0,
    center: [0, 1, 2].map((i) => (p.min[i] + p.max[i]) / 2) as Vec3,
    size: [0, 1, 2].map((i) => p.max[i] - p.min[i]) as Vec3,
  }));
}

const jetty = data.platforms.find((p) => p.id === data.jetty)!;
export const JETTY = { x0: jetty.min[0], x1: jetty.max[0], z0: jetty.min[2], z1: jetty.max[2], y: jetty.max[1] };

export function jettySeat(): SeatPlace {
  const s = data.jettySeat;
  return { id: 'jetty-end', position: [s.pos[0], JETTY.y + 0.06, s.pos[1]], yaw: Math.PI, stand: [s.stand[0], JETTY.y, s.stand[1]], eyeOffset: 0.78 };
}
