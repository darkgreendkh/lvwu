import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GLASSHOUSE as G, STEPS, STONES, glassAt, glasshouseDistance, inGlasshouse, stoneDistance, stoneTop } from '../src/layout/glasshouse';
import { groundHeight, rectDistance } from '../src/layout/grounds';
import { OUTER, expandHouse } from '../src/layout/house';
import { fallenLeaves, fallenPetals } from '../src/layout/litter';
import { undergrowth } from '../src/layout/undergrowth';
import { snowDepth } from '../src/outdoors/terrain';
import { SQUARE, coverGlasshouse, isOpen } from '../src/weather/shelter';
import { GlassRoof } from '../src/weather/GlassRoof';
import { WEATHER } from '../src/weather/state';
import { MIRRORED, farFromHouse, insideness, mirrored } from '../src/world/rooms';

const house = expandHouse();
/** Whether anything stands in the way at breast height. */
const hit = (x: number, z: number): boolean => house.solids.some((s) => s.collide && Math.abs(1.5 - s.center[1]) < s.size[1] / 2
  && Math.abs(x - s.center[0]) <= s.size[0] / 2 && Math.abs(z - s.center[2]) <= s.size[2] / 2);
const footOf = (id: string): number => { const s = house.solids.find((q) => q.id === id)!; return s.center[1] - s.size[1] / 2; };

