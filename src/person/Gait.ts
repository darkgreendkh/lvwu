import * as THREE from 'three';
import { GAITS, type Clips, type GaitName } from './Clips';
import { FOOT, type Build } from './rig';

type V3 = THREE.Vector3; type Q = THREE.Quaternion;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const RAD = Math.PI / 180;
export const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const round = (a: number): number => a - Math.floor(a);
const ease = (t: number): number => smoothstep(t, 0, 1);

/** One step of a flight of stairs: how high it is, from where to where along z, which way the flight goes up, and how much higher the next one is. */
export interface Tread { y: number; z0: number; z1: number; up?: 1 | -1; rise?: number }
/** What there is to stand on. */
export interface Ground {
  /** How high it is at a spot, for someone whose feet are at `near`; null where there is nothing within a step's reach, or something in the way. */
  height(x: number, z: number, near: number): number | null;
  /** The stair tread there, which runs along x. */
  tread?(x: number, z: number, near: number): Tread | null;
}

/** Where a foot stands: the ground under its ankle, which way it points (radians left of -z), how the ground rises along it and how it tips across. */
export class Print {
  readonly at = new THREE.Vector3(); yaw = 0; rise = 0; tip = 0;
  copy(p: Print): this { this.at.copy(p.at); this.yaw = p.yaw; this.rise = p.rise; this.tip = p.tip; return this; }
}

/** How far a foot is moved along itself to get it whole on one level. */
const SHUFFLE = [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12, 0.16, -0.16, 0.2, -0.2];
/** How far toes bend while they stay on the ground. */
const TOES = 38 * RAD;
const e = new THREE.Euler(0, 0, 0, 'YXZ'); const base = new THREE.Quaternion(); const px = new THREE.Quaternion(); const X = new THREE.Vector3(1, 0, 0); const a0 = new THREE.Vector3(); const a1 = new THREE.Vector3();

/** A foot on its print, toes up (pitch > 0, it stands on its heel) or heel up (it stands on the ball, at last on the tip): where the ankle gets and how the foot is turned. Returns how far the toes bend. */
export function plant(b: Build, side: 0 | 1, p: Print, pitch: number, ankle: V3, turn: Q): number {
  const m = side ? -1 : 1; base.setFromEuler(e.set(p.rise, p.yaw, p.tip)); let bend = 0;
  if (pitch >= 0) { a0.set(-b.heel.x * m, -b.heel.y, -b.heel.z).applyQuaternion(px.setFromAxisAngle(X, pitch)); ankle.set(b.heel.x * m, 0, b.heel.z).add(a0); }
  else {
    bend = Math.min(-pitch, TOES); a0.set((b.ball.x - b.toe.x) * m, b.ball.y - b.toe.y, b.ball.z - b.toe.z).applyQuaternion(px.setFromAxisAngle(X, pitch + bend));
    a1.set(-b.ball.x * m, -b.ball.y, -b.ball.z).applyQuaternion(px.setFromAxisAngle(X, pitch)); ankle.set(b.toe.x * m, 0, b.toe.z).add(a0).add(a1);
  }
  ankle.applyQuaternion(base).add(p.at); turn.copy(base).multiply(px.setFromAxisAngle(X, pitch)); return bend;
}

export class Foot {
  down = true;
  /** Where it stands or stood last, and where it goes. */
  readonly print = new Print(); readonly next = new Print();
  readonly ankle = new THREE.Vector3(); readonly turn = new THREE.Quaternion(); toes = 0; pitch = 0; yaw = 0; rise = 0; tip = 0;
  /** In the air: with the gait, setting itself down somewhere else, or off the ground altogether. */
  mode: 'walk' | 'step' | 'fly' = 'walk';
  /** How far through the air it is, 0..1; when in the round it was lifted. */
  s = 0; lifted = 0; long = 0.3; high = 0;
  /** As it was lifted: how far from where the gait would have it, or where from. */
  readonly off = new THREE.Vector3(); pitch0 = 0; yaw0 = 0; rise0 = 0; tip0 = 0; y0 = 0;
  /** Heel or toes still up from before, going down. */
  slip = 0; fixed = false; psi = 0;
}

