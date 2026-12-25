import * as THREE from 'three';
import { PLAYER } from '../src/config';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Node's types are not installed; only this test reads files.
import { existsSync, readFileSync } from 'node:fs';
import { Footsteps } from '../src/audio/Footsteps';
import { ECHOES, clap } from '../src/audio/echo';
import { levelsAt, surfaceAt } from '../src/audio/soundscape';
import { groundHeight } from '../src/layout/grounds';
import { loadSettings, saveSettings } from '../src/settings';
import { makeWorld } from './helpers';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const onGround = (x: number, z: number): THREE.Vector3 => at(x, groundHeight(x, z), z);

describe('the echo of a room', () => {
  const loud = (a: Float32Array, from: number, to: number): number => { let s = 0; for (let i = Math.floor(from * a.length); i < Math.floor(to * a.length); i++) s += a[i] ** 2; return s; };
  it('dies away, is about as loud everywhere, and differs between the ears', () => {
    for (const [id, echo] of Object.entries(ECHOES)) {
      const [l, r] = clap(24000, echo);
      expect(loud(l, 0, 0.5) / loud(l, 0.5, 1), id).toBeGreaterThan(20);
      expect(loud(l, 0, 1), id).toBeGreaterThan(0.4); expect(loud(l, 0, 1), id).toBeLessThan(1.6);
      expect(l.some((v, i) => Math.abs(v - r[i]) > 0.01), id).toBe(true);
    }
  });
  it('rings longest among the bathroom tiles', () => {
    for (const [id, e] of Object.entries(ECHOES)) if (id !== 'bath') { expect(e.seconds).toBeLessThan(ECHOES.bath.seconds); expect(e.bright).toBeLessThan(ECHOES.bath.bright); }
  });
});

