import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GROUNDS, groundHeight } from '../src/layout/grounds';
import { HILL, POND, SPRING, TEA, TEMPLE, hillSeats, hillSolids, onTemple, pondAt, springAt } from '../src/layout/hill';
import { ginkgoFall } from '../src/layout/litter';
import { SCENES } from '../src/scenes';
import { HillLife } from '../src/world/HillLife';

const things = (): Record<string, THREE.Object3D> => Object.fromEntries(['hill-kettle', 'hill-pot', 'hill-cup'].map((n) => [n, new THREE.Group()]));
const eyes = new THREE.PerspectiveCamera(); eyes.position.set(TEA.at[0], TEA.y + TEA.floor + 1.1, TEA.at[1] + 1); eyes.updateMatrixWorld();

describe('what one can do on the hill', () => {
  it('has seats in the tea house, at the hot spring and in the temple, none in the middle of something solid', () => {
    const seats = hillSeats(); const near = (at: readonly number[], r: number): number => seats.filter((s) => Math.hypot(s.position[0] - at[0], s.position[2] - at[1]) < r).length;
    expect(near(TEA.at, 4)).toBeGreaterThan(1); expect(near(SPRING.at, 5)).toBeGreaterThan(0); expect(seats.filter((s) => onTemple(s.position[0], s.position[2])).length).toBeGreaterThan(1);
    for (const s of seats) for (const b of hillSolids()) if (!b.rotY) expect([0, 1, 2].every((i) => Math.abs(s.position[i] + (i === 1 ? s.eyeOffset ?? 0.8 : 0) - b.center[i]) < b.size[i] / 2), `${s.id} in ${b.id}`).toBe(false);
  });

  it('boils water, pours tea and lets one drink it to the last sip', () => {
    const { tea } = new HillLife(things()); const [kettle, table] = tea.interactables; const run = (s: number): void => { for (let t = 0; t < s; t += 0.05) tea.update(0.05, 1, eyes); };
    expect(kettle.prompt()).toBe('生炭煮水'); expect(table.prompt()).toBeNull(); kettle.interact(); run(3); expect(kettle.prompt()).toBeNull(); expect(tea.hum).toBeGreaterThan(0);
    run(7); expect(table.prompt()).toBe('沏一杯茶'); table.interact(); run(3); expect(tea.left).toBe(4); expect(tea.hum).toBe(0);
    for (let i = 4; i > 0; i--) { expect(table.prompt()).toBe('喝一口茶'); table.interact(); run(3); expect(tea.left).toBe(i - 1); }
    table.interact(); expect(tea.state).toBe('cold'); expect(kettle.prompt()).toBe('生炭煮水');
  });

  it('sounds the bell once for each swing, and keeps the log level', () => {
    const life = new HillLife(things()); const log = new THREE.Group(); life.bell.attach(log); let rung = 0; life.bell.onStrike = () => { rung++; };
    life.bell.interactable.interact(); expect(life.bell.interactable.prompt()).toBeNull(); life.bell.interactable.interact(); for (let t = 0; t < 12; t += 1 / 60) life.bell.update(1 / 60);
    expect(rung).toBe(1); expect(life.bell.interactable.prompt()).toBe('撞钟'); expect(log.matrix.elements[1]).toBeCloseTo(0); expect(life.bell.update(1 / 60)).toBe(false);
  });

  it('goes from scene to scene without a monk as well as with one', () => { const life = new HillLife(things()); for (const s of Object.values(SCENES)) { life.enter(s); life.update(0.02, new THREE.Vector3(-6, 18, -80), 1, null); } });
});

describe('the ground up there', () => {
  it('holds pond and spring in their basins', () => {
    for (const [p, at] of [[POND, pondAt], [SPRING, springAt]] as const) { expect(at(p.at[0], p.at[1])).toBeLessThan(0.1); expect(groundHeight(p.at[0], p.at[1])).toBeLessThan(p.y - 0.25); for (let a = 0; a < 6.28; a += 0.4) { const [x, z] = [p.at[0] + 1.35 * p.r[0] * Math.cos(a), p.at[1] + 1.35 * p.r[1] * Math.sin(a)]; expect(groundHeight(x, z), `${x.toFixed(1)} ${z.toFixed(1)}`).toBeGreaterThan(p.y - 0.02); } }
  });

  it('lies golden under the ginkgo in autumn: thick at its foot, a heap where it was swept, nothing off the court', () => {
    const all = ginkgoFall(); const [hx, hz] = HILL.temple.heap; expect(all.length).toBeGreaterThan(6000); expect(all.length).toBeLessThan(16000);
    for (const l of all) { expect(onTemple(l.x, l.z)).toBe(true); expect(l.y).toBeGreaterThan(TEMPLE.y); expect(l.y).toBeLessThan(TEMPLE.y + 0.7); }
    const within = (r: number): number => all.filter((l) => Math.hypot(l.x - hx, l.z - hz) < r).length; expect(within(0.75) / 0.75 ** 2).toBeGreaterThan(8 * (within(2) - within(0.8)) / (2 ** 2 - 0.8 ** 2));
  });

  it('is as large as the walk that was promised', () => { expect(GROUNDS.play.radius).toBeGreaterThan(0); expect(HILL.flights.reduce((n, [, , a, b]) => n + Math.round((b - a) / HILL.stair.rise), 0)).toBe(59); });
});
