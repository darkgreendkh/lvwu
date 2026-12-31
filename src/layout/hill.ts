import data from '../../layout/hill.json';
import type { Ramp, SeatPlace, Solid, Vec3 } from './types';

/** The hill behind the gate: bamboo, a tea house by a pond, a hot spring in the woods, stone stairs up to a temple. blender/hill.py and blender/temple.py build from the same numbers.
 *  Nothing here may lean on grounds.ts while modules load: that one asks this for its heights. */
export const HILL = data;
type Spot = readonly [x: number, z: number];

const step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** `to` within, `h` from `soft` metres on. */
const mix = (h: number, to: number, d: number, soft: number): number => to + (h - to) * step(0, soft, d);
export const rectAway = (x: number, z: number, cx: number, cz: number, hw: number, hd: number, turn = 0): number => {
  const c = Math.cos(turn); const s = Math.sin(turn); const u = (x - cx) * c - (z - cz) * s; const v = (x - cx) * s + (z - cz) * c;
  return Math.hypot(Math.max(Math.abs(u) - hw, 0), Math.max(Math.abs(v) - hd, 0));
};
const wob = (x: number, z: number, s = 1): number => Math.sin(x * 1.3 * s + 1) * Math.cos(z * 1.1 * s + 0.4) * 0.5 + Math.sin((x + z) * 2.3 * s) * 0.3 + Math.sin((x - 2 * z) * 0.7 * s + 2) * 0.2;
/** 1 on a pool's rim, less within. */
const oval = (x: number, z: number, [cx, cz]: readonly number[], [rx, rz]: readonly number[]): number => {
  const a = Math.atan2(z - cz, x - cx); const k = 0.09;
  return Math.hypot((x - cx) / rx, (z - cz) / rz) / (1 + k * Math.sin(2 * a + 0.6) + k * 0.8 * Math.sin(3 * a + 2) + k * 0.4 * Math.sin(5 * a));
};

/** A smooth line through points with heights. */
function smooth(line: readonly (readonly number[])[], k: number): [number, number, number][] {
  const out = line.slice(1).flatMap((_, i) => {
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((q) => line[Math.min(line.length - 1, Math.max(0, q))]);
    return Array.from({ length: k }, (_u, s) => { const t = s / k; return [0, 1, 2].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - 3 * c[n] + d[n] - a[n]) * t ** 3)) as [number, number, number]; });
  });
  return [...out, line[line.length - 1] as unknown as [number, number, number]];
}

/** A line on the ground with heights, `half` as wide to either side, its bank `soft` metres. */
class Trail {
  private readonly box: readonly [number, number, number, number];
  constructor(readonly points: readonly (readonly [number, number, number])[], readonly half: number, readonly soft: number) {
    const xs = points.map((p) => p[0]); const zs = points.map((p) => p[1]); this.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  }
  /** How far off, and how high the line is where it comes nearest. Beyond `reach` nobody needs to know exactly. */
  at(x: number, z: number, reach = this.half + this.soft): { d: number; y: number } {
    const { box: b } = this; const u = Math.max(b[0] - x, 0, x - b[2]); const v = Math.max(b[1] - z, 0, z - b[3]); const off = Math.sqrt(u * u + v * v); if (off > reach) return { d: off, y: 0 };
    const { last } = this; if (last.x === x && last.z === z) return last.found;
    last.x = x; last.z = z; return last.found = this.find(x, z);
  }

  /** The last answer: whoever asks about a spot mostly asks several times. */
  private readonly last = { x: NaN, z: NaN, found: { d: 0, y: 0 } };
  private find(x: number, z: number): { d: number; y: number } {
    let d = Infinity; let y = 0; const { points: p } = this;
    for (let i = 1; i < p.length; i++) {
      const [ax, az, ay] = p[i - 1]; const dx = p[i][0] - ax; const dz = p[i][1] - az; const l = dx * dx + dz * dz; if (l < 1e-9) continue;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)); const u = ax + dx * t - x; const v = az + dz * t - z; const e = u * u + v * v; if (e < d) { d = e; y = ay + (p[i][2] - ay) * t; }
    }
    return { d: Math.sqrt(d), y };
  }
}
const SX = data.stair.x;
export const TRAILS = {
  main: new Trail(smooth(data.main, 8), 0.95, 2.2), tea: new Trail(smooth(data.toTea, 8), 0.7, 1.6), spring: new Trail(smooth(data.toSpring, 8), 0.7, 1.8), hut: new Trail(smooth(data.toHut, 8), 0.5, 0.9),
  stair: new Trail(data.flights.flatMap(([z0, z1, y0, y1]) => [[SX, z0, y0], [SX, z1, y1]] as [number, number, number][]), 1.9, 2.6),
} as const;
type TrailName = keyof typeof TRAILS;
export const trailAway = (name: TrailName, x: number, z: number, reach = 12): number => TRAILS[name].at(x, z, reach).d;

