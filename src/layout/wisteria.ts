import type { SceneSpec } from '../scenes';
import { GLASSHOUSE as G, POSTS, STEPS, beamAt, glassAt, glasshouseDistance } from './glasshouse';
import { groundHeight, rectDistance } from './grounds';
import { random } from './trees';
import type { Vec3 } from './types';

/** The wisteria on the arbour: where its stems wind, its leaves spread and its flowers hang. src/world/Wisteria.ts draws it, blender/wisteria.py lets it shade the baked light.
 *  It grows along the lake side and the west side; between them one looks up at the sky. */
export interface Stem { points: Vec3[]; /** At its root, and at its end. */ radius: [number, number] }
/** One leaf with its eleven leaflets. */
export interface Spray { at: Vec3; /** The way to its tip, and the way its upper side faces. */ out: Vec3; up: Vec3; size: number; /** 0..1: which colour of the season it takes, and how light that is. */ tone: number; shade: number; /** 0..1: the last to come out in spring, the first to fall. */ late: number }
export interface Raceme { at: Vec3; length: number; turn: number; tone: number; shade: number }
export interface Petal { x: number; y: number; z: number; yaw: number; tilt: number; scale: number; tone: number }

/** Nothing of it hangs lower over the paving than this, nor stands higher than the bedroom's window sill allows. */
export const LOWEST = G.floor + 2.07; export const HIGHEST = 3.94;
const { roof } = G; const [WEST, MIDDLE] = [POSTS[3].x, POSTS[4].x]; const [NORTH, LAKE] = [POSTS[0].z, POSTS[3].z];
/** Where the first rafter runs, over the west side. */
const EAVE = roof.x0 + 0.05;
const HALF_BEAM = 0.035; const HALF_HIGH = 0.085;

const next = random(7319); const between = (a: number, b: number): number => a + (b - a) * next();
const bell = (width: number): number => width * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v); return v.map((c) => c / l) as Vec3; };

