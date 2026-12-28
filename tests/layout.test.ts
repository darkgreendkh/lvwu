import { POSTS } from '../src/layout/glasshouse';
import { describe, expect, it } from 'vitest';
import { expandHouse, furnitureSolids, rotate } from '../src/layout/house';
import { JETTY, groundHeight, jettySeat, shoreDistance, shorePoint } from '../src/layout/grounds';
import type { Solid } from '../src/layout/types';
import { ROOMS } from '../src/world/rooms';

const house = expandHouse();
const items = house.furniture.flatMap(furnitureSolids);
const structure = house.solids.filter((s) => s.collide && s.kind !== 'slab');

/** Overlap of two upright boxes (separating axes in plan, interval in y), ignoring touches under `slack`. */
function overlaps(a: Solid, b: Solid, slack = 0.01): boolean {
  if (Math.abs(a.center[1] - b.center[1]) > (a.size[1] + b.size[1]) / 2 - slack) return false;
  const axes = [a.rotY, a.rotY + Math.PI / 2, b.rotY, b.rotY + Math.PI / 2].map((r) => rotate(1, 0, r));
  const reach = (s: Solid, ax: [number, number]): number => {
    const u = rotate(1, 0, s.rotY);
    const v = rotate(0, 1, s.rotY);
    return (s.size[0] / 2) * Math.abs(u[0] * ax[0] + u[1] * ax[1]) + (s.size[2] / 2) * Math.abs(v[0] * ax[0] + v[1] * ax[1]);
  };
  const d = [b.center[0] - a.center[0], b.center[2] - a.center[2]];
  return axes.every((ax) => Math.abs(d[0] * ax[0] + d[1] * ax[1]) < reach(a, ax) + reach(b, ax) - slack);
}

const column = (x: number, y: number, z: number, r: number, h = 1.6): Solid =>
  ({ id: 'probe', kind: 'furniture', collide: true, rotY: 0, center: [x, y + 0.05 + h / 2, z], size: [r * 2, h, r * 2] });
const blockers = (p: Solid): string[] => [...structure, ...items].filter((s) => overlaps(p, s)).map((s) => s.id);

