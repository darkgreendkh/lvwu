import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { expandHouse } from '../layout/house';
import { snowDepth } from '../outdoors/terrain';
import { roams } from '../render/surfaces';
import { BONES, CatBody, REST_HEAD, bindSkin } from './CatBody';
import { CatMind } from './CatMind';
import { footing, isOut, onBoards } from './CatWalk';
import type { RoomId } from './rooms';
import { hitbox } from './hitbox';

const SHELLS = 16;
/** Length of its coat, metres. */
const COAT = 0.0085;
const PETTED = 9;
/** How thick snow lies on boards (blender/snow.py), and what share of any snow a paw goes down. */
export const BOARD_SNOW = 0.07; const SINKS = 0.3;
/** The middles of its eyes at rest and how big they are (`head` in blender/extras.py). */
const EYES = [1, -1].map((s) => REST_HEAD.clone().add(new THREE.Vector3(0.0168 * s, -0.0797 * 0.0240 + 0.9968 * 0.0035, -0.9968 * 0.0240 - 0.0797 * 0.0035).multiplyScalar(1.06)));
const EYE = 0.0118 * 1.06 * 1.03;

export interface CatSpot { at: [number, number, number]; turn: number; awake: boolean; room: RoomId; /** 0..1: how gladly it goes out. */ outing: number; /** Whether it keeps to the hearth. */ cosy: boolean }

/** At night it sleeps, by the fire when that burns, else on the bench at the foot of the bed. By day it is up and about, in the hall and out of doors. */
export function catSpot(o: { fire: boolean; night: boolean; fall: boolean; snow: boolean }): CatSpot {
  const cosy = o.fire || o.fall; const outing = o.night || o.fall ? 0 : o.snow ? 0.5 : 1;
  if (o.night) return cosy ? { at: [-4.62, 0.325, 0.98], turn: -0.68, awake: false, room: 'hall', cosy, outing } : { at: [-3.62, 3.76, -2.3], turn: -1.7, awake: false, room: 'bed', cosy, outing };
  return { at: [-1.55, 0.302, 3.0], turn: Math.PI - 0.25, awake: true, room: 'hall', cosy, outing };
}

/** The house cat, a ginger tabby. At night it sleeps; by day it goes where it likes. Stroked, it purrs. */
export class Cat implements Interactable {
  readonly group = new THREE.Group();
  readonly object = hitbox([0.40, 0.36, 0.50], { x: 0, y: 0.17, z: -0.02 });
  readonly materials: THREE.MeshStandardMaterial[] = [];
  readonly mind = new CatMind();
  spot: CatSpot = catSpot({ fire: false, night: false, fall: false, snow: false });
  /** Snow lies out there. */
  snow = false;
  /** Whether there is a sun to throw shadows. */
  sunny = true;
  private readonly air = { out: { value: 0 }, open: { value: 1 } };
  private readonly u = { breath: { value: 0 }, coat: { value: COAT } };
  private readonly furs: THREE.InstancedBufferGeometry[] = [];
  private readonly coats: THREE.Mesh[] = [];
  /** Eyes, nose and whiskers go with the head. */
  private readonly face = new THREE.Group();
  private readonly shut: THREE.Mesh;
  private readonly body = new CatBody();
  private readonly bones = Array.from({ length: BONES }, () => new THREE.Bone());
  private readonly skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly poses: Record<'asleep' | 'awake', THREE.Group> = { asleep: new THREE.Group(), awake: new THREE.Group() };
  private readonly rugs = expandHouse().furniture.filter((f) => f.type === 'rug');
  private time = 0;
  private stroked = 0;
  private blink = 0; private blinkAt = 3;
  /** Told when it is stroked: `awake` cats may answer. */
  onPet?: (awake: boolean) => void;
  /** A forepaw comes down in the snow. */
  onPaw?: (at: THREE.Vector3, yaw: number) => void;
  private readonly lifted = [false, false];

