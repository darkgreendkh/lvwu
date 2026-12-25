import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { expandHouse } from '../layout/house';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { bending, squatting } from '../player/Posture';
import type { Boat } from '../world/Boat';
import type { Book } from '../world/Book';
import type { Cat } from '../world/Cat';
import type { Kettle } from '../world/Kettle';
import { hitbox } from '../world/hitbox';
import type { Body, Grasp } from './Body';
import { Hands, type Hold } from './Hands';
import { CHEST, HAND, HANDS, framed } from './rig';

type V3 = THREE.Vector3;
const { clamp, smootherstep, smoothstep, lerp } = THREE.MathUtils; const RAD = Math.PI / 180;

/** What there is in the house for hands to do. */
export interface Things { readonly kettle: Kettle; readonly boat: Boat; readonly cat: Cat; readonly reading: Book | null }

/** How the fingers are bent, from index to little one, spread, thumb. */
const bent = (...a: number[]): number[] => a.map((d) => d * RAD);
const FLAT = bent(10, 10, 12, 14, 4, 8); const ROUND = bent(30, 33, 36, 40, 1, 18); const FIST = bent(62, 66, 70, 74, 0, 34); const UNDER = bent(5, 5, 6, 7, 5, 10);
const grip = (g: Grasp, a: readonly number[]): void => { for (let i = 0; i < HAND; i++) g.fingers[i] = a[i]; };

/** One sip, seconds; one stroke, and how much of it the hand is on the fur. */
const SIP = 1.9; const STROKE = 1.9; const ON = 0.66;
/** Nearer than this one squats beside the cat; farther than that nobody walks up to it. */
const BESIDE = 0.56; const TOO_FAR = 1.15;
/** What a cup can be put down on, as long as it is no higher than this. */
const FIRM = new Set(['table', 'counter', 'cabinet', 'shelf', 'vanity']); const LOW = 1;

/** What one does with one's hands: touches things, drinks tea, strokes the cat, holds a book, rows. */
export class Acts {
  readonly hands = new Hands();
  home: Things | null = null;
  /** Tells why something cannot be. */
  say?: (text: string) => void;
  /** A sip has been taken. */
  onSip?: () => void;
  /** How high whatever is to be seen there reaches, about the place a cup would take. */
  topAt?: (at: V3) => number | null;
  /** Where the cup can be put down: something to use like any other. */
  readonly place: Interactable;
  private readonly spot = new THREE.Vector3(); private free = false;
  private sipping = 0; private stroking = -1;
  private readonly tops = expandHouse().furniture.filter((f) => FIRM.has(f.type) && f.size[1] < LOW).map((f) => ({ ...f, top: f.base[1] + f.size[1] }));

  constructor(private readonly physics: PhysicsWorld, private readonly player: PlayerController, private readonly eyes: THREE.PerspectiveCamera) {
    const object = hitbox([0.16, 0.03, 0.16], { x: 0, y: -99, z: 0 });
    this.place = { object, prompt: () => (this.free ? (this.home?.kettle.mug.sips ? '放下茶' : '放下杯子') : null), interact: () => { this.home!.kettle.mug.put(this.spot, this.eyes.rotation.y + 0.9); this.free = false; } };
  }

  private get mug() { return this.home?.kettle.mug ?? null; }
  /** Whether hands are too busy to wave or to stretch. */
  get busy(): boolean { return this.hands.full(0) || this.hands.full(1); }

  /** How far one leans ahead with the oars, radians. */
  get swing(): number { return this.rowing; }
  private rowing = 0; private holds = 0;

  /** Uses something: `then` is what happens once a hand has got there. */
  use(item: Interactable, spot: V3, then: () => void): void {
    const { hands, home, mug } = this;
    if (item.hands === 2 && mug?.held) { this.say?.('先把茶放下'); return; }
    if (item === this.place) { if (!this.free) return; const at = this.spot.clone(); const top = this.topAt?.(at) ?? at.y; if (Math.abs(top - at.y) > 0.03) { this.say?.('这里放着别的东西'); return; } at.y = top; this.lowers = { at, t: 0, then }; return; }
    if (item.hands === 0 || item.hands === 2 || !hands.body) { then(); return; }
    if (home && item === (home.cat as Interactable) && this.approach(home.cat)) return;
    hands.touch(spot, then);
  }