const { temple: T, pond: POND, spring: SPRING, tea: TEA, hut: HUT, platform: PLATFORM } = data;
export const TEMPLE = { x: T.at[0], z: T.at[1], hw: T.half[0], hd: T.half[1], y: T.y, front: T.at[1] + T.half[1], back: T.at[1] - T.half[1], west: T.at[0] - T.half[0], east: T.at[0] + T.half[0] };
export { POND, SPRING, TEA };

/** Metres from the hut by the spring, its veranda and its step included. */
const hutAway = (x: number, z: number): number => { const { at, turn, half } = HUT; const s = 0.5; return rectAway(x, z, at[0] + s * Math.sin(turn), at[1] + s * Math.cos(turn), half[0] + 0.25, half[1] + 0.85, turn); };

/** The land begins to rise into the hill here; south of it nothing of this counts. */
export const HILL_FROM = -13;
/** The hill's shape over the land as it was. */
export function hillHeight(x: number, z: number, natural: number): number {
  if (z >= HILL_FROM || Math.abs(x) > 60 || z < -112) return natural;
  let h = natural + 0.05 * wob(x, z, 0.6);
  h = mix(h, TEA.y, rectAway(x, z, 5.8, -34, 6.5, 6.2), 5);
  h = mix(h, SPRING.y + 0.16, Math.max(0, Math.hypot(x - SPRING.at[0], z - SPRING.at[1]) - 6.6), 5);
  // The hut stands level, its back cut a little into the slope.
  h = mix(h, SPRING.y + 0.14, hutAway(x, z), 3.4);
  // The temple's terrace: cut into the slope behind, standing on a wall in front.
  const d = rectAway(x, z, TEMPLE.x, TEMPLE.z, TEMPLE.hw, TEMPLE.hd); h = mix(h, 16.3 + 1.7 * step(75.5, 82, -z), d, 7);
  for (const t of Object.values(TRAILS)) { const { d: e, y } = t.at(x, z); if (e < t.half + t.soft) h = mix(h, y - 0.02, Math.max(0, e - t.half), t.soft); }
  if (d <= 0) h = TEMPLE.y;
  const p = oval(x, z, POND.at, POND.r); if (p < 1.18) h = Math.min(h, POND.y + 0.2 - 0.95 * (1 - step(0.55, 1.12, p)));
  const q = oval(x, z, SPRING.at, SPRING.r); if (q < 1.1) h = SPRING.y + 0.14 - 1.0 * (1 - step(0.8, 1.02, q));
  // The gate stands where it stood.
  return mix(h, natural, Math.max(0, HILL_FROM - z - 0.9), 1.6);
}

/** How deep in the pools a spot lies: less than 1 is water. */
export const pondAt = (x: number, z: number): number => oval(x, z, POND.at, POND.r);
export const springAt = (x: number, z: number): number => oval(x, z, SPRING.at, SPRING.r);

/** The bamboo grove, its edge uneven; `m` metres wider. */
export const inGrove = (x: number, z: number, m = 0): boolean => x > -20 - m + 2 * Math.sin(z * 0.4) && x < 3.4 + m + 1.2 * Math.sin(z * 0.7) && z > -44 - m + 1.5 * Math.sin(x * 0.5) && z < -25.2 + m + 1.5 * Math.sin(x * 0.6 + 1);
export const onTemple = (x: number, z: number, m = 0): boolean => Math.abs(x - TEMPLE.x) < TEMPLE.hw + m && Math.abs(z - TEMPLE.z) < TEMPLE.hd + m;
const teaPad = (x: number, z: number, m = 0): boolean => Math.abs(x - 7) < 6.6 + m && Math.abs(z + 34.4) < 6 + m;
const nearSpring = (x: number, z: number, m = 0): boolean => Math.hypot(x - SPRING.at[0], z - SPRING.at[1]) < 6.6 + m;
/** On one of the paths, or closer than `m` to it. */
export const onWay = (x: number, z: number, m = 0): boolean => trailAway('main', x, z) < 0.85 + m || trailAway('tea', x, z) < 0.65 + m || trailAway('spring', x, z) < 0.65 + m || trailAway('hut', x, z) < 0.45 + m || trailAway('stair', x, z) < 1.75 + m;

