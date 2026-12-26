import * as THREE from 'three';
import { JETTY, WATER_Y, rectDistance, shoreDistance } from '../layout/grounds';

/** The round the ducks swim, over deep enough water all the way. */
export const DUCK_ROUND: [number, number][] = [[9, 24.6], [13, 25.6], [15.5, 28.5], [10, 31.5], [3, 30.5], [-3, 35], [-9, 39], [-15, 36], [-15.5, 31], [-9.5, 27], [-4, 25.6], [2.5, 26.4]];
/** Metres per second: under way, looking for food, and when somebody comes too close. */
const PACE = { travel: 0.46, feed: 0.07, hurry: 0.95 };
/** How far to the side of the round they stray at most. */
const STRAY = 1.5;

type Doing = 'swim' | 'tip' | 'dip' | 'preen' | 'flap' | 'shake' | 'look' | 'chase' | 'flee';

export interface Duck {
  readonly drake: boolean;
  x: number; z: number; yaw: number; speed: number;
  /** The body: nose down (negative) or breast up, leaning, height above the water. */
  pitch: number; roll: number; rise: number;
  /** The head: to the side, down (radians), forward (metres); 0..1 how far the neck is drawn out. */
  turn: number; reach: number; bob: number; stretch: number;
  /** The wings: how far open, at which angle; the tail to the side. */
  spread: number; beat: number; wag: number;
  /** The feet: where they are in their stroke, and how far they reach out (radians). */
  paddle: number; kick: number;
  /** How fast it is turning, radians a second. */
  swing: number;
}
/** Something a duck does to the water: rings, and `drops` thrown up as fast as `up` (m/s). */
export interface Stir { x: number; z: number; force: number; drops: number; up: number }
interface Mind { behind: number; aside: number; does: Doing; at: number; long: number; side: number; next: number; paddle: number; other: number; easy: number; /** The body's own swing when it tips up and falls back. */ lean: number; leaning: number; wet: boolean; tipped: boolean; beat: number }

const ease = (from: number, to: number, dt: number, rate: number): number => from + (to - from) * (1 - Math.exp(-dt * rate));
const wrap = (a: number): number => THREE.MathUtils.euclideanModulo(a + Math.PI, Math.PI * 2) - Math.PI;
/** Up, stays, and down again over `long` seconds. */
const swell = (t: number, long: number, edge: number): number => THREE.MathUtils.smoothstep(t, 0, edge) * (1 - THREE.MathUtils.smoothstep(t, long - edge, long));

/** The throat, about which the neck bends, and how long the neck is; `Duck.stretch` makes it longer (src/outdoors/mallard.ts draws it so). */
export const THROAT = { y: 0.088, z: -0.118 }; export const NECK = 0.10; export const DRAWN = 0.075;
/** Where the bill is: metres ahead of the bird's middle, and above the water. */
export function billOf(d: Duck): { ahead: number; high: number } {
  const long = NECK + DRAWN * d.stretch; const y = THROAT.y + Math.cos(d.reach) * long; const z = THROAT.z - Math.sin(d.reach) * long - d.bob;
  return { ahead: -(y * Math.sin(d.pitch) + z * Math.cos(d.pitch)), high: y * Math.cos(d.pitch) - z * Math.sin(d.pitch) + d.rise };
}

/** A small flock of mallards. Together they travel round the lake or stop to feed; each for itself keeps its place in the flock, dips, tips up, preens, flaps its wings or goes for a neighbour. */
export class Flock {
  readonly ducks: Duck[] = [];
  onQuack?: (d: Duck, loud: number) => void;
  onStir?: (s: Stir) => void;
  /** 0..1: how much they are in a hurry to get away. */
  hurry = 0;
  private readonly minds: Mind[] = [];
  private readonly round = new THREE.CatmullRomCurve3(DUCK_ROUND.map(([x, z]) => new THREE.Vector3(x, WATER_Y, z)), true, 'centripetal');
  private readonly long = this.round.getLength();
  /** Along the round: place and how far one may stray there. */
  private readonly lane = this.round.getSpacedPoints(260).slice(0, -1).map((p) => ({ x: p.x, z: p.z, room: Math.min(STRAY, rectDistance([JETTY.x0, JETTY.z0, JETTY.x1, JETTY.z1], p.x, p.z) - 0.45, -shoreDistance(p.x, p.z) - 0.5) }));
  private swum: number;
  private pace = PACE.feed;
  private feeding = true; private change = 12;
  private quackIn = 6;
  private readonly p = new THREE.Vector3(); private readonly way = new THREE.Vector3();

