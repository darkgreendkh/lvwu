// @ts-expect-error: the page's types do not know node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { border } from '../src/layout/border';
import { COURT, COURT_Y, MAPLES, TREE, courtDistance, courtHeight, courtSeats, courtSolids, onPaving, pavedDistance, ringReach } from '../src/layout/court';
import { bareHeight, groundHeight } from '../src/layout/grounds';
import { TRAILS } from '../src/layout/hill';
import { OUTDOOR_LIGHTS, bulbsOf } from '../src/layout/house';
import { GATE, WAY, gatePoint, inGate } from '../src/layout/porch';
import { treeSpots } from '../src/layout/trees';
import { maplespray, readMaples, strewn, tonesOf } from '../src/world/Maples';
import { openFields } from '../src/render/unpack';
import { makeWorld, type Point } from './helpers';

const maples = readMaples(await (() => { const b = readFileSync('public/assets/house/maples.binz') as Uint8Array<ArrayBuffer>; return openFields(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); })());
const UP = TRAILS.main.points.filter(([, z, y]) => z < -18.6 && y < 6.2);

describe('the court between the front door and the hill', () => {
  it('is level and wide: 20 metres by 12, with nothing but the tree, its bench, the table and the bowl on it', () => {
    for (let x = -7; x < 10; x += 0.5) for (let z = -17.5; z < -8.2; z += 0.5) if (courtDistance(x, z) < -0.3) expect(groundHeight(x, z), `${x} ${z}`).toBeCloseTo(COURT_Y, 2);
    let open = 0; for (let x = -12; x < 14; x += 0.25) for (let z = -20; z < -7; z += 0.25) if (courtDistance(x, z) < 0) open += 1 / 16; expect(open).toBeGreaterThan(200);
    for (const t of treeSpots()) expect(courtDistance(t.x, t.z), `${t.x} ${t.z}`).toBeGreaterThan(2.5);
  });
  it('leaves the land beyond it as it was', () => {
    for (let x = -30; x < 30; x += 1.7) for (let z = -45; z < 0; z += 1.3) if (x < -19 || x > 19 || z < -36 || z > -6.5) expect(groundHeight(x, z)).toBe(bareHeight(x, z));
    // And runs into it without a step.
    for (let x = -19; x <= 19; x += 0.5) for (const z of [-36, -6.5]) expect(Math.abs(courtHeight(x, z + (z < -20 ? 0.05 : -0.05), () => bareHeight(x, z)) - bareHeight(x, z))).toBeLessThan(0.03);
  });
  it('has a way up behind the gate that is one even slope, nowhere steep, without steps', () => {
    expect(Math.hypot(UP[0][0] - GATE.x, UP[0][1] - GATE.z)).toBeLessThan(1); let run = 0; const slopes: number[] = [];
    for (let i = 1; i < UP.length; i++) { const [a, b] = [UP[i - 1], UP[i]]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); run += d; if (d > 0.01) slopes.push(Math.atan2(groundHeight(b[0], b[1]) - groundHeight(a[0], a[1]), d) * 180 / Math.PI); }
    expect(run).toBeGreaterThan(18); expect(Math.max(...slopes)).toBeLessThan(25); expect(Math.min(...slopes)).toBeGreaterThan(-3);
  });
  it('goes on to the gate over its slabs, clear of the rings’ tree and of the bowl', () => {
    for (const [x, z] of WAY) for (const s of courtSolids(groundHeight)) expect(Math.hypot(x - s.center[0], z - s.center[2]) - Math.hypot(s.size[0], s.size[2]) / 2, s.id).toBeGreaterThan(0.6);
    expect(inGate(...(gatePoint(0, 0)))[0]).toBeCloseTo(0); expect(onPaving(TREE.x + 3, TREE.z + 1)).toBe(true); expect(onPaving(TREE.x + 0.5, TREE.z)).toBe(false); expect(pavedDistance(-7, -16)).toBeGreaterThan(1);
    expect(ringReach(TREE.x + 4, TREE.z - 3.4)).toBeGreaterThan(ringReach(TREE.x - 4, TREE.z) + 1.5);
  });
  it('has its beds clear of slabs, rings and bench', () => {
    for (const p of border()) if (p.z < -8.5) expect(pavedDistance(p.x, p.z), `${p.kind} ${p.x} ${p.z}`).toBeGreaterThan(0);
  });
});

