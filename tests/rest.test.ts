// @ts-expect-error Node's types are not installed; only the tests read files.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { JETTY, WATER_Y, jettySeat } from '../src/layout/grounds';
import { expandHouse } from '../src/layout/house';
import { Body, type Doing } from '../src/person/Body';
import { Clips } from '../src/person/Clips';
import { PEOPLE } from '../src/person/people';
import { Build, HIPS, joint } from '../src/person/rig';
import { barefoot, inBed, onSide, outOf } from '../src/player/Posture';
import type { SeatSpec } from '../src/player/Seat';
import { groundSeat, resting, seatSpec } from '../src/world/places';
import { makeWorld } from './helpers';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z); const [F1, F2, F3] = [0.3, 3.3, 6.3]; const SOUTH = Math.PI;
let clips: Clips;
beforeAll(async () => { const b = readFileSync('public/assets/person/motions.bin'); clips = await Clips.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });

describe('where one can rest', () => {
  it('sits on open ground, over an edge where there is one ahead, and nowhere without room', async () => {
    const w = await makeWorld(); const at = (x: number, y: number, z: number, yaw: number): string | null => { w.start(x, y, z); w.player.setAngles(yaw, 0); return groundSeat(w.physics, w.player.position, yaw)?.id ?? null; };
    expect(at(-1, 0.1, 11, SOUTH)).toBe('ground'); expect(at(-3, F1, 1.4, 0.6)).toBe('ground'); expect(at(2, F1, 7.15, SOUTH)).toBe('edge'); expect(at(3, JETTY.y, 18, 0)).toBe('ground'); expect(at(3.6, JETTY.y, 18, -Math.PI / 2)).toBe('edge');
    // On a tread of the stairs; between chairs and table.
    expect(at(6.55, F1 + 1, -2.6, 0)).toBeNull(); expect(at(2.4, F2, -2.9, 1.57) === null || at(2.4, F2, -2.9, 1.57) === 'ground').toBe(true);
    const s = groundSeat(w.physics, V(3.6, JETTY.y, 18), -Math.PI / 2)!; expect(s.position.x).toBeCloseTo(JETTY.x1, 1); for (const f of s.place!(V(0, 0, 0)).rests[0].feet) expect(f.y + JETTY.y).toBeGreaterThan(WATER_Y - 0.05);
  });

  it('leans on the rails of the terrace, but not over the planters', async () => {
    const w = await makeWorld(); let got: SeatSpec | null = null; const eyes = new THREE.PerspectiveCamera(); eyes.rotation.order = 'YXZ'; const rails = resting(w.physics, () => w.player.position, () => eyes, (s) => { got = s; }, () => true).slice(1);
    const lean = (x: number, z: number, yaw: number): SeatSpec | null => { got = null; w.start(x, F3, z); eyes.rotation.y = yaw; for (const r of rails) if (r.prompt() === '靠着栏杆') { r.interact(); return got; } return null; };
    const s = lean(2, 3.2, SOUTH)!; expect(s.position.z).toBeCloseTo(3.93 - 0.40, 1); expect(s.yaw).toBeCloseTo(SOUTH); expect(lean(-5.2, -2, Math.PI / 2)!.yaw).toBeCloseTo(Math.PI / 2); expect(lean(1, -4.0, 0)).toBeNull(); expect(lean(0, 0, 0)).toBeNull();
  });

  it('leaves the bed to the cat', async () => {
    const w = await makeWorld(); w.start(-2.1, F2, -3.4); let cat = false; const [bed] = resting(w.physics, () => w.player.position, () => new THREE.PerspectiveCamera(), () => {}, () => !cat); expect(bed.prompt()).toBe('躺一会儿'); cat = true; expect(bed.prompt()).toBeNull();
  });
});