  constructor(asleep: THREE.Object3D, awake: THREE.Object3D) {
    let plain: THREE.MeshStandardMaterial | null = null;
    for (const [pose, node] of [['asleep', asleep], ['awake', awake]] as const) {
      const parts: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh); });
      for (const p of parts) {
        const m = p.material as THREE.MeshStandardMaterial;
        if (!this.materials.includes(m)) { this.materials.push(m); if (pose === 'awake') roams(m, this.air); }
        if (m.name !== 'fur') { (pose === 'awake' ? this.face : this.poses.asleep).add(p); p.position.set(0, 0, 0); p.castShadow = false; continue; }
        plain = m; this.poses[pose].add(this.grow(p.geometry, m, pose === 'awake'));
      }
    }
    for (const o of [this.face, ...this.bones]) o.matrixAutoUpdate = false;
    // Balls in the colour of its lids, just in front of the eyes: there only while they are closed.
    this.shut = new THREE.Mesh(lids(), plain ?? undefined); this.shut.visible = false; this.shut.receiveShadow = true; this.face.add(this.shut);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.84).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { low: { value: 0 } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // The lower it is, the darker and narrower the shade beneath.
      fragmentShader: 'uniform float low; varying vec2 vAt; void main() { float r = length(vAt * vec2(1.0, mix(1.0, 1.25, low))); gl_FragColor = vec4(0.0, 0.0, 0.0, mix(0.30, 0.52, low) * pow(max(0.0, 1.0 - r), 1.6)); }',
    }));
    this.shade.position.set(0, 0.003, 0.01); this.shade.renderOrder = 1;
    this.poses.awake.add(this.face, ...this.bones, this.shade);
    this.group.add(this.poses.asleep, this.poses.awake, this.object);
    this.hold();
  }

  /** Many thin skins one over the other, each with fewer and finer hairs. `moves`: hung on the bones. */
  private grow(geometry: THREE.BufferGeometry, base: THREE.MeshStandardMaterial, moves: boolean): THREE.Mesh {
    const m = base.clone(); m.name = 'fur'; m.userData = { ...base.userData };
    const { onBeforeCompile } = base; const key = base.customProgramCacheKey.call(base);
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r);
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute float skin; uniform float breath; uniform float coat; varying vec3 vRest; varying float vSkin;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vRest = position; vSkin = skin;
          // Sides rise and fall with the breath; hairs lie back, the more the longer they are.
          transformed += normal * breath * ${moves ? '0.0018 * smoothstep(0.12, 0.17, position.y) * smoothstep(-0.14, -0.08, position.z)' : '0.0035 * smoothstep(0.02, 0.07, position.y)'};
          transformed += (normal * (1.0 - 0.30 * skin) + vec3(0.0, -0.30, 0.42) * skin) * coat * skin * color.a;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vRest; varying float vSkin;
          float hash31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          // Hairs stand in tufts; each has a lighter tip.
          vec3 cell = vRest * 1180.0; vec3 id = floor(cell); float hair = hash31(id); float tuft = hash31(floor(vRest * 330.0) + 7.0); float tall = hair * 0.72 + tuft * 0.28;
          if (vSkin > 0.0 && (tall < vSkin * 0.90 || length(fract(cell) - 0.5) > 0.82 - 0.40 * vSkin)) discard;
          diffuseColor.rgb *= mix(0.62, 1.42, vSkin) * (0.80 + 0.26 * hair + 0.14 * tuft);`);
    };
    m.customProgramCacheKey = () => `${key}-coat-${moves}`;
    this.materials.push(m);
    const g = new THREE.InstancedBufferGeometry(); g.index = geometry.index; for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name, a);
    g.setAttribute('skin', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, i) => i / (SHELLS - 1)), 1)); g.instanceCount = SHELLS;
    let fur: THREE.Mesh;
    if (moves) {
      const { skinIndex, skinWeight } = bindSkin(g.getAttribute('position') as THREE.BufferAttribute, g.index!);
      g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
      const s = new THREE.SkinnedMesh(g, m); s.bind(this.skeleton, new THREE.Matrix4()); fur = s; this.coats.push(s);
    } else fur = new THREE.Mesh(g, m);
    // Its bounds are those of its rest.
    fur.frustumCulled = false; fur.castShadow = fur.receiveShadow = true;
    this.furs.push(g);
    return fur;
  }

  /** Moves it to where it belongs in this scene. */
  settle(spot: CatSpot): void {
    this.spot = spot; this.stroked = 0;
    this.poses.asleep.visible = !spot.awake; this.poses.awake.visible = spot.awake;
    if (spot.awake) { this.mind.settle(spot.cosy, spot.outing); this.hold(); } else { this.group.position.set(...spot.at); this.group.rotation.set(0, spot.turn, 0); }
  }

  prompt(): string { return '摸摸猫'; }
  interact(): void { this.stroked = PETTED; if (this.spot.awake) this.mind.pet(PETTED); this.onPet?.(this.spot.awake); }
  /** 0..1: how loudly it purrs. */
  get purr(): number { return Math.min(1, this.stroked / 2); }

  /** Where its paws come to stand: on the floor, or a little way down in the snow. */
  private level(x: number, z: number): number {
    if (!this.snow || !isOut(z)) return footing(x, z);
    return footing(x, z) + (onBoards(x, z) ? BOARD_SNOW * THREE.MathUtils.smoothstep(z, 4.0, 4.2) : snowDepth(x, z)) * (1 - SINKS);
  }

  /** Lays it along the ground: up a step the breast goes first, and every paw finds its own footing. Across an edge it crouches, or its legs would be too short. */
  private stand(): void {
    const { mind, group, body } = this; const { x, y: z } = mind.at; const { under } = mind.motion; const [fx, fz] = [-Math.sin(mind.yaw), -Math.cos(mind.yaw)];
    const about = (ahead: number): number => [-0.09, -0.045, 0, 0.045, 0.09].reduce((s, d) => s + this.level(x + fx * (ahead + d), z + fz * (ahead + d)), 0) / 5;
    const fore = about(0.095); const hind = about(-0.105); const pitch = THREE.MathUtils.clamp(Math.atan2(fore - hind, 0.2), -0.5, 0.5); const y = (fore + hind) / 2 - Math.abs(fore - hind) * 0.4;
    group.position.set(x, y, z); group.rotation.set(pitch, mind.yaw, 0, 'YXZ');
    const [sin, cos] = [Math.sin(pitch), Math.cos(pitch)];
    body.feet.forEach((f, k) => { const back = f.z * cos; under[k] = THREE.MathUtils.clamp((this.level(x - fz * f.x - fx * back, z + fx * f.x - fz * back) - y + f.z * sin) / cos, -0.09, 0.09); });
  }

  /** Puts skin, face and shade where its mind has got to. */
  private hold(): void {
    const { mind, body, group, air, shade } = this; const { x, y: z } = mind.at; const near = z > 3.4;
    if (near) this.stand(); else {
      const rug = this.rugs.reduce((m, r) => Math.max(m, r.base[1] - 0.3 < 0.1 ? Math.min(1, Math.max(0, Math.min(r.size[0] / 2 - Math.abs(x - r.base[0]), r.size[2] / 2 - Math.abs(z - r.base[2])) / 0.12 + 0.5)) * r.size[1] : 0), 0);
      group.position.set(x, footing(x, z) + rug, z); group.rotation.set(0, mind.yaw, 0, 'YXZ'); mind.motion.under.fill(0);
    }
    body.solve(mind.pose, mind.motion);
    this.bones.forEach((b, i) => { b.matrix.copy(body.bones[i]); b.matrixWorldNeedsUpdate = true; }); this.face.matrix.copy(body.bones[4]); this.face.matrixWorldNeedsUpdate = true;
    shade.material.uniforms.low.value = THREE.MathUtils.clamp((0.205 - mind.pose.hipY) / 0.12, 0, 1);
    // Over the snow, which its paws sink into.
    shade.position.y = this.snow && z > 4 ? 0.07 * SINKS + 0.004 : 0.003;
    air.out.value = THREE.MathUtils.smoothstep(z, 3.45, 4.5); air.open.value = 0.42 + 0.44 * THREE.MathUtils.smoothstep(z, 4, 8);
    if (this.snow && z > 4) this.tread();
  }

  private tread(): void {
    const { body, mind, group, lifted } = this;
    [0, 2].forEach((k, i) => {
      const up = body.feet[k].y - mind.motion.under[k] > 0.018;
      if (lifted[i] && !up && mind.at.y > 4.25 && mind.motion.going > 0.3) { group.updateMatrixWorld(); const p = body.feet[k].clone().applyMatrix4(group.matrixWorld); p.y = this.level(p.x, p.z) + 0.07 * SINKS; this.onPaw?.(p, mind.yaw); }
      lifted[i] = up;
    });
  }

  /** Returns whether the sun's shadows have changed: on the move it throws them only in the sun and close by, since each step then costs a new picture of them. */
  update(dt: number, eye: THREE.Vector3, inSight: boolean): boolean {
    this.time += dt; this.stroked = Math.max(0, this.stroked - dt);
    const { mind, spot } = this; const up = eye.y - this.group.position.y; const near = up > -0.7 && up < 2.8;
    if (spot.awake) mind.update(dt, near ? { x: eye.x, z: eye.z, up } : null);
    const far = eye.distanceTo(this.group.position);
    let changed = false; const goes = spot.awake && !mind.settled; const throws = !goes || mind.out && this.sunny && far < 11;
    for (const c of this.coats) if (c.castShadow !== throws) { c.castShadow = throws; changed = spot.awake; }
    if (goes && throws) changed = true;
    const { out } = mind; this.group.visible = spot.awake && out ? far < 45 : inSight && far < 16;
    if (spot.awake) { if (this.group.visible) this.hold(); else { this.group.position.x = mind.at.x; this.group.position.z = mind.at.y; } }
    if (!this.group.visible) return changed;
    // From across the room its hairs are finer than a dot.
    const skins = far > 18 ? 2 : far > 7 ? 4 : far > 3.2 ? 9 : SHELLS;
    for (const f of this.furs) f.instanceCount = skins;
    // Skins farther apart must still reach the ends of the hairs.
    this.u.coat.value = COAT * (SHELLS - 1) / Math.max(1, skins - 1) * (skins === SHELLS ? 1 : 0.92);
    this.u.breath.value = Math.sin(this.time * (spot.awake ? 2.1 : 1.55)) + 0.35 * Math.sin(this.time * 88) * this.purr * 0.4;
    // It blinks; when it is content, slowly and for long.
    this.blinkAt -= dt; this.blink -= dt;
    if (this.blinkAt < 0) { const content = this.stroked > 0 || mind.doing === 'lie' && mind.resting; this.blink = content ? 0.9 + Math.random() * 2.2 : 0.13; this.blinkAt = this.blink + (content ? 1.2 + Math.random() * 3 : 2.5 + Math.random() * 6); }
    this.shut.visible = spot.awake && (this.blink > 0 || mind.motion.wash > 0.5);
    return changed;
  }
}

function lids(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(EYE, 32, 20); const both = new THREE.BufferGeometry(); const pos: number[] = []; const nor: number[] = []; const index: number[] = []; const p = g.getAttribute('position'); const n = g.getAttribute('normal');
  EYES.forEach((e, k) => { for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + e.x, p.getY(i) + e.y, p.getZ(i) + e.z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); } for (const i of g.index!.array) index.push(i + k * p.count); });
  both.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); both.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); both.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  both.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => [0.46, 0.25, 0.12, 1]).flat(), 4)); both.setIndex(index);
  return both;
}