/** Rounds a second at a speed, and for what share of one either foot is on the ground. */
export function rhythm(speed: number, crouch: number, stairs: number, run: number): { rate: number; up: number } {
  const free = speed <= 2.1 ? 1.25 + 1.25 * (speed / 2.1) ** 0.75 : 2.5 + 0.5 * (speed - 2.1) / 2.5; const steps = lerp(lerp(free, 1.6 * (0.55 + 0.45 * speed / 0.9), crouch), 2.5 * (0.5 + 0.5 * speed / 1.5), stairs);
  return { rate: Math.max(0.7, steps) / 2, up: lerp(lerp(lerp(0.575, 0.25, run), 0.62, crouch), 0.52, stairs) };
}

/** What walking looks like at one moment, in metres: a foot along the way from the body, to the right, above the ground, and its pitch. */
interface Wish { along: number; side: number; high: number; pitch: number }

export interface Stride {
  dt: number;
  /** The middle of the body over the ground it walks on. */
  root: V3;
  velocity: V3; heading: number;
  /** How fast it turns, radians a second. */
  spin: number;
  /** Where feet rest: half their distance, and how far they point outward. */
  wide: number; out: number;
  /** How far heels are off the ground at rest (radians, below nought). */
  heels: readonly [number, number];
}

/** Sets the feet: the one clock of walking. A foot that is down stays exactly where it is and rolls over heel, ball and toes; one in the air moves as people's do and comes down where the body will need it. */
export class Gait {
  /** 0..1: the left foot touches the ground at 0, the right one at a half. */
  phase = 0;
  moving = false;
  /** How much the body walks rather than stands, runs rather than walks, goes backward: 0..1. */
  going = 0; run = 0; back = 0;
  crouch = 0; stairs = false; airborne = false;
  /** How much it goes as one does on stairs, 0..1; upward 1, downward -1. */
  flight = 0; climb = 0;
  /** Which way it goes. */
  readonly way = new THREE.Vector3(0, 0, -1);
  speed = 0;
  /** The speed that feet in the air go by: it follows the real one a little later, so that nothing jumps when somebody sets off or stops. */
  pace = 0;
  readonly feet: readonly [Foot, Foot] = [new Foot(), new Foot()];
  /** A foot comes down; `weight` 1 for a walking step. */
  onStep?: (foot: 0 | 1, weight: number) => void;
  rate = 1; up = 0.575;
  /** How far ahead of the body each foot rests: whoever stops keeps one foot forward. */
  readonly ahead: [number, number] = [0.012, -0.012];
  private last: 0 | 1 = 0;
  private readonly buffer = new Float64Array(FOOT); private readonly wishes: Wish = { along: 0, side: 0, high: 0, pitch: 0 };

  constructor(private readonly build: Build, private readonly clips: Clips, private readonly ground: Ground) {}

  /** What share each recorded gait has. */
  share(name: GaitName): number { const c = this.crouch; const b = this.back * (1 - c); const r = this.run * (1 - c) * (1 - this.back); return name === 'crouch' ? c : name === 'back' ? b : name === 'run' ? r : 1 - c - b - r; }