describe('what one hears', () => {
  it('sounds like the floor underfoot', () => {
    expect(surfaceAt(at(0, 0.3, 0)).surface).toBe('wood');
    expect(surfaceAt(at(1.6, 3.3, -2)).surface).toBe('stone');
    expect(surfaceAt(at(0, 6.3, 2)).surface).toBe('wood');
    expect(surfaceAt(at(0, 0.3, 6)).surface).toBe('wood');
    expect(surfaceAt(at(3, -0.55, 20)).surface).toBe('wood');
    expect(surfaceAt(onGround(1.5, 10.6)).surface).toBe('gravel');
    expect(surfaceAt(onGround(-9, 9)).surface).toBe('grass');
    expect(surfaceAt(onGround(-35, 25)).surface).toBe('earth');
    expect(surfaceAt(at(-3.3, 0.32, 0), [{ x: -3.3, y: 0.3, z: -0.1, w: 3.4, d: 2.6 }]).soft).toBe(true);
    expect(surfaceAt(at(0, 0.3, 6), [], true).surface).toBe('snow');
  });

  it('lets the outdoors in through open doors only', () => {
    const slider = (open: number) => [{ x: 0, y: 0.3, z: 3.9, open }];
    const shut = levelsAt(at(0, 0.3, 1), slider(0)); const open = levelsAt(at(0, 0.3, 1), slider(1));
    expect(levelsAt(at(0, 0.3, 6), slider(0)).outside).toBe(1);
    expect(shut.outside).toBeLessThan(0.15);
    expect(open.outside).toBeGreaterThan(shut.outside + 0.2);
    expect(levelsAt(at(-3, 3.3, 0), slider(1)).outside).toBeLessThan(open.outside);
  });

  it('hears rain in the open, muffled on the roof indoors, and the fire only near it', () => {
    const airs = { rain: 1, snow: 0, fire: 1 };
    const out = levelsAt(at(0, 0.3, 6), [], airs); const sofa = levelsAt(at(-3.3, 0.3, 0.3), [], airs); const bed = levelsAt(at(-3.4, 3.3, -2), [], airs);
    expect(out.rain).toBe(1);
    expect(out.rainIndoors).toBeLessThan(0.05);
    expect(sofa.rain).toBeLessThan(0.2);
    expect(sofa.rainIndoors).toBeGreaterThan(0.5);
    expect(sofa.fire).toBeGreaterThan(bed.fire * 2);
    expect(out.birds).toBeLessThan(0.1);
    const dry = levelsAt(at(0, 0.3, 6), []);
    expect(levelsAt(new THREE.Vector3(0, 6.3, 2), [], { rain: 1, snow: 0, fire: 0, cloth: 1 }).rainIndoors).toBeGreaterThan(0.5);
    expect([dry.rain, dry.rainIndoors, dry.fire, dry.birds]).toEqual([0, 0, 0, 1]);
  });

  it('has steps of stone and rain on glass in the glasshouse', () => {
    for (const p of [at(-8, 0.3, 2.4), at(-11, 0.19, 2.45), at(-5.7, 0.15, 6.1), onGround(-11.75, 2.55)]) expect(surfaceAt(p).surface, p.toArray().join()).toBe('stone');
    expect(surfaceAt(at(-5.5, 0.3, 2.45)).surface).toBe('wood');
    const doors = (hall: number, garden = 0) => [{ x: -6, y: 0.3, z: 2.45, open: hall, glass: true as const }, { x: -10.61, y: 0.3, z: 2.45, open: garden }];
    const wet = { rain: 1, snow: 0, fire: 0 }; const [glass, near, far] = [at(-8, 0.3, 2.4), at(-5, 0.3, 2.45), at(6.5, 0.3, 0)];
    const loud = [levelsAt(glass, doors(1), wet), levelsAt(near, doors(1), wet), levelsAt(near, doors(0), wet), levelsAt(far, doors(1), wet)].map((l) => l.rainIndoors);
    for (let i = 1; i < loud.length; i++) expect(loud[i], `${i}: ${loud}`).toBeLessThan(loud[i - 1]);
    for (const p of [glass, near, far]) expect(levelsAt(p, doors(1, 1)).rainIndoors).toBe(0);
    expect(levelsAt(glass, doors(1, 1)).outside).toBeLessThan(0.6);
    expect(levelsAt(glass, doors(1, 0)).outside).toBeCloseTo(0.35);
    // Through two doors the outdoors come fainter than through one.
    expect(levelsAt(near, doors(1)).outside).toBeLessThan(levelsAt(near, [{ x: -6, y: 0.3, z: 2.45, open: 1 }]).outside);
  });

  it('has the open air right up to the corner of the house on the deck, beside the glasshouse', () => {
    const doors = [{ x: -6, y: 0.3, z: 2.45, open: 0, glass: true as const }, { x: -10.61, y: 0.3, z: 2.45, open: 0 }];
    for (const [x, z] of [[-5.9, 4.1], [-5, 4.3], [-4.5, 4.6]]) { const l = levelsAt(at(x, 0.3, z), doors, { rain: 1, snow: 0, fire: 0 }); expect(l.outside, `${x}, ${z}`).toBeGreaterThan(0.6); expect(l.rainIndoors, `${x}, ${z}`).toBeLessThan(0.3); }
  });

  it('goes over from the hall to the glasshouse without a gust of the open air in the doorway', () => {
    const doors = [{ x: -6, y: 0.3, z: 2.45, open: 1, glass: true as const }, { x: -10.61, y: 0.3, z: 2.45, open: 0 }];
    for (let x = -10; x < -3; x += 0.1) {
      const l = levelsAt(at(x, 0.3, 2.45), doors, { rain: 1, snow: 0, fire: 0 });
      expect(l.outside, `${x}`).toBeLessThan(0.5); expect(l.rainIndoors, `${x}`).toBeGreaterThan(0.7);
    }
  });

  it('has fewer birds under snow', () => {
    const spot = at(3, -0.55, 18); const summer = levelsAt(spot, []); const winter = levelsAt(spot, [], { rain: 0, snow: 1, fire: 1 });
    for (const k of ['birds', 'singers'] as const) expect(winter[k], k).toBeLessThan(summer[k] * 0.5);
  });

  it('has crickets and frogs instead of birds at night, faint from indoors', () => {
    const airs = { rain: 0, snow: 0, fire: 0, night: true, crickets: 1, frogs: 1 };
    const out = levelsAt(at(0, 0.3, 6), [], airs); const bed = levelsAt(at(-3.4, 3.3, -2), [], airs);
    expect([out.birds, out.crickets, out.frogs]).toEqual([0, 1, 1]);
    expect(bed.crickets).toBeLessThan(0.2);
    expect(levelsAt(at(0, 0.3, 6), []).crickets).toBe(0);
  });

  it('steps in time with walking, and not when standing, sliding through a jump or sitting', () => {
    let n = 0;
    const steps = new Footsteps(() => n++);
    const p = at(0, 0, 0);
    const go = (speed: number, seconds: number): number => { n = 0; for (let t = 0; t < seconds; t += 1 / 60) { p.x += speed / 60; steps.update(1 / 60, p, true); } return n; };
    expect(go(0, 2)).toBe(0);
    expect(go(PLAYER.walkSpeed, 10)).toBeGreaterThanOrEqual(19);
    expect(go(PLAYER.walkSpeed, 10)).toBeLessThanOrEqual(23);
    expect(go(PLAYER.runSpeed, 10)).toBeGreaterThanOrEqual(28);
    go(0, 1);
    p.x += 40;
    expect(go(0, 1)).toBe(0);
  });

  it('hears a door latch only when it really falls shut', async () => {
    const w = await makeWorld(true);
    const door = w.doors.find((d) => d.id === 'entry')!;
    const heard: string[] = [];
    door.onMove = (what) => heard.push(what);
    w.start(0, 0.3, 0);
    door.interact();
    for (let i = 0; i < 90; i++) w.tick(0, false);
    expect(heard).toEqual(['close', 'latch']);
    door.interact();
    for (let i = 0; i < 90; i++) w.tick(0, false);
    // Someone in the doorway: it swings back.
    w.start(door.threshold.x, 0.3, door.threshold.z);
    door.interact();
    for (let i = 0; i < 180; i++) w.tick(0, false);
    expect(heard).toEqual(['close', 'latch', 'open', 'close']);
    expect(door.isOpen).toBe(true);
  });

  it('has every recording it asks for, with its author named', () => {
    const src = readFileSync('src/audio/Sound.ts', 'utf8') as string;
    const credits = readFileSync('public/audio/CREDITS.md', 'utf8') as string;
    const names = [...src.matchAll(/'((?:steps|sfx|birds|wildlife|ambience)\/[\w-]+)'/g)].map((m) => m[1]);
    expect(names.length).toBe(51);
    // A still lake and no wind.
    expect(names.filter((n) => /wind|waves/.test(n))).toEqual([]);
    for (const n of names) { expect(existsSync(`public/audio/${n}.m4a`), n).toBe(true); expect(credits).toContain(`${n}.m4a`); }
  });
});

