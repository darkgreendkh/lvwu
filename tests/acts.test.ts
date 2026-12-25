// @ts-expect-error Node's types are not installed; only the tests read files.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Interactable } from '../src/interact/Interactable';
import { Acts, type Things } from '../src/person/Acts';
import { Body, type Doing } from '../src/person/Body';
import { Clips } from '../src/person/Clips';
import { Build, joint } from '../src/person/rig';
import { WATER_Y, groundHeight, pebbly, shoreDistance } from '../src/layout/grounds';
import { Kettle } from '../src/world/Kettle';
import { Pebbles } from '../src/world/Pebbles';
import { makeWorld } from './helpers';

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z); let clips: Clips;
beforeAll(async () => { const b = readFileSync('public/assets/person/motions.bin'); clips = await Clips.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });
const COUNTER = V(3.82, 1.203, -2.885);
/** A cat that sits there. */
class StillCat { readonly object = new THREE.Object3D(); readonly group = new THREE.Group(); strokes = 0; petted = 0; constructor(at: THREE.Vector3) { this.group.position.copy(at); } prompt(): string { return '摸摸猫'; } interact(): void { this.petted++; } stroke(): void { this.strokes++; } back(u: number, at: THREE.Vector3, up: THREE.Vector3): void { at.copy(this.group.position); at.y += 0.2; at.z += u * 0.2 - 0.1; up.set(0, 1, 0); } }

async function setup(o: { cat?: THREE.Vector3; at?: THREE.Vector3; body?: boolean } = {}) {
  const w = await makeWorld(); const at = o.at ?? V(2.9, 0.3, -2.9); w.start(at.x, at.y, at.z); const { player } = w; const body = new Body(new Build('woman'), clips, { height: () => player.position.y });
  const eyes = (player as unknown as { camera: THREE.PerspectiveCamera }).camera; const kettle = new Kettle(new THREE.Object3D(), new THREE.Object3D(), V(3.8, 1.2, -3.3), 0, COUNTER.clone()); const cat = new StillCat(o.cat ?? V(0, 0.3, 1));
  const home = { kettle, cat, boat: { aboard: false, grip: () => {} }, reading: null } as unknown as Things; const acts = new Acts(w.physics, player, eyes); acts.home = home; const said: string[] = []; acts.say = (t) => { said.push(t); }; acts.hands.body = o.body === false ? null : body; body.onArms = () => acts.hands.aim();
  const d: Doing = { at: V(), velocity: V(), look: 0, pitch: 0, grounded: true, rise: 0, crouch: 0, own: 1, eyes: 1.5 };
  const go = (s: number, forward = 0, dt = 1 / 60): void => { for (let t = 0; t < s - 1e-9; t += dt) { const was = player.position.clone(); w.tick(forward, false, dt); acts.update(dt); d.velocity.copy(player.position).sub(was).divideScalar(dt).setY(0); d.at.copy(player.position); d.look = player.yaw; d.pitch = player.pitch; d.rest = player.rest; body.update(dt, d); acts.carried(); kettle.update(dt, 1); } };
  /** Boils water and pours; takes the cup. */
  const brew = (): void => { kettle.interact(); go(21, 0, 0.1); kettle.interact(); }; const take = (): void => { acts.use(kettle.mug, COUNTER.clone(), () => kettle.mug.interact()); go(0.8); };
  return { ...w, body, acts, kettle, cat, said, go, brew, take, home, eyes };
}
const thing = (hands: 0 | 1 | 2 | undefined): Interactable => ({ object: new THREE.Object3D(), hands, prompt: () => '用', interact: () => {} });