/** From a building's own axes to the ground plan, and back. */
const turned = ({ at, turn }: { at: number[]; turn: number }): { out: (u: number, v: number) => [number, number]; into: (x: number, z: number) => [number, number] } => {
  const c = Math.cos(turn); const s = Math.sin(turn);
  return { out: (u, v) => [at[0] + u * c + v * s, at[1] - u * s + v * c], into: (x, z) => [(x - at[0]) * c - (z - at[1]) * s, (x - at[0]) * s + (z - at[1]) * c] };
};
export const TEA_PLAN = turned(TEA); export const HUT_PLAN = turned(HUT);
const [TW, TD] = TEA.half; const [KW, KD] = HUT.half;

/** Whether trees may stand there, and how tall: none on the paths and in the clearings, low ones where the temple looks out on the house and the lake. */
export function roomForTree(x: number, z: number, ground: number): number {
  if (z >= HILL_FROM) return Infinity;
  if (onWay(x, z, 1.5) || inGrove(x, z, 1) || teaPad(x, z, 1.8) || nearSpring(x, z, 1.4) || hutAway(x, z) < 1.7 || onTemple(x, z, 3) || trailAway('stair', x, z) < 4.2) return 0;
  if (z > -74 && z < -14 && x > -7.5 - (z + 74) * 0.1 && x < 6 + (z + 74) * 0.3) {
    let room = 18.7 - (z + 74) * 0.172 - ground; if (x > -2 && x < 5 + (z + 74) * 0.24) room = Math.min(room, 18.9 - (z + 74) * 0.232 - ground);
    return room < 4.2 ? 0 : room;
  }
  return Infinity;
}

/** Where only low things may grow, for nothing else would leave room. */
export const underfoot = (x: number, z: number, m: number): boolean => onWay(x, z, m) || teaPad(x, z, -0.5) || pondAt(x, z) < 1.45 || nearSpring(x, z, -0.4) || onTemple(x, z, 0.6);

/** What covers the ground on the hill, over what would be there: how far it is woodland floor, and how far trodden gravel between flags. */
export function hillCover(x: number, z: number): { woods: number; path: number } {
  const lines = Math.min(...(Object.keys(TRAILS) as TrailName[]).map((n) => trailAway(n, x, z, 4) - TRAILS[n].half * 0.9));
  const glade = Math.max(1 - step(0, 5, rectAway(x, z, 7, -33.5, 6, 6.5)), 1 - step(5.5, 9.5, Math.hypot(x - SPRING.at[0], z - SPRING.at[1])));
  const open = step(0, 3, x + 1) * (1 - step(4, 8, x - (z + 74) * 0.24)) * step(-73, -68, z) * (1 - step(-22, -16, z));
  return { woods: (1 - 0.85 * glade) * (1 - 0.62 * open), path: Math.max(1 - step(-0.1, 0.5, lines), onTemple(x, z) ? 1 : 0) };
}

/** Metres from floors, pools and beds, where neither grass nor bushes stand. */
export function hillBuilt(x: number, z: number): number {
  if (z > HILL_FROM) return 3;
  const [tu, tv] = TEA_PLAN.into(x, z); const [hu, hv] = HUT_PLAN.into(x, z);
  const rect = (u: number, v: number, u0: number, u1: number, v0: number, v1: number): number => Math.hypot(Math.max(u0 - u, 0, u - u1), Math.max(v0 - v, 0, v - v1));
  return Math.min(rect(tu, tv, -TW - 0.65, TW + 0.1, -TD - 0.1, TD + 1.2), rect(hu, hv, -KW - 0.1, KW + 0.1, -KD - 0.1, KD + 0.9), rect(x, z, PLATFORM.at[0] - PLATFORM.size[0] / 2, PLATFORM.at[0] + PLATFORM.size[0] / 2, PLATFORM.at[1] - PLATFORM.size[1] / 2, PLATFORM.at[1] + PLATFORM.size[1] / 2),
    onTemple(x, z) ? 0 : 3, Math.max(0, pondAt(x, z) - 1.12) * 2.5, Math.max(0, springAt(x, z) - 1.12) * 3, Math.max(0, trailAway('stair', x, z) - 1.95));
}