  /** 0..1: how much one sees through one's own eyes: then the cup is held where they see it. */
  own = 1;
  private readonly stood = new THREE.Vector3(); private came = 0;

  /** What a key does while something is in the hands. */
  press(code: string): boolean {
    const { mug } = this; if (code !== 'Mouse0' || !mug?.held || !this.hands.body) return false;
    if (this.sipping > 0) return true; if (!mug.sips) this.say?.('喝完了'); else this.sipping = 1e-6; return true;
  }

  /** Everything back in its place, hands hanging down. */
  reset(): void { this.hands.reset(); this.sipping = 0; this.stroking = -1; this.lowers = null; this.free = false; this.rowing = 0; if (this.mug?.held) this.mug.back(); }

  /** Before the body is laid out. */
  update(dt: number): void {
    const { hands, home, player, mug } = this; hands.update(dt); const { body } = hands; if (body) { this.holds += ((home?.reading ? 1 : 0) - this.holds) * (1 - Math.exp(-dt / 0.12)); this.eyes.getWorldDirection(body.shrug).multiplyScalar(0.17 * this.holds * this.own); } if (!home || !mug) return; mug.handy = hands.body !== null;
    // The cat.
    if (player.currentSeatId !== 'cat') this.stroking = -1; else if (player.settled) {
      if (this.stroking < 0) { this.stroking = 0; home.cat.interact(); } else { const was = this.stroking; this.stroking += dt / STROKE; if (Math.floor(was) !== Math.floor(this.stroking)) home.cat.stroke(); }
    }
    if (mug.held) this.came = Math.min(1, this.came + dt / 0.4); else { this.came = 0; this.stood.copy(mug.cup.position); }
    if (this.sipping > 0) { const was = this.sipping; this.sipping += dt / SIP; if (was < 0.5 && this.sipping >= 0.5) { mug.sip(); this.onSip?.(); } if (this.sipping >= 1 || !mug.held) this.sipping = 0; }
    if (this.lowers) { this.lowers.t += dt / 0.45; if (!mug.held) this.lowers = null; else if (this.lowers.t >= 1) { const { then, at } = this.lowers; this.spot.copy(at); this.free = true; this.lowers = null; then(); } }
    this.lookForPlace(); const rows = home.boat.aboard && player.settled && hands.body !== null; this.rowing += ((rows ? lerp(-3, 27, home.boat.forward) * RAD : 0) - this.rowing) * (1 - Math.exp(-dt / 0.09));
    const both = home.reading ? this.book : home.boat.aboard && player.settled ? this.oars : null; const free = mug.held ? 0 : 1;
    hands.hold(1, both?.[1] ?? (mug.held ? this.cup : this.stroking >= 0 ? this.strokes[1] : null)); hands.hold(0, both?.[0] ?? (this.stroking >= 0 && free === 0 ? this.strokes[0] : null));
  }

  private lowers: { at: V3; t: number; then: () => void } | null = null;

  /** Goes up to the cat and down to it. False where that cannot be. */
  private approach(cat: Cat): boolean {
    const { player, physics } = this; if (!player.afoot) return false; const { x, y, z } = cat.group.position; const foot = player.position; const dx = x - foot.x; const dz = z - foot.z; const far = Math.hypot(dx, dz); if (far < 1e-3) return false;
    const high = y - foot.y; if (high < -0.4 || high > 0.9) return false; const low = high < 0.3; const go = Math.max(0, far - BESIDE);
    const free = go > 0 ? Math.max(0, physics.castBall({ x: foot.x, y: foot.y + 0.34, z: foot.z }, { x: dx, y: 0, z: dz }, 0.2, go + 0.02) - 0.02) : 0; const steps = Math.min(go, free); if (far - steps > (low ? 0.85 : TOO_FAR)) return false;
    const at = new THREE.Vector3(foot.x + dx / far * steps, foot.y, foot.z + dz / far * steps); const ground = physics.castRayDown(at.x, at.z, foot.y + 0.4); if (ground === null || Math.abs(ground - foot.y) > 0.12) return false; at.y = ground;
    // One's own right hand, not one's nose, over its back.
    const yaw = Math.atan2(-dx, -dz) + 0.22; const p = low ? squatting() : bending(); const pitch = Math.atan2(high + 0.2 - p.eye.y, Math.max(0.2, far - steps + p.eye.z));
    player.sit({ id: 'cat', position: at, yaw, pitch, standPosition: at.clone(), place: () => ({ stand: new THREE.Vector3(), rests: [p] }) }); return player.sitting;
  }