  constructor(private readonly random: () => number = Math.random) {
    this.swum = 0.985 * this.long;
    for (const [drake, behind, aside] of [[true, 0, 0], [false, 0.9, 0.6], [false, 1.7, -0.5], [true, 2.6, 0.8], [false, 3.3, -0.3]] as [boolean, number, number][]) {
      const m: Mind = { behind, aside, does: 'swim', at: 0, long: 0, side: 1, next: 1 + random() * 6, paddle: random() * 6, other: 0, easy: 1, lean: 0, leaning: 0, wet: false, tipped: false, beat: 0 };
      const { x, z, yaw } = this.place(m); this.minds.push(m);
      this.ducks.push({ drake, x, z, yaw, speed: 0, pitch: 0, roll: 0, rise: 0, turn: 0, reach: 0, bob: 0, stretch: 0, spread: 0, beat: 0, wag: 0, paddle: 0, kick: 0, swing: 0 });
    }
  }

  /** Where in the flock this one belongs just now. */
  private place(m: Mind): { x: number; z: number; yaw: number } {
    const u = THREE.MathUtils.euclideanModulo((this.swum - m.behind) / this.long, 1); this.round.getPointAt(u, this.p); this.round.getTangentAt(u, this.way);
    return { x: this.p.x + this.way.z * m.aside, z: this.p.z - this.way.x * m.aside, yaw: Math.atan2(-this.way.x, -this.way.z) };
  }

  private start(i: number, does: Doing, long: number, other = 0): void { const m = this.minds[i]; m.does = does; m.at = 0; m.long = long; m.other = other; m.side = this.random() < 0.5 ? -1 : 1; }

  /** Something to do for one that has nothing to do. */
  private pick(i: number): void {
    const r = this.random(); const q = this.random(); const m = this.minds[i];
    m.next = this.feeding ? 1.2 + q * 5 : 3 + q * 8;
    if (this.feeding) {
      if (r < 0.40) this.start(i, 'tip', 2.6 + q * 2.4); else if (r < 0.66) this.start(i, 'dip', 1.1 + q * 1.8); else if (r < 0.80) this.start(i, 'preen', 3 + q * 3.5); else if (r < 0.88) this.start(i, 'flap', 1.9); else if (r < 0.92) this.go(i); else this.start(i, 'look', 1.4 + q * 1.6);
    } else if (r < 0.28) this.start(i, 'dip', 0.9 + q * 0.6); else if (r < 0.62) this.start(i, 'look', 1.2 + q * 1.8); else if (r < 0.71) this.start(i, 'flap', 1.9); else if (r < 0.83) this.go(i);
    else m.aside = (this.random() - 0.5) * 1.9;
  }

  /** One goes for its neighbour, which darts away. */
  private go(i: number): void {
    const { ducks } = this; const d = ducks[i]; let other = -1; let near = 2.2;
    ducks.forEach((o, j) => { const far = Math.hypot(o.x - d.x, o.z - d.z); if (j !== i && far < near && ['swim', 'look'].includes(this.minds[j].does)) { near = far; other = j; } });
    if (other < 0) return;
    this.start(i, 'chase', 1.3 + this.random() * 0.8, other); this.start(other, 'flee', 1.9 + this.random() * 0.6, i);
    this.onQuack?.(d, 0.9); this.quackIn = 5 + this.random() * 12;
  }

  /** Something fell into the water there. */
  fright(x: number, z: number): void { const mid = this.ducks[1]; if (Math.hypot(x - mid.x, z - mid.z) < 6) this.scared = 3; }
  private scared = 0;