describe('getting down and up again', () => {
  /** Whoever sits down there, stays a moment and gets up, seen by `see` after every frame. */
  const rest = (w: Awaited<ReturnType<typeof makeWorld>>, body: Body, seat: SeatSpec, dt: number, see: () => void): void => {
    const { player } = w; const was = player.position.clone(); const d: Doing = { at: V(0, 0, 0), velocity: V(0, 0, 0), look: 0, pitch: 0, grounded: true, rise: 0, crouch: 0, own: 1, eyes: 1.5 }; let left = 0;
    const frame = (): void => { w.tick(0, false, dt); const { position: p } = player; d.velocity.copy(p).sub(was).divideScalar(dt).setY(0); was.copy(p); d.at.copy(p); d.look = player.yaw; d.pitch = player.pitch; d.eyes = 1.5; d.rest = player.rest; body.update(dt, d); see(); };
    for (let i = 0; i < 5; i++) frame(); player.sit(seat); for (let i = 0; i < 9 / dt && !player.afoot; i++) { frame(); if (player.settled) { left += dt; if (left > 0.5) player.standUp(); } } expect(player.afoot).toBe(true); for (let i = 0; i < 5; i++) frame();
  };
  it('gets onto every seat and off again without a jerk, feet above the floor', async () => {
    const w = await makeWorld(); const house = expandHouse(); const beds = resting(w.physics, () => w.player.position, () => new THREE.PerspectiveCamera(), (s) => { bed = s; }, () => true); let bed: SeatSpec | null = null;
    const seats = house.seats.filter((s) => ['sofa', 'armchair-living', 'chair-n2', 'desk-chair', 'nook-bench', 'lounger-w', 'glasshouse-armchair'].includes(s.id)).map((s) => seatSpec(s, house.furniture.find((f) => f.id === s.id))); w.start(-2.1, F2, -3.4); beds[0].interact(); seats.push(bed!);
    for (const who of PEOPLE) for (const dt of [1 / 60, 1 / 15]) for (const seat of seats) {
      w.start(seat.standPosition.x, seat.standPosition.y, seat.standPosition.z); w.player.setAngles(seat.yaw + 2, 0); const floor = w.player.position.y; const body = new Body(new Build(who), clips, { height: () => floor }); const parts = [HIPS, joint('head'), joint('handL'), joint('handR'), joint('footL'), joint('footR')]; let last: THREE.Vector3[] | null = null; let lowest = 9; let far = 0;
      rest(w, body, seat, dt, () => {
        const now = parts.map((j) => body.figure.at[j].clone()); if (last) now.forEach((p, i) => { const fast = p.distanceTo(last![i]) / dt; far = Math.max(far, fast); expect(fast, `${who} ${seat.id} ${parts[i]} dt ${dt} u ${w.player.rest?.u} ${w.player.afoot}`).toBeLessThan(i < 2 ? 4.2 : 7.5); }); last = now;
        for (const f of body.gait.feet) lowest = Math.min(lowest, f.ankle.y); expect(Number.isFinite(now[1].y)).toBe(true);
      });
      expect(lowest, seat.id).toBeGreaterThan(floor + 0.03);
    }
  });
});

describe('in bed', () => {
  /** The front of the pillows and the top of the bed as they are modelled, from the seat: how high, and how far towards the head end. */
  const FRONT = [[0.020, 0.40], [0.030, 0.58], [0.095, 0.614], [0.145, 0.641], [0.195, 0.666], [0.245, 0.699], [0.295, 0.738], [0.320, 0.80]];
  const top = (z: number): number => { const i = FRONT.findIndex((p) => p[1] >= z); if (i < 1) return i < 0 ? 0.32 : 0.02; const [a, b] = [FRONT[i - 1], FRONT[i]]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); };
  it('rests the head on the pillow and the back on the bed', () => {
    const seat = { id: 'bed', position: V(0, 0.555, 0), yaw: 0, pitch: 0, standPosition: V(1.2, 0, 0) } as SeatSpec; const edge = onSide(0.555, 0.9, 1, 0);
    for (const who of PEOPLE) {
      const b = new Body(new Build(who), clips, { height: () => 0 }); const d: Doing = { at: seat.position.clone(), velocity: V(0, 0, 0), look: 0, pitch: 0, grounded: true, rise: 0, crouch: 0, own: 0, eyes: 1, rest: { seat, from: edge, to: inBed(0.4, edge), u: 1 } }; for (let i = 0; i < 120; i++) b.update(1 / 60, d);
      const f = b.figure; const over = (j: number, up: number): number => { const p = V(0, up, 0.10).applyQuaternion(f.full[j]).add(f.at[j]); return p.y - 0.555 - top(p.z); };
      // Soft things give way a little; nothing hangs in the air. It was 12 cm above the pillow, the nape 16.
      for (const [what, gap] of [['head', over(joint('head'), 0.09)], ['nape', over(4, -0.02)], ['waist', over(2, 0.05)]] as const) { expect(gap, `${who} ${what}`).toBeLessThan(0.04); expect(gap, `${who} ${what}`).toBeGreaterThan(-0.07); }
      // The eyes are where the place says they are.
      expect(b.eyes.distanceTo(inBed(0.4, edge).eye.clone().add(seat.position)), who).toBeLessThan(0.04);
    }
  });
});