function grow(): { stems: Stem[]; leaves: Spray[]; racemes: Raceme[] } {
  const stems: Stem[] = []; const leaves: Spray[] = []; const racemes: Raceme[] = [];
  const smooth = (points: Vec3[], radius: [number, number]): Vec3[] => { stems.push({ points, radius }); return points; };

  // Up the posts, round and round.
  const climb = (x: number, z: number, phase: number, r: [number, number], wide: number, turns: number): void => {
    const top = beamAt(x) - 0.02; const points: Vec3[] = [];
    for (let i = 0; i <= 34; i++) { const t = i / 34; const a = phase + turns * 2 * Math.PI * t + 0.35 * Math.sin(t * 9 + phase); const w = wide * (1.12 - 0.12 * t) + 0.008 * Math.sin(t * 17 + phase); points.push([x + w * Math.cos(a), G.floor - 0.02 + (top - G.floor) * t, z + w * Math.sin(a)]); }
    smooth(points, r);
  };
  // Each comes up on the inner side of its post, through a hole in the paving (blender/glasshouse.py ROOTS).
  climb(WEST, LAKE, 5.0, [0.046, 0.026], 0.094, 1.7); climb(WEST, LAKE, 4.1, [0.026, 0.015], 0.094, 2.3);
  climb(MIDDLE, LAKE, 4.5, [0.042, 0.024], 0.092, 1.6); climb(MIDDLE, LAKE, 5.6, [0.020, 0.012], 0.092, 2.6);
  climb(WEST, NORTH, 1.1, [0.038, 0.022], 0.092, 1.8);

  // Along beams and the first rafter, winding about them. `at(s)`: the middle of what carries it; `side`, `rise`: how far it keeps from that.
  const arm = (at: (s: number) => Vec3, long: number, along: 0 | 2, r: [number, number], phase: number, side: number, rise: number): Vec3[] => {
    const n = Math.max(6, Math.round(long / 0.11)); const points: Vec3[] = [];
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * long; const a = phase + s * 3.6 + 0.5 * Math.sin(s * 2.3 + phase); const [x, y, z] = at(s); const off = (side + 0.02) * Math.cos(a) + 0.014 * Math.sin(s * 11 + phase); const up = (rise + 0.02) * Math.sin(a);
      points.push(along === 0 ? [x, y + up, z + off] : [x + off, y + up, z]);
    }
    return smooth(points, r);
  };
  const lake = (x: number, way: 1 | -1) => (s: number): Vec3 => [x + way * s, beamAt(x + way * s), LAKE]; const north = (x: number, way: 1 | -1) => (s: number): Vec3 => [x + way * s, beamAt(x + way * s), NORTH];
  const eave = (z: number, way: 1 | -1) => (s: number): Vec3 => [EAVE, glassAt(EAVE) - 0.115, z + way * s];
  const arms = [
    arm(lake(WEST, 1), 2.3, 0, [0.024, 0.010], 0.6, HALF_BEAM, HALF_HIGH), arm(lake(WEST, -1), 0.5, 0, [0.018, 0.010], 2.0, HALF_BEAM, HALF_HIGH), arm(lake(MIDDLE, 1), 1.95, 0, [0.022, 0.007], 3.1, HALF_BEAM, HALF_HIGH), arm(lake(MIDDLE, -1), 1.9, 0, [0.016, 0.007], 5.2, HALF_BEAM, HALF_HIGH),
    arm(eave(LAKE + 0.3, -1), 2.7, 2, [0.020, 0.008], 1.2, 0.022, 0.06), arm(eave(NORTH - 0.2, 1), 2.4, 2, [0.018, 0.007], 4.4, 0.022, 0.06), arm(north(WEST, 1), 1.5, 0, [0.014, 0.006], 2.6, HALF_BEAM, HALF_HIGH), arm(north(WEST, -1), 0.45, 0, [0.013, 0.007], 0.3, HALF_BEAM, HALF_HIGH),
  ];
  // Some go out past the edge of the glass, over it, and lie down on top.
  const over = (x: number, back: number, phase: number): Vec3[] => {
    const g = glassAt(x); const drift = 0.35 * Math.sin(phase * 3);
    const path: [number, number][] = [[LAKE, -0.14], [LAKE + 0.22, -0.17], [roof.z1 - 0.06, -0.15], [roof.z1 + 0.06, -0.06], [roof.z1 + 0.05, 0.035], [roof.z1 - 0.12, 0.05], [roof.z1 - 0.12 - back * 0.5, 0.04], [roof.z1 - 0.12 - back, 0.03]];
    return smooth(path.map(([z, y], i): Vec3 => { const px = x + drift * (i / 7) + 0.03 * Math.sin(i * 2 + phase); return [px, g + y + (glassAt(px) - g), z]; }), [0.012, 0.005]);
  };
  const tops = [[-10.8, 0.9], [-10.35, 0.6], [-9.8, 0.95], [-9.2, 0.55], [-8.7, 0.8], [-8.0, 0.6], [-7.5, 0.45]].map(([x, back], i) => over(x, back, 1.3 * i + 0.4));
  // Thin shoots hang from all of these.
  for (const carrier of [...arms, ...tops]) for (let i = 2; i < carrier.length - 1; i += carrier.length > 9 ? 3 : 4) {
    if (next() < 0.35) continue;
    const [x, y, z] = carrier[i]; const long = between(0.14, 0.42); const a = between(0, 6.28); const above = y > glassAt(x); const points: Vec3[] = [];
    for (let k = 0; k <= 4; k++) { const t = k / 4; const px = x + 0.55 * long * t * Math.cos(a) + 0.02 * Math.sin(k * 2.2 + a); points.push([px, Math.max(LOWEST + 0.15, above ? glassAt(px) + 0.025 + 0.06 * Math.sin(t * 2.6) : Math.min(glassAt(px) - 0.03, y + long * (0.18 * t - 0.75 * t * t))), Math.max(z + 0.55 * long * t * Math.sin(a), roof.z0 - 0.1)]); }
    if (points.every(([px]) => px < G.x1 - 0.15)) smooth(points, [0.0055, 0.002]);
  }

  // Leaves in tufts: on the glass along its edge, beneath it about the beams, and over the edge.
  const tuft = (x: number, y: number, z: number, toward: Vec3, many: number): void => {
    const top = y > glassAt(x) && z < roof.z1 && x > roof.x0; const loose = !(z < roof.z1 && x > roof.x0);
    for (let k = 0; k < many; k++) {
      const size = between(0.15, 0.25); const a = k * 2.4 + between(-0.6, 0.6); let out: Vec3 = [Math.cos(a) + 0.7 * toward[0], between(-0.75, 0.25) - (loose ? 0.15 : 0), Math.sin(a) + 0.7 * toward[2]]; const from: Vec3 = [x + bell(0.05), y + bell(0.035), z + bell(0.05)];
      out = unit(out); const tip = from.map((v, i) => v + out[i] * size) as Vec3; const under = tip[2] < roof.z1 + 0.01 && tip[0] > roof.x0 - 0.01;
      // It lies on the glass or stays beneath; it does not go through.
      if (top) { from[1] = Math.max(from[1], glassAt(from[0]) + 0.03); if (under) tip[1] = Math.max(tip[1], glassAt(tip[0]) + 0.02); } else if (!loose) { from[1] = Math.min(from[1], glassAt(from[0]) - 0.05); if (under) tip[1] = Math.min(tip[1], glassAt(tip[0]) - 0.035); } else if (under) continue;
      from[1] = Math.min(from[1], HIGHEST - 0.03); tip[1] = Math.min(Math.max(tip[1], LOWEST + 0.08), HIGHEST - 0.03);
      if (Math.max(from[0], tip[0]) > G.x1 - 0.12) continue;
      const long = Math.hypot(...tip.map((v, i) => v - from[i])); out = unit(tip.map((v, i) => v - from[i]) as Vec3); const side = unit([out[2], bell(0.25), -out[0]]); const up = unit([side[1] * out[2] - side[2] * out[1], side[2] * out[0] - side[0] * out[2], side[0] * out[1] - side[1] * out[0]]);
      leaves.push({ at: from, out, up: up[1] < 0 ? up.map((v) => -v) as Vec3 : up, size: long, tone: next(), shade: between(0.78, 1.22), late: next() });
    }
  };
  /** Thickest in the west, thinning out toward the house. */
  const along = (): number => roof.x0 - 0.14 + 4.75 * next() ** 1.3;
  for (let i = 0; i < 168; i++) {
    const x = along(); const place = next(); const g = glassAt(x);
    if (place < 0.40) tuft(x, g + between(0.04, 0.24) * (1 - 0.3 * next()), between(4.25, roof.z1 - 0.02), [0, 0, 0.6], 5);
    else if (place < 0.70) tuft(x, g - between(0.07, 0.24), between(4.42, roof.z1 - 0.08), [0, 0, 0.5], 4);
    else tuft(x, g + between(-0.12, 0.20), roof.z1 + between(0.03, 0.12), [0, 0, 1], 6);
  }
  for (let i = 0; i < 74; i++) {
    const z = i % 5 ? between(roof.z0 + 0.05, 4.5) : between(roof.z0 + 0.05, 1.2); const place = next(); const g = glassAt(roof.x0);
    if (place < 0.38) { const x = between(roof.x0 + 0.03, roof.x0 + 0.65); tuft(x, glassAt(x) + between(0.04, 0.2), z, [-0.6, 0, 0], 5); }
    else if (place < 0.62) { const x = between(roof.x0 + 0.05, roof.x0 + 0.5); tuft(x, glassAt(x) - between(0.07, 0.24), z, [-0.5, 0, 0], 4); }
    else tuft(roof.x0 - between(0.03, 0.11), g + between(-0.10, 0.18), z, [-1, 0, 0], 5);
  }
  for (let i = 0; i < 9; i++) { const x = between(-10.9, -9.2); tuft(x, glassAt(x) + (i % 3 ? between(0.04, 0.16) : -0.12), between(roof.z0 + 0.02, 0.5), [0, 0, -0.5], 4); }
  // A few on the stems themselves, well above the pots.
  for (const [x, z, n] of [[WEST, LAKE, 9], [MIDDLE, LAKE, 8], [WEST, NORTH, 7]]) for (let i = 0; i < n; i++) { const a = between(0, 6.28); tuft(x + 0.12 * Math.cos(a), between(1.75, beamAt(x) - 0.1) > LOWEST + 0.1 ? between(LOWEST + 0.1, beamAt(x) - 0.1) : LOWEST + 0.2, z + 0.12 * Math.sin(a), [Math.cos(a), 0, Math.sin(a)], 3); }
  // And small ones all the way up, close to the wood.
  for (const [x, z, n] of [[WEST, LAKE, 40], [MIDDLE, LAKE, 34], [WEST, NORTH, 26]]) for (let i = 0; i < n; i++) {
    const a = between(0, 6.28); const y = between(1.0, LOWEST); const out = unit([Math.cos(a), between(-0.9, -0.1), Math.sin(a)]); const side = unit([out[2], 0, -out[0]]);
    leaves.push({ at: [x + 0.1 * Math.cos(a), y, z + 0.1 * Math.sin(a)], out, up: unit([side[1] * out[2] - side[2] * out[1], side[2] * out[0] - side[0] * out[2], side[0] * out[1] - side[1] * out[0]].map((v, _, all) => (all[1] < 0 ? -v : v)) as Vec3), size: between(0.08, 0.15), tone: next(), shade: between(0.78, 1.22), late: next() });
  }

  // Flowers hang under the beams and from the edge; the first hundred or so are spread like all of them.
  for (let i = 0; i < 300 && racemes.length < 175; i++) {
    const west = i % 4 === 3; const outer = next() < 0.68; const x = west ? (outer ? roof.x0 - between(0.04, 0.16) : between(roof.x0 + 0.04, roof.x0 + 0.4)) : roof.x0 - 0.05 + 4.55 * next() ** 1.15; const z = west ? between(roof.z0 + 0.1, 4.5) : outer ? roof.z1 + between(0.04, 0.20) : between(4.42, 4.95);
    const y = glassAt(x) - between(0.10, 0.24) - (!outer && !west && z < 4.72 ? 0.10 : 0); const length = Math.min(between(0.27, 0.46) * (i % 9 === 0 ? 1.12 : 1), y - LOWEST);
    if (length < 0.16 || x > G.x1 - 0.3 || racemes.some((r) => Math.hypot(r.at[0] - x, r.at[2] - z) < 0.08)) continue;
    racemes.push({ at: [x, y, z], length, turn: between(0, 6.283), tone: next(), shade: between(0.84, 1.16) });
  }
  // In such an order that the first half, or quarter, of the leaves is every second or fourth of each tuft.
  const place = leaves.map((_, i) => { let r = 0; for (let k = i, f = 0.5; k; k >>= 1, f /= 2) if (k & 1) r += f; return r; });
  return { stems, leaves: leaves.map((_, i) => i).sort((i, j) => place[i] - place[j]).map((i) => leaves[i]), racemes };
}

