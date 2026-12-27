import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BONES, CatBody, HEAD, POSES, type PoseName, REST_HEAD, STILL } from '../src/world/CatBody';
import { CatMind, HAUNTS } from '../src/world/CatMind';
import { BERTH, CatWalk, DOORS, type Spot, doorOn, footing, isOut, zoneOf } from '../src/world/CatWalk';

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

  it('sits in the arbour on rainy days without ever getting wet, and stays in while it snows', () => {
    const mind = new CatMind(floor, dice(4)); mind.settle(true, 0); const been = new Set<string>(); live(mind, 30, () => { been.add(mind.zone); });
    expect([...been].sort()).toEqual(['glasshouse', 'hall']);
    const cold = new CatMind(floor, dice(4)); cold.settle(true, 0, false); live(cold, 20, () => { if (cold.zone !== 'hall') throw new Error('out in the snow'); });
  });

  it('comes and goes by the arbour as by the deck: through either door, and round the house if one is shut', () => {
    const own = new CatWalk(); const arbour: Spot = [-8.4, 2.5]; const hall: Spot = [-3, 2.4]; const deck: Spot = [-3, 5.5]; const long = (way: Spot[]): number => way.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - way[i][0], p[1] - way[i][1]), 0);
    const straight = long(own.way(hall, arbour)!); expect(straight).toBeLessThan(6.5); expect(doorOn(own.way(hall, arbour)!)).toBe('glasshouse'); expect(doorOn(own.way(deck, arbour)!)).toBeNull();
    own.open.glasshouse = false; expect(doorOn(own.way(hall, arbour)!)).toBe('slider'); expect(long(own.way(hall, arbour)!)).toBeGreaterThan(straight + 3); expect(own.way(hall, arbour, true)).toBeNull();
    own.open.slider = false; expect(own.way(hall, arbour)).toBeNull(); expect(own.way(deck, arbour)).not.toBeNull(); own.open.glasshouse = true; expect(own.way(hall, arbour, true)).not.toBeNull(); expect(own.way(arbour, deck, true)).toBeNull();
    // From the grass on the lake side, from the west, and from the deck.
    for (const from of [[-7.6, 7], [-12.2, 3], [-4.9, 5.1]] as Spot[]) { expect(own.free(from), from.join()).toBe(true); expect(long(own.way(from, arbour)!), from.join()).toBeLessThan(8); }
  });

  it('is noticed by the door it stands in', () => {
    const mind = new CatMind(floor, dice(2));
    for (const at of [[-5.9, 2.45], [-6.5, 2.0]] as const) { mind.at.set(at[0], at[1]); expect(mind.between('glasshouse'), at.join()).toBe(true); expect(mind.between('slider')).toBe(false); }
    mind.at.set(0.4, 3.9); expect(mind.between('slider')).toBe(true); expect(mind.between('glasshouse')).toBe(false);
    for (const at of [[-7.4, 2.45], [-5.2, 2.45], [-6.5, 0.9]] as const) { mind.at.set(at[0], at[1]); expect(mind.between('glasshouse'), at.join()).toBe(false); }
  });

  it('does not go through a shut door: waits before it, and is off as soon as it opens', () => {
    // The other one is shut as well, or it would go round.
    for (const door of ['slider', 'glasshouse'] as const) for (const outside of [false, true]) {
      const own = new CatWalk(); const mind = new CatMind(own, dice(11)); let waited = 0; const { x, z, half } = DOORS[door]; const name = `${door} from ${outside ? 'beyond' : 'the hall'}`;
      const across = (): number => Math.abs(door === 'slider' ? mind.at.y - z : mind.at.x - x); const aside = (): number => Math.abs(door === 'slider' ? mind.at.x - x : mind.at.y - z);
      const there = (): boolean => mind.zone !== 'hall';
      if (outside) for (let i = 0; i < 3600 * 40 && !(there() && !mind.between('slider') && !mind.between('glasshouse') && across() > 1.3); i++) mind.update(1 / 60, null);
      expect(there(), name).toBe(outside); own.open.slider = own.open.glasshouse = false;
      const atDoor = (): boolean => !mind.way.length && across() < 0.8 && aside() < half + 0.2;
      for (let i = 0; i < 3600 * 20; i++) { mind.update(1 / 60, null); expect(there(), name).toBe(outside); if (aside() < half + 0.2) expect(across(), name).toBeGreaterThan(0.36); if (atDoor()) waited += 1 / 60; }
      expect(waited, name).toBeGreaterThan(20);
      for (let i = 0; i < 3600 * 60 && !(atDoor() && (mind as unknown as { begging: string }).begging === door); i++) mind.update(1 / 60, null);
      own.open[door] = true; let t = 0; while (there() === outside && t < 60) { mind.update(1 / 60, null); t += 1 / 60; } expect(t, name).toBeLessThan(20);
    }
  });

  it('sits clear of the leaves of the double door when somebody opens it', () => {
    const own = new CatWalk(); const mind = new CatMind(own, dice(8)); mind.at.set(-8.4, 2.5); own.open.glasshouse = false;
    for (let i = 0; i < 3600 * 30; i++) {
      mind.update(1 / 60, null); const out = DOORS.glasshouse.x - 0.125 - mind.at.x; const aside = DOORS.glasshouse.half - Math.abs(mind.at.y - DOORS.glasshouse.z);
      if (out > 0 && !mind.way.length && aside > -0.1) expect(Math.hypot(out, aside), `${mind.at.x} ${mind.at.y}`).toBeGreaterThan(0.86);
    }
  });

  it('keeps off the edges of deck and jetty, and out of the water', () => {
    for (const p of [[-5.4, 4.8], [-5.4, 7.2], [6.95, 6], [-4, 7.45], [2.15, 15], [3.85, 15], [0, 16.2], [8, 3.9], [-6.4, 1.65], [-10.5, 0.3], [-8.32, 4.6], [-10.75, 1.0], [-8, 0.2], [0, 19]] as const) expect(floor.free(p), p.join()).toBe(false);
    for (const p of [[0, 3.9], [0, 5], [0, 7.7], [0, 9], [3, 14], [3, 18], [-6.5, 6], [-7, 2], [-5.9, 2.45], [-5.4, 6.1], [-10.6, 2.45], [-10.95, 2.45], [-7.6, 4.7], [-7.6, 5.1], [-5.6, 4.25], [-12, 3]] as const) expect(floor.free(p), p.join()).toBe(true);
    // Down the step a few centimetres at a time.
    for (let z = 3.5; z < 18.5; z += 0.01) for (const x of [0, 3]) if (floor.free([x, z])) expect(Math.abs(footing(x, z + 0.01) - footing(x, z)), `${x}, ${z}`).toBeLessThan(0.045);
    // Over the sill of the double door, and up the west steps.
    for (const z of [2.45, 4.3, 4.95, 6.1]) for (let x = -12.5; x < -4; x += 0.01) if (floor.free([x, z])) expect(Math.abs(footing(x + 0.01, z) - footing(x, z)), `${x}, ${z}`).toBeLessThan(0.045);
    for (const x of [-7.6, -9.6]) for (let z = 3; z < 9; z += 0.01) if (floor.free([x, z])) expect(Math.abs(footing(x, z + 0.01) - footing(x, z)), `${x}, ${z}`).toBeLessThan(0.045);
    expect(footing(-8, 2.45)).toBeCloseTo(0.3); expect(footing(-8, 5)).toBeCloseTo(0.15); expect(footing(-11, 3)).toBeCloseTo(0.18); expect(footing(-5.7, 6.1)).toBeCloseTo(0.15);
    for (const [x, z, zone] of [[0, 3.5, 'hall'], [0, 4.5, 'garden'], [-8, 2.45, 'glasshouse'], [-8, 4.4, 'glasshouse'], [-8, 5, 'garden'], [-5.5, 2.45, 'hall']] as const) { expect(zoneOf(x, z), `${x} ${z}`).toBe(zone); expect(isOut(x, z)).toBe(zone === 'garden'); }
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