describe('without shoes', () => {
  const settle = (b: Body, d: Doing, seconds: number): void => { for (let i = 0; i < seconds * 60; i++) b.update(1 / 60, d); };
  const sitting = (seat: SeatSpec, i = 0): Doing => { const rests = seat.place!(V(1, 0, 0)).rests; return { at: seat.position.clone(), velocity: V(0, 0, 0), look: seat.yaw, pitch: 0, grounded: true, rise: 0, crouch: 0, own: 0, eyes: 1, rest: { seat, from: rests[i - 1] ?? null, to: rests[i], u: 1 } }; };
  it('dangles the toes in the lake and stirs it, but leaves the boots on in winter', async () => {
    const w = await makeWorld(); const side = groundSeat(w.physics, V(3.6, JETTY.y, 18), -Math.PI / 2)!; const end = seatSpec(jettySeat());
    for (const who of PEOPLE) for (const seat of [side, end]) {
      const b = new Body(new Build(who), clips, { height: () => JETTY.y }); const d = sitting(seat); let stirred = 0; b.onDip = (at) => { stirred++; expect(Math.abs(at.y - WATER_Y)).toBeLessThan(0.12); }; settle(b, d, 1); let deep = 0; const toe = V(0, 0, 0);
      for (let i = 0; i < 600; i++) { b.update(1 / 60, d); for (const k of [0, 1] as const) { b.toe(k, toe); deep = Math.min(deep, toe.y - WATER_Y); } }
      expect(deep, who).toBeLessThan(-0.02); expect(deep, who).toBeGreaterThan(-0.14); expect(stirred).toBeGreaterThanOrEqual(3); expect(stirred).toBeLessThanOrEqual(8); expect(barefoot(d.rest!, false)).not.toBeNull();
      b.boots = true; stirred = 0; settle(b, d, 1); for (let i = 0; i < 300; i++) { b.update(1 / 60, d); for (const k of [0, 1] as const) { b.toe(k, toe); expect(toe.y, who).toBeGreaterThan(WATER_Y + 0.005); } } expect(stirred).toBe(0); expect(barefoot(d.rest!, true)).toBeNull();
    }
  });
  it('leaves the shoes on the boards beside, not over the edge', async () => {
    const w = await makeWorld(); const e = 0.16;
    for (const seat of [groundSeat(w.physics, V(3.6, JETTY.y, 18), -Math.PI / 2)!, groundSeat(w.physics, V(2.4, JETTY.y, 19), Math.PI / 2)!, groundSeat(w.physics, V(3.6, JETTY.y, 22.9), -Math.PI / 2)!, seatSpec(jettySeat())]) {
      const { at } = barefoot(sitting(seat).rest!, false)!; expect(at.y).toBeCloseTo(JETTY.y, 2); expect(at.x).toBeGreaterThan(JETTY.x0 + e); expect(at.x).toBeLessThan(JETTY.x1 - e); expect(at.z).toBeLessThan(JETTY.z1 - e); expect(Math.hypot(at.x - seat.position.x, at.z - seat.position.z)).toBeGreaterThan(0.38);
    }
    // Not where there is a floor under the feet, and not on a chair.
    expect(barefoot(sitting(groundSeat(w.physics, V(2, F1, 7.15), SOUTH)!).rest!, false)).toBeNull();
  });
  it('leaves them where the feet stood by the bed, in every season', async () => {
    const w = await makeWorld(); let got: SeatSpec | null = null; const [bed] = resting(w.physics, () => V(-5, F2, 0), () => new THREE.PerspectiveCamera(), (s) => { got = s; }, () => true); bed.interact(); const seat = got as unknown as SeatSpec;
    expect(barefoot({ ...sitting(seat, 0).rest! }, false)).toBeNull(); const off = barefoot(sitting(seat, 1).rest!, true)!; expect(off.at.y).toBeCloseTo(F2, 1); const [l, r] = seat.place!(V(1, 0, 0)).rests[0].feet.map((f) => outOf(seat, f, V(0, 0, 0))); expect(Math.hypot((l.x + r.x) / 2 - off.at.x, (l.z + r.z) / 2 - off.at.z)).toBeLessThan(0.08);
  });
});
