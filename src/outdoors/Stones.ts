import * as THREE from 'three';
import { WATER_Y } from '../layout/grounds';

export interface Bed { /** Ground or lake bed. */ ground(x: number, z: number): number; /** Whether the lake is frozen over there. */ ice(x: number, z: number): boolean }
export interface Touch { kind: 'skip' | 'sink' | 'ice' | 'land'; x: number; z: number; /** 0..1 */ force: number }

/** Metres per second it leaves the hand with, at worst and at best. */
const PACE = [12.5, 14.5] as const; const FALL = 9.81; const HALF = 0.009;
/** It leaps off water struck no more steeply than this (tangent), and at least so fast. */
const STEEP = 0.62; const SLOW = 5.2; const MOST = 9;
/** What is left of the speed after a leap from water, struck flat; and what is taken of it the more steeply it strikes. */
const KEPT = 0.92; const LOST = 0.42;
const STEP = 1 / 240;

/** A flat stone on its way over the lake: it leaps from the water as long as it is fast and flat enough, slides over ice, and comes to lie on the bed. */
export class Stone {
  readonly at = new THREE.Vector3(); readonly velocity = new THREE.Vector3();
  state: 'flies' | 'slides' | 'sinks' | 'lies' = 'lies';
  skips = 0;
  /** How far it has spun, and how it lies on edge, radians. */
  spin = 0; tilt = 0;
  private luck = 0.5; private rest = 0;

  /** `luck` 0..1 says how well it leaves the hand. */
  throw(from: THREE.Vector3, way: THREE.Vector3, luck: number): void {
    this.at.copy(from); this.luck = luck; this.velocity.copy(way).normalize().multiplyScalar(PACE[0] + (PACE[1] - PACE[0]) * luck); this.state = 'flies'; this.skips = 0; this.rest = 0; this.tilt = 0.12;
  }

  step(dt: number, bed: Bed, touch: (t: Touch) => void): void {
    for (this.rest += Math.min(dt, 0.25); this.rest >= STEP && this.state !== 'lies'; this.rest -= STEP) this.move(bed, touch);
  }

  private move(bed: Bed, touch: (t: Touch) => void): void {
    const { at, velocity: v } = this; const wet = at.y < WATER_Y; const tell = (kind: Touch['kind'], force: number): void => touch({ kind, x: at.x, z: at.z, force: Math.min(1, force) });
    if (this.state === 'slides') {
      const pace = Math.hypot(v.x, v.z); const less = Math.max(0, pace - 2.6 * STEP); if (pace > 0) { v.x *= less / pace; v.z *= less / pace; } at.x += v.x * STEP; at.z += v.z * STEP; this.spin += less * 1.6 * STEP; const ground = bed.ground(at.x, at.z);
      if (ground > WATER_Y) { at.y = ground + HALF; this.state = 'lies'; return; }
      if (!bed.ice(at.x, at.z)) { this.state = 'sinks'; tell('sink', 0.5); return; } if (less < 0.03) this.state = 'lies'; return;
    }
    if (this.state === 'sinks') {
      // Flat stones do not fall straight through water: they rock from side to side.
      const drag = Math.exp(-3.2 * STEP); v.x *= drag; v.z *= drag; v.y += (-0.75 - v.y) * (1 - Math.exp(-6 * STEP)); this.spin += 0.9 * STEP; this.tilt = 0.4 * Math.sin(this.spin * 9);
    } else { v.y -= FALL * STEP; this.spin += 22 * STEP; }
    at.addScaledVector(v, STEP); const ground = bed.ground(at.x, at.z) + HALF;
    if (at.y <= ground) { at.y = ground; if (this.state === 'flies') tell('land', Math.abs(v.y) / 6); v.set(0, 0, 0); this.tilt = 0.06; this.state = 'lies'; return; }
    if (wet || at.y > WATER_Y || this.state !== 'flies') return;
    const pace = Math.hypot(v.x, v.z); const steep = -v.y / Math.max(pace, 1e-3);
    if (bed.ice(at.x, at.z)) { at.y = WATER_Y + HALF; tell('ice', -v.y / 6); if (v.y < -1.1) { v.y *= -0.32; v.x *= 0.9; v.z *= 0.9; } else { v.y = 0; this.tilt = 0; this.state = 'slides'; } return; }
    if (steep > STEEP || pace < SLOW || this.skips >= MOST) { this.state = 'sinks'; tell('sink', Math.hypot(pace, v.y) / 12); return; }
    const kept = KEPT + 0.04 * (this.luck - 0.5) - LOST * steep; at.y = WATER_Y + 1e-4; v.x *= kept; v.z *= kept; v.y *= -(0.50 + 0.06 * this.luck); this.skips++; tell('skip', 0.25 + pace / 24);
  }
}
