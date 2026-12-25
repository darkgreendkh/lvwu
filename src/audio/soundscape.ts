import type { Vector3 } from 'three';
import { GLASSHOUSE, inGlasshouse, stoneDistance } from '../layout/glasshouse';
import { GROUNDS, beach, groundHeight, pathMask, shoreDistance, smoothstep } from '../layout/grounds';
import { OUTER } from '../layout/house';
import { groundCover } from '../outdoors/terrain';
import { insideness, roomAt } from '../world/rooms';

export type Surface = 'wood' | 'stone' | 'gravel' | 'grass' | 'earth' | 'snow';

/** What the feet stand on. `soft`: a rug takes the edge off the step. `snowed`: snow lies there, whatever is under it. */
export function surfaceAt(p: Vector3, rugs: readonly Rug[] = [], snowed = false): { surface: Surface; soft: boolean } {
  const { x, y, z } = p;
  if (snowed) return { surface: 'snow', soft: false };
  const soft = rugs.some((r) => Math.abs(y - r.y) < 0.1 && Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2);
  if (x > OUTER.x0 && x < OUTER.x1 && z > OUTER.z0 && z < OUTER.z1 && y > 0.2) return { surface: y > 2.9 && y < 4 && insideness(p) > 0.5 && roomAt(x, y, z) === 'bath' ? 'stone' : 'wood', soft };
  if (inGlasshouse(p) || (y < GLASSHOUSE.floor && stoneDistance(x, z) < 0.05)) return { surface: 'stone', soft };
  // Decks, steps, porch and jetty stand clear of the ground.
  if (GROUNDS.platforms.some((b) => x > b.min[0] - 0.1 && x < b.max[0] + 0.1 && z > b.min[2] - 0.1 && z < b.max[2] + 0.1 && y > b.max[1] - 0.12) && y > groundHeight(x, z) + 0.02) return { surface: 'wood', soft };
  if (pathMask(x, z) > 0.45 || (shoreDistance(x, z) < 1 && beach(x, z) > 0.4)) return { surface: 'gravel', soft };
  return { surface: groundCover(x, z)[0] > 0.45 ? 'earth' : 'grass', soft };
}

export interface Rug { x: number; y: number; z: number; w: number; d: number }

/** An outside door: where it is and how far open, 0..1. `glass`: it leads into the glasshouse only. */
export interface Opening { x: number; y: number; z: number; open: number; glass?: true }

export interface Levels {
  /** 1 under open sky; indoors only what comes through walls and open doors. */
  outside: number;
  birds: number;
  /** 1: the woods are full of singers; 0: only sparrows stayed for the winter. */
  singers: number;
  /** Rain in the open, and the same rain on roof and panes heard from indoors. */
  /** Single calls in the night, near the grass and by the water. */
  crickets: number;
  frogs: number;
  rain: number;
  rainIndoors: number;
  fire: number;
}

/** What the scene adds: `rain`, settled `snow` and `fire`, each 0..1. */
export interface Airs { rain: number; snow: number; fire: number; /** 1: the terrace cloth is right overhead, and rain drums on it. */ cloth?: number; /** Birds sleep. */ night?: boolean; /** Birds sing their fill. */ dawn?: boolean; crickets?: number; frogs?: number }
export const HEARTH = { x: -5.2, y: 1, z: 0.3 };

/** What passes through shut windows and walls, and through single glass. */
const THROUGH = 0.1; const THROUGH_GLASS = 0.35;
/** Fades with the distance from a door. */
const spread = (far: number): number => 1 / (1 + (far / 2.6) ** 2);

export function levelsAt(p: Vector3, doors: readonly Opening[], airs: Airs = { rain: 0, snow: 0, fire: 0 }): Levels {
  const inside = insideness(p);
  // Within the glasshouse, and in the hall before the wall they share, what lies beyond the wall is not the open air.
  const { x0, x1, z0 } = GLASSHOUSE; const glass = inGlasshouse(p) || (p.y < 2.9 && p.x >= x1 && p.x < x1 + 1.6 && p.z > z0 && p.z < OUTER.z1) ? 1 : 0;
  let through = THROUGH; let air = glass ? THROUGH_GLASS : 1; let panes = 0;
  for (const d of doors) {
    // A storey in between muffles far more than the same distance across a room.
    const near = spread(Math.hypot(p.x - d.x, (p.y - d.y) * 2.2, p.z - d.z));
    // Its own door to the garden is heard in the glasshouse, not through it.
    if (!d.glass && d.x < (x0 + x1) / 2) { if (glass) air += 0.5 * d.open * near; continue; }
    through += 0.6 * d.open * (d.glass ? THROUGH_GLASS : 1) * near;
    if (d.glass) panes += 0.35 * (0.35 + 0.65 * d.open) * near;
  }
  const outside = (1 - inside) * air + inside * Math.min(0.8, through);
  const hearth = Math.hypot(p.x - HEARTH.x, (p.y - HEARTH.y) * 2.2, p.z - HEARTH.z);
  return {
    outside,
    // Birds keep quiet in the rain, and most are gone in winter.
    birds: outside * (1 - 0.92 * airs.rain) * (1 - 0.7 * airs.snow) * (airs.night ? 0 : 1),
    crickets: outside * (airs.crickets ?? 0),
    frogs: outside * (airs.frogs ?? 0),
    singers: (1 - airs.snow) * (airs.dawn ? 1.3 : 1),
    rain: outside * airs.rain,
    // Loudest under the glass, and right under the roof.
    rainIndoors: airs.rain * Math.max((1 - inside) * glass * 1.15 + inside * (0.7 + 0.3 * smoothstep(2.5, 3.3, p.y) + panes), 0.65 * (airs.cloth ?? 0)),
    fire: airs.fire * (0.12 + 0.88 * inside) / (1 + (hearth / 2.4) ** 2),
  };
}
