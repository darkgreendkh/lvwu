import * as THREE from 'three';
import { GLASSHOUSE, glassAt, inGlasshouse } from '../layout/glasshouse';
import { WATER_Y, shoreDistance } from '../layout/grounds';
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
    // The glass roof and the gable under it are nothing solid. The way leaves them once at most, so halving finds where.
    if (inGlasshouse(from)) {
      const under = (t: number): boolean => { const y = from.y + way.y * t; return y < GLASSHOUSE.eave - BERTH || y < glassAt(from.z + way.z * t) - BERTH && from.x + way.x * t > GLASSHOUSE.x0 + BERTH; };
      if (!under(most)) { let a = 0; for (let b = most, i = 0; i < 12; i++) { const c = (a + b) / 2; if (under(c)) a = c; else b = c; } most = a; }
    }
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