const GROWN = grow();
export const wisteria = (): typeof GROWN => GROWN;

/** How many flowers, or pods, hang there; how many petals, or leaves, lie below. */
export const BLOOM: Record<SceneSpec['plants'], { hang: number; lie: number }> = { spring: { hang: 999, lie: 620 }, summer: { hang: 132, lie: 150 }, autumn: { hang: 24, lie: 90 }, winter: { hang: 0, lie: 0 } };
/** How many of its leaves are out (Spray.late), and how large they have grown. */
export const FOLIAGE: Record<SceneSpec['plants'], { share: number; size: number }> = { spring: { share: 0.52, size: 0.68 }, summer: { share: 1.01, size: 1 }, autumn: { share: 0.74, size: 1 }, winter: { share: 0, size: 0 } };

/** What has come down: on the paving, on the steps and on the grass beside them, most of it under the edge. */
export function shed(): Petal[] {
  const out: Petal[] = []; const r = random(977); const near = (a: number, b: number): number => a + (b - a) * (r() + r() + r()) / 3;
  const slabs = [...STEPS.map((s) => ({ rect: s.rect, y: s.top })), { rect: [G.x0, G.z0, G.x1, G.z1], y: G.floor }].sort((a, b) => a.y - b.y);
  while (out.length < 620) {
    const west = r() < 0.27; const x = west ? near(-12.2, -9.7) : -11.6 + 5 * r() ** 1.2; const z = west ? 5 * r() : near(3.4, 6.5);
    const on = slabs.reduce<number | null>((y, s) => (rectDistance(s.rect, x, z) === 0 ? s.y : y), null);
    // Not half over an edge.
    if (slabs.some((s) => { const [a, b, c, d] = s.rect; const off = Math.min(x - a, c - x, z - b, d - z); return Math.abs(off) < 0.015; }) || on === null && glasshouseDistance(x, z) < 0.03) continue;
    out.push({ x, y: on === null ? groundHeight(x, z) + 0.012 + 0.05 * r() : on + 0.003, z, yaw: r() * 6.283, tilt: on === null ? (r() - 0.5) * 0.7 : 0, scale: 0.75 + 0.5 * r(), tone: r() });
  }
  return out;
}
