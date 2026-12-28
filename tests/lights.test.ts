import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Node's types are not installed; only this test reads files.
import { readFileSync } from 'node:fs';
import { GLOW, GLOW_PARTS, GLOW_PICTURES, powerOf } from '../src/render/glow';
import { LIGHTS, OUTDOOR_LIGHTS, SWITCHES, bulbsOf, expandHouse } from '../src/layout/house';
import { Circuits, GLASS_LAMP, LAMPLIGHT, LAMP_TUNING, NIGHT_ON, SPILL } from '../src/world/Circuit';
import { exposureAt, roomAt, type RoomId } from '../src/world/rooms';

const house = expandHouse();
const walls = house.solids.filter((s) => s.kind === 'wall' || s.kind === 'wall-exterior');
/** Whether a point lies in a box, `grow` metres larger on every side. */
const within = (s: { center: readonly number[]; size: readonly number[] }, p: number[], grow = 0): boolean => p.every((v, i) => Math.abs(v - s.center[i]) <= s.size[i] / 2 + grow);
/** The point `out` metres off the wall. */
const off = (s: { level: 'f1' | 'f2' | 'f3'; at: number[]; y: number; face?: number[] }, out: number): number[] => [s.at[0] + (s.face?.[0] ?? 0) * out, house.levels[s.level] + s.y, s.at[1] + (s.face?.[1] ?? 0) * out];

describe('lamps', () => {
  it('have a fixture and a switch each, and a setting', () => {
    expect(LIGHTS.map((g) => g.id)).toEqual(['living', 'kitchen', 'entry', 'stairs', 'corridor', 'bath', 'vanity', 'bedroom', 'study']);
    for (const g of LIGHTS) { expect(g.fixtures.length, g.id).toBeGreaterThan(0); expect(g.switches.length, g.id).toBeGreaterThan(0); expect(LAMP_TUNING[g.id], g.id).toBeDefined(); }
    expect(LIGHTS.find((g) => g.id === 'stairs')!.switches.map((s) => s.level)).toEqual(['f1', 'f2', 'f3']);
  });

  it('start with stairs, corridor and bathroom lit', () => {
    expect(LIGHTS.filter((g) => g.on).map((g) => g.id)).toEqual(['stairs', 'corridor', 'bath', 'vanity']);
  });

  it('never share a channel within a room', () => {
    for (const room of ['hall', 'bed', 'bath', 'study', 'landing']) {
      const used = LIGHTS.filter((g) => g.rooms.includes(room)).map((g) => g.channel);
      expect(new Set(used).size, room).toBe(used.length);
      // Only the hall has a second picture for a fourth circuit.
      if (room !== 'hall') expect(Math.max(...used), room).toBeLessThan(3);
    }
  });

  it('hang what belongs to a wall on one, and nothing inside one', () => {
    for (const s of [...SWITCHES, ...LIGHTS.flatMap((g) => g.fixtures.filter((f) => f.face && f.type !== 'bulb').map((f) => ({ ...f, id: `${g.id} ${f.type} ${f.at}` })))]) {
      expect(walls.some((w) => within(w, off(s, -0.03))), `${s.id} has a wall behind it`).toBe(true);
      expect(walls.some((w) => within(w, off(s, 0.02))), `${s.id} is free of the wall`).toBe(false);
    }
    for (const g of LIGHTS) for (const f of g.fixtures) if (!f.face) expect(house.solids.some((s) => s.kind !== 'handrail' && within(s, off(f, 0).map((v, i) => (i === 1 ? v - 0.06 : v)))), `${g.id} ${f.type}`).toBe(false);
  });

  it('have switches that nothing stands in front of, open doors included', () => {
    for (const s of SWITCHES) {
      const front = off(s, 0.35);
      for (const f of house.furniture) if (f.solid === true && f.size[1] + f.base[1] > front[1]) expect(within({ center: [f.base[0], f.base[1] + f.size[1] / 2, f.base[2]], size: Math.abs(Math.sin(f.rotY)) > 0.5 ? [f.size[2], f.size[1], f.size[0]] : f.size }, front, 0.02), `${s.id} behind ${f.id}`).toBe(false);
      for (const d of house.doors) {
        if (d.type === 'slider') continue;
        const [x, y, z] = d.center; const [ux, uz] = d.along; const k = d.hinge === 'start' ? -1 : 1;
        // The open leaf stands square to its wall, from the hinge into the room.
        const hinge = [x + (ux * k * d.width) / 2, z + (uz * k * d.width) / 2];
        const leaf = { center: [hinge[0] + (d.swing[0] * d.width) / 2, y + d.height / 2, hinge[1] + (d.swing[1] * d.width) / 2], size: [Math.abs(d.swing[0]) * d.width + 0.05, d.height, Math.abs(d.swing[1]) * d.width + 0.05] };
        expect(within(leaf, off(s, 0.02), 0.03), `${s.id} behind the open ${d.id} door`).toBe(false);
      }
    }
  });

  it('light the room their switch is in', () => {
    for (const s of SWITCHES.filter((w) => LIGHTS.some((g) => g.id === w.group))) { const [x, y, z] = off(s, 0.3); expect(LIGHTS.find((g) => g.id === s.group)!.rooms, s.id).toContain(roomAt(x, y, z)); }
  });
});