  /** Lets the clock go on. */
  advance(dt: number, velocity: V3, backward: boolean): void {
    const speed = Math.hypot(velocity.x, velocity.z); this.speed = speed; const was = this.moving; this.moving = !this.airborne && speed > (was ? 0.22 : 0.4); if (speed > 0.15) this.way.set(velocity.x / speed, 0, velocity.z / speed);
    const toward = (v: number, to: number, time: number): number => v + (to - v) * (1 - Math.exp(-dt / time)); const near = (v: number, to: number): number => (Math.abs(v - to) < 0.002 ? to : v);
    this.run = near(toward(this.run, this.moving ? smoothstep(speed, 2.4, 4.0) * (1 - this.crouch) : 0, 0.10), 0); this.back = near(toward(this.back, backward ? 1 : 0, 0.10), 0); this.going = near(toward(this.going, this.moving ? smoothstep(speed, 0.1, 0.9) : 0, this.moving ? 0.09 : 0.13), 0);
    this.pace = was || !this.moving ? toward(this.pace, speed, 0.07) : speed; this.flight = near(toward(this.flight, this.stairs && this.moving ? 1 : 0, 0.12), 0); Object.assign(this, rhythm(this.pace, this.crouch, this.flight, this.run)); if (this.moving && was) this.phase = round(this.phase + dt * this.rate);
  }

  /** Both feet flat where they rest, at once. */
  reset(o: Stride): void {
    this.moving = false; this.walking = false; this.flight = 0; this.climb = 0; this.high = o.root.y; this.pace = 0; this.going = 0; this.run = 0; this.back = 0; this.phase = 0; this.ahead[0] = 0.012; this.ahead[1] = -0.012;
    for (const k of [0, 1] as const) { const f = this.feet[k]; this.rest(k, o, f.print); f.next.copy(f.print); f.down = true; f.slip = 0; f.pitch = o.heels[k]; f.toes = plant(this.build, k, f.print, f.pitch, f.ankle, f.turn); f.yaw = f.print.yaw; f.rise = f.print.rise; f.tip = f.print.tip; }
  }

  /** What the recorded gaits, mixed as they are now, have a foot do at `psi` of its round, if it leaves the ground at `lifted`. */
  private wish(k: 0 | 1, psi: number, lifted: number): Wish {
    const w = this.wishes; w.along = 0; w.side = 0; w.high = 0; w.pitch = 0; const D = this.pace / this.rate * lifted; const { leg } = this.build;
    for (const name of GAITS) {
      const share = this.share(name); if (share < 0.004) continue; const { speed, seconds, up, ahead } = this.clips.info(name); const L = speed * seconds * up;
      const at = psi < lifted ? psi / lifted * up : up + (psi - lifted) / (1 - lifted) * (1 - up); const f = this.clips.foot(name, at + 0.5 * k, k, this.buffer); const vigour = clamp(D / (L * leg), 0.25, 1);
      w.along += share * -f[2] * ahead / L * D; w.side += share * f[0] * leg; w.high += share * f[1] * leg * (0.45 + 0.55 * vigour); w.pitch += share * f[3] * (0.35 + 0.65 * vigour);
    }
    // Up stairs one steps farther ahead: the leg left behind lifts the body over the other one first.
    w.along += 0.09 * Math.max(0, this.climb);
    // Down stairs the foot left behind is already high up: it comes along low, its heel hardly raised.
    const low = Math.max(0, -this.climb); w.high *= 1 - 0.75 * low; w.pitch *= 1 - 0.45 * low; return w;
  }

  /** Where a foot rests when one stands. */
  private rest(k: 0 | 1, o: Stride, out: Print): void {
    const m = k ? 1 : -1; const c = Math.cos(o.heading); const s = Math.sin(o.heading); const x = m * o.wide; const z = -this.ahead[k]; out.yaw = o.heading - m * o.out; out.at.set(o.root.x + c * x + s * z, o.root.y, o.root.z - s * x + c * z); this.settle(out, o.root);
  }