describe('its maples', () => {
  it('stand where nobody has to walk through them, their leaves over one’s head', () => {
    const great = maples.great; const s = COURT.tree.scale; let low = 9; for (let i = 0; i < great.sprays.length; i += 6) low = Math.min(low, great.sprays[i + 1] * s + 0.22 + COURT_Y); expect(low).toBeGreaterThan(2.3);
    expect(MAPLES).toHaveLength(6); for (const m of MAPLES) { expect(maples[m.kind].index.length).toBeGreaterThan(3000); expect(Math.max(...maples[m.kind].index.subarray(0, 6000))).toBeLessThan(maples[m.kind].at.length / 3); }
  });
  it('are red by the gate all year, and all in colour in autumn', () => {
    expect(tonesOf('red', 'summer')[0][0]).toBeGreaterThan(tonesOf('red', 'summer')[0][1] * 3); for (const t of ['green', 'red', 'gold', 'fire'] as const) for (const [r, g] of tonesOf(t, 'autumn')) expect(r, t).toBeGreaterThan(g); for (const [r, g] of tonesOf('green', 'summer')) expect(g).toBeGreaterThan(r);
    const corners = (fine: boolean): number => maplespray(fine).index!.count / 3; expect(corners(true)).toBeGreaterThan(corners(false) * 4); expect(corners(false)).toBeLessThan(16);
    for (const l of strewn(300)) expect(l.y).toBeGreaterThan(groundHeight(l.x, l.z));
  });
  it('carry seven paper lanterns, above every head, each on a cord from a bough', () => {
    const lamps = OUTDOOR_LIGHTS[0].fixtures.filter((f) => f.type === 'paper'); expect(lamps).toHaveLength(7);
    for (const f of lamps) { const [[x, y, z]] = bulbsOf(f, groundHeight); expect(y - f.size).toBeGreaterThan(2.3); expect(f.from).toBeGreaterThan(y + f.size); expect(Math.hypot(x - TREE.x, z - TREE.z)).toBeLessThan(5.2); }
  });
});

describe('being in the court', () => {
  const round = (r: number, from: number, to: number): Point[] => Array.from({ length: 13 }, (_, i) => { const a = (from + (to - from) * i / 12) * Math.PI / 180; return [TREE.x + r * Math.cos(a), TREE.z + r * Math.sin(a)]; });
  it.each([['walking', 1 / 60], ['at ten pictures a second', 0.1]] as const)('one goes right round the tree and round the table, and up the hill and back, %s', async (_h, dt) => {
    const w = await makeWorld(true); w.start(-1.35, 0.1, -9.5);
    w.route([...round(3.6, 180, 540), [-1.4, -12.4], ...[...WAY].reverse().filter(([, z]) => z < -12.5).filter((_, i) => i % 4 === 0).map(([x, z]): Point => [x, z]), ...UP.filter((_, i) => i % 6 === 0).map(([x, z]): Point => [x, z])], true, dt); expect(w.player.position.y).toBeGreaterThan(5);
    w.route([...UP].reverse().filter((_, i) => i % 6 === 0).map(([x, z]): Point => [x, z]), true, dt); expect(w.player.position.y).toBeLessThan(0.6);
  }, 60000);
  it('one does not walk onto the bench, the table, the bowl or up the trunk', async () => {
    const w = await makeWorld(true);
    for (const [x, z, tx, tz] of [[0.2, -13.3, 3.6, -13.3], [3.6, -9.6, 3.6, -13.3], [5.6, -14.8, 9.5, -17.6], [-4.55, -9.8, -4.55, -12.1], [-6.9, -12.1, -4.55, -12.1]]) { w.start(x, 0.1, z); w.face(tx, tz); for (let i = 0; i < 150; i++) w.tick(1, true); expect(w.player.position.y, `${x} ${z}`).toBeLessThan(0.25); }
  });
  it('one gets up from every seat into free space', async () => {
    const w = await makeWorld(true); expect(courtSeats()).toHaveLength(9);
    for (const s of courtSeats()) { w.start(s.stand[0], s.stand[1] + 0.05, s.stand[2]); for (let i = 0; i < 20; i++) w.tick(0, false); const p = w.player.position; expect(Math.hypot(p.x - s.stand[0], p.z - s.stand[2]), s.id).toBeLessThan(0.12); expect(p.y, s.id).toBeLessThan(0.2); }
  });
});
