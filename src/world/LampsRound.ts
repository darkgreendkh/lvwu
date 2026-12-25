import * as THREE from 'three';
import { LIGHTS, expandHouse } from '../layout/house';
import { NEAR, ROUND } from '../render/warmth';
import { LAMP_TUNING } from './Circuit';
import { roomAt, type RoomId } from './rooms';

/** Watts, how far the light sits above its fixture and out of the wall, and whether it only shines down: as in blender/fixtures.py, SHINE and STANDING. */
const SHINE: Record<string, { watts: number; up: number; out: number; down?: boolean }> = {
  drum: { watts: 60, up: 0, out: 0 }, dome: { watts: 24, up: 0.045, out: 0 }, opal: { watts: 34, up: -0.165, out: 0 }, disc: { watts: 26, up: -0.062, out: 0, down: true },
  sconce: { watts: 9, up: 0.02, out: 0.09 }, bulb: { watts: 9, up: 0, out: 0 }, arm: { watts: 8, up: -0.09, out: 0.2, down: true },
};
const STANDING: Record<string, { watts: number; up: number }> = { 'floor-lamp': { watts: 40, up: 1.46 }, 'dining-pendant': { watts: 45, up: 0.095 }, 'bed-lamp': { watts: 18, up: 0.325 }, 'desk-lamp': { watts: 18, up: 0.375 } };
/** Seconds a lamp takes to show when one steps out from behind a wall. */
const COMES = 0.25;

const house = expandHouse();
interface Shining { id: string; at: THREE.Vector3; room: RoomId; watts: number; down: boolean }
/** Every lamp of the house, where its light is. */
export const SHINING: readonly Shining[] = [
  ...LIGHTS.flatMap((g) => g.fixtures.map((f): Shining => { const { watts, up, out, down = false } = SHINE[f.type]; const [fx, fz] = f.face ?? [0, 0]; const at = new THREE.Vector3(f.at[0] + fx * out, house.levels[f.level] + f.y + up, f.at[1] + fz * out); return { id: g.id, at, room: roomAt(at.x + fx * 0.2, at.y, at.z + fz * 0.2), watts, down }; })),
  ...house.furniture.filter((f) => f.id in STANDING).map((f): Shining => { const { watts, up } = STANDING[f.id]; const at = new THREE.Vector3(f.base[0], f.base[1] + up, f.base[2]); return { id: f.id, at, room: roomAt(at.x, at.y, at.z), watts, down: false }; }),
];
const STAIRWELL = new Set<RoomId>(['hall', 'landing']);

/** The lamps burning round whoever walks about: they have no baked light, and the pictures of the rooms hardly hold the bulbs. */
export class LampsRound {
  /** xyz: where; w: irradiance at one metre. */
  readonly at = { value: Array.from({ length: ROUND }, () => new THREE.Vector4()) };
  private readonly shown = SHINING.map(() => 0); private readonly order = SHINING.map((_, i) => i); private readonly gives = SHINING.map(() => 0); private readonly now = SHINING.map(() => 0);

  /** `p`: their chest. `level`: how far a circuit is on. `clear`: whether nothing solid is between. */
  update(dt: number, p: THREE.Vector3, level: (id: string) => number, clear: (from: THREE.Vector3, to: THREE.Vector3) => boolean): void {
    const { shown, order, gives, now } = this; const here = roomAt(p.x, p.y, p.z); const ease = 1 - Math.exp(-dt / COMES);
    SHINING.forEach((l, i) => {
      const on = level(l.id); const near = l.room === here || l.id === 'stairs' && STAIRWELL.has(l.room) && STAIRWELL.has(here); const sees = on > 0 && near && clear(p, l.at);
      shown[i] += ((sees ? 1 : 0) - shown[i]) * ease; if (shown[i] < 1e-3) shown[i] = 0;
      const far = p.distanceToSquared(l.at); const way = l.down ? 4 * Math.max(0, l.at.y - p.y) / Math.sqrt(far + 1e-6) : 1; now[i] = l.watts / (4 * Math.PI) * LAMP_TUNING[l.id].power * on * shown[i] * way; gives[i] = now[i] / (NEAR + far);
    });
    order.sort((a, b) => gives[b] - gives[a]); this.at.value.forEach((v, k) => { const i = order[k]; v.set(SHINING[i].at.x, SHINING[i].at.y, SHINING[i].at.z, now[i]); });
  }
}
