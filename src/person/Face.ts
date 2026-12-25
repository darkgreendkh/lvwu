import * as THREE from 'three';
import { CHEST, HEAD, joint, type Figure } from './rig';

type V3 = THREE.Vector3;
const X = new THREE.Vector3(1, 0, 0); const Y = new THREE.Vector3(0, 1, 0);
const EYES = ['L', 'R'].map((s) => ({ eye: joint(`eye${s}`), lid: joint(`lid${s}`) })); const TAIL = [1, 2, 3, 4].map((i) => joint(`tail${i}`));
/** How far an upper lid turns until the eye is shut. */
const SHUT = 0.62;
/** How long a blink takes to fall and to rise, seconds. */
const FALL = 0.07; const RISE = 0.14;
const STEP = 1 / 120;
/** The most a ponytail bends from one piece to the next. */
const FOLD = 0.44;
/** The head as a ball for the hair to lie on: its radius, and its middle from where the hair is tied, metres. */
const SKULL = 0.112; const MIDDLE = new THREE.Vector3(0, 0.055, -0.105);

/** What moves by itself on a head: lids that blink, eyes that wander a little, a ponytail that swings. */
export class Face {
  private readonly points: V3[] = TAIL.concat(0).map(() => new THREE.Vector3()); private readonly before: V3[] = this.points.map(() => new THREE.Vector3()); private hangs = false;
  private readonly rest: V3[]; private readonly long: number;
  private wait = 2; private blink = -1; private glance = 1; private readonly eyes = { x: 0, y: 0 }; private readonly look = { x: 0, y: 0 };

  constructor(private readonly figure: Figure) {
    const { rest } = figure.build; this.rest = TAIL.map((j) => rest[j]); const last = this.rest[3].clone().multiplyScalar(2).sub(this.rest[2]); this.rest.push(last); this.long = this.rest[0].distanceTo(this.rest[1]);
  }

  /** `scarf`: a thick thing round the neck keeps the hair off it. */
  update(dt: number, scarf: boolean): void { this.see(dt); this.swing(dt, scarf ? 0.045 : 0); }

  private see(dt: number): void {
    const { figure, eyes, look } = this; this.wait -= dt; if (this.wait < 0 && this.blink < 0) { this.blink = 0; this.wait = 2.2 + Math.random() * 3.6; } if (this.blink >= 0) { this.blink += dt; if (this.blink > FALL + RISE) this.blink = -1; }
    const shut = this.blink < 0 ? 0 : this.blink < FALL ? this.blink / FALL : 1 - (this.blink - FALL) / RISE; this.glance -= dt; if (this.glance < 0) { this.glance = 0.6 + Math.random() * 2.4; look.x = (Math.random() - 0.5) * 0.10; look.y = (Math.random() - 0.5) * 0.05; }
    const t = 1 - Math.exp(-dt / 0.02); eyes.x += (look.x - eyes.x) * t; eyes.y += (look.y - eyes.y) * t; const head = figure.skin[HEAD];
    for (const { eye, lid } of EYES) { for (const j of [eye, lid]) figure.follow(j); figure.skin[eye].copy(head).multiply(q0.setFromAxisAngle(Y, eyes.x)).multiply(q0.setFromAxisAngle(X, eyes.y)); figure.skin[lid].copy(head).multiply(q0.setFromAxisAngle(X, -SHUT * shut + eyes.y * 0.5)); }
  }

  /** A string of beads: each falls, is pulled back to its place in the string, and stays off neck and back. */
  private swing(dt: number, thick: number): void {
    const { figure, points, before, rest, long } = this; const { skin, at, build } = figure; const root = figure.carry(HEAD, rest[0], a0); const far = points[0].distanceTo(root) > 0.8;
    if (!this.hangs || far) { points.forEach((p, i) => { figure.carry(HEAD, rest[i], p); before[i].copy(p); }); this.hangs = true; }
    // Up and down most of it goes with the head: one falls faster here than hair would.
    const rise = (root.y - points[0].y) * 0.6; for (let i = 0; i < 5; i++) { points[i].y += rise; before[i].y += rise; }
    q1.copy(skin[CHEST]).conjugate(); from.copy(points[0]); figure.carry(HEAD, a1.copy(rest[0]).add(MIDDLE), skull);
    for (let left = Math.min(dt, 0.1), all = left; left > 1e-6;) {
      const h = Math.min(left, STEP); left -= h; points[0].copy(from).lerp(root, 1 - left / all); const keep = Math.exp(-h * 6);
      for (let i = 1; i < 5; i++) {
        const p = points[i]; const w = before[i]; a1.copy(p).sub(w).multiplyScalar(keep); w.copy(p); p.add(a1); p.y -= 9.8 * h * h;
        // Tied hair stands away from the head a little before it hangs.
        figure.carry(HEAD, rest[i], a1); p.lerp(a1, (i === 1 ? 9 : 0.8) * h);
      }
      for (let n = 0; n < 10; n++) for (let i = 1; i < 5; i++) {
        const p = points[i]; a1.copy(p).sub(at[CHEST]).applyQuaternion(q1).add(build.rest[CHEST]); const back = 0.106 + thick * THREE.MathUtils.smoothstep(a1.y, 1.30, 1.38) + 0.006 * (1.45 - a1.y) / 0.1; if (a1.z < back && Math.abs(a1.x) < 0.2) { a1.z = back; p.copy(a1).sub(build.rest[CHEST]).applyQuaternion(skin[CHEST]).add(at[CHEST]); }
        // It lies on the head when that is bent.
        a1.copy(p).sub(skull); if (a1.length() < SKULL) { a1.setLength(SKULL); p.copy(skull).add(a1); }
        a1.copy(p).sub(points[i - 1]); a1.setLength(long); p.copy(points[i - 1]).add(a1);
        // So much hair together bends in one curve and does not fold.
        if (i > 1) { a2.copy(points[i - 1]).sub(points[i - 2]).normalize(); a1.normalize(); const bent = a2.angleTo(a1); if (bent > FOLD) { axis.crossVectors(a2, a1); if (axis.lengthSq() > 1e-10) { a1.copy(a2).applyAxisAngle(axis.normalize(), FOLD); p.copy(points[i - 1]).addScaledVector(a1, long); } } }
      }
    }
    TAIL.forEach((j, i) => { a1.copy(rest[i + 1]).sub(rest[i]).normalize().applyQuaternion(skin[HEAD]); a2.copy(points[i + 1]).sub(points[i]).normalize(); skin[j].setFromUnitVectors(a1, a2).multiply(skin[HEAD]); at[j].copy(points[i]); });
  }
}
const q0 = new THREE.Quaternion(); const q1 = new THREE.Quaternion(); const a0 = new THREE.Vector3(); const a1 = new THREE.Vector3(); const a2 = new THREE.Vector3(); const from = new THREE.Vector3(); const axis = new THREE.Vector3(); const skull = new THREE.Vector3();
