import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GLASSHOUSE as G, POSTS, STEPS, STONES, beamAt, glassAt, glasshouseDistance, inGlasshouse, stoneDistance, stoneTop, underGlass } from '../src/layout/glasshouse';
import { GROUNDS, groundHeight, rectDistance } from '../src/layout/grounds';
import { OUTER, expandHouse } from '../src/layout/house';
import { fallenLeaves, fallenPetals } from '../src/layout/litter';
import { undergrowth } from '../src/layout/undergrowth';
import { snowDepth } from '../src/outdoors/terrain';
import { SQUARE, coverRoofs, isOpen } from '../src/weather/shelter';
import { GlassRoof } from '../src/weather/GlassRoof';
import { WEATHER } from '../src/weather/state';
import { airAt, farFromHouse, insideness, mirrored } from '../src/world/rooms';

const house = expandHouse(); const step = (id: string) => STEPS.find((s) => s.id === id)!;
/** Whether anything stands in the way at breast height. */
const hit = (x: number, z: number): boolean => house.solids.some((s) => s.collide && Math.abs(1.5 - s.center[1]) < s.size[1] / 2
  && Math.abs(x - s.center[0]) <= s.size[0] / 2 && Math.abs(z - s.center[2]) <= s.size[2] / 2);
const footOf = (id: string): number => { const s = house.solids.find((q) => q.id === id)!; return s.center[1] - s.size[1] / 2; };