describe('the glasshouse', () => {
  it('has the size of the design and stays under the bedroom window', () => {
    expect([G.x0, G.z0, G.x1, G.z1]).toEqual([-10.7, 0.2, OUTER.x0, 4.7]);
    expect([0.2, 1.325, 2.45].map((z) => +glassAt(z).toFixed(2))).toEqual([2.75, 3.34, 3.93]);
    expect(footOf('f2-west-window-glass') - G.ridge).toBeGreaterThan(0.1);
  });

  it('has water running down its roof while it rains, just above the glass', () => {
    const roof = new GlassRoof(); const p = roof.mesh.geometry.getAttribute('position'); const flow = roof.mesh.geometry.getAttribute('flow');
    for (let i = 0; i < p.count; i++) { const over = p.getY(i) - glassAt(p.getZ(i)); expect(over).toBeGreaterThan(0); expect(over).toBeLessThan(0.06); expect(flow.getY(i)).toBeCloseTo(p.getY(i) > 3.5 ? 0 : 2.51, 1); }
    WEATHER.rain.value = 1; roof.update(); expect(roof.mesh.visible).toBe(true);
    WEATHER.rain.value = 0; roof.update(); expect(roof.mesh.visible).toBe(false);
  });

  it('is mirrored in its own panes at night, and only while one stands in it', () => {
    const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    expect(mirrored(at(-8.35, 0.3, 2.45), true)).toBe('glasshouse'); expect(mirrored(at(-8.35, 0.3, 2.45), false)).toBeNull();
    expect(mirrored(at(-3, 0.3, 2.45), true)).toBe('hall'); expect(mirrored(at(-3, 0.3, 2.45), false)).toBe('hall');
    expect(mirrored(at(-12, 0, 2.45), true)).toBeNull(); expect(mirrored(at(-8.35, 0, 7), true)).toBeNull();
    const { min, max } = MIRRORED.glasshouse; expect(min.toArray()).toEqual([G.x0, G.floor, G.z0]); expect([max.x, max.z]).toEqual([G.x1, G.z1]); expect(max.y).toBeGreaterThan(G.eave);
  });

  it('can be entered by two doorways and nowhere else', () => {
    for (let x = -10.65; x < -6; x += 0.1) expect(hit(x, 0.29) && hit(x, 4.61), `sides at ${x}`).toBe(true);
    for (let z = 0.22; z < 4.7; z += 0.1) expect(hit(-10.61, z), `west end at ${z}`).toBe(Math.abs(z - 2.45) > 0.5);
    for (let z = 0.22; z < 3.9; z += 0.1) expect(hit(-5.875, z), `house wall at ${z}`).toBe(z < 1.65 || z > 3.25);
    for (let z = 4.05; z < 4.7; z += 0.1) expect(hit(-6.09, z), `past the corner of the house at ${z}`).toBe(true);
  });

  it('stands on one floor with the hall', () => {
    const floor = house.solids.find((s) => s.id === 'glasshouse-floor')!;
    expect(floor.center[1] + floor.size[1] / 2).toBeCloseTo(house.levels.f1);
    expect(floor.center[0] + floor.size[0] / 2).toBeCloseTo(OUTER.x0);
  });

  it('lays its stones one step apart, from the west door to the deck', () => {
    STONES.slice(1).forEach(([x, z], i) => {
      const far = Math.hypot(x - STONES[i][0], z - STONES[i][1]);
      expect(far, `stone ${i + 1}`).toBeGreaterThan(0.65); expect(far, `stone ${i + 1}`).toBeLessThan(0.85);
    });
    const last = STONES[STONES.length - 1];
    expect(rectDistance(STEPS[0].rect, STONES[0][0], STONES[0][1])).toBeLessThan(0.6);
    expect(rectDistance(STEPS[1].rect, last[0], last[1])).toBeLessThan(0.6);
    for (const [x, z] of STONES) expect(stoneTop(x, z) - groundHeight(x, z)).toBeCloseTo(0.025);
  });

  it('knows what is within', () => {
    expect(inGlasshouse({ x: -8, y: 0.3, z: 2.4 })).toBe(true);
    for (const [x, y, z] of [[-8, 4.2, 2.45], [-5.8, 0.3, 2.45], [-11, 0.2, 2.45], [-8, 0.3, 4.9]]) expect(inGlasshouse({ x, y, z }), `${x} ${y} ${z}`).toBe(false);
    expect(glasshouseDistance(-8, 5.7)).toBeCloseTo(1);
    expect(glasshouseDistance(-8, 2)).toBe(0);
    expect(stoneDistance(-11.75, 2.55)).toBeCloseTo(-0.33);
    expect(stoneDistance(-5.7, 6.1)).toBeCloseTo(-0.2);
  });

  it('has a roof everywhere, and open sky right beside it', () => {
    const n = 1024; const heights = new Float32Array(n * n).fill(-100); coverGlasshouse(heights, n);
    const map = new THREE.DataTexture(heights, n, n, THREE.RedFormat, THREE.FloatType);
    expect(n / SQUARE).toBeGreaterThan(40);
    for (let x = -10.6; x < -6.05; x += 0.15) for (let z = 0.3; z < 4.65; z += 0.15) expect(isOpen(map, { x, y: 0.3, z }), `${x} ${z}`).toBe(false);
    for (const [x, y, z] of [[-8, 4.2, 2.45], [-11, 0.2, 2.45], [-8, 0.3, 5]]) expect(isOpen(map, { x, y, z }), `${x} ${y} ${z}`).toBe(true);
    // What the house itself built higher up stays.
    const under = new Float32Array(n * n).fill(9); coverGlasshouse(under, n); expect(under.every((v) => v === 9)).toBe(true);
  });

  it('is out of doors for the eyes, near the house for the shadows', () => {
    const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    expect(insideness(at(-8, 0.3, 2.4))).toBe(0);
    for (const x of [-10.5, -10.65, -11.1]) expect(farFromHouse(at(x, 0.3, 2.45)), `${x}`).toBe(false);
    expect(farFromHouse(at(-10.7, 0, 8.7))).toBe(true);
  });

  it('grows nothing inside or on the stones', () => {
    for (const p of undergrowth()) expect(Math.min(glasshouseDistance(p.x, p.z), stoneDistance(p.x, p.z)), `${p.kind} ${p.x} ${p.z}`).toBeGreaterThan(0.2);
    for (const p of [...fallenLeaves(), ...fallenPetals()]) expect(glasshouseDistance(p.x, p.z)).toBeGreaterThan(0.1);
    // The snow thins out toward it.
    expect(snowDepth(-8, 5)).toBeLessThan(0.01); expect(snowDepth(-8, 5.8)).toBeLessThanOrEqual(snowDepth(-8, 9.6));
  });
});
