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
import { JETTY, houseDistance, rectDistance, shoreDistance } from '../layout/grounds';
import type { Pebbles } from '../world/Pebbles';
import type { Body, Grasp } from './Body';
import { Hands, point, type Hold } from './Hands';
import { CHEST, HAND, HANDS, framed, joint } from './rig';

type V3 = THREE.Vector3;
const { clamp, smootherstep, smoothstep, lerp } = THREE.MathUtils; const RAD = Math.PI / 180;

/** What there is in the house for hands to do. */
export interface Things { readonly kettle: Kettle; readonly boat: Boat; readonly cat: Cat; readonly reading: Book | null }

/** How the fingers are bent, from index to little one, spread, thumb. */
const bent = (...a: number[]): number[] => a.map((d) => d * RAD);
const FLAT = bent(10, 10, 12, 14, 4, 8); const ROUND = bent(30, 33, 36, 40, 1, 18); const FIST = bent(62, 66, 70, 74, 0, 34); const PINCH = bent(38, 42, 50, 58, 0, 26); const UNDER = bent(5, 5, 6, 7, 5, 10);
const grip = (g: Grasp, a: readonly number[]): void => { for (let i = 0; i < HAND; i++) g.fingers[i] = a[i]; };

/** One sip, seconds; one stroke, and how much of it the hand is on the fur. */
const SIP = 1.9; const STROKE = 1.9; const ON = 0.62;
/** No two strokes in a row take as long, and every fourth is a scratch. */
const PACE = [1.12, 0.94, 1.24, 0.86, 1.06, 1.18, 0.98]; const scratches = (n: number): boolean => Math.floor(n) % 4 === 2;
/** Nearer than this one squats beside the cat; farther than that nobody walks up to it. */
const BESIDE = 0.50; const TOO_FAR = 1.15;
/** What a cup can be put down on, as long as it is no higher than this. */
const FIRM = new Set(['table', 'counter', 'cabinet', 'shelf', 'vanity']); const LOW = 1;