/** The steps of the long stair, from the lowest up: z where each begins and ends, and its top. */
export const STAIR_STEPS: readonly { z0: number; z1: number; y: number }[] = data.flights.flatMap(([z0, z1, y0, y1]) => {
  const n = Math.round((y1 - y0) / data.stair.rise); const h = (y1 - y0) / n; const d = (z0 - z1) / n;
  return Array.from({ length: n }, (_, i) => ({ z0: z0 - d * (i + 1), z1: z0 - d * i, y: y0 + h * (i + 1) }));
});

const box = (id: string, center: Vec3, size: Vec3, rotY = 0, kind: Solid['kind'] = 'glasshouse'): Solid => ({ id, kind, collide: true, rotY, center, size });
const HALL = { x: TEMPLE.x, z: T.hallZ, y: TEMPLE.y + T.hallFloor };
export { HALL };

/** What one stands on and runs into there. */
export function hillSolids(): Solid[] {
  const out: Solid[] = []; const Y = TEMPLE.y; const f0 = TEA.y + TEA.floor;
  const tea = (id: string, u: number, y0: number, y1: number, v: number, w: number, d: number, kind?: Solid['kind']): void => { const [x, z] = TEA_PLAN.out(u, v); out.push(box(id, [x, (y0 + y1) / 2, z], [w, y1 - y0, d], TEA.turn, kind)); };
  tea('tea-floor', 0, TEA.y - 0.3, f0 + 0.02, 0, 2 * TW + 0.2, 2 * TD + 0.1); tea('tea-veranda', 0, TEA.y - 0.3, f0 - 0.05, TD + 0.6, 2 * TW + 0.2, 1.15);
  tea('tea-wall-n', 0, f0, f0 + 2.4, -TD, 2 * TW, 0.12); tea('tea-wall-e', TW, f0, f0 + 2.4, 0, 0.12, 2 * TD);
  for (const u of [-TW, -TW / 3, TW / 3, TW]) tea(`tea-post-${u.toFixed(1)}`, u, f0, f0 + 2.4, TD, 0.15, 0.15);
  tea('tea-post-w', -TW, f0, f0 + 2.4, -TD, 0.15, 0.15);
  tea('tea-table', -0.05, f0, f0 + 0.4, -0.05, 1.35, 0.7, 'furniture'); tea('tea-hearth', 1.55, f0, f0 + 0.5, -0.95, 0.46, 0.46, 'furniture'); tea('tea-alcove', -TW * 2 / 3, f0, f0 + 0.6, -TD + 0.31, 2 * TW / 3, 0.58, 'furniture'); tea('tea-chest', TW * 2 / 3, f0, f0 + 0.6, -TD + 0.21, 1.62, 0.35, 'furniture');
  for (const u of [-0.95, 0.85]) tea(`tea-cushion-${u}`, u, f0, f0 + 0.12, -0.05, 0.5, 0.5); tea('tea-cushion-s', -0.05, f0, f0 + 0.12, 0.62, 0.5, 0.5);
  tea('tea-step', -3.32, TEA.y - 0.2, TEA.y + 0.24, -0.1, 0.56, 1.5);
  // The basin the bamboo runs into.
  out.push(box('tea-basin', [4.1, 6.45, -33.35], [0.68, 0.7, 0.68], 0, 'furniture'));
  const hut = (id: string, u: number, y0: number, y1: number, v: number, w: number, d: number, kind?: 'furniture'): void => { const [x, z] = HUT_PLAN.out(u, v); const g = SPRING.y + 0.16; out.push(box(id, [x, g + (y0 + y1) / 2, z], [w, y1 - y0, d], HUT.turn, kind)); };
  hut('hut-floor', 0, -0.3, 0.36, 0, 2 * KW + 0.1, 2 * KD); hut('hut-veranda', 0, -0.3, 0.36, KD + 0.45, 2 * KW + 0.1, 0.9); hut('hut-wall-n', 0, 0.36, 2.5, -KD, 2 * KW, 0.1); for (const u of [-KW, KW]) hut(`hut-wall-${u}`, u, 0.36, 2.5, 0, 0.1, 2 * KD);
  hut('hut-front-w', -KW + 0.49, 0.36, 2.5, KD, 0.98, 0.1); hut('hut-front-e', KW - 0.49, 0.36, 2.5, KD, 0.98, 0.1); hut('hut-shelf', 0, 0.36, 1.4, -KD + 0.23, 2 * KW - 0.2, 0.4, 'furniture'); hut('hut-seat', KW - 0.29, 0.36, 0.8, 0.3, 0.36, 1.3, 'furniture'); hut('hut-bench', -1.12, 0.36, 0.8, KD + 0.3, 1.02, 0.34, 'furniture');
  hut('hut-step', 0, -0.3, 0.17, KD + 1.15, 1.6, 0.55);
  out.push(box('spring-platform', [PLATFORM.at[0], (PLATFORM.top + SPRING.y) / 2 - 0.1, PLATFORM.at[1]], [PLATFORM.size[0], PLATFORM.top - SPRING.y + 0.2, PLATFORM.size[1]]));
  // The temple: court, wall and rail in front, walls round it, gate.
  out.push(box('court', [TEMPLE.x, Y - 0.24, TEMPLE.z], [2 * TEMPLE.hw + 0.4, 0.52, 2 * TEMPLE.hd]));
  const SG = data.stair.half + 0.42; for (const [k, x0, x1] of [['w', TEMPLE.west - 0.25, SX - SG], ['e', SX + SG, TEMPLE.east + 0.25]] as const) out.push(box(`rail-${k}`, [(x0 + x1) / 2, Y - 0.8, TEMPLE.front + 0.2], [x1 - x0, 3.8, 0.4]));
  out.push(box('yard-w', [TEMPLE.west + 0.1, Y + 1.1, TEMPLE.z], [0.45, 2.6, 2 * TEMPLE.hd]), box('yard-e', [TEMPLE.east - 0.1, Y + 1.1, TEMPLE.z], [0.45, 2.6, 2 * TEMPLE.hd]), box('yard-n', [TEMPLE.x, Y + 1.1, TEMPLE.back + 0.15], [2 * TEMPLE.hw, 2.6, 0.45]));
  for (const s of [-1, 1]) {
    out.push(box(`temple-gate-wall-${s}`, [SX + s * 3.125, Y + 1.1, T.gateZ], [2.35, 2.6, 0.45]), box(`temple-gate-jamb-${s}`, [SX + s * 1.6, Y + 1.5, T.gateZ], [0.42, 3, 0.2]), box(`temple-gate-leaf-${s}`, [SX + s * 1.42, Y + 1.3, T.gateZ - 0.75], [0.14, 2.4, 1.33]));
    for (const z of [-1, 1]) out.push(box(`temple-gate-post-${s}-${z}`, [SX + s * 1.75, Y + 1.6, T.gateZ + z], [0.34, 3.2, 0.34]));
  }
  // The hall, its steps climbed as a slope, its walls and its columns.
  const { x: hx, z: hz, y: hy } = HALL; out.push(box('hall-floor', [hx, (Y - 0.3 + hy) / 2, hz + 0.15], [12.4, hy - Y + 0.3, 9.1]));
  for (const x of [-5, 5]) out.push(box(`hall-side-${x}`, [hx + x, hy + 1.6, hz - 0.575], [0.2, 3.2, 5.05])); out.push(box('hall-back', [hx, hy + 1.6, hz - 3.1], [10, 3.2, 0.2]));
  for (const x of [-5, -3.15, -1.4, 1.4, 3.15, 5]) for (const z of [3.3, 1.95]) out.push(box(`hall-post-${x}-${z}`, [hx + x, hy + 1.7, hz + z], [0.36, 3.4, 0.36]));
  for (const s of [-1, 1]) { out.push(box(`hall-door-${s}`, [hx + s * 3.2, hy + 1.4, hz + 1.95], [3.6, 2.8, 0.1]), box(`hall-open-${s}`, [hx + s * 1.17, hy + 1.4, hz + 1.66], [0.2, 2.8, 0.7]), box(`hall-step-side-${s}`, [hx + s * 1.86, Y + 0.35, hz + 5.35], [0.3, 0.9, 1.6])); }
  out.push(box('hall-altar', [hx, hy + 0.5, hz - 0.7], [2.6, 1.0, 0.75]), box('hall-dais', [hx, hy + 1.0, hz - 2.1], [3.2, 2.0, 1.5]), box('hall-cushion', [hx, hy + 0.05, hz + 0.75], [0.62, 0.14, 0.62]));
  // Bell pavilion: a low plinth, four posts, the bell.
  const [bx, bz] = T.bell; out.push(box('bell-floor', [bx, Y + 0.02, bz], [3.1, 0.52, 3.1])); for (const a of [-1.05, 1.05]) for (const b of [-1.05, 1.05]) out.push(box(`bell-post-${a}-${b}`, [bx + a, Y + 1.6, bz + b], [0.26, 3, 0.26])); out.push(box('bell-bronze', [bx, Y + 1.95, bz], [0.8, 1.2, 0.8]));
  const [mx, mz] = T.monkHouse; out.push(box('monk-house', [mx - 0.0, Y + 1.4, mz], [2.95, 2.8, 6.3]), box('monk-house-floor', [mx + 0.3, Y + 0.02, mz], [4.4, 0.48, 6.7]));
  out.push(box('burner', [TEMPLE.x, Y + 0.6, T.burnerZ], [1.15, 1.2, 1.15]), box('ginkgo', [T.ginkgo[0], Y + 1.5, T.ginkgo[1]], [0.7, 3, 0.7]), box('ginkgo-ring', [T.ginkgo[0], Y + 0.1, T.ginkgo[1]], [2.2, 0.4, 2.2]), box('jar', [T.jar[0], Y + 0.4, T.jar[1]], [0.8, 0.8, 0.8]));
  const [ax, az, cx, cz] = T.bed; out.push(box('bed', [(ax + cx) / 2, Y + 0.13, (az + cz) / 2], [cx - ax + 0.1, 0.3, cz - az + 0.1]));
  for (const s of [-1, 1]) out.push(box(`court-lantern-${s}`, [SX + s * 2.6, Y + 0.7, -88], [0.5, 1.4, 0.5]), box(`court-tub-${s}`, [SX + s * 4.6, Y + 0.4, -88.3], [0.7, 0.8, 0.7]), box(`gate-pot-${s}`, [SX + s * 2.9, Y + 0.25, -77.4], [0.4, 0.5, 0.4]));
  out.push(box('temple-bench', [TEMPLE.west + 3, Y + 0.25, TEMPLE.front - 1.3], [1.5, 0.5, 0.42]));
  for (const { x, z, s } of LANTERNS) out.push(box(`lantern-${x}-${z}`, [x, lanternGround(x, z) + 0.6 * s, z], [0.42 * s, 1.5 * s, 0.42 * s], 0, 'furniture'));
  return out;
}