describe('settings', () => {
  it('are remembered, and survive nonsense or forbidden storage', () => {
    const kept = new Map<string, string>();
    const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
    const picked = { quality: 'medium', volume: 0.25, look: 1.4, fov: 72, season: 'summer', weather: 'wet', time: 'night', person: 'man' } as const;
    saveSettings(picked, store);
    expect(loadSettings(store)).toEqual(picked);
    for (const bad of ['{', 'null', '{"quality":"ultra","volume":7,"look":0,"fov":170}', '{"season":"monsoon","weather":"wet"}', '{"season":"toString","weather":"clear"}', '{"weather":"wet"}', '{"time":"night"}', '{"season":"summer","weather":"clear","time":"noon"}', '{"person":"cat"}', '{"person":7}']) {
      kept.set('lvwu.settings', bad);
      expect(loadSettings(store)).toEqual({ quality: 'high', volume: 0.8, look: 1, fov: 65, season: 'summer', weather: 'clear', time: 'day', person: 'woman' });
    }
    const forbidden = () => { throw new Error('SecurityError'); };
    expect(loadSettings(forbidden).quality).toBe('high');
    expect(() => saveSettings({ quality: 'high', volume: 1, look: 1, fov: 65, season: 'summer', weather: 'clear', time: 'day', person: 'woman' }, forbidden)).not.toThrow();
  });
});