describe('the arbour', () => {
  it('has the size of the design and stays under the bedroom window', () => {
    expect([G.x0, G.z0, G.x1, G.z1]).toEqual([-10.7, 0.2, OUTER.x0, 4.7]);
    expect([-11, -8.5, -6].map((x) => +glassAt(x).toFixed(2))).toEqual([3.07, 3.47, 3.87]);
    expect(footOf('f2-west-window-glass') - glassAt(G.x1)).toBeGreaterThan(0.15);
    // Nobody hits a beam.
    expect(beamAt(G.x0) - 0.085 - G.floor).toBeGreaterThan(2.3);
  });

  it('has water running down its roof to the west while it rains, just above the glass', () => {
    const roof = new GlassRoof(); const p = roof.mesh.geometry.getAttribute('position'); const flow = roof.mesh.geometry.getAttribute('flow');
    // The first sheet; the porch has the other.
    expect(p.count).toBe(12); for (let i = 0; i < 6; i++) { const over = p.getY(i) - glassAt(p.getX(i)); expect(over).toBeGreaterThan(0); expect(over).toBeLessThan(0.06); expect(flow.getY(i)).toBeCloseTo(p.getX(i) > -7 ? 0 : 5.06, 1); }
    WEATHER.rain.value = 1; roof.update(); expect(roof.mesh.visible).toBe(true);
    WEATHER.rain.value = 0; roof.update(); expect(roof.mesh.visible).toBe(false);
    // Snow on the glass has an underside too.
    WEATHER.snow.value = 1; roof.update(); expect(roof.mesh.visible).toBe(true); WEATHER.snow.value = 0; roof.update(); expect(roof.mesh.visible).toBe(false);
  });

  it('stands on six posts and is open between them, except toward the house', () => {
    expect(POSTS).toHaveLength(6); for (const { x, z } of POSTS) expect(hit(x, z), `${x} ${z}`).toBe(true);
    const beside = (x: number, z: number): boolean => POSTS.some((p) => Math.abs(p.x - x) < 0.06 && Math.abs(p.z - z) < 0.06);
    for (let x = -10.65; x < -6.2; x += 0.1) for (const z of [0.35, 4.6]) expect(hit(x, z), `${x} ${z}`).toBe(beside(x, z));
    for (let z = 0.22; z < 4.7; z += 0.1) expect(hit(-10.55, z), `west end at ${z}`).toBe(beside(-10.55, z));
    for (let z = 0.22; z < 3.9; z += 0.1) expect(hit(-5.875, z), `house wall at ${z}`).toBe(z < 1.65 || z > 3.25);
    expect(house.doors.some((d) => d.id === 'glasshouse-west')).toBe(false);
  });

  it('stands on one floor with the hall, a step above the grass on both sides, level with the deck', () => {
    const floor = house.solids.find((s) => s.id === 'glasshouse-floor')!;
    expect(floor.center[1] + floor.size[1] / 2).toBeCloseTo(house.levels.f1); expect(floor.center[0] + floor.size[0] / 2).toBeCloseTo(OUTER.x0);
    for (const id of ['glasshouse-step-west', 'glasshouse-step-lake']) { const { rect: [a, b, c, d], top } = step(id); expect(G.floor - top).toBeLessThan(0.2); for (const [x, z] of [[a, b], [a, d], [c, d]]) expect(top - groundHeight(x, z), id).toBeLessThan(0.2); }
    const deck = GROUNDS.platforms.find((p) => p.id === 'deck')!; const corner = step('glasshouse-corner'); expect(corner.top).toBe(G.floor); expect(corner.rect[0]).toBe(G.x1); expect(corner.rect[2]).toBe(deck.min[0]); expect(corner.top).toBeCloseTo(deck.max[1]);
  });

  it('lays its stones one step apart, from the west side to the deck, clear of its steps', () => {
    STONES.slice(1).forEach(([x, z], i) => {
      const far = Math.hypot(x - STONES[i][0], z - STONES[i][1]);
      expect(far, `stone ${i + 1}`).toBeGreaterThan(0.65); expect(far, `stone ${i + 1}`).toBeLessThan(0.85);
    });
    const last = STONES[STONES.length - 1];
    expect(rectDistance(step('glasshouse-step-west').rect, STONES[0][0], STONES[0][1])).toBeLessThan(0.6);
    expect(rectDistance(step('deck-step-west').rect, last[0], last[1])).toBeLessThan(0.6);
    for (const [x, z, r] of STONES) { expect(stoneTop(x, z) - groundHeight(x, z)).toBeCloseTo(0.025); for (const s of STEPS) { const [a, b, c, d] = s.rect; expect(x + 0.85 * r < a || x - 0.85 * r > c || z + 0.8 * r < b || z - 0.8 * r > d, `${x} ${z} on ${s.id}`).toBe(true); } }
  });

  it('knows what is within, and what is under its glass', () => {
    expect(inGlasshouse({ x: -8, y: 0.3, z: 2.4 })).toBe(true);
    for (const [x, y, z] of [[-8, 4.2, 2.45], [-5.8, 0.3, 2.45], [-11, 0.2, 2.45], [-8, 0.3, 4.9]]) expect(inGlasshouse({ x, y, z }), `${x} ${y} ${z}`).toBe(false);
    for (const [x, y, z, under] of [[-8, 0.3, 4.9, true], [-10.9, 0.18, 2, true], [-8, 0, 5.3, false], [-8, 3.8, 2, false], [-5.8, 0.3, 2, false]] as const) expect(underGlass({ x, y, z }), `${x} ${y} ${z}`).toBe(under);
    expect(glasshouseDistance(-8, 5.7)).toBeCloseTo(1);
    expect(glasshouseDistance(-8, 2)).toBe(0);
    expect(stoneDistance(-11.75, 2.55)).toBeCloseTo(-0.33);
    expect(stoneDistance(-5.7, 6.1)).toBeCloseTo(-0.2);
  });

  it('has a roof everywhere, and open sky right beside it', () => {
    const n = 1024; const heights = new Float32Array(n * n).fill(-100); coverRoofs(heights, n);
    const map = new THREE.DataTexture(heights, n, n, THREE.RedFormat, THREE.FloatType);
    expect(n / SQUARE).toBeGreaterThan(40);
    for (let x = -10.9; x < -6.05; x += 0.15) for (let z = 0; z < 5.05; z += 0.15) expect(isOpen(map, { x, y: 0.3, z }), `${x} ${z}`).toBe(false);
    for (const [x, y, z] of [[-8, 4.2, 2.45], [-11.1, 0.2, 2.45], [-8, 0.3, 5.2]]) expect(isOpen(map, { x, y, z }), `${x} ${y} ${z}`).toBe(true);
    // What the house itself built higher up stays.
    const under = new Float32Array(n * n).fill(9); coverRoofs(under, n); expect(under.every((v) => v === 9)).toBe(true);
  });

  it('is out of doors for the eyes, near the house for the shadows', () => {
    const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    expect(insideness(at(-8, 0.3, 2.4))).toBe(0); expect(mirrored(at(-8.35, 0.3, 2.45))).toBeNull(); expect(mirrored(at(-3, 0.3, 2.45))).toBe('hall');
    expect(airAt(at(-8, 0.3, 2.4))).toEqual({ out: 1, open: 0.62 });
    for (const x of [-10.5, -10.65, -11.1]) expect(farFromHouse(at(x, 0.3, 2.45)), `${x}`).toBe(false);
    expect(farFromHouse(at(-10.7, 0, 8.7))).toBe(true);
  });

  it('grows nothing inside or on the stones', () => {
    for (const p of undergrowth()) expect(Math.min(glasshouseDistance(p.x, p.z), stoneDistance(p.x, p.z)), `${p.kind} ${p.x} ${p.z}`).toBeGreaterThan(0.2);
    for (const p of [...fallenLeaves(), ...fallenPetals()]) expect(glasshouseDistance(p.x, p.z)).toBeGreaterThan(0.1);
    // The snow thins out toward it.
    expect(snowDepth(-8, 4.8)).toBeLessThan(0.01); expect(snowDepth(-8, 5.8)).toBeLessThanOrEqual(snowDepth(-8, 9.6));
  });
});