/** Lanterns of stone along the way; `s`: how large. blender/hill.py sets them down where the ground is. */
export const LANTERNS: readonly { x: number; z: number; s: number }[] = [
  ...[[-8.35, -48.9], [-3.65, -48.9], [-8.4, -58.2], [-3.6, -58.2], [-8.4, -66.8], [-3.6, -66.8]].map(([x, z]) => ({ x, z, s: 1.15 })),
  ...[[-8.75, -27.35], [-2.4, -30.2], [-6.7, -36.6], [-4.9, -42.4], [-13, -46.8], [-5.0, -17.9], [-6.55, -20.55], [-11.15, -23.6]].map(([x, z]) => ({ x, z, s: 0.62 })),
  { x: 3, z: -30.6, s: 0.95 }, { x: -18.9, z: -45.2, s: 1 }, { x: -19.6, z: -51.7, s: 1 }, { x: -27.8, z: -45.4, s: 1 },
];
let heightAt: (x: number, z: number) => number = () => 0;
/** grounds.ts tells how high the ground is, once it knows. */
export const setHillGround = (f: (x: number, z: number) => number): void => { heightAt = f; };
const lanternGround = (x: number, z: number): number => heightAt(x, z);

/** Slopes in place of steps: the three flights, and the four steps of the hall. */
export function hillRamps(): Ramp[] {
  const h = data.stair.half + 0.42;
  const up = (id: string, x: [number, number], z0: number, y0: number, z1: number, y1: number): Ramp => ({ id, x, zLow: z0, yLow: y0, zHigh: z1, yHigh: y1 });
  return [...data.flights.map(([z0, z1, y0, y1], i) => up(`hill-flight-${i}`, [SX - h, SX + h], z0 + 0.18, y0, z1 + 0.18, y1)),
    ...([[0, 1], [1, 2]] as const).map(([a, b]) => up(`hill-landing-${a}`, [SX - h, SX + h], data.flights[a][1] + 0.19, data.flights[a][3], data.flights[b][0] + 0.17, data.flights[b][2] + 0.001)),
    up('hall-steps', [HALL.x - 1.72, HALL.x + 1.72], HALL.z + 6.24, TEMPLE.y + 0.02, HALL.z + 4.7, HALL.y)];
}

