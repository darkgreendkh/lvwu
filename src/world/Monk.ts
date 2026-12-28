import * as THREE from 'three';
import type { Sound } from '../audio/Sound';
import { TEMPLE } from '../layout/hill';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Surfaces } from '../render/surfaces';
import type { SceneSpec } from '../scenes';
import type { Bell, Incense } from './HillLife';
import { MonkBody } from './MonkBody';
import { MonkMind, WATER_AT } from './MonkMind';
import type { MonkData } from './monkData';

const V = new THREE.Vector3(); const W = new THREE.Vector3(); const Q = new THREE.Quaternion(); const Y = new THREE.Vector3(0, 1, 0); const X = new THREE.Vector3(1, 0, 0); const DOWN = new THREE.Vector3(0, -1, 0);
const Y0 = TEMPLE.y + 0.02;
/** The broom leans on the west wall; the ladle in the pail beside the greens. */
const BROOM = { at: new THREE.Vector3(TEMPLE.west + 0.36, Y0 + 1.40, -81.2), turn: new THREE.Quaternion().setFromUnitVectors(DOWN, new THREE.Vector3(0.22, -1.40, 0).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2)) };
const PAIL = new THREE.Vector3(WATER_AT[0] + 0.36, Y0, WATER_AT[1] - 0.44); const LADLE = { at: new THREE.Vector3(PAIL.x + 0.20, Y0 + 0.86, PAIL.z + 0.05), foot: new THREE.Vector3(PAIL.x - 0.03, Y0 + 0.10, PAIL.z - 0.01) };
const ease = (t: number): number => { const c = THREE.MathUtils.clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const DROPS = 36;

/** The old monk of the temple. */
export class Monk {
  readonly group = new THREE.Group(); readonly body: MonkBody; readonly mind: MonkMind;
  sound: Pick<Sound, 'play'> | null = null;
  private readonly block: ReturnType<PhysicsWorld['addKinematicBody']>;
  private readonly drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0055, 5, 4).scale(0.7, 1.7, 0.7), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55 }), DROPS);
  private readonly flying = Array.from({ length: DROPS }, () => ({ at: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3() })); private next = 0; private due = 0;

  private turn = false;
  constructor(data: MonkData, surfaces: Surfaces, bell: Bell, incense: Incense, physics: PhysicsWorld) {
    this.body = new MonkBody(data, surfaces); this.mind = new MonkMind(data.meta.clips); this.group.name = 'monk-and-things'; const { things } = this.body; this.group.add(this.body.group, ...Object.values(things), this.drops); this.drops.frustumCulled = false;
    this.mind.onPull = () => bell.swing(); this.mind.onPlaced = () => incense.offer(); this.mind.onStroke = () => this.sound?.play('sweep', { at: V.set(this.mind.at[0], this.mind.height, this.mind.at[1]).clone(), gain: 1, outdoors: true });
    things.pail.position.copy(PAIL); this.block = physics.addKinematicBody({ x: 0, y: -1000, z: 0 }); physics.addBoxTo(this.block, { x: 0, y: 0.85, z: 0 }, { x: 0.21, y: 0.85, z: 0.21 }); this.group.visible = false;
  }

  enter(spec: SceneSpec): void { this.mind.enter({ rain: spec.fall !== null, night: spec.night ?? false, winter: spec.plants === 'winter' }); this.show(0); }

  /** Returns whether he has moved, and his shadow with him. `light`: how bright water looks. */
  update(dt: number, feet: THREE.Vector3, light: number): boolean {
    const near = feet.z < -56 && Math.abs(feet.x - TEMPLE.x) < 28; this.group.visible = near; if (!near) { this.block.setNextKinematicTranslation({ x: 0, y: -1000, z: 0 }); return false; }
    this.mind.update(Math.min(dt, 0.1), [feet.x, feet.y, feet.z]); this.show(dt); (this.drops.material as THREE.MeshBasicMaterial).color.setScalar(0.75 * light);
    // The map of shadows is the dearest thing to draw here: at every second picture is often enough for his.
    this.turn = !this.turn; return this.turn;
  }

  private show(dt: number): void {
    const { mind, body } = this; const { things, held, group } = body; body.begin(); for (const m of mind.moods) body.add(m.clip, m.at, m.share); body.look.yaw = mind.look.yaw; body.look.pitch = mind.look.pitch; body.shut = mind.blink; body.show();
    const y = mind.height; group.position.set(mind.at[0], y, mind.at[1]); group.rotation.y = mind.yaw; group.updateMatrixWorld(); this.block.setNextKinematicTranslation({ x: mind.at[0], y, z: mind.at[1] });
    // Under the eaves he sees less of the sky.
    body.air.open.value += ((y > TEMPLE.y + 0.4 ? 0.42 : mind.at[1] < -86 ? 0.66 : 0.82) - body.air.open.value) * (dt ? 1 - Math.exp(-dt) : 1);
    const inHand = (o: THREE.Object3D, h: typeof held.broom): void => { o.position.copy(h.at).applyMatrix4(group.matrixWorld); o.quaternion.copy(group.quaternion).multiply(h.turn); };
    // Broom and ladle: from where they are kept into his hand, and back.
    const swept = held.broom.share > 0.01 ? mind.broom : 0; if (swept > 0) inHand(things.broom, held.broom); if (swept <= 0) { things.broom.position.copy(BROOM.at); things.broom.quaternion.copy(BROOM.turn); } else if (swept < 1) { things.broom.position.lerp(BROOM.at, 1 - swept); things.broom.quaternion.slerp(BROOM.turn, 1 - swept); }
    const dips = ease(held.ladle.share); const a = V.copy(LADLE.at); const b = W.copy(LADLE.foot); if (dips > 0) { a.lerp(held.ladle.at.clone().applyMatrix4(group.matrixWorld), dips); b.lerp(held.ladle.foot.clone().applyMatrix4(group.matrixWorld), dips); }
    things.ladle.position.copy(a); things.ladle.quaternion.setFromUnitVectors(DOWN, b.clone().sub(a).normalize()); things.bowl.position.copy(b); things.bowl.quaternion.setFromAxisAngle(X, -1.25 * body.tip * dips);
    things.incense.visible = held.incense.share > 0.35; if (things.incense.visible) { inHand(things.incense, held.incense); things.incense.quaternion.multiply(Q.setFromAxisAngle(X, Math.PI)); }
    things.stool.position.set(mind.stool[0], mind.season.rain ? y : Y0, mind.stool[1]); this.pour(dt, body.tip * dips, b);
  }

  /** Water out of the ladle's bowl onto the greens. */
  private pour(dt: number, tip: number, from: THREE.Vector3): void {
    if (tip > 0.45) { this.due += dt * 70; while (this.due > 1) { this.due--; const d = this.flying[this.next]; this.next = (this.next + 1) % DROPS; const r = (): number => Math.random() - 0.5; d.at.set(from.x + 0.05 * r(), from.y - 0.01, from.z - 0.05 + 0.03 * r()); d.v.set(0.25 * r(), -0.2, -0.45 + 0.3 * r()); } }
    const m = new THREE.Matrix4(); this.drops.visible = false; this.flying.forEach((d, i) => { if (d.at.y > Y0 + 0.22) { d.v.y -= 9.8 * dt; d.at.addScaledVector(d.v, dt); this.drops.visible = true; } else d.at.y = -99; this.drops.setMatrixAt(i, m.makeTranslation(d.at)); }); this.drops.instanceMatrix.needsUpdate = true;
  }
}