  /** Looks for a flat, firm place under the look to stand a cup on. */
  private lookForPlace(): void {
    const { eyes, physics, player, mug, spot } = this; const { object } = this.place; this.free = false; object.position.set(0, -99, 0);
    if (mug?.held && !this.lowers && this.hands.body) {
      eyes.getWorldDirection(way); let near = 1.75;
      if (way.y < -0.05) for (const f of this.tops) {
        const t = (f.top - eyes.position.y) / way.y; if (t < 0 || t > near || Math.abs(f.base[1] - player.position.y) > 0.5) continue; to.copy(eyes.position).addScaledVector(way, t); if (!inside(f, to.x, to.z, 0.07)) continue;
        near = t; spot.copy(to); this.free = true;
      }
      const wall = this.free ? physics.castRay(eyes.position, way, near, { throughGuards: true }) : null; if (wall !== null && wall < near - 0.05) this.free = false; if (this.free) object.position.copy(spot);
    }
    object.updateMatrixWorld();
  }

  /** The cup in the right hand: before the chest, at the mouth, or on its way down to where it is to stand. */
  private readonly cup: Hold = (body, g) => {
    const { mug } = this; if (!mug) return; const { figure } = body; const yaw = body.heading; const c = Math.cos(yaw); const s = Math.sin(yaw); const put = (right: number, up: number, ahead: number, from: V3, out: V3): V3 => out.set(from.x + c * right - s * ahead, from.y + up, from.z - s * right - c * ahead);
    put(lerp(0.135, 0.17, this.own), lerp(0.075, 0.165, this.own), lerp(0.33, 0.40, this.own), figure.at[CHEST], at); const u = this.sipping; const lift = u > 0 ? smootherstep(u, 0, 0.36) * (1 - smootherstep(u, 0.62, 1)) : 0; const tilt = u > 0 ? smoothstep(u, 0.26, 0.45) * (1 - smoothstep(u, 0.56, 0.72)) * 0.75 : 0;
    if (lift > 0) at.lerp(put(0.012, -0.135, 0.115, body.eyes, to), lift); if (this.lowers) at.lerp(to.copy(this.lowers.at), smootherstep(this.lowers.t, 0, 1));
    turn.setFromAxisAngle(UP, yaw); axis.set(1, 0, 0).applyQuaternion(turn); lean.setFromAxisAngle(axis, tilt);
    // The palm lies against its right side, the fingers round the front.
    along.set(-0.42 * c + s * -0.86, 0.12, 0.42 * s - c * 0.86).normalize(); palm.set(-c, 0, s); palm.addScaledVector(along, -palm.dot(along)).normalize(); framed(along, palm, HANDS[1], g.turn); g.turn.premultiply(lean); along.applyQuaternion(lean); palm.applyQuaternion(lean);
    to.set(0, 0.046, 0).applyQuaternion(lean); g.at.copy(at).add(to).addScaledVector(palm, -0.087).addScaledVector(along, -0.085); grip(g, ROUND);
    // Taken up from where it stood as the hand closes on it.
    if (mug.held) { mug.cup.position.lerpVectors(this.stood, at, smootherstep(this.came, 0, 1)); mug.cup.quaternion.copy(lean).multiply(q.setFromAxisAngle(UP, yaw + 0.55 * Math.PI)); }
  };

