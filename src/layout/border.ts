import data from '../../layout/house.json';
import { groundHeight } from './grounds';

/** A plant along the way to the front door. `y`: where it comes out of the ground, or out of the soil in its pot. `size`: 1 is a full-grown one. */
export interface BedPlant { kind: 'hydrangea' | 'hosta' | 'lily' | 'cabbage' | 'bush'; x: number; y: number; z: number; size: number; turn: number }

const { beds, pots } = data.porch;
let planted: readonly BedPlant[] | undefined;
/** Hydrangeas and hostas beside the flagstones, along the kitchen wall and in the two pots at the steps. src/world/Border.ts draws them, blender/border.py lets them shade the ground. */
export function border(): readonly BedPlant[] {
  return planted ??= (['hydrangea', 'hosta'] as const).flatMap((kind) => beds[kind].map(([x, z, size], i) => {
    const pot = pots.find(([a, b]) => a === x && b === z);
    return { kind, x, z, y: groundHeight(x, z) + (pot ? pot[3] - 0.05 : 0), size, turn: (i * 2.4 + (kind === 'hosta' ? 1 : 0)) % (2 * Math.PI) };
  }));
}

/** How far the leaves of a full-grown one reach to the side, and how high the plant stands, metres. */
export const REACH = { hydrangea: { side: 0.62, up: 0.9 }, hosta: { side: 0.5, up: 0.5 }, lily: { side: 0.2, up: 0.1 }, cabbage: { side: 0.25, up: 0.25 }, bush: { side: 0.6, up: 1 } } as const;
