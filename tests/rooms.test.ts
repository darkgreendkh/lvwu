import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { inGlasshouse } from '../src/layout/glasshouse';
import { OUTER, expandHouse } from '../src/layout/house';
import { VIEWS } from '../src/views';
import { ROOMS, airAt, behindHouse, exposureAt, facingShade, gapsInSight, gapsSee, insideness, roomAt, storeysInSight } from '../src/world/rooms';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const spot = (id: string): THREE.Vector3 => at(...VIEWS.find((v) => v.id === id)!.feet);

describe('rooms', () => {
  it('has whoever is in the arbour stand in the light of the open air, with most of the sky', () => {
    expect(airAt(at(-8.35, 1.3, 2.45))).toEqual({ out: 1, open: 0.62 }); expect(airAt(at(-8.35, 1.3, 9)).open).toBeGreaterThan(0.6); expect(airAt(at(-2, 1.3, 0)).out).toBe(0);
  });

  it('know which one a point is in', () => {
    const ids = Object.fromEntries(['living', 'kitchen', 'bedroom', 'study', 'bath'].map((id) => { const p = spot(id); return [id, roomAt(p.x, p.y, p.z)]; }));
    expect(ids).toEqual({ living: 'hall', kitchen: 'hall', bedroom: 'bed', study: 'study', bath: 'bath' });
    expect(roomAt(2, 3.3, 0)).toBe('landing');
    for (const f of expandHouse().furniture) {
      // The terrace, the deck and the porch are outdoors, and the arbour is a place of its own.
      if (f.level === 'f3' || f.base[2] > 4 || f.base[2] < OUTER.z0 || inGlasshouse({ x: f.base[0], y: f.base[1], z: f.base[2] })) continue;
      const r = ROOMS[roomAt(f.base[0], f.base[1], f.base[2])];
      expect(f.base[0] >= r.min.x && f.base[0] <= r.max.x && f.base[2] >= r.min.z && f.base[2] <= r.max.z, f.id).toBe(true);
    }
  });

  it('tell indoors from outdoors on every storey', () => {
    for (const id of ['living', 'kitchen', 'bedroom', 'study', 'bath']) expect(insideness(spot(id)), id).toBeGreaterThan(0.9);
    for (const id of ['lakeside', 'terrace']) expect(insideness(spot(id)), id).toBeCloseTo(0, 1);
    expect(insideness(at(5.1, 6.3, -0.3))).toBeGreaterThan(0.7);
    expect(insideness(at(0, 6.3, 0))).toBe(0);
  });

  it('never jump in brightness on the way up the stairs', () => {
    let last = exposureAt(at(6.5, 0.3, -0.5), -1);
    // Eyes adapt over 0.7 s, so one change of room is fine; it must stay within the two rooms' values.
    for (let y = 0.3; y < 6.3; y += 0.1) { const e = exposureAt(at(5, y, -1.5), -1); expect(e / last).toBeLessThan(2.2); expect(e / last).toBeGreaterThan(0.5); last = e; }
  });

  it('keep every storey that can be seen', () => {
    const shut = (): boolean => true;
    expect(storeysInSight(spot('lakeside'), shut)).toEqual({ ground: true, first: true, roof: true });
    expect(storeysInSight(spot('living'), shut)).toMatchObject({ ground: true, first: false });
    expect(storeysInSight(spot('bedroom'), shut)).toMatchObject({ ground: false, first: true });
    expect(storeysInSight(spot('terrace'), shut)).toMatchObject({ first: false, roof: true });
    // Down the stairwell shows the lower flight, also through an open door.
    expect(storeysInSight(at(6.3, 3.3, 0.1), shut)).toMatchObject({ ground: true, first: true });
    expect(storeysInSight(spot('bedroom'), () => false)).toMatchObject({ ground: true, first: true });
    // Half way up a flight, both ends.
    expect(storeysInSight(at(5, 2.3, -3), shut)).toMatchObject({ ground: true, first: true });
    expect(storeysInSight(at(5, 5.3, -3), shut)).toMatchObject({ first: true, roof: true });
  });

  it('reckons what of the ground shows through the windows', () => {
    const shut = (): boolean => true;
    expect(gapsInSight(at(0, 0, 10), shut)).toBeNull();
    expect(gapsInSight(at(4, 7, 0), shut)).toBeNull();
    // An open door shows other rooms' windows as well.
    const open = gapsInSight(at(1.5, 3.3, -1.5), () => false)!;
    expect(open.length).toBeGreaterThan(gapsInSight(at(1.5, 3.3, -1.5), shut)!.length);
    expect(gapsSee(open, 1.5, -1.5, 1.5, 14, 0.5)).toBe(true);
    expect(gapsInSight(at(0.2, 3.3, 0), shut)).toEqual([]);
    const bath = gapsInSight(at(1.5, 3.3, -1.5), shut)!;
    expect(bath).toHaveLength(1);
    expect(gapsSee(bath, 1.5, -1.5, 1, -12, 0.5)).toBe(true);
    expect(gapsSee(bath, 1.5, -1.5, 14, -5, 0.5)).toBe(false);
    expect(gapsSee(bath, 1.5, -1.5, 1, 12, 0.5)).toBe(false);
    expect(gapsInSight(at(2, 3.3, 2), shut)).toHaveLength(2);
    const hall = gapsInSight(at(0, 0.3, 0), shut)!;
    expect(hall).toHaveLength(8);
    expect(gapsSee(hall, 0, 0, 0, 12, 0.5)).toBe(true);
    expect(gapsSee(hall, 0, 0, 14, -12, 0.5)).toBe(false);
  });

  it('hides the grass behind the house, but not what shows through its windows', () => {
    const north = at(-3.5, 0, -9);
    expect(behindHouse(north, -3.5, 10, 0.5)).toBe(true);
    expect(behindHouse(north, -3.5, -6, 0.5)).toBe(false);
    expect(behindHouse(north, -14, 10, 0.5)).toBe(false);
    // Through the kitchen window and out at the lake side.
    expect(behindHouse(at(1.9, 0, -9), 1.9, 10, 0.5)).toBe(false);
    expect(behindHouse(at(0, 6.3, 0), 0, 10, 0.5)).toBe(false);
    // The east wall stands farther out than the west one.
    expect(behindHouse(at(10, 0, -0.3), -12, -0.3, 0.5)).toBe(true);
    expect(behindHouse(at(6.8, 0, 8), 6.8, 6, 0.5)).toBe(false);
  });

  it('opens the eyes before the shaded front door only', () => {
    expect(facingShade(at(-1.1, 0, -7.6), 1)).toBeGreaterThan(0.9);
    expect(facingShade(at(-1.1, 0, -7.6), -1)).toBe(0);
    expect(facingShade(at(0, 0, 12), 1)).toBe(0);
    // Past the corner of the house, along its sunlit side, they need not.
    expect(facingShade(at(-6.3, 0, -6.35), 0.98, -0.12)).toBeLessThan(0.5 * facingShade(at(-4.95, 0, -11.7), 0.86, 0.5) + 0.35);
  });
});