describe('tea', () => {
  it('is drunk up in six sips', async () => {
    const s = await setup(); expect(s.kettle.mug.prompt()).toBeNull(); s.brew(); expect(s.kettle.mug.prompt()).toBe('端起热茶'); s.take(); expect(s.kettle.mug.held).toBe(true); expect(s.body.hands[1].share).toBe(1);
    for (let i = 0; i < 6; i++) { expect(s.kettle.mug.sips).toBe(6 - i); expect(s.acts.press('Mouse0')).toBe(true); s.go(2.4); } expect(s.kettle.mug.sips).toBe(0); s.acts.press('Mouse0'); s.go(2.4); expect(s.kettle.mug.sips).toBe(0); expect(s.said.length).toBe(1);
  });

  it('keeps the cup in the hand and level, and at the mouth when one sips', async () => {
    const s = await setup(); s.brew(); s.take(); const { cup } = s.kettle.mug; const hand = (): number => cup.position.distanceTo(s.body.figure.at[joint('handR')]); expect(hand()).toBeLessThan(0.14); s.go(0.6, 1); expect(hand()).toBeLessThan(0.14); expect(V(0, 1, 0).applyQuaternion(cup.quaternion).y).toBeGreaterThan(0.99);
    s.acts.press('Mouse0'); let near = 9; let tilt = 1; for (let i = 0; i < 100; i++) { s.go(1 / 60); near = Math.min(near, cup.position.distanceTo(s.body.eyes)); tilt = Math.min(tilt, V(0, 1, 0).applyQuaternion(cup.quaternion).y); } expect(near).toBeLessThan(0.19); expect(tilt).toBeLessThan(0.9);
  });

  it('travels to the hand without a jump', async () => {
    const s = await setup(); s.brew(); const { cup } = s.kettle.mug; const last = cup.position.clone(); let fast = 0; s.acts.use(s.kettle.mug, COUNTER.clone(), () => s.kettle.mug.interact()); for (let i = 0; i < 70; i++) { s.go(1 / 60); fast = Math.max(fast, last.distanceTo(cup.position) * 60); last.copy(cup.position); } expect(fast).toBeLessThan(6); expect(cup.position.distanceTo(COUNTER)).toBeGreaterThan(0.2);
  });

  it('has to be put down before a book is read or the boat rowed, and before nothing else', async () => {
    const s = await setup(); s.brew(); s.take(); let done = 0; const act = (h: 0 | 1 | 2 | undefined): void => { s.acts.use(thing(h), V(3.4, 1.4, -2.9), () => { done++; }); s.go(0.5); };
    act(2); expect(done).toBe(0); expect(s.said).toEqual(['先把茶放下']); act(1); expect(done).toBe(1); act(undefined); expect(done).toBe(2); act(0); expect(done).toBe(3); expect(s.kettle.mug.held).toBe(true);
  });

  it('goes back to the counter when the scene changes, and down where there is a table', async () => {
    const s = await setup(); s.brew(); s.take(); s.go(0.5); s.acts.reset(); expect(s.kettle.mug.held).toBe(false); expect(s.kettle.mug.cup.position.distanceTo(COUNTER)).toBeLessThan(1e-6);
    s.go(0.5); s.take(); s.eyes.updateMatrixWorld(); const { place } = s.acts; expect(place.prompt()).toBeNull(); s.player.setAngles(-Math.PI / 2, -0.55); s.go(0.1); expect(place.prompt()).toBe('放下茶'); const at = place.object.position.clone(); expect(at.y).toBeGreaterThan(0.3 + 0.7); s.acts.use(place, at, () => place.interact()); s.go(1.2); expect(s.kettle.mug.held).toBe(false); expect(s.kettle.mug.cup.position.distanceTo(at)).toBeLessThan(0.05); expect(s.kettle.mug.prompt()).toBe('端起热茶'); expect(s.body.hands[1].share).toBe(0);
  });

  it('comes back filled when more is poured', async () => {
    const s = await setup(); s.brew(); s.take(); s.acts.press('Mouse0'); s.go(3); s.brew(); s.go(0.1); expect(s.kettle.mug.sips).toBe(6); expect(s.kettle.mug.held).toBe(false); expect(s.kettle.mug.cup.position.distanceTo(COUNTER)).toBeLessThan(1e-6);
  });
});

describe('stroking the cat', () => {
  it('goes up to it, squats and strokes until one walks on', async () => {
    const s = await setup({ at: V(0, 0.3, 2.6), cat: V(0, 0.302, 1) }); s.acts.use(s.cat as unknown as Interactable, V(0, 0.5, 1), () => { throw new Error('not at once'); }); s.go(4); expect(s.player.settled).toBe(true); expect(Math.hypot(s.player.position.x, s.player.position.z - 1)).toBeLessThan(0.75); expect(s.eyes.position.y - 0.3).toBeLessThan(1.15);
    expect(s.cat.petted).toBe(1); expect(s.cat.strokes).toBeGreaterThan(0); let near = 9; for (let i = 0; i < 120; i++) { s.go(1 / 60); near = Math.min(near, s.body.figure.at[joint('middle1R')].distanceTo(V(0, 0.5, 1))); } expect(near).toBeLessThan(0.12);
    s.go(3, 1); expect(s.player.afoot).toBe(true); const n = s.cat.strokes; s.go(3); expect(s.cat.strokes).toBe(n); expect(s.body.hands[1].share).toBe(0);
  });
  it('is reached for from here where something is in the way', async () => {
    const s = await setup({ at: V(2.9, 0.3, -2.9), cat: V(4.9, 0.3, -2.9) }); let done = 0; s.acts.use(s.cat as unknown as Interactable, V(4.9, 0.5, -2.9), () => { done++; }); s.go(1); expect(done).toBe(1); expect(s.player.afoot).toBe(true);
  });
  it('is petted at once by whoever has no body yet', async () => { const s = await setup({ body: false }); let done = 0; s.acts.use(s.cat as unknown as Interactable, V(0, 0.5, 1), () => { done++; }); expect(done).toBe(1); });
});