  /** Lays a print on the ground: its height and slope, whole on a tread, not over an edge nor on top of a table. */
  private settle(p: Print, root: V3): void {
    const { ground, build } = this; p.rise = 0; p.tip = 0; const fx = -Math.sin(p.yaw); const fz = -Math.cos(p.yaw); const x = p.at.x; const z = p.at.z;
    const tread = ground.tread?.(x + fx * 0.06, z + fz * 0.06, root.y);
    if (tread) { const up = tread.up ?? -1; const ends = [z - build.heel.z * fz, z - build.toe.z * fz]; const low = Math.min(...ends); const high = Math.max(...ends); const from = tread.z0 + (up < 0 ? 0.03 : -0.03); const to = tread.z1 + (up < 0 ? 0.03 : -0.03); const by = high - low > to - from ? (from + to - low - high) / 2 : low < from ? from - low : high > to ? to - high : 0; p.at.z = z + by; p.at.y = tread.y; return; }
    // Whole on one level: not over an edge, a little to and fro if need be; and where there is nothing, or something in the way, closer to the body.
    let y: number | null = null; const near = root.y; const whole = (px: number, pz: number): number | null => { const h = ground.height(px, pz, near); if (h === null) return null; for (const d of [-build.heel.z, -build.toe.z]) { const g = ground.height(px + fx * d, pz + fz * d, near); if (g === null || Math.abs(g - h) > 0.075) return null; } return h; };
    for (const d of SHUFFLE) { p.at.x = x + fx * d; p.at.z = z + fz * d; y = whole(p.at.x, p.at.z); if (y !== null) break; }
    if (y === null) for (const close of [1, 0.6, 0.25, 0]) { p.at.x = root.x + (x - root.x) * close; p.at.z = root.z + (z - root.z) * close; y = ground.height(p.at.x, p.at.z, near); if (y !== null) break; }
    p.at.y = y ?? root.y; const at = (d: number, side: number): number => { const h = ground.height(p.at.x + fx * d - fz * side, p.at.z + fz * d + fx * side, root.y); return h === null || Math.abs(h - p.at.y) > 0.07 ? p.at.y : h; };
    const toe = at(0.17, 0); const heel = at(-0.05, 0); if (toe !== p.at.y || heel !== p.at.y) p.rise = Math.atan2(toe - heel, 0.22); const left = at(0, -0.05); const right = at(0, 0.05); if (left !== right) p.tip = Math.atan2(right - left, 0.10);
  }

  private take(f: Foot, mode: Foot['mode']): void { f.down = false; f.mode = mode; f.s = 0; f.fixed = false; f.pitch0 = f.pitch; f.yaw0 = f.yaw; f.rise0 = f.rise; f.tip0 = f.tip; f.y0 = f.print.at.y; f.off.copy(f.ankle); }
  private drop(k: 0 | 1, weight: number): void { const f = this.feet[k]; f.down = true; f.print.copy(f.next); this.last = k; if (weight > 0) this.onStep?.(k, weight); }

  /** Off the ground, or on it again. */
  fly(on: boolean, o: Stride): void {
    if (on === this.airborne) return; this.airborne = on;
    if (on) { for (const f of this.feet) if (f.down || f.mode !== 'fly') this.take(f, 'fly'); return; }
    // Down again: where the feet are; whoever goes fast lands on the one in front and goes on with the other.
    const front = this.speed > 1.2 ? (this.feet[0].ankle.clone().sub(this.feet[1].ankle).dot(this.way) > 0 ? 0 : 1) : -1;
    for (const k of [0, 1] as const) { const f = this.feet[k]; if (front >= 0 && k !== front) continue; f.next.at.set(f.ankle.x, o.root.y, f.ankle.z); f.next.yaw = f.yaw; this.settle(f.next, o.root); f.slip = f.pitch; this.drop(k, front >= 0 ? 1.4 : k ? 1.5 : 0); }
    if (front >= 0) { this.phase = round(0.04 + 0.5 * front); this.moving = this.walking = true; const f = this.feet[1 - front]; f.print.at.y = o.root.y; /* It left the ground up there, but goes on from down here. */ this.launch((1 - front) as 0 | 1, o, 0.54); f.lifted = 0.5; }
  }