/** Lines nobody gets across: from the round fence of the lake's side, up past everything, to the temple's front wall. */
export const FENCES: readonly (readonly Spot[])[] = [data.fence, data.fenceEast] as unknown as Spot[][];

/** On stone or on boards, for the sound of steps; null on open ground. */
export function hillFloor(x: number, y: number, z: number): 'wood' | 'stone' | null {
  if (z > HILL_FROM) return null;
  const [tu, tv] = TEA_PLAN.into(x, z); if (y > TEA.y + 0.3 && Math.abs(tu) < TW + 0.15 && tv > -TD - 0.1 && tv < TD + 1.25) return 'wood';
  const [hu, hv] = HUT_PLAN.into(x, z); if (y > SPRING.y + 0.35 && Math.abs(hu) < KW + 0.1 && hv > -KD - 0.1 && hv < KD + 0.95) return 'wood';
  if (Math.abs(x - PLATFORM.at[0]) < PLATFORM.size[0] / 2 && Math.abs(z - PLATFORM.at[1]) < PLATFORM.size[1] / 2) return 'wood';
  if (onTemple(x, z, 0.3) || trailAway('stair', x, z) < 1.95 || trailAway('main', x, z) < 0.62 || trailAway('tea', x, z) < 0.42 || trailAway('spring', x, z) < 0.42 || trailAway('hut', x, z) < 0.4) return 'stone';
  return null;
}