describe('a stone from the beach', () => {
  /** On the pebbles, a step from the water, looking down before the feet. */
  async function ashore() {
    let at = V(); for (let x = -2; x < 12; x += 0.5) for (let z = 10; z < 18; z += 0.25) if (pebbly(x, z) > 0.8 && shoreDistance(x, z) > 0.1 && shoreDistance(x, z) < 0.35 && x > 5) at = V(x, groundHeight(x, z), z);
    const s = await setup({ at }); const pebbles = new Pebbles({ ground: groundHeight, ice: () => false }, () => 0.5); s.acts.pebbles = pebbles; s.player.setAngles(Math.PI, -1.1); s.go(0.6); return { ...s, pebbles };
  }
  it('is picked up by going down to it, and one stands up again', async () => {
    const s = await ashore(); expect(s.pebbles.prompt()).toBe('捡块石子'); s.acts.use(s.pebbles, s.pebbles.object.position.clone(), () => s.pebbles.interact()); s.go(1.2); expect(s.player.currentSeatId).toBe('stone'); s.go(3.5); expect(s.pebbles.held).toBe(true); expect(s.player.afoot).toBe(true);
    expect(s.pebbles.stone.position.distanceTo(s.player.position)).toBeLessThan(1.6);
  });
  it('is thrown out over the lake, once, and not toward the land', async () => {
    const s = await ashore(); s.acts.use(s.pebbles, s.pebbles.object.position.clone(), () => s.pebbles.interact()); s.go(5); const seen: string[] = []; s.pebbles.onTouch = (t) => { seen.push(t.kind); expect(shoreDistance(t.x, t.z)).toBeLessThan(0); };
    s.player.setAngles(0, 0); s.go(0.1); expect(s.acts.press('Mouse0')).toBe(false); expect(s.pebbles.held).toBe(true);
    s.player.setAngles(Math.PI, -0.05); s.go(0.1); expect(s.acts.press('Mouse0')).toBe(true); expect(s.acts.press('Mouse0')).toBe(true); s.go(1.2); expect(s.pebbles.held).toBe(false); s.go(6); expect(seen.filter((k) => k === 'skip').length).toBeGreaterThanOrEqual(3); expect(seen.filter((k) => k === 'sink')).toHaveLength(1);
    expect(s.acts.busy).toBe(false); expect(s.acts.press('Mouse0')).toBe(false);
  });
  it('stays in the hand however fast the hand goes', async () => {
    const s = await ashore(); s.acts.use(s.pebbles, s.pebbles.object.position.clone(), () => s.pebbles.interact()); s.go(5); s.player.setAngles(Math.PI, -0.05); s.go(0.1); s.acts.press('Mouse0'); let far = 0; let n = 0;
    for (let i = 0; i < 60 && s.pebbles.held; i++) { s.go(1 / 60); if (s.pebbles.held) { n++; far = Math.max(far, s.pebbles.stone.position.distanceTo(s.body.figure.at[joint('handR')])); } } expect(n).toBeGreaterThan(10); expect(far).toBeLessThan(0.115);
  });
  it('is let go of for the cup, for the scene to change, and lies on the ground then', async () => {
    const s = await ashore(); s.acts.use(s.pebbles, s.pebbles.object.position.clone(), () => s.pebbles.interact()); s.go(5); const two = { hands: 2, object: new THREE.Object3D(), prompt: () => '', interact: () => {} } as unknown as Interactable; let used = 0;
    s.acts.use(two, V(), () => { used++; }); expect(used).toBe(1); expect(s.pebbles.held).toBe(false); s.go(1); for (const p of s.pebbles.thrown()) expect(p.y).toBeGreaterThanOrEqual(groundHeight(p.x, p.z) - 1e-6);
    s.acts.use(s.pebbles, s.pebbles.object.position.clone(), () => s.pebbles.interact()); s.go(1.2); s.acts.reset(); s.go(4); expect(s.pebbles.held).toBe(false);
  });
  it('cannot be found on grass or without hands', async () => {
    const s = await setup({ at: V(2.9, 0.3, -2.9) }); s.acts.pebbles = new Pebbles({ ground: groundHeight, ice: () => false }); s.player.setAngles(0, -0.9); s.go(0.3); expect(s.acts.pebbles.prompt()).toBeNull(); expect(WATER_Y).toBeLessThan(0);
    const n = await ashore(); n.acts.hands.body = null; n.go(0.2); expect(n.pebbles.prompt()).toBeNull();
  });
});