  /** The foot leaves the ground with the gait, or goes on with it from wherever it is. */
  private launch(k: 0 | 1, o: Stride, psi: number): void {
    const f = this.feet[k]; this.take(f, 'walk'); f.lifted = Math.min(psi, this.up); f.psi = psi; f.long = psi; const w = this.wish(k, psi, f.lifted); const { way } = this; const c = Math.cos(o.heading); const s = Math.sin(o.heading);
    f.off.set(f.ankle.x - o.root.x - way.x * w.along - c * w.side, f.ankle.y - f.y0 - this.build.ankle - w.high, f.ankle.z - o.root.z - way.z * w.along + s * w.side); f.pitch0 = f.pitch - w.pitch;
  }

  /** Moves the feet to where they belong now. */
  place(o: Stride): void {
    const { feet, build } = this; const was = this.walking; this.walking = this.moving;
    if (o.dt > 0) { const slope = this.flight > 0 && this.speed > 0.3 ? clamp((o.root.y - this.high) / (this.speed * o.dt) * 2, -1, 1) : 0; this.climb += (slope * this.flight - this.climb) * (1 - Math.exp(-o.dt / 0.1)); } this.high = o.root.y;
    if (this.airborne) return;
    if (this.moving && !was) {
      // A foot already in the air goes on; else the one farther behind starts, soon after it would have left the ground.
      const air = feet.findIndex((f) => !f.down); const behind = (f: Foot): number => (f.ankle.x - o.root.x) * this.way.x + (f.ankle.z - o.root.z) * this.way.z; const d = behind(feet[0]) - behind(feet[1]); const first = (air >= 0 ? air : Math.abs(d) > 0.03 ? (d < 0 ? 0 : 1) : 1 - this.last) as 0 | 1;
      const psi = this.up + (1 - this.up) * (air >= 0 ? clamp(feet[air].s, 0.15, 0.7) : 0.32); this.phase = round(psi + 0.5 * first); this.launch(first, o, psi); const other = feet[1 - first]; other.psi = round(psi + 0.5); if (!other.down) this.launch((1 - first) as 0 | 1, o, other.psi); else other.slip = other.pitch - this.wish((1 - first) as 0 | 1, other.psi, this.up).pitch;
    }
    if (!this.moving && was) {
      // How far ahead of the body each foot is, the way the hips face. One stays there, the other comes up behind it.
      const at = feet.map((f) => -(f.ankle.x - o.root.x) * Math.sin(o.heading) - (f.ankle.z - o.root.z) * Math.cos(o.heading)); const stays = feet[0].down ? (feet[1].down && Math.abs(at[1]) < Math.abs(at[0]) ? 1 : 0) : 1; const a = clamp(at[stays], -0.11, 0.11); this.ahead[stays] = a; this.ahead[1 - stays] = Math.abs(a) < 0.03 ? -a : a > 0 ? a - 0.12 : a + 0.12;
    }
    if (!this.moving && was) for (const k of [0, 1] as const) { const f = feet[k]; if (!f.down) this.step(k, clamp((1 - f.s) * 0.34, 0.14, 0.3)); else f.slip = f.pitch - o.heels[k]; }
    for (const k of [0, 1] as const) { const f = feet[k]; f.slip *= Math.exp(-o.dt / 0.07); if (this.moving) this.walk(k, o); else this.stand(k, o); if (f.down) { f.toes = plant(build, k, f.print, f.pitch, f.ankle, f.turn); f.yaw = f.print.yaw; f.rise = f.print.rise; f.tip = f.print.tip; } }
  }
  private walking = false; private high = 0;