  /** `eye`: who is watching; `boat`: where a boat is under way. */
  update(dt: number, time: number, eye: THREE.Vector3Like | null, boat: { x: number; z: number; speed: number } | null): void {
    const { ducks, minds, random } = this;
    const mid = ducks[1]; this.scared = Math.max(0, this.scared - dt); const near = this.scared > 0 || !!eye && Math.hypot(eye.x - mid.x, eye.z - mid.z, eye.y - WATER_Y) < 4.5 || !!boat && Math.abs(boat.speed) > 0.15 && Math.hypot(boat.x - mid.x, boat.z - mid.z) < 6;
    this.hurry = ease(this.hurry, near ? 1 : 0, dt, near ? 2 : 0.3);
    this.change -= dt;
    if (this.change < 0) {
      this.feeding = !this.feeding; this.change = this.feeding ? 13 + random() * 14 : 16 + random() * 20;
      // Feeding they scatter, under way they draw together, never twice in the same order.
      minds.forEach((m, i) => { m.behind = this.feeding ? random() * 5 : i * 0.75 + random() * 0.5; m.aside = (random() - 0.5) * (this.feeding ? 2.6 : 1.6); m.easy = 0.85 + random() * 0.35; });
    }
    this.pace = ease(this.pace, Math.max(this.feeding ? PACE.feed : PACE.travel, PACE.hurry * this.hurry), dt, 0.9);
    this.swum = (this.swum + this.pace * dt) % this.long;
    this.quackIn -= dt * (1 + this.hurry * 5);
    if (this.quackIn < 0) { this.quackIn = 9 + random() * 22; this.onQuack?.(ducks[Math.floor(random() * ducks.length)], 0.5 + 0.5 * this.hurry); }
    ducks.forEach((d, i) => this.live(d, minds[i], i, dt, time));
    // Nobody swims through anybody, nor ashore.
    for (let i = 0; i < ducks.length; i++) for (let j = 0; j < i; j++) {
      const a = ducks[i]; const b = ducks[j]; const dx = a.x - b.x; const dz = a.z - b.z; const far = Math.max(0.01, Math.hypot(dx, dz)); const push = Math.max(0, 0.52 - far) * Math.min(1, dt * 9) * 0.5 / far;
      a.x += dx * push; a.z += dz * push; b.x -= dx * push; b.z -= dz * push;
    }
    for (const d of ducks) this.keep(d);
  }

  private keep(d: Duck): void {
    let best = this.lane[0]; let far = Infinity;
    for (const q of this.lane) { const f = (q.x - d.x) ** 2 + (q.z - d.z) ** 2; if (f < far) { far = f; best = q; } }
    far = Math.sqrt(far);
    if (far > best.room) { d.x = best.x + (d.x - best.x) / far * best.room; d.z = best.z + (d.z - best.z) / far * best.room; }
  }