  /** A hand that goes along the cat's back, lifts and comes again. */
  private readonly strokes: readonly [Hold, Hold] = [0, 1].map((k) => (body: Body, g: Grasp): void => {
    const cat = this.home?.cat; if (!cat || this.stroking < 0) return; const u = this.stroking % 1; const on = u < ON; const go = on ? smoothstep(u, 0, ON) : 1 - smootherstep(u, ON, 1); cat.back(go, at, up); cat.back(clamp(go + 0.05, 0, 1.05), to, axis); const lift = on ? 0 : 0.085 * Math.sin(Math.PI * (u - ON) / (1 - ON));
    // Fingers across its back, away from whoever strokes.
    along.copy(at).sub(body.figure.at[CHEST]).setY(0).normalize().multiplyScalar(0.9).addScaledVector(up, -0.15); palm.copy(up).negate(); along.addScaledVector(palm, -palm.dot(along)).normalize(); framed(along, palm, HANDS[k], g.turn);
    g.at.copy(at).addScaledVector(up, 0.022 + lift).addScaledVector(along, -0.095); grip(g, FLAT);
  }) as unknown as readonly [Hold, Hold];

  /** Hands on the oars. */
  private readonly oars: readonly [Hold, Hold] = [0, 1].map((k) => (_body: Body, g: Grasp): void => {
    const boat = this.home?.boat; if (!boat) return; boat.grip(k as 0 | 1, at, axis); // Across the shaft, from above, knuckles ahead.
    along.crossVectors(axis, UP).multiplyScalar(k ? 1 : -1); if (along.lengthSq() < 1e-6) along.set(0, 0, -1); const ahead = to.set(0, 0, -1).applyAxisAngle(UP, boat.course.yaw); if (along.dot(ahead) < 0) along.negate(); along.addScaledVector(UP, -0.25).normalize(); palm.set(0, -1, 0); framed(along, palm, HANDS[k], g.turn);
    g.at.copy(at).addScaledVector(UP, 0.030).addScaledVector(along, -0.080); grip(g, FIST);
  }) as unknown as readonly [Hold, Hold];

  /** Hands under a book, thumbs on its pages; one goes with a page that is turned. */
  private readonly book: readonly [Hold, Hold] = [0, 1].map((k) => (_body: Body, g: Grasp): void => {
    const book = this.home?.reading; if (!book) return; const m = k ? 1 : -1; const { group } = book; group.updateWorldMatrix(true, false); const page = book.leaf(k as 0 | 1, to);
    at.set(m * 0.172, -0.135, -0.034).applyMatrix4(group.matrixWorld); along.set(-0.42 * m, 0.90, -0.10).transformDirection(group.matrixWorld); palm.set(-0.10 * m, 0, 1).transformDirection(group.matrixWorld); framed(along, palm, HANDS[k], g.turn); g.at.copy(at); grip(g, UNDER);
    if (page > 0) { to.applyMatrix4(group.matrixWorld); along.set(-0.35 * m, 0.80, -0.25).transformDirection(group.matrixWorld); palm.set(-0.8 * m, 0, -0.5).transformDirection(group.matrixWorld); framed(along, palm, HANDS[k], q); to.addScaledVector(along, -0.155); g.at.lerp(to, page); g.turn.slerp(q, page); for (let i = 0; i < HAND; i++) g.fingers[i] = lerp(g.fingers[i], ROUND[i] * 0.7, page); }
  }) as unknown as readonly [Hold, Hold];
}

function inside(f: { base: readonly number[]; size: readonly number[]; rotY: number }, x: number, z: number, rim: number): boolean { const dx = x - f.base[0]; const dz = z - f.base[2]; const c = Math.cos(f.rotY); const s = Math.sin(f.rotY); return Math.abs(c * dx - s * dz) < f.size[0] / 2 - rim && Math.abs(s * dx + c * dz) < f.size[2] / 2 - rim; }
const UP = new THREE.Vector3(0, 1, 0); const at = new THREE.Vector3(); const to = new THREE.Vector3(); const along = new THREE.Vector3(); const palm = new THREE.Vector3(); const up = new THREE.Vector3(); const axis = new THREE.Vector3(); const way = new THREE.Vector3(); const turn = new THREE.Quaternion(); const lean = new THREE.Quaternion(); const q = new THREE.Quaternion();