describe('lamps out of doors', () => {
  it('have a switch each, a setting, and hang off the walls', () => {
    expect(OUTDOOR_LIGHTS.map((g) => g.id)).toEqual(['porch', 'garden', 'roof', 'glasshouse']);
    for (const g of OUTDOOR_LIGHTS) { expect(g.switches.length, g.id).toBeGreaterThan(0); expect(LAMP_TUNING[g.id], g.id).toBeDefined(); }
    for (const g of OUTDOOR_LIGHTS) for (const f of g.fixtures) for (const at of bulbsOf(f, () => 0)) {
      expect(house.solids.some((s) => (s.kind === 'wall' || s.kind === 'wall-exterior') && within(s, at)), `${g.id} ${f.type} ${at}`).toBe(false);
    }
  });

  it('sag between their hooks', () => {
    const f = { type: 'string' as const, from: [0, 3, 0] as [number, number, number], to: [4, 3, 0] as [number, number, number], sag: 0.3, bulbs: 5 };
    const at = bulbsOf(f, () => 0);
    expect(at).toHaveLength(5); expect(at[2][1]).toBeCloseTo(3 - 0.3 - 0.075); expect(at[0][1]).toBeGreaterThan(at[2][1]); expect(at[0][0]).toBeCloseTo(0.4);
    expect(bulbsOf({ type: 'post', at: [1, 2], ground: true }, () => 0.5)[0][1]).toBeGreaterThan(0.9);
  });

  it('has a lamp in the arbour, lit on the first night, above every head', () => {
    const lamp = OUTDOOR_LIGHTS.find((g) => g.id === 'glasshouse')!;
    expect(lamp.name).toBe('花廊灯');
    const [[x, y, z], ...more] = lamp.fixtures.flatMap((f) => bulbsOf(f, () => 0));
    expect(more).toEqual([]); expect(x).toBeCloseTo(-8.35); expect(y).toBeCloseTo(2.6); expect(z).toBeCloseTo(2.45);
    expect(NIGHT_ON).toContain('glasshouse'); expect(GLOW_PARTS).toContain('glasshouse');
    expect(powerOf(['glasshouse'], () => 0.7)).toEqual([0.7, 0, 0]);
    // The hearth burns in a colour of its own, and is added apart from the lamps.
    expect(powerOf(['entry', 'bath', 'fire'], () => 0.5)).toEqual([0.5, 0.5, 0]);
  });

  it('sends its light into the hall in the place Blender put it', () => {
    const src = readFileSync('blender/fixtures.py', 'utf8') as string;
    expect(src).toContain("('-b', {'dining-pendant': RGB[0], 'fridge': RGB[1], 'glasshouse': RGB[2]})");
    const c = new Circuits(house.levels); c.get('glasshouse').set(true);
    expect(GLASS_LAMP.value).toBeCloseTo(LAMP_TUNING.glasshouse.power);
    c.get('glasshouse').set(false); expect(GLASS_LAMP.value).toBe(0);
  });

  it('are added to the light outside in the order Blender baked them', () => {
    const src = readFileSync('blender/fixtures.py', 'utf8') as string;
    // Those of the hill are baked apart, into the same last picture.
    const passes = ['HILL_PASSES = ', 'GLOW_PASSES = '].map((n) => src.slice(src.indexOf(n), src.indexOf(')]', src.indexOf(n)))).join('; ');
    GLOW.forEach((ids, i) => ids.forEach((id, k) => expect(passes, id).toMatch(new RegExp(`'-${GLOW_PICTURES[i]}', \\{[^}]*'${id}': RGB\\[${k}\\]`))));
    for (const id of GLOW.flat()) if (id !== 'fire') expect(LAMP_TUNING[id], id).toBeDefined();
  });
});