  private live(d: Duck, m: Mind, i: number, dt: number, time: number): void {
    const { ducks } = this; m.at += dt;
    if (m.does !== 'swim' && (m.at > m.long || this.hurry > 0.35 && !['shake', 'flap', 'flee'].includes(m.does))) {
      const wet = m.does === 'tip' || m.does === 'flap' || m.does === 'dip' && this.random() < 0.4; this.start(i, wet ? 'shake' : 'swim', wet ? 0.9 : 0);
    }
    if (m.does === 'swim') { m.next -= dt; if (m.next < 0 && this.hurry < 0.2) this.pick(i); }
    const { does, at, long, side } = m;

    // Where to, and how fast.
    const home = this.place(m); let dx = home.x - d.x; let dz = home.z - d.z; let far = Math.hypot(dx, dz);
    let wish = this.pace * m.easy + (far - 0.35) * 0.55; let top = 0.85 + 0.35 * this.hurry; let heading = far > 0.3 ? Math.atan2(-dx, -dz) : home.yaw; let agile = 1.7;
    // What lies behind is waited for, not turned back to, unless it is far.
    if (far < 1.6 && Math.abs(wrap(heading - home.yaw)) > 2 && this.pace > 0.2) { heading = home.yaw; wish = this.pace * 0.45; }
    if (this.feeding && far < 0.7) { wish = 0.05 + 0.07 * Math.max(0, Math.sin(time * 0.6 + i * 2.1)); heading = d.yaw + 0.5 * Math.sin(time * 0.31 + i * 1.7); }
    if (does === 'chase' || does === 'flee') {
      const o = ducks[m.other]; dx = o.x - d.x; dz = o.z - d.z; far = Math.hypot(dx, dz); heading = Math.atan2(-dx, -dz); agile = 4.5; top = 1.7;
      if (does === 'chase') wish = far > 0.6 ? 1.35 : 0.5; else { wish = 1.55 * (1 - 0.6 * at / long); heading += Math.PI + side * 0.7; }
    }
    const busy = does === 'tip' || does === 'preen' || does === 'flap' || does === 'dip' && this.feeding;
    if (busy) { wish = does === 'dip' ? 0.08 : 0.02; heading = d.yaw; }
    wish = THREE.MathUtils.clamp(wish, 0, top);
    d.speed = ease(d.speed, wish, dt, wish > d.speed ? 2.2 : 1.3);
    const off = wrap(heading - d.yaw); const rate = agile * Math.min(1, 0.35 + d.speed * 1.5); const swing = THREE.MathUtils.clamp(off * 2.4, -rate, rate);
    d.yaw = wrap(d.yaw + swing * dt);
    // Each stroke of the feet pushes a little.
    m.paddle += dt * (3.5 + 9 * d.speed); const stroke = Math.sin(m.paddle); const go = d.speed * (1 + 0.24 * stroke) * dt;
    d.x -= Math.sin(d.yaw) * go; d.z -= Math.cos(d.yaw) * go;

    // How it holds itself. Tipping up, the head goes under first; then the body swings over, and falls back before the head comes out again.
    const { smoothstep } = THREE.MathUtils; const slope = (from: number, to: number): number => smoothstep(at, from, to);
    const over = does === 'tip' ? slope(0.22, 0.62) * (1 - slope(long - 0.62, long - 0.30)) : 0; const sunk = does === 'tip' ? slope(0, 0.34) * (1 - slope(long - 0.26, long)) : 0;
    // Dipping, the head stays under for a moment each time.
    const bout = long / Math.max(1, Math.round(long / 1.25)); const turnOf = does === 'dip' ? (at % bout) / bout : 0; const under = smoothstep(turnOf, 0, 0.24) * (1 - smoothstep(turnOf, 0.70, 0.97));
    const back = does === 'preen' ? swell(at, long, 0.6) : 0; const up = does === 'flap' ? swell(at, long, 0.32) : 0; const shake = does === 'shake' ? 1 - at / Math.max(long, 0.1) : 0;
    const rush = does === 'chase' ? 1 : 0;
    // A body afloat has weight: it swings past, and rocks before it lies still. While it stands on its head the feet keep it there, by jerks.
    const aim = -1.40 * over + over * (0.09 * Math.sin(time * 5.3 + i) + 0.05 * Math.sin(time * 9.1 + i * 2));
    for (let left = dt; left > 1e-6; left -= 1 / 120) { const h = Math.min(left, 1 / 120); m.leaning += ((aim - m.lean) * 105 - m.leaning * 10.5) * h; m.lean += m.leaning * h; }
    const down = THREE.MathUtils.clamp(-m.lean / 1.4, 0, 1);
    d.pitch = m.lean - 0.30 * under + 0.62 * up + 0.05 * smoothstep(d.speed, 0.6, 1.5) + 0.018 * Math.sin(time * 1.3 + i);
    d.roll = 0.03 * Math.sin(time * 1.1 + i * 2) + 0.022 * stroke * Math.min(1, d.speed * 2) + down * 0.11 * Math.sin(time * 4.3 + i) - swing * 0.05 + 0.08 * back * side;
    d.rise = 0.005 * Math.sin(time * 1.7 + i * 1.3) - 0.030 * down + 0.045 * up - 0.006 * under;
    const look = does === 'look' ? side * swell(at, long, 0.25) * 0.95 : 0;
    d.turn = ease(d.turn, back ? side * (2.35 * back + 0.10 * Math.sin(time * 17) * back) : look + (1 - Math.max(sunk, under)) * (THREE.MathUtils.clamp(off, -0.6, 0.6) * 0.55 + 0.16 * Math.sin(time * 0.43 + i * 2.2)) + shake * 0.5 * Math.sin(at * 38) + 0.22 * Math.max(sunk, under) * Math.sin(time * 3.7 + i), dt, shake ? 30 : 9);
    d.reach = ease(d.reach, (1.92 + 0.10 * Math.sin(time * 7 + i)) * under + (1.38 + 0.10 * Math.sin(time * 6 + i)) * sunk + back * (0.62 + 0.12 * Math.sin(time * 13)) + 0.75 * rush - 0.15 * up, dt, 16);
    d.stretch = ease(d.stretch, Math.max(sunk, 0.9 * under, 0.5 * rush, 0.2 * up), dt, 12);
    d.bob = 0.011 * Math.sin(m.paddle - 0.8) * Math.min(1, d.speed * 2.2) + 0.03 * rush;
    d.spread = ease(d.spread, up > 0.15 ? 1 : 0, dt, 14); d.beat = 0.25 + 0.85 * Math.sin(at * 38);
    d.wag = 0.45 * Math.sin(time * 30) * Math.max(shake, down * 0.15) + 0.10 * Math.sin(m.paddle * 0.5) * Math.min(1, d.speed * 2);
    m.paddle += dt * 9 * down; d.paddle = m.paddle; d.kick = ease(d.kick, Math.min(0.75, 0.22 + d.speed * 0.9 + 0.5 * down), dt, 5); d.swing = ease(d.swing, swing, dt, 4);
    this.wet(d, m, up, shake);
  }

