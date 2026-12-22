import type { Vector3 } from 'three';
import { GROUNDS, groundHeight, pathMask, shoreDistance, smoothstep } from '../layout/grounds';
import { groundCover } from '../outdoors/terrain';
import { insideness, roomAt } from '../world/rooms';

export type Surface = 'wood' | 'stone' | 'gravel' | 'grass' | 'earth' | 'snow';

/** What the feet stand on. `soft`: a rug takes the edge off the step. `snowed`: snow lies there, whatever is under it. */
export function surfaceAt(p: Vector3, rugs: readonly Rug[] = [], snowed = false): { surface: Surface; soft: boolean } {
  const { x, y, z } = p;
  if (snowed) return { surface: 'snow', soft: false };
  const soft = rugs.some((r) => Math.abs(y - r.y) < 0.1 && Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2);
  if (Math.abs(x) < 6 && Math.abs(z) < 4 && y > 0.2) return { surface: y > 2.9 && y < 4 && insideness(p) > 0.5 && roomAt(x, y, z) === 'bath' ? 'stone' : 'wood', soft };
  // Decks, steps, porch and jetty stand clear of the ground.
  if (GROUNDS.platforms.some((b) => x > b.min[0] - 0.1 && x < b.max[0] + 0.1 && z > b.min[2] - 0.1 && z < b.max[2] + 0.1 && y > b.max[1] - 0.12) && y > groundHeight(x, z) + 0.02) return { surface: 'wood', soft };
  if (pathMask(x, z) > 0.45 || shoreDistance(x, z) < 1) return { surface: 'gravel', soft };
  return { surface: groundCover(x, z)[0] > 0.45 ? 'earth' : 'grass', soft };
}

export interface Rug { x: number; y: number; z: number; w: number; d: number }

/** An outside door: where it is and how far open, 0..1. */
export interface Opening { x: number; y: number; z: number; open: number }

export interface Levels {
  /** 1 under open sky; indoors only what comes through walls and open doors. */
  outside: number;
  wind: number;
  high: number;
  water: number;
  birds: number;
  /** 1: the woods are full of singers; 0: only sparrows stayed for the winter. */
  singers: number;
  /** The low, hushed air of a snowy valley. */
  hush: number;
  /** Rain in the open, and the same rain on roof and panes heard from indoors. */
  rain: number;
  rainIndoors: number;
  fire: number;
}

/** What the scene adds: `rain`, settled `snow` and `fire`, each 0..1. */
export interface Airs { rain: number; snow: number; fire: number }
const HEARTH = { x: -5.2, y: 1, z: 0.3 };

/** What passes through shut windows and walls. */
const THROUGH = 0.1;

export function levelsAt(p: Vector3, doors: readonly Opening[], airs: Airs = { rain: 0, snow: 0, fire: 0 }): Levels {
  const inside = insideness(p);
  let through = THROUGH;
  for (const d of doors) {
    // A storey in between muffles far more than the same distance across a room.
    const far = Math.hypot(p.x - d.x, (p.y - d.y) * 2.2, p.z - d.z);
    through += 0.6 * d.open / (1 + (far / 2.6) ** 2);
  }
  const outside = 1 - inside + inside * Math.min(0.8, through);
  const up = smoothstep(4.6, 6.3, p.y);
  const hearth = Math.hypot(p.x - HEARTH.x, (p.y - HEARTH.y) * 2.2, p.z - HEARTH.z);
  return {
    outside,
    // No leaves to rustle in winter.
    wind: outside * (1 - 0.6 * up) * (1 - 0.75 * airs.snow),
    high: outside * up,
    water: outside * (1 - smoothstep(0.5, 16, Math.abs(shoreDistance(p.x, p.z)))) * (1 - 0.7 * up) * (1 - 0.8 * airs.snow),
    // Birds keep quiet in the rain, and most are gone in winter.
    birds: outside * (1 - 0.92 * airs.rain) * (1 - 0.7 * airs.snow),
    singers: 1 - airs.snow,
    hush: outside * airs.snow,
    rain: outside * airs.rain,
    // Loudest right under the roof.
    rainIndoors: inside * airs.rain * (0.7 + 0.3 * smoothstep(2.5, 3.3, p.y)),
    fire: airs.fire * (0.12 + 0.88 * inside) / (1 + (hearth / 2.4) ** 2),
  };
}