  private walk(k: 0 | 1, o: Stride): void {
    const f = this.feet[k]; const { build, way } = this; const psi = round(this.phase - 0.5 * k); const came = psi < f.psi - 0.3; const { psi: before } = f; f.psi = psi;
    if (!f.down && f.mode === 'walk' && came) { f.slip = 0; this.drop(k, 1 + 0.35 * this.run); }
    if (f.down) { if (psi >= this.up && (came || before < psi)) this.launch(k, o, psi); else { f.pitch = this.wish(k, psi, this.up).pitch + f.slip; return; } }
    const u = clamp((psi - f.long) / (1 - f.long), 0, 1); f.s = clamp((psi - f.lifted) / (1 - f.lifted), 0, 1); const w = ease(u); const c = Math.cos(o.heading); const s = Math.sin(o.heading);
    // Where it will come down: where the body will be then, and the foot from there.
    const end = this.wish(k, 0.9999, this.up); const left = (1 - psi) / this.rate; const down = f.next.at.y < f.print.at.y - 0.1 && this.stairs; const pitch1 = down ? -0.55 : end.pitch; const wx = way.x * end.along; const wz = way.z * end.along; const { side: side1, high: high1 } = end;
    const turn = clamp(o.spin * left, -0.5, 0.5); const c1 = Math.cos(o.heading + turn); const s1 = Math.sin(o.heading + turn); const x1 = o.root.x + o.velocity.x * left + wx + c1 * side1; const z1 = o.root.z + o.velocity.z * left + wz - s1 * side1;
    if (!f.fixed) {
      const n = f.next; n.yaw = o.heading + turn - (k ? 1 : -1) * 6 * RAD; n.rise = 0; n.tip = 0; n.at.set(0, 0, 0); plant(build, k, n, end.pitch, a2, q2); n.at.set(x1 - a2.x, o.root.y, z1 - a2.z); this.settle(n, o.root); if (u > 0.8) f.fixed = true;
    }
    plant(build, k, f.next, pitch1, a2, q2); const y1 = a2.y - f.next.at.y - build.ankle - high1; const ex = a2.x - x1; const ez = a2.z - z1;
    const n = this.wish(k, psi, f.lifted); const higher = f.next.at.y > f.y0; const ground = lerp(f.y0, f.next.at.y, higher ? ease(clamp(u / 0.62, 0, 1)) : ease(clamp((u - 0.02) / 0.78, 0, 1)));
    f.ankle.set(o.root.x + way.x * n.along + c * n.side + lerp(f.off.x, ex, w), ground + build.ankle + n.high + f.off.y * (1 - ease(clamp(u / 0.45, 0, 1))) + y1 * ease(clamp(u * 2 - 1, 0, 1)), o.root.z + way.z * n.along - s * n.side + lerp(f.off.z, ez, w));
    f.pitch = n.pitch + f.pitch0 * (1 - ease(clamp(u * 2.5, 0, 1))) + (pitch1 - end.pitch) * ease(clamp(u * 1.6 - 0.6, 0, 1)); this.airy(k, f, w, u);
    if (f.next.at.y !== f.y0) this.over(k, f, u); this.clear(k, f, ground);
  }

  /** Heel, ball and tip of the sole from the ankle. */
  private sole(k: 0 | 1, f: Foot): readonly [V3, V3, V3] {
    const { build: b } = this; const m = k ? -1 : 1; const [heel, ball, tip] = SOLE; heel.set(b.heel.x * m, b.heel.y, b.heel.z).applyQuaternion(f.turn); a1.set(b.ball.x * m, b.ball.y, b.ball.z).applyQuaternion(f.turn); px.copy(f.turn).multiply(q3.setFromAxisAngle(X, f.toes));
    ball.set(0, -b.ankle - b.ball.y, 0).applyQuaternion(px).add(a1); tip.set((b.toe.x - b.ball.x) * m, b.toe.y - b.ball.y, b.toe.z - b.ball.z).applyQuaternion(px).add(a1); return SOLE;
  }
  /** Never through the ground: up by as much as heel, ball or tip would be under it. */
  private clear(k: 0 | 1, f: Foot, ground: number): void { let low = 0; for (const p of this.sole(k, f)) low = Math.min(low, p.y); f.ankle.y = Math.max(f.ankle.y, ground - low); }
  /** Over the edges of stairs, which lie on one slope. */
  private over(k: 0 | 1, f: Foot, u: number): void {
    const { ground } = this; const n = f.next.at; const p = f.print.at; const tread = ground.tread?.(n.x, n.z, n.y) ?? ground.tread?.(p.x, p.z, p.y); if (!tread) return; const up = tread.up ?? -1; const deep = tread.z1 - tread.z0; const edge = up > 0 ? tread.z0 : tread.z1; let lift = 0;
    const most = Math.max(n.y, p.y) + 0.03; // No edge on the way lies higher than both ends of it.
    for (const q of this.sole(k, f)) lift = Math.max(lift, Math.min(most, tread.y + 0.012 + (f.ankle.z + q.z - edge) * up * STEEP(tread, deep)) - f.ankle.y - q.y); f.ankle.y += lift * smoothstep(u, 0, 0.2) * (1 - smoothstep(u, 0.8, 1));
  }

