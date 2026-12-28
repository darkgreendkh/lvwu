import * as THREE from 'three';
import { GLASSHOUSE, glassAt } from '../layout/glasshouse';
import { WATER_Y, shoreDistance } from '../layout/grounds';
import { GATE, PORCH, gatePoint, gateRoofAt, inGate, porchRoofAt } from '../layout/porch';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

const { clamp, smoothstep } = THREE.MathUtils;
/** Where the eye stands behind the walker's head: to the right, up, and back along the look, metres. */
const RIGHT = 0.42; const ABOVE = 0.16; const BACK = 2.35;
/** Where else it goes when that side is taken. */
const SIDES = [RIGHT, 0.21, 0, -0.21, -RIGHT];
/** The room it needs round itself, and how high it keeps above water. */
const BERTH = 0.13; const DRY = 0.2;
/** Seconds it takes from the walker's own eyes to there, and until it is back after something was in the way. */
const GOES = 0.45; const RETURNS = 0.35;

/** How much of the way from `from` along `way` is free before it comes too near a pane, from whichever side; `most` as far as it goes. */
type Pane = (from: THREE.Vector3, way: THREE.Vector3, most: number) => number;
const pane = (normal: THREE.Vector3, on: THREE.Vector3, holds: (p: THREE.Vector3) => boolean): Pane => {
  const at = new THREE.Vector3(); const off = normal.normalize().dot(on);
  return (from, way, most) => {
    const start = normal.dot(from) - off; const side = start < 0 ? -1 : 1; const toward = -side * normal.dot(way); if (toward <= 0) return most;
    const t = Math.max(0, (side * start - BERTH) / toward); const touches = (k: number): boolean => holds(at.copy(from).addScaledVector(way, k));
    return t < most && (touches(t) || touches(side * start / toward)) ? t : most;
  };
};
/** The arbour's roof, from the underside of its beams: what grows on it hangs lower, and may brush past. */
const ROOF: Pane = (() => {
  const { x0, x1, z0, z1 } = GLASSHOUSE.roof; const slope = (glassAt(x1) - glassAt(x0)) / (x1 - x0);
  return pane(new THREE.Vector3(-slope, 1, 0), new THREE.Vector3(x0, glassAt(x0) - 0.2, z0), (p) => p.x > x0 - BERTH && p.x < x1 + BERTH && p.z > z0 - BERTH && p.z < z1 + BERTH);
})();

/** The porch's roof, from the underside of its rafters, and the two sides of the one over the gate. */
const PORCH_ROOF: Pane = (() => {
  const { x0, x1, z0, z1 } = PORCH.roof; const slope = (porchRoofAt(z1) - porchRoofAt(z0)) / (z1 - z0);
  return pane(new THREE.Vector3(0, 1, -slope), new THREE.Vector3(x0, porchRoofAt(z1) - 0.18, z1), (p) => p.x > x0 - BERTH && p.x < x1 + BERTH && p.z > z0 - BERTH && p.z < z1 + BERTH);
})();
const GATE_ROOF: Pane[] = [-1, 1].map((side) => {
  const { long, wide } = GATE.roof; const slope = gateRoofAt(0) - gateRoofAt(1); const [ax, az] = gatePoint(0, side); const [mx, mz] = [ax - GATE.x, az - GATE.z];
  return pane(new THREE.Vector3(mx * slope, 1, mz * slope), new THREE.Vector3(GATE.x, gateRoofAt(0) - 0.12, GATE.z), (p) => { const [x, z] = inGate(p.x, p.z); return Math.abs(x) < long / 2 + BERTH && z * side > -BERTH && z * side < wide / 2 + BERTH; });
});
const ROOFS: Pane[] = [ROOF, PORCH_ROOF, ...GATE_ROOF];

/** The eye that sees the walker from behind, over the right shoulder. It stays on this side of walls and comes closer where there is no room. */
export class Follow {
  on = false;
  /** 0 in the walker's own eyes .. 1 behind. */
  share = 0;
  readonly at = new THREE.Vector3();
  /** The walker's eyes, which it looks past. */
  readonly from = new THREE.Vector3();
  private side = RIGHT; private far = 0;

  constructor(private readonly physics: PhysicsWorld) {}

  /** 0..1: how much of the walker there is to be seen from there; too close by one would look into the head. */
  get clear(): number { return smoothstep(this.at.distanceTo(this.from), 0.28, 0.62); }
  /** How much one still sees through the walker's own eyes, 1..0. */
  get own(): number { return 1 - smoothstep(this.share, 0, 1); }

  /** From where it stands to `side`, how much of the way is free: 0..1. */
  private free(side: number, yaw: number, pitch: number): number {
    const { from } = this; const flat = Math.cos(pitch) * BACK; way.set(Math.cos(yaw) * side + Math.sin(yaw) * flat, ABOVE - Math.sin(pitch) * BACK, -Math.sin(yaw) * side + Math.cos(yaw) * flat); const long = way.length();
    let most = this.physics.castBall(from, way, BERTH, long) / long; const low = WATER_Y + DRY; const y = from.y + way.y * most;
    if (y < low && shoreDistance(from.x + way.x * most, from.z + way.z * most) < 0.4) most = clamp((from.y - low) / -way.y, 0, most);
    // Roofs out here are nothing solid.
    for (const roof of ROOFS) most = roof(from, way, most);
    return most;
  }

  update(dt: number, eyes: THREE.Vector3, yaw: number, pitch: number): void {
    this.from.copy(eyes); const was = this.share; this.share = clamp(this.share + (this.on ? dt : -dt) / GOES, 0, 1);
    if (this.share === 0) { this.at.copy(eyes); this.far = 0; this.side = RIGHT; return; }
    let best = RIGHT; let most = -9; for (const s of SIDES) { const score = this.free(s, yaw, pitch) * BACK - 0.25 * Math.abs(s - RIGHT) - 0.12 * Math.abs(s - this.side); if (score > most) { most = score; best = s; } }
    this.side = was === 0 ? best : this.side + (best - this.side) * (1 - Math.exp(-dt / 0.18)); const room = this.free(this.side, yaw, pitch);
    // Nearer at once, farther little by little.
    this.far = was === 0 || room < this.far ? room : this.far + (room - this.far) * (1 - Math.exp(-dt / RETURNS)); this.at.copy(this.from).addScaledVector(way, this.far * (1 - this.own));
  }
}
const way = new THREE.Vector3();
