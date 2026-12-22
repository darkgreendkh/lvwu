import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { expandHouse } from '../src/layout/house';
import { SCENES } from '../src/scenes';
import { AWNING, SPAN, clothAt, overBoards, underCloth } from '../src/weather/awning';
import { Awning, arc, battens, sag } from '../src/world/Awning';

const frame = expandHouse().furniture.find((f) => f.id === 'awning')!;
const make = (): Awning => { const o = new THREE.Object3D(); o.position.set(...frame.base); return new Awning(o); };
const run = (a: Awning, seconds: number, snow = false, falling = false): void => { for (let t = 0; t < seconds; t += 0.05) a.update(0.05, snow, falling); };
afterEach(() => { AWNING.state.value.x = SPAN.z0; AWNING.state.value.w = 0; });

describe('the awning', () => {
  it('covers both loungers, high enough to walk under', () => {
    for (const id of ['lounger-w', 'lounger-e']) { const f = expandHouse().furniture.find((q) => q.id === id)!; expect(overBoards({ x: f.base[0], y: f.base[1] + 0.3, z: f.base[2] }), id).toBe(true); }
    expect(clothAt(SPAN.z1) - sag((SPAN.z1 - SPAN.z0) / 8) * 1.2 - frame.base[1]).toBeGreaterThan(2.1);
    expect(clothAt(SPAN.z0)).toBeGreaterThan(clothAt(SPAN.z1));
  });

  it('shades whoever lies there on a sunny summer day', () => {
    const { azimuthDeg, elevationDeg } = SCENES['summer-clear']!.sun; const [az, el] = [azimuthDeg, elevationDeg].map(THREE.MathUtils.degToRad);
    for (const id of ['lounger-w', 'lounger-e']) {
      // Head and chest: the northern half of the lounger. Follow the sun's ray up to the cloth.
      const f = expandHouse().furniture.find((q) => q.id === id)!;
      for (const dz of [-0.8, -0.4, 0]) {
        const rise = 1.85; const far = rise / Math.tan(el);
        const hit = { x: f.base[0] + Math.sin(az) * far, y: f.base[1] + 1, z: f.base[2] + dz - Math.cos(az) * far };
        expect(overBoards(hit), `${id} ${dz}`).toBe(true);
      }
    }
  });

  it('keeps its length however far it is drawn', () => {
    const full = battens(1); const whole = arc(full[1] - full[0], sag(full[1] - full[0]));
    for (const t of [0, 0.1, 0.35, 0.7, 1]) { const z = battens(t); const c = z[1] - z[0]; expect(arc(c, sag(c)) / whole, `at ${t}`).toBeCloseTo(1, 2); }
    // Pushed together it still leaves headroom at the door.
    expect(clothAt(SPAN.z0) - sag(battens(0)[1] - battens(0)[0]) * 1.2 - frame.base[1]).toBeGreaterThan(2);
  });

  it('shelters only as far as it is out, and turns back midway', () => {
    const a = make(); const south = { x: -1.4, y: 6.8, z: SPAN.z1 - 0.2 }; const north = { x: -1.4, y: 6.8, z: SPAN.z0 + 0.6 };
    expect(underCloth(north)).toBe(false);
    expect(a.prompt()).toBe('拉开遮阳布');
    a.interact(); run(a, 2);
    expect(underCloth(north)).toBe(true); expect(underCloth(south)).toBe(false);
    a.interact(); run(a, 1); const back = AWNING.state.value.x;
    a.interact(); run(a, 5);
    expect(AWNING.state.value.x).toBeGreaterThan(back); expect(underCloth(south)).toBe(true);
    expect(underCloth({ x: -1.4, y: 9.5, z: 2 })).toBe(false);
    expect(underCloth({ x: 4, y: 6.8, z: 2 })).toBe(false);
  });

  it('dries slowly, and gets wet or white again only when something falls', () => {
    const a = make(); a.interact(); run(a, 8, true);
    const some = AWNING.state.value.w; expect(some).toBeGreaterThan(0.1); expect(some).toBeLessThan(0.4);
    run(a, 40, true); expect(AWNING.state.value.w).toBe(1);
    a.interact(); run(a, 60, true, false); expect(AWNING.state.value.w).toBe(1);
    run(a, 60, true, true); expect(AWNING.state.value.w).toBe(0);
    a.interact(); run(a, 5); a.settle(); expect(AWNING.state.value.w).toBe(1);
  });
});