describe('house', () => {
  it('climbs exactly one storey in 17 risers', () => {
    for (const lower of ['f1', 'f2']) {
      const steps = house.solids.filter((s) => new RegExp(`^stairs-${lower}-(a|b|landing)`).test(s.id));
      expect(steps).toHaveLength(17);
      const tops = steps.map((s) => s.center[1] + s.size[1] / 2).sort((a, b) => a - b);
      const base = lower === 'f1' ? 0.3 : 3.3;
      tops.forEach((y, i) => expect(y - base).toBeCloseTo(((i + 1) * 3) / 17, 5));
    }
  });

  it('looks on the lake through whole panes: no window has a post but at its two ends', () => {
    const wide = { 'f1-glass-w': 4.1, 'f1-glass-e': 5.6, 'f2-bed-window': 4.4, 'f2-study-window': 6.4 };
    for (const [id, width] of Object.entries(wide)) {
      const posts = house.solids.filter((s) => s.id.startsWith(`${id}-post`)); const glass = house.solids.find((s) => s.id === `${id}-glass`)!;
      expect(posts, id).toHaveLength(2); expect(glass.size[0]).toBeCloseTo(width, 5);
      for (const p of posts) expect(Math.abs(p.center[0] - glass.center[0]) + p.size[0] / 2, p.id).toBeCloseTo(width / 2, 5);
    }
  });

  it('has the storeys and footprint of the spec', () => {
    expect(house.levels).toEqual({ f1: 0.3, f2: 3.3, f3: 6.3 });
    const s = house.solids.find((q) => q.id === 'slab-f1-0')!;
    expect(s.size[0]).toBeCloseTo(13.5);
    expect(s.size[2]).toBeCloseTo(9);
  });

  it('has stairs two people can pass on, with a rail at the waist and nothing above it', () => {
    for (const lower of ['f1', 'f2']) {
      const landing = house.solids.find((s) => s.id === `stairs-${lower}-landing`)!;
      expect(landing.size[2]).toBeCloseTo(1.4);
      for (const s of house.solids.filter((q) => new RegExp(`^stairs-${lower}-[ab]\\d`).test(q.id))) expect(s.size[0], s.id).toBeCloseTo(1.4);
    }
    expect(house.solids.filter((s) => s.kind === 'handrail').map((s) => s.id)).toEqual(['stairs-f1-rail', 'stairs-f2-rail']);
  });

  it('has a bathroom of 16 square metres and a corridor to turn round in', () => {
    const { bath, landing } = ROOMS;
    expect((bath.max.x - bath.min.x) * (bath.max.z - bath.min.z)).toBeGreaterThan(16);
    expect(landing.max.z - landing.min.z).toBeCloseTo(1.52);
  });

  it('has doors wide enough to walk through', () => {
    expect(house.doors.map((d) => d.id).sort()).toEqual(['bath', 'bedroom', 'entry', 'gate', 'glasshouse', 'slider', 'study', 'terrace']);
    for (const d of house.doors) expect(d.width, d.id).toBeGreaterThanOrEqual(0.8);
  });

  it('keeps furniture clear of other furniture and of the walls', () => {
    const bad: string[] = [];
    items.forEach((a, i) => {
      for (const b of items.slice(i + 1)) if (overlaps(a, b)) bad.push(`${a.id} x ${b.id}`);
      for (const w of structure) if (overlaps(a, w)) bad.push(`${a.id} x ${w.id}`);
    });
    expect(bad).toEqual([]);
  });

  it('keeps both sides of every door clear, and the leaf free to swing', () => {
    for (const d of house.doors) {
      const n: [number, number] = [-d.along[1], d.along[0]];
      for (const side of [-1, 1]) for (const out of [0.45, 0.8]) {
        expect(blockers(column(d.center[0] + n[0] * side * out, d.center[1], d.center[2] + n[1] * side * out, 0.25)), `${d.id} ${side} ${out}`).toEqual([]);
      }
      if (d.type === 'slider') continue;
      const double = d.type === 'double';
      for (const end of double ? [-1, 1] : [d.hinge === 'start' ? -1 : 1]) for (const r of [0.3, 0.55, double ? d.width / 2 : d.width]) {
        const k = end * (d.width / 2);
        const x = d.center[0] + d.along[0] * k + d.swing[0] * (r + d.thickness / 2);
        const z = d.center[2] + d.along[1] * k + d.swing[1] * (r + d.thickness / 2);
        expect(items.filter((s) => overlaps(column(x, d.center[1], z, 0.02), s)).map((s) => s.id), d.id).toEqual([]);
      }
    }
  });

  it('keeps the aisle of the arbour free and its chair facing the lake', () => {
    const aisle: Solid = { id: 'aisle', kind: 'furniture', collide: true, rotY: 0, center: [-8.35, 1.3, 2.45], size: [4.7, 2, 1.3] };
    expect(items.filter((s) => overlaps(s, aisle)).map((s) => s.id)).toEqual([]);
    // Between the pots one comes in from the lake as well.
    expect(items.filter((s) => overlaps(s, { ...aisle, center: [-7.65, 1.3, 3.9], size: [1.1, 2, 1.7] })).map((s) => s.id)).toEqual([]);
    // Nor does a post stand right before the chair.
    const chair = house.seats.find((s) => s.id === 'glasshouse-armchair')!; for (const { x, z } of POSTS) if (z > 3) { const off = Math.atan2(-(x - chair.position[0]), -(z - chair.position[2])) - chair.yaw; expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeGreaterThan(0.35); }
    // Yaw 180 degrees looks due south, over the lake.
    expect(Math.cos(house.seats.find((s) => s.id === 'glasshouse-armchair')!.yaw - Math.PI)).toBeGreaterThan(Math.cos((32 * Math.PI) / 180));
  });

  it('stands the player up on free floor from every seat', () => {
    expect(house.seats.length).toBeGreaterThanOrEqual(14);
    for (const s of house.seats) expect(blockers(column(s.stand[0], s.stand[1], s.stand[2], 0.25)), s.id).toEqual([]);
  });
});

describe('grounds', () => {
  it('is level round the house and lower at the lake', () => {
    for (const [x, z] of [[-6, -5], [7.5, -5], [0, 7], [-1, -7]]) expect(Math.abs(groundHeight(x, z))).toBeLessThan(0.06);
    const [x, z] = shorePoint(0, 0.01);
    expect(groundHeight(x, z)).toBeGreaterThan(-1);
    expect(groundHeight(0, 34)).toBeLessThan(-3);
  });

  it('lets the jetty start with one easy step and end over deep enough water', () => {
    const g = groundHeight(3, JETTY.z0 - 0.1);
    expect(JETTY.y - g).toBeGreaterThan(0);
    expect(JETTY.y - g).toBeLessThan(0.24);
    expect(-shoreDistance(3, JETTY.z1)).toBeGreaterThan(5.5);
    const s = jettySeat();
    expect(s.stand[2]).toBeLessThan(JETTY.z1);
  });
});
