import data from '../../layout/grounds.json';
import type { SeatPlace, Solid, Vec3 } from './types';

export const GROUNDS = data;
export const WATER_Y = data.lake.waterY;

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Shoreline radius at the angle atan2(z - cz, x - cx). */
export function shoreRadius(angle: number): number {
  let r = data.lake.radius;
  for (const [amp, freq, phase] of data.lake.terms) r += amp * Math.sin(freq * angle + phase);
  return r;
}

/** Radial metres outside the shoreline (negative in the lake). */
export function shoreDistance(x: number, z: number): number {
  const dx = x - data.lake.center[0];
  const dz = z - data.lake.center[1];
  return Math.hypot(dx, dz) - shoreRadius(Math.atan2(dz, dx));
}

/** The point `offset` metres outside the shoreline at `angle`. */
export function shorePoint(angle: number, offset: number): [number, number] {
  const r = shoreRadius(angle) + offset;
  return [data.lake.center[0] + Math.cos(angle) * r, data.lake.center[1] + Math.sin(angle) * r];
}

/** Metres from a rectangle [x0, z0, x1, z1]; 0 inside it. */
export function rectDistance([x0, z0, x1, z1]: number[], x: number, z: number): number {
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
}

export const houseDistance = (x: number, z: number): number => rectDistance(data.housePad, x, z);

/** 1 on a gravel path, fading to 0 at its edges. */
export function pathMask(x: number, z: number): number {
  const loop = 1 - smoothstep(data.loop.halfWidth - 0.25, data.loop.halfWidth + 0.15, Math.abs(shoreDistance(x, z) - data.loop.offset));
  const { from, to, halfWidth } = data.trail;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const t = Math.min(1, Math.max(0, ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz)));
  const d = Math.hypot(x - from[0] - dx * t, z - from[1] - dz * t);
  return Math.max(loop, 1 - smoothstep(halfWidth - 0.25, halfWidth + 0.15, d));
}

function roll(x: number, z: number): number {
  return 0.6 * Math.sin(x / 9 + 1.3) * Math.cos(z / 11 + 0.4) + 0.4 * Math.sin((x + z) / 6.3 + 2.1);
}

/** Bare ground, without decks: flat round the house, down to the lake, up into the woods, then hills. */
export function groundHeight(x: number, z: number): number {
  const d = shoreDistance(x, z);
  if (d < 0) return WATER_Y + 0.15 - 0.7 * smoothstep(0, 2, -d) - 1.8 * smoothstep(1.5, 9, -d);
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