describe('circuits', () => {
  const run = (c: Circuits, seconds: number): RoomId[] => { const seen: RoomId[] = []; for (let t = 0; t < seconds; t += 0.02) seen.push(...c.update(0.02)); return seen; };

  it('fade in, can be turned back midway, and tell once when done', () => {
    const c = new Circuits(house.levels); const living = c.get('living'); const sw = c.switches.find((s) => s.id === 'switch-living-0')!;
    expect(sw.prompt()).toBe('打开客厅灯');
    sw.interact();
    c.update(0.1);
    const half = living.level;
    expect(half).toBeGreaterThan(0); expect(half).toBeLessThan(1);
    expect(LAMPLIGHT.hall.value.x).toBeCloseTo(half * LAMP_TUNING.living.power);
    sw.interact();
    expect(run(c, 1)).toEqual(['hall']);
    expect(living.level).toBe(0);
    sw.interact();
    expect(run(c, 1)).toEqual(['hall']);
    expect(living.level).toBe(1);
    expect(sw.prompt()).toBe('关掉客厅灯');
  });

  it('work from every switch on the stairs, for both rooms', () => {
    const c = new Circuits(house.levels); const three = c.switches.filter((s) => s.id.startsWith('switch-stairs'));
    expect(three).toHaveLength(3);
    three[0].interact(); expect(run(c, 1)).toEqual(['hall', 'landing']); expect(c.get('stairs').on).toBe(false);
    three[2].interact(); run(c, 1); expect(c.get('stairs').on).toBe(true);
    expect(LAMPLIGHT.hall.value.z).toBeGreaterThan(0); expect(LAMPLIGHT.landing.value.z).toBeGreaterThan(0);
  });

  it('keep one set of lamps for the day and one for the night', () => {
    const c = new Circuits(house.levels); const lit = (): string[] => c.all.filter((l) => l.on).map((l) => l.id);
    const day = lit();
    expect(day).toEqual(['stairs', 'corridor', 'bath', 'vanity']);
    c.turn(true); expect(lit().sort()).toEqual([...NIGHT_ON].sort());
    expect(SPILL.value.w).toBeGreaterThan(0);
    c.get('garden').flip(); run(c, 1);
    c.turn(false); expect(lit()).toEqual(day); expect(SPILL.value.w).toBe(0);
    c.turn(true); expect(lit()).not.toContain('garden'); expect(lit()).toContain('porch');
  });

  it('make the milk glass glow and the eyes close a little', () => {
    const c = new Circuits(house.levels); const m = new THREE.MeshStandardMaterial(); m.name = 'lamp@living'; const other = new THREE.MeshStandardMaterial(); other.name = 'lamp@entry';
    c.wire([m, other]);
    const dark = c.eyes('hall');
    c.get('living').flip(); run(c, 1);
    expect(m.emissiveIntensity).toBeGreaterThan(0); expect(other.emissiveIntensity).toBe(0);
    expect(c.eyes('hall')).toBeLessThan(dark);
  });

  it('do not burn out on a dull day, when eyes open wider', () => {
    const c = new Circuits(house.levels);
    // At the start: the stairs' lamps leave the hall to its daylight; corridor and bathroom are lamp-lit.
    expect(c.lampLit('hall')).toBeCloseTo(0); expect(c.lampLit('bed')).toBe(0);
    expect(c.lampLit('landing')).toBeCloseTo(1); expect(c.lampLit('bath')).toBeCloseTo(1);
    const at = new THREE.Vector3(2, 3.3, -2);
    expect(exposureAt(at, 0, 2.5, 1)).toBeLessThan(exposureAt(at, 0, 2.5) * 0.6);
    expect(exposureAt(at, 0, 1, 1)).toBeCloseTo(exposureAt(at, 0, 1));
  });
});
