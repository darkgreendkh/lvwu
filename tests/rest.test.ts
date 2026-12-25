// @ts-expect-error Node's types are not installed; only the tests read files.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { JETTY, WATER_Y } from '../src/layout/grounds';
import { expandHouse } from '../src/layout/house';
import { Body, type Doing } from '../src/person/Body';
import { Clips } from '../src/person/Clips';
import { PEOPLE } from '../src/person/people';
import { Build, HIPS, joint } from '../src/person/rig';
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
    const seats = house.seats.filter((s) => ['sofa', 'armchair-living', 'chair-n2', 'desk-chair', 'nook-bench', 'lounger-w'].includes(s.id)).map((s) => seatSpec(s, house.furniture.find((f) => f.id === s.id))); w.start(-2.1, F2, -3.4); beds[0].interact(); seats.push(bed!);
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