  /** A foot in the air: turned on the way from one print to the next, its toes easing back. */
  private airy(k: 0 | 1, f: Foot, w: number, u: number): void {
    f.yaw = f.yaw0 + wrap(f.next.yaw - f.yaw0) * w; f.rise = lerp(f.rise0, f.next.rise, w); f.tip = lerp(f.tip0, f.next.tip, w); f.turn.setFromEuler(e.set(f.rise, f.yaw, f.tip)).multiply(px.setFromAxisAngle(X, f.pitch)); f.toes = lerp(clamp(-f.pitch, 0, TOES), 0.12, ease(clamp(u * 2, 0, 1))) * (1 - ease(clamp(u * 4 - 3, 0, 1))) + ease(clamp(u * 4 - 3, 0, 1)) * clamp(-f.pitch, 0, TOES); void k;
  }

  /** Sets a foot down at its place by itself. */
  private step(k: 0 | 1, long: number): void { const f = this.feet[k]; const high = f.ankle.y - f.print.at.y - this.build.ankle; this.take(f, 'step'); f.long = long; f.high = clamp(0.05 - high, 0.012, 0.045); }

  private stand(k: 0 | 1, o: Stride): void {
    const f = this.feet[k]; const other = this.feet[1 - k]; const { build } = this;
    if (f.down) {
      f.pitch = o.heels[k] + f.slip; this.rest(k, o, spare); const off = Math.hypot(spare.at.x - f.print.at.x, spare.at.z - f.print.at.z); const askew = Math.abs(wrap(spare.yaw - f.print.yaw));
      // One foot at a time, the worse one first.
      const bad = off / 0.08 + askew / (24 * RAD); if (bad <= 1 || !other.down) return; this.rest((1 - k) as 0 | 1, o, spare); const worse = Math.hypot(spare.at.x - other.print.at.x, spare.at.z - other.print.at.z) / 0.08 + Math.abs(wrap(spare.yaw - other.print.yaw)) / (24 * RAD); if (worse > bad && k === 0) return; this.step(k, 0.30); return;
    }
    if (f.mode !== 'step') this.step(k, 0.25);
    f.s = Math.min(1, f.s + o.dt / f.long); const w = ease(f.s); if (f.s < 0.85 || !f.fixed) { this.rest(k, o, f.next); f.fixed = f.s > 0.8; } plant(build, k, f.next, o.heels[k], a2, q2);
    f.ankle.lerpVectors(f.off, a2, w); f.ankle.y += f.high * Math.sin(Math.PI * f.s); f.pitch = lerp(f.pitch0, o.heels[k], ease(clamp(f.s * 1.7, 0, 1))) - 0.32 * Math.sin(Math.PI * f.s) * (1 - f.s) * (f.high / 0.045); this.airy(k, f, w, f.s); this.clear(k, f, lerp(f.y0, f.next.at.y, w));
    if (f.s >= 1) { f.slip = 0; f.pitch = o.heels[k]; this.drop(k, 0.45); }
  }
}
const a2 = new THREE.Vector3(); const q2 = new THREE.Quaternion(); const q3 = new THREE.Quaternion(); const spare = new Print();
const SOLE: readonly [V3, V3, V3] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; const STEEP = (t: Tread, deep: number): number => (t.rise ?? 0.1765) / deep;