  /** What all that does to the water. */
  private wet(d: Duck, m: Mind, up: number, shake: number): void {
    const { random } = this; const { ahead, high } = billOf(d); const [fx, fz] = [-Math.sin(d.yaw), -Math.cos(d.yaw)];
    const stir = (far: number, aside: number, force: number, drops: number, up_: number): void => this.onStir?.({ x: d.x + fx * far - fz * aside, z: d.z + fz * far + fx * aside, force, drops, up: up_ });
    // The head goes in, and comes out again running with water.
    if (!m.wet && high < 0.012) { m.wet = true; stir(ahead, 0, 0.17, 5, 0.55); } else if (m.wet && high > 0.035) { m.wet = false; stir(ahead, 0, 0.12, 7, 0.35); }
    // The breast goes under; later the whole bird falls back on the water.
    if (!m.tipped && d.pitch < -0.75) { m.tipped = true; stir(0.08, 0, 0.24, 7, 0.65); } else if (m.tipped && d.pitch > -0.30) { m.tipped = false; stir(0.12, 0, 0.32, 14, 0.85); stir(-0.10, 0, 0.18, 0, 0); }
    // Every stroke of a foot leaves a small ring; at speed they are lost in the wake.
    const beat = Math.floor(m.paddle / Math.PI); const side = beat % 2 ? 0.05 : -0.05;
    if (beat !== m.beat) { m.beat = beat; if (m.tipped) { if (beat % 3 === 0) stir(-0.02, side, 0.10, random() < 0.5 ? 3 : 0, 0.6); } else if (d.speed < 0.3) stir(-0.06, side, 0.035, 0, 0); }
    if (up > 0.5 && random() < 0.18) stir((random() - 0.3) * 0.2, (random() - 0.5) * 0.7, 0.10, 4, 0.9);
    if (shake > 0.3 && random() < 0.20) stir((random() - 0.5) * 0.3, (random() - 0.5) * 0.2, 0.05, 3, 0.8);
  }
}

/** Whether a place on the lake keeps clear of the shore and the jetty. */
export const clearOf = (x: number, z: number, by: number): boolean => shoreDistance(x, z) < -by && rectDistance([JETTY.x0, JETTY.z0, JETTY.x1, JETTY.z1], x, z) > by * 0.6;