const HAND_R = joint('handR');
/** Seconds a throw takes, and when in it the stone leaves the hand. */
const FLING = 0.85; const LETS_GO = 0.56;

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
    const { hands, home, mug, player } = this;
    if (item.hands === 2 && mug?.held) { this.say?.('先把茶放下'); return; }
    if (this.pebbles?.held && (item.hands === 2 || item === (mug as Interactable | null))) this.pebbles.throw(null);
    if (item === this.place) { if (!this.free) return; const at = this.spot.clone(); const top = this.topAt?.(at) ?? at.y; if (Math.abs(top - at.y) > 0.03) { this.say?.('这里放着别的东西'); return; } at.y = top; this.lowers = { at, t: 0, then }; return; }
    if (item.hands === 0 || item.hands === 2 || !hands.body) { then(); return; }
    if (home && item === (home.cat as Interactable) && this.approach(home.cat)) return;
    if (this.pebbles && item === (this.pebbles as Interactable)) { if (this.goDown('stone', spot, 0.40)) { this.picking = 1e-6; const foot = player.currentSeat!.position; this.pick.copy(spot).sub(foot); const off = Math.hypot(this.pick.x, this.pick.z); this.pick.multiplyScalar(Math.min(1, 0.42 / Math.max(off, 0.01))).add(foot); this.pick.y = this.pebbles.ground(this.pick) + 0.01; } return; }
    hands.touch(spot, then);
  }

  /** 0..1: how much one sees through one's own eyes: then the cup is held where they see it. */
  own = 1;
  private readonly stood = new THREE.Vector3(); private came = 0;

  /** What a key does while something is in the hands. */
  press(code: string): boolean {
    const { mug, pebbles } = this; if (code !== 'Mouse0' || !this.hands.body) return false; if (this.throwing > 0) return true;
    if (pebbles?.held) { if (this.picking > 0 || !this.lakeAhead()) return false; this.throwing = 1e-6; return true; }
    if (!mug?.held) return false;
    if (this.sipping > 0) return true; if (!mug.sips) this.say?.('喝完了'); else this.sipping = 1e-6; return true;
  }

  /** Everything back in its place, hands hanging down. */
  reset(): void { this.hands.reset(); this.sipping = 0; this.stroking = -1; this.lowers = null; this.free = false; this.rowing = 0; this.picking = this.throwing = 0; this.pebbles?.reset(); if (this.mug?.held) this.mug.back(); }

  /** The trunk goes along with what the hands do. */
  private along(body: Body): void {
    const { bow } = body; const u = this.stroking;
    if (u >= 0) { const at = u % 1; const go = scratches(u) ? 0.1 : at < ON ? smootherstep(at, 0, ON) : 1 - smootherstep(at, ON, 1); const came = smoothstep(u, 0, 0.35); bow.turn = came * lerp(11, 3, go) * RAD; bow.tip = came * lerp(4, 7, go) * RAD; bow.nod = came * lerp(7, 10, go) * RAD; }
    if (this.sipping > 0) { const s = this.sipping; bow.nod = (6 * smoothstep(s, 0.05, 0.28) * (1 - smoothstep(s, 0.30, 0.44)) - 9 * smoothstep(s, 0.30, 0.46) * (1 - smoothstep(s, 0.58, 0.80))) * RAD; bow.tip = -3 * smoothstep(s, 0.28, 0.46) * (1 - smoothstep(s, 0.58, 0.80)) * RAD; }
    // Wound up to the right, then thrown out of the hips.
    if (this.throwing > 0) { const t = this.throwing; const back = smootherstep(t, 0, 0.36); const out = smootherstep(t, 0.34, 0.58); const home = 1 - smootherstep(t, 0.68, 1); bow.turn = (-30 * back + 62 * out) * home * RAD; bow.tip = (3 * back + 11 * out) * home * RAD; bow.low = (0.045 * back - 0.012 * out) * home; }
    if (this.picking > 0) { bow.turn = 12 * RAD; bow.tip = 6 * RAD; bow.nod = 6 * RAD; }
    // Over a book the head sinks to the page.
    if (this.holds > 0.01) { bow.tip = 3 * this.holds * RAD; bow.nod = 22 * this.holds * RAD; }
  }

  /** Before the body is laid out. */
  update(dt: number): void {
    const { hands, home, player, mug } = this; hands.update(dt); const { body } = hands; if (body) { this.holds += ((home?.reading ? 1 : 0) - this.holds) * (1 - Math.exp(-dt / 0.12)); this.eyes.getWorldDirection(body.shrug).multiplyScalar(0.17 * this.holds * this.own); } this.stones(dt); if (!home || !mug) { hands.hold(1, this.stoneHold); return; } mug.handy = hands.body !== null;
    // The cat.
    if (player.currentSeatId !== 'cat') this.stroking = -1; else if (player.settled) {
      if (this.stroking < 0) { this.stroking = 0; home.cat.interact(); } else { const was = this.stroking; this.stroking += dt / (STROKE * PACE[Math.floor(this.stroking) % PACE.length]); if (Math.floor(was) !== Math.floor(this.stroking)) home.cat.stroke(); }
    }
    if (mug.held) this.came = Math.min(1, this.came + dt / 0.4); else { this.came = 0; this.stood.copy(mug.cup.position); }
    if (this.sipping > 0) { const was = this.sipping; this.sipping += dt / SIP; if (was < 0.5 && this.sipping >= 0.5) { mug.sip(); this.onSip?.(); } if (this.sipping >= 1 || !mug.held) this.sipping = 0; }
    if (this.lowers) { this.lowers.t += dt / 0.45; if (!mug.held) this.lowers = null; else if (this.lowers.t >= 1) { const { then, at } = this.lowers; this.spot.copy(at); this.free = true; this.lowers = null; then(); } }
    this.lookForPlace(); if (body) this.along(body); const rows = home.boat.aboard && player.settled && hands.body !== null; this.rowing += ((rows ? lerp(-3, 27, home.boat.forward) * RAD : 0) - this.rowing) * (1 - Math.exp(-dt / 0.09));
    const both = home.reading ? this.book : home.boat.aboard && player.settled ? this.oars : null; const stone = this.stoneHold; const free = mug.held || stone ? 0 : 1;
    hands.hold(1, both?.[1] ?? (mug.held ? this.cup : stone ?? (this.stroking >= 0 ? this.strokes[1] : null))); hands.hold(0, both?.[0] ?? (this.stroking >= 0 && free === 0 ? this.strokes[0] : null));
  }

  /** After the body is laid out: what it carries is where the hand is now. */
  carried(): void {
    const { pebbles } = this; const { body } = this.hands;
    if (body && pebbles?.held) { const { figure } = body; const g = body.hands[1]; if (g.share > 0.02) { q.copy(figure.full[HAND_R]); const { stone } = pebbles; stone.position.copy(figure.at[HAND_R]).add(to.set(0.098, -0.046, -0.022).applyQuaternion(q)); stone.quaternion.copy(q); } }
  }

  /** The stones of the beach. */
  pebbles: Pebbles | null = null;
  /** Going down for one, 0..1 once down there; throwing one, 0..1. */
  private picking = 0; private throwing = 0; private readonly pick = new THREE.Vector3();
  private get stoneHold(): Hold | null { return this.throwing > 0 ? this.fling : this.picking > 0 && this.player.settled ? this.grab : this.pebbles?.held ? this.carry : null; }

  private stones(dt: number): void {
    const { pebbles, player, eyes, hands } = this; if (!pebbles) return; const { body } = hands;
    if (this.picking > 0) {
      if (player.currentSeatId !== 'stone') this.picking = 0;
      else if (player.settled) { this.picking += dt / 0.8; if (this.picking > 0.55 && !pebbles.held) pebbles.interact(); if (this.picking >= 1) { this.picking = 0; player.standUp(); } }
    }
    if (this.throwing > 0) { const was = this.throwing; this.throwing += dt / FLING; if (was < LETS_GO && this.throwing >= LETS_GO) { eyes.getWorldDirection(way); pebbles.throw(way); } if (this.throwing >= 1) this.throwing = 0; }
    pebbles.look(eyes.position, body && player.afoot && !this.mug?.held ? eyes.getWorldDirection(way) : null, player.position.y);
    pebbles.update(dt);
  }

  /** Whether there is open water before one, near enough to throw at. */
  private lakeAhead(): boolean {
    const { eyes, player } = this; if (houseDistance(player.position.x, player.position.z) === 0) return false; eyes.getWorldDirection(way); const flat = Math.hypot(way.x, way.z); if (flat < 0.3) return false; let wet = 0;
    for (let s = 1; s <= 12; s++) { const x = eyes.position.x + way.x / flat * s; const z = eyes.position.z + way.z / flat * s; if (shoreDistance(x, z) < -0.3 && rectDistance([JETTY.x0, JETTY.z0, JETTY.x1, JETTY.z1], x, z) > 0.2) wet++; } return wet >= 4;
  }

  private lowers: { at: V3; t: number; then: () => void } | null = null;

  /** Goes up to the cat and down to it. False where that cannot be. */
  private approach(cat: Cat): boolean { return this.goDown('cat', cat.group.position, BESIDE); }
  private goDown(id: string, { x, y, z }: V3, beside: number): boolean {
    const { player, physics } = this; if (!player.afoot) return false; const foot = player.position; const dx = x - foot.x; const dz = z - foot.z; const far = Math.hypot(dx, dz); if (far < 1e-3) return false;
    const high = y - foot.y; if (high < -0.4 || high > 0.9) return false; const low = high < 0.3; const go = Math.max(0, far - beside);
    const free = go > 0 ? Math.max(0, physics.castBall({ x: foot.x, y: foot.y + 0.34, z: foot.z }, { x: dx, y: 0, z: dz }, 0.2, go + 0.02) - 0.02) : 0; const wall = go > 0 ? physics.castRay({ x: foot.x, y: foot.y + 0.34, z: foot.z }, { x: dx / far, y: 0, z: dz / far }, go + 0.3) : null; const steps = Math.max(0, Math.min(go, free, wall === null ? go : wall - 0.3)); if (far - steps > (low ? 0.85 : TOO_FAR)) return false;
    const at = new THREE.Vector3(foot.x + dx / far * steps, foot.y, foot.z + dz / far * steps); const ground = physics.castRayDown(at.x, at.z, foot.y + 0.4); if (ground === null || Math.abs(ground - foot.y) > 0.12) return false; at.y = ground;
    // One's own right hand, not one's nose, over its back.
    const yaw = Math.atan2(-dx, -dz) + 0.22; const p = low ? squatting() : bending(); const pitch = Math.atan2(high + 0.2 - p.eye.y, Math.max(0.2, far - steps + p.eye.z));
    player.sit({ id, position: at, yaw, pitch, standPosition: at.clone(), place: () => ({ stand: new THREE.Vector3(), rests: [p] }) }); return player.sitting;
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
    g.out = lerp(0.10, 0.30, this.own); put(lerp(0.10, 0.17, this.own), lerp(0.03, 0.165, this.own), lerp(0.27, 0.40, this.own), figure.at[CHEST], at); const u = this.sipping; const lift = u > 0 ? smootherstep(u, 0, 0.36) * (1 - smootherstep(u, 0.62, 1)) : 0; const tilt = u > 0 ? smoothstep(u, 0.26, 0.45) * (1 - smoothstep(u, 0.56, 0.72)) * 0.75 : 0;
    if (lift > 0) at.lerp(put(0.012, -0.135, 0.115, body.eyes, to), lift); if (this.lowers) at.lerp(to.copy(this.lowers.at), smootherstep(this.lowers.t, 0, 1));
    turn.setFromAxisAngle(UP, yaw); axis.set(1, 0, 0).applyQuaternion(turn); lean.setFromAxisAngle(axis, tilt);
    // The palm lies against its right side, the fingers round the front.
    along.set(-0.42 * c + s * -0.86, 0.12, 0.42 * s - c * 0.86).normalize(); palm.set(-c, 0, s); palm.addScaledVector(along, -palm.dot(along)).normalize(); framed(along, palm, HANDS[1], g.turn); g.turn.premultiply(lean); along.applyQuaternion(lean); palm.applyQuaternion(lean);
    to.set(0, 0.046, 0).applyQuaternion(lean); g.at.copy(at).add(to).addScaledVector(palm, -0.087).addScaledVector(along, -0.085); grip(g, ROUND);
    // Taken up from where it stood as the hand closes on it.
    if (mug.held) { mug.cup.position.lerpVectors(this.stood, at, smootherstep(this.came, 0, 1)); mug.cup.quaternion.copy(lean).multiply(q.setFromAxisAngle(UP, yaw + 0.55 * Math.PI)); }
  };

  /** A hand that goes along the cat's back, lifts and comes again; now and then it scratches between the shoulders. */
  private readonly strokes: readonly [Hold, Hold] = [0, 1].map((k) => (body: Body, g: Grasp): void => {
    const cat = this.home?.cat; if (!cat || this.stroking < 0) return; const u = this.stroking % 1; const scratch = scratches(this.stroking); const on = u < ON;
    // Slowly off, slowly to a stand; the way back is higher in the middle.
    const go = scratch ? 0.02 + 0.05 * Math.sin(u * 2 * Math.PI) : on ? smootherstep(u, -0.04, ON) : 1 - smootherstep(u, ON, 0.98); const lift = scratch ? 0.004 : on ? 0.022 * (1 - smoothstep(u, 0, 0.10)) : 0.07 * Math.sin(Math.PI * clamp((u - ON) / (1 - ON), 0, 1)) + 0.022 * smoothstep(u, 0.9, 1);
    cat.back(go, at, up);
    // Fingers across its back, away from whoever strokes; the wrist leads, so the fingers come after it.
    along.copy(at).sub(body.figure.at[CHEST]).setY(0).normalize(); cat.back(Math.min(1.05, go + 0.08), to, axis); to.sub(at).setY(0); if (to.lengthSq() > 1e-8) along.addScaledVector(to.normalize(), on && !scratch ? -0.34 : 0.16); along.normalize().multiplyScalar(0.92);
    const drop = scratch ? -0.42 : on ? lerp(-0.02, -0.30, smoothstep(u, ON * 0.55, ON)) : lerp(-0.30, -0.02, smoothstep(u, ON, 1)); along.addScaledVector(up, drop); palm.copy(up).negate(); palm.addScaledVector(along, -palm.dot(along) / along.lengthSq()).normalize(); along.normalize(); framed(along, palm, HANDS[k], g.turn);
    g.at.copy(at).addScaledVector(up, 0.022 + lift).addScaledVector(along, -0.095); g.out = 0.36;
    // The fingers lie round the back, close at its end, and open again; scratching they work one after the other.
    const close = on ? smoothstep(u, ON * 0.6, ON) : 1 - smoothstep(u, ON, ON + 0.16); for (let i = 0; i < HAND; i++) g.fingers[i] = scratch ? lerp(ROUND[i], PINCH[i], 0.5) + (i < 4 ? 0.20 * Math.sin(this.stroking * STROKE * 2 * Math.PI * 2.6 - i * 0.7) * smoothstep(u, 0, 0.12) * (1 - smoothstep(u, 0.86, 1)) : 0) : lerp(FLAT[i] + (i < 4 ? 0.05 : 0), ROUND[i], close * 0.75);
  }) as unknown as readonly [Hold, Hold];

  /** Hands on the oars. */
  private readonly oars: readonly [Hold, Hold] = [0, 1].map((k) => (_body: Body, g: Grasp): void => {
    const boat = this.home?.boat; if (!boat) return; boat.grip(k as 0 | 1, at, axis); // Across the shaft, from above, knuckles ahead.
    along.crossVectors(axis, UP).multiplyScalar(k ? 1 : -1); if (along.lengthSq() < 1e-6) along.set(0, 0, -1); const ahead = to.set(0, 0, -1).applyAxisAngle(UP, boat.course.yaw); if (along.dot(ahead) < 0) along.negate(); along.addScaledVector(UP, -0.25).normalize(); palm.set(0, -1, 0); framed(along, palm, HANDS[k], g.turn);
    g.at.copy(at).addScaledVector(UP, 0.030).addScaledVector(along, -0.080); grip(g, FIST);
  }) as unknown as readonly [Hold, Hold];

  /** A stone between thumb and fingers, flat: carried before one's right side; taken off the ground; thrown from the side, low over the water. */
  private readonly carry: Hold = (body, g) => { g.out = lerp(0.05, 0.3, this.own); this.flat(body, g, lerp(0.17, 0.21, this.own), lerp(-0.13, 0.05, this.own), lerp(0.27, 0.40, this.own), lerp(-0.12, -0.25, this.own), lerp(0.06, 0, this.own)); };
  private readonly fling: Hold = (body, g) => {
    // Back and down, then low past the hip and out, the elbow ahead of the hand; the arm runs out across the body.
    const u = this.throwing; const { own } = this; const back = smootherstep(u, 0, 0.40); const out = smootherstep(u, 0.38, 0.62); const home = smootherstep(u, 0.70, 1); const mix = (a: number, b: number, c: number): number => lerp(lerp(a, b, back), c, out); const dip = Math.sin(Math.PI * smoothstep(u, 0.30, 0.66)); g.out = lerp(0.2, 0.75, back) * (1 - 0.7 * home);
    this.flat(body, g, mix(lerp(0.17, 0.21, own), 0.46, 0.02), mix(lerp(-0.13, 0, own), lerp(-0.16, -0.04, own), lerp(-0.02, 0.06, own)) - lerp(0.16, 0.04, own) * dip - 0.22 * home, mix(lerp(0.27, 0.38, own), -0.20, 0.47) - 0.18 * home, mix(-0.25, 1.35, -0.75), mix(0, 0.1, 0.05));
  };
  private readonly grab: Hold = (body, g) => { point(body, 1, this.pick, g); for (let i = 0; i < HAND; i++) g.fingers[i] = PINCH[i]; };
  /** The hand at a place beside the chest, its fingers `aside` to the right of straight ahead (radians), palm down and inward. */
  private flat(body: Body, g: Grasp, right: number, high: number, ahead: number, aside: number, rise: number): void {
    const yaw = body.heading; const c = Math.cos(yaw); const s = Math.sin(yaw); const from = body.figure.at[CHEST]; g.at.set(from.x + c * right - s * ahead, from.y + high, from.z - s * right - c * ahead);
    const x = Math.sin(aside); const z = Math.cos(aside); along.set(c * x - s * z, rise, -s * x - c * z).normalize(); palm.set(-0.45 * c, -1, 0.45 * s); palm.addScaledVector(along, -palm.dot(along)).normalize(); framed(along, palm, HANDS[1], g.turn); grip(g, PINCH);
  }

  /** Hands under a book, thumbs on its pages; one goes with a page that is turned. */
  private readonly book: readonly [Hold, Hold] = [0, 1].map((k) => (_body: Body, g: Grasp): void => {
    const book = this.home?.reading; if (!book) return; const m = k ? 1 : -1; const { group } = book; group.updateWorldMatrix(true, false); const page = book.leaf(k as 0 | 1, to);
    at.set(m * 0.172, -0.135, -0.034).applyMatrix4(group.matrixWorld); along.set(-0.42 * m, 0.90, -0.10).transformDirection(group.matrixWorld); palm.set(-0.10 * m, 0, 1).transformDirection(group.matrixWorld); framed(along, palm, HANDS[k], g.turn); g.at.copy(at); grip(g, UNDER);
    if (page > 0) { to.applyMatrix4(group.matrixWorld); along.set(-0.35 * m, 0.80, -0.25).transformDirection(group.matrixWorld); palm.set(-0.8 * m, 0, -0.5).transformDirection(group.matrixWorld); framed(along, palm, HANDS[k], q); to.addScaledVector(along, -0.155); g.at.lerp(to, page); g.turn.slerp(q, page); for (let i = 0; i < HAND; i++) g.fingers[i] = lerp(g.fingers[i], ROUND[i] * 0.7, page); }
  }) as unknown as readonly [Hold, Hold];
}

function inside(f: { base: readonly number[]; size: readonly number[]; rotY: number }, x: number, z: number, rim: number): boolean { const dx = x - f.base[0]; const dz = z - f.base[2]; const c = Math.cos(f.rotY); const s = Math.sin(f.rotY); return Math.abs(c * dx - s * dz) < f.size[0] / 2 - rim && Math.abs(s * dx + c * dz) < f.size[2] / 2 - rim; }
const UP = new THREE.Vector3(0, 1, 0); const at = new THREE.Vector3(); const to = new THREE.Vector3(); const along = new THREE.Vector3(); const palm = new THREE.Vector3(); const up = new THREE.Vector3(); const axis = new THREE.Vector3(); const way = new THREE.Vector3(); const turn = new THREE.Quaternion(); const lean = new THREE.Quaternion(); const q = new THREE.Quaternion();
