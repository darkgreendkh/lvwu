import { describe, expect, it } from 'vitest';
import { HILL, TEMPLE, onTemple } from '../src/layout/hill';
import { MonkMind, STOOL, WATER_AT, type Errand } from '../src/world/MonkMind';
import { MonkWalk, templeFloor } from '../src/world/MonkWalk';
import type { MonkClip, MonkClipName } from '../src/world/monkData';

const clip = (seconds: number, loop: boolean, speed = 0): MonkClip => ({ start: 0, frames: Math.round(seconds * 15), loop, seconds, speed });
const clips: Record<MonkClipName, MonkClip> = { stand: clip(6, true), walk: clip(4 / 3, true, 0.555), walkb: clip(4 / 3, true, 0.555), sweep: clip(2.8, true), greet: clip(4.4, false), greetb: clip(4.4, false), incense: clip(10, false), bell: clip(7.2, false), water: clip(5.2, true), sitdown: clip(3.4, false), sit: clip(6, true) };
const seeded = (s: number) => (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const FINE = { rain: false, night: false, winter: false }; const AWAY = [0, 0, 0] as const;
const mind = (seed = 7): MonkMind => { const m = new MonkMind(clips, seeded(seed)); m.enter(FINE); return m; };

describe('the monk', () => {
  it('finds his way to everything he does', () => {
    const w = new MonkWalk();
    for (const to of [[-15.35, -81.2], [2.5, -88.98], [HILL.temple.bell[0] + 2.15, HILL.temple.bell[1]], [-6, HILL.temple.burnerZ + 1.05], STOOL.court, STOOL.eave, [-6, -89.4], [-2.4, -89.3]] as [number, number][]) {
      const way = w.way([-8.6, -79.6], to); expect(way.length, `${to}`).toBeGreaterThan(0); const free = w.near(...to); expect(Math.hypot(free[0] - to[0], free[1] - to[1]), `${to}`).toBeLessThan(0.75);
    }
  });
  it('goes up to the hall by its steps', () => { expect(templeFloor(-6, -89.4)).toBeGreaterThan(TEMPLE.y + 0.7); const way = new MonkWalk().way([-10, -80], [-2.4, -89.3]); let at = [-10, -80]; let high = templeFloor(-10, -80); for (const to of way) { for (let i = 1; i <= 200; i++) { const h = templeFloor(at[0] + (to[0] - at[0]) * i / 200, at[1] + (to[1] - at[1]) * i / 200); expect(Math.abs(h - high)).toBeLessThan(0.1); high = h; } at = [...to]; } expect(high).toBeGreaterThan(TEMPLE.y + 0.7); });
  it('stays in the temple all day, does all of his work, and never jumps', () => {
    const m = mind(); const done = new Set<Errand>(); let rung = 0; let offered = 0; let strokes = 0; m.onPull = () => { rung++; }; m.onPlaced = () => { offered++; }; m.onStroke = () => { strokes++; }; let last = [...m.at]; let high = m.height; let shares = 0;
    for (let t = 0; t < 3600; t += 1 / 30) {
      m.update(1 / 30, AWAY); done.add(m.errand); expect(Math.hypot(m.at[0] - last[0], m.at[1] - last[1])).toBeLessThan(0.03); expect(Math.abs(m.height - high)).toBeLessThan(0.05); if (!onTemple(...m.at) || m.at[1] > HILL.temple.gateZ - 1) throw new Error(`out at ${m.at}`); last = [...m.at]; high = m.height; shares = m.moods.reduce((s, q) => s + q.share, 0); if (Math.abs(shares - 1) > 0.02) throw new Error(`shares ${shares}`);
    }
    expect([...done].sort()).toEqual(['bell', 'gaze', 'incense', 'sit', 'sweep', 'water']); expect(rung).toBeGreaterThan(2); expect(rung).toBeLessThan(40); expect(offered).toBeGreaterThan(0); expect(strokes).toBeGreaterThan(20);
  });
  it('keeps under the eaves in the rain, and lets the broom be at night', () => {
    const m = mind(); m.enter({ rain: true, night: false, winter: false }); for (let t = 0; t < 900; t += 1 / 30) { m.update(1 / 30, AWAY); if (m.height < TEMPLE.y + 0.7) throw new Error(`wet at ${m.at}`); }
    const n = mind(3); n.enter({ rain: false, night: true, winter: false }); const did = new Set<Errand>(); for (let t = 0; t < 1800; t += 1 / 30) { n.update(1 / 30, AWAY); did.add(n.errand); } expect(did.has('sweep') || did.has('water')).toBe(false);
  });
  it('stops, turns and greets one who comes near, once', () => {
    const m = mind(); for (let i = 0; i < 60; i++) m.update(1 / 30, AWAY); const who = [m.at[0] + 2, TEMPLE.y, m.at[1] + 1.2] as const; let bows = 0; let bowing = false; let facing = 9;
    for (let t = 0; t < 40; t += 1 / 30) { m.update(1 / 30, who); const b = m.moods.some((q) => q.clip === 'greetb' && q.share > 0.9); if (b && !bowing) { bows++; facing = Math.abs(Math.atan2(-(who[0] - m.at[0]), -(who[2] - m.at[1])) - m.yaw); } bowing = b; }
    expect(bows).toBe(1); expect(Math.min(facing, Math.abs(facing - 2 * Math.PI))).toBeLessThan(0.1); expect(Math.abs(m.look.yaw)).toBeLessThan(1);
  });
  it('does not walk into anybody', () => { const m = mind(); let near = 9; for (let t = 0; t < 600; t += 1 / 30) { const who = [-8.8, TEMPLE.y, -84.5] as const; m.update(1 / 30, who); near = Math.min(near, Math.hypot(who[0] - m.at[0], who[2] - m.at[1])); } expect(near).toBeGreaterThan(0.5); });
  it('waters from beside the bed', () => { const [ax, , cx, cz] = HILL.temple.bed; expect(WATER_AT[0]).toBeGreaterThan(ax); expect(WATER_AT[0]).toBeLessThan(cx); expect(WATER_AT[1] - cz).toBeGreaterThan(0.4); });
});
