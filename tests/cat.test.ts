import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BONES, CatBody, HEAD, POSES, type PoseName, REST_HEAD, STILL } from '../src/world/CatBody';
import { CatMind, HAUNTS } from '../src/world/CatMind';
import { BERTH, CatWalk, DOORWAY, footing, isOut } from '../src/world/CatWalk';

const dice = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('the cat', () => {
  const floor = new CatWalk();

  it('can get from every favourite place to every other', () => {
    for (const a of HAUNTS) {
      expect(floor.room(...a.at), a.at.join()).toBeGreaterThan(BERTH);
      for (const b of HAUNTS) {
        const way = floor.way(a.at, b.at)!; expect(way, `${a.at} - ${b.at}`).not.toBeNull();
        for (let i = 1; i < way.length; i++) expect(floor.clear(way[i - 1], way[i])).toBe(true);
      }
    }
  });

  it('keeps its bones together, feet on the floor, in every pose', () => {
    const body = new CatBody(); const p = new THREE.Vector3();
    for (const name of Object.keys(POSES) as PoseName[]) {
      body.solve(POSES[name], STILL);
      expect(body.bones).toHaveLength(BONES); expect(body.strain, name).toBeLessThan(0.006);
      for (const m of body.bones) { for (const e of m.elements) expect(Number.isFinite(e)).toBe(true); expect(m.determinant()).toBeCloseTo(1, 3); }
      for (const f of body.feet) expect(Math.abs(f.y - 0.014), name).toBeLessThan(0.008);
      // Its head stays above the floor.
      expect(p.copy(REST_HEAD).applyMatrix4(body.bones[HEAD]).y, name).toBeGreaterThan(0.05);
    }
  });

  it('walks without sliding: a foot that bears weight stays where it is', () => {
    for (const speed of [0.48, 1]) {
      const body = new CatBody(); const period = THREE.MathUtils.clamp(0.86 - 0.46 * speed, 0.40, 0.74); let slid = 0; let borne = 0; let most = 0;
      const last = body.feet.map((f) => f.clone());
      for (let i = 0; i < 300; i++) {
        const t = i / 120; body.solve(POSES.walk, { ...STILL, going: 1, speed, period, phase: (t / period) % 1, time: t }); most = Math.max(most, body.strain);
        body.feet.forEach((f, k) => { const z = f.z - speed * t; if (i && f.y < 0.0145 && last[k].y < 0.0145) { borne++; slid += Math.abs(z - last[k].z) * 120; } last[k].set(f.x, f.y, z); });
      }
      expect(borne / (300 * 4)).toBeGreaterThan(0.4); expect(slid / borne, `at ${speed}`).toBeLessThan(speed * 0.12); expect(most).toBeLessThan(0.02);
    }
  });

  it('steps round when it turns on the spot', () => {
    const body = new CatBody(); const turn = 1.6; const at = [0, 1, 2, 3].map(() => new THREE.Vector3()); let slid = 0; let borne = 0;
    for (let i = 0; i < 240; i++) {
      const t = i / 120; body.solve(POSES.stand, { ...STILL, going: 1, turn, period: 0.7, phase: (t / 0.7) % 1, time: t });
      body.feet.forEach((f, k) => { const p = f.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn * t); if (i && f.y < 0.0145 && at[k].y < 0.0145) { borne++; slid += p.distanceTo(at[k]) * 120; } at[k].copy(p); });
    }
    expect(slid / borne).toBeLessThan(0.05);
  });

  it('is settled only once it no longer sinks down', () => {
    const cat = new CatMind(); let seen = 0;
    for (let i = 0; i < 60 * 240; i++) { const was = cat.pose.hipY; cat.update(1 / 60, null); if (cat.settled) { seen++; expect(cat.way.length).toBe(0); expect(Math.abs(cat.pose.hipY - was)).toBeLessThan(0.001); } }
    expect(seen).toBeGreaterThan(600);
  });

  /** Lets it live for so many minutes; `look` is told of every step. */
  const live = (mind: CatMind, minutes: number, look: (i: number, moved: number) => void): void => {
    for (let i = 0; i < 3600 * minutes; i++) { const [x, z] = [mind.at.x, mind.at.y]; mind.update(1 / 60, null); look(i, Math.hypot(mind.at.x - x, mind.at.y - z)); }
  };

  it('strolls about all day, indoors and out: gets everywhere, rests in between, walks through nothing', () => {
    const mind = new CatMind(floor, dice(5)); const seen = new Set<number>(); const time: Record<string, number> = {}; let far = 0; let out = 0; let trips = 0; let was = false; let yaw = mind.yaw; const steps = 3600 * 40;
    live(mind, 40, (i, moved) => {
      far += moved; expect(moved * 60).toBeLessThan(1.3); expect(Math.abs(Math.atan2(Math.sin(mind.yaw - yaw), Math.cos(mind.yaw - yaw))) * 60).toBeLessThan(3); yaw = mind.yaw;
      const what = mind.way.length ? 'walk' : mind.doing; time[what] = (time[what] ?? 0) + 1 / steps; if (mind.out) out += 1 / steps; if (mind.out !== was) { was = mind.out; trips++; }
      if (i % 6 === 0) { const at = `${mind.at.x.toFixed(2)}, ${mind.at.y.toFixed(2)}`; expect(floor.room(mind.at.x, mind.at.y), at).toBeGreaterThan(0.08); expect(footing(mind.at.x, mind.at.y), at).toBeGreaterThan(-0.86); expect(footing(mind.at.x, mind.at.y), at).toBeLessThan(0.31); }
      HAUNTS.forEach((h, k) => { if (Math.hypot(h.at[0] - mind.at.x, h.at[1] - mind.at.y) < 0.2) seen.add(k); });
    });
    expect(seen.size).toBeGreaterThanOrEqual(14); expect(far).toBeGreaterThan(200); expect(out).toBeGreaterThan(0.25); expect(out).toBeLessThan(0.75); expect(trips).toBeGreaterThan(6);
    expect(time.walk).toBeGreaterThan(0.12); expect(time.walk).toBeLessThan(0.65); expect(time.sit).toBeGreaterThan(0.1); expect(time.lie).toBeGreaterThan(0.05); expect(time.stretch).toBeGreaterThan(0.001);
  });

  it('stays in when it rains', () => {
    const mind = new CatMind(floor, dice(3)); mind.settle(true, 0); live(mind, 20, () => { if (mind.out) throw new Error('out in the rain'); });
  });

  it('does not go through a shut door: waits at the glass, and is off as soon as it opens', () => {
    for (const outside of [false, true]) {
      const own = new CatWalk(); const mind = new CatMind(own, dice(11)); let waited = 0;
      if (outside) for (let i = 0; i < 3600 * 30 && !(mind.out && mind.at.y > 6); i++) mind.update(1 / 60, null);
      expect(mind.out).toBe(outside); own.open = false;
      const atDoor = (): boolean => !mind.way.length && Math.abs(mind.at.y - DOORWAY.z) < 0.8 && Math.abs(mind.at.x) < 1.2;
      for (let i = 0; i < 3600 * 20; i++) { mind.update(1 / 60, null); expect(mind.out).toBe(outside); expect(Math.abs(mind.at.y - DOORWAY.z)).toBeGreaterThan(0.36); if (atDoor()) waited += 1 / 60; }
      expect(waited).toBeGreaterThan(20);
      for (let i = 0; i < 3600 * 10 && !atDoor(); i++) mind.update(1 / 60, null);
      own.open = true; let t = 0; while (mind.out === outside && t < 60) { mind.update(1 / 60, null); t += 1 / 60; } expect(t).toBeLessThan(20);
    }
  });

  it('keeps off the edges of deck and jetty, and out of the water', () => {
    for (const p of [[-5.4, 6], [6.95, 6], [-4, 7.45], [2.15, 15], [3.85, 15], [0, 16.2], [8, 3.9], [-7, 2], [0, 19]] as const) expect(floor.free(p), p.join()).toBe(false);
    for (const p of [[0, 3.9], [0, 5], [0, 7.7], [0, 9], [3, 14], [3, 18], [-6.5, 6]] as const) expect(floor.free(p), p.join()).toBe(true);
    // Down the step a few centimetres at a time.
    for (let z = 3.5; z < 18.5; z += 0.01) for (const x of [0, 3]) if (floor.free([x, z])) expect(Math.abs(footing(x, z + 0.01) - footing(x, z)), `${x}, ${z}`).toBeLessThan(0.045);
    expect(isOut(3.5)).toBe(false); expect(isOut(4.5)).toBe(true);
  });

  it('sets its paws on uneven ground', () => {
    const body = new CatBody(); const under: [number, number, number, number] = [0.07, -0.06, 0.06, -0.07]; body.solve(POSES.walk, { ...STILL, under });
    body.feet.forEach((f, k) => expect(Math.abs(f.y - 0.014 - under[k])).toBeLessThan(0.012));
  });

  it('comes to see who is there, and gets out from under their feet', () => {
    const mind = new CatMind(floor, dice(9)); let said = 0; mind.onMeow = () => { said++; }; const eye = { x: 0.2, z: 0.6, up: 1.5 }; let least = 9;
    for (let i = 0; i < 60 * 60 * 10; i++) { mind.update(1 / 60, eye); least = Math.min(least, Math.hypot(mind.at.x - eye.x, mind.at.y - eye.z)); }
    expect(said).toBeGreaterThan(0); expect(least).toBeLessThan(1.3); expect(least).toBeGreaterThan(0.3);
    mind.settle(false); const { x, y } = mind.at; for (let i = 0; i < 60 * 4; i++) mind.update(1 / 60, { x: x + 0.1, z: y, up: 1.5 });
    expect(Math.hypot(mind.at.x - x - 0.1, mind.at.y - y)).toBeGreaterThan(0.8);
  });
});