/** Places to sit. On cushions and in the water the eyes are low. */
export function hillSeats(): SeatPlace[] {
  const f0 = TEA.y + TEA.floor + 0.02; const tea = (u: number, v: number): [number, number] => TEA_PLAN.out(u, v);
  const [cx, cz] = tea(-0.05, 0.62); const [sx, sz] = tea(-0.05, 1.25); const [vx, vz] = tea(-0.9, TD + 0.75); const [ux, uz] = tea(-0.9, TD + 0.2);
  return [
    // At the table, looking out over the veranda at the pond; and on the edge of the veranda.
    { id: 'tea-cushion', position: [cx, f0 + 0.12, cz], yaw: Math.PI + TEA.turn, stand: [sx, f0, sz], eyeOffset: 0.78 },
    { id: 'tea-veranda', position: [vx, f0 - 0.05, vz], yaw: Math.PI + TEA.turn, stand: [ux, f0, uz], eyeOffset: 0.78 },
    // In the hot water up to the shoulders, by the platform, looking into the woods.
    { id: 'spring-soak', position: [SPRING.at[0] + 3.0, SPRING.y - 0.62, SPRING.at[1] + 0.2], yaw: Math.PI / 2 - 0.1, stand: [PLATFORM.at[0] - 0.1, PLATFORM.top, PLATFORM.at[1]], eyeOffset: 1.0 },
    // Under the ginkgo, over the rail at the lake; and on the cushion before the Buddha.
    { id: 'temple-bench', position: [TEMPLE.west + 3, TEMPLE.y + 0.5, TEMPLE.front - 1.3], yaw: Math.PI - 0.12, stand: [TEMPLE.west + 3, TEMPLE.y + 0.02, TEMPLE.front - 2.0] },
    { id: 'hall-cushion', position: [HALL.x, HALL.y + 0.12, HALL.z + 0.75], yaw: 0, stand: [HALL.x, HALL.y, HALL.z + 1.35], eyeOffset: 0.76 },
  ];
}
