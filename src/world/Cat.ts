import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { expandHouse } from '../layout/house';
import { BONES, CatBody, REST_HEAD, bindSkin } from './CatBody';
import { CatMind } from './CatMind';
import type { RoomId } from './rooms';
import { hitbox } from './hitbox';

const SHELLS = 16;
/** Length of its coat, metres. */
const COAT = 0.0085;
const PETTED = 9;
/** Its feet stand this much above the floor's plan height. */
const FLOOR = 0.302;
/** The middles of its eyes at rest and how big they are (`head` in blender/extras.py). */
const EYES = [1, -1].map((s) => REST_HEAD.clone().add(new THREE.Vector3(0.0168 * s, -0.0797 * 0.0240 + 0.9968 * 0.0035, -0.9968 * 0.0240 - 0.0797 * 0.0035).multiplyScalar(1.06)));
const EYE = 0.0118 * 1.06 * 1.03;

export interface CatSpot { at: [number, number, number]; turn: number; awake: boolean; room: RoomId; /** Whether it keeps to the hearth. */ cosy: boolean }

/** At night it sleeps, by the fire when that burns, else on the bench at the foot of the bed. By day it is up and about in the hall. */
export function catSpot(o: { fire: boolean; night: boolean; fall: boolean }): CatSpot {
  const cosy = o.fire || o.fall;
  if (o.night) return cosy ? { at: [-4.62, 0.325, 0.98], turn: -0.68, awake: false, room: 'hall', cosy } : { at: [-3.62, 3.76, -2.3], turn: -1.7, awake: false, room: 'bed', cosy };
  return { at: [-1.55, FLOOR, 3.0], turn: Math.PI - 0.25, awake: true, room: 'hall', cosy };
}

/** The house cat, a ginger tabby. At night it sleeps; by day it goes where it likes. Stroked, it purrs. */
export class Cat implements Interactable {
  readonly group = new THREE.Group();
  readonly object = hitbox([0.40, 0.36, 0.50], { x: 0, y: 0.17, z: -0.02 });
  readonly materials: THREE.MeshStandardMaterial[] = [];
  readonly mind = new CatMind();
  spot: CatSpot = catSpot({ fire: false, night: false, fall: false });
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

  constructor(asleep: THREE.Object3D, awake: THREE.Object3D) {
    let plain: THREE.MeshStandardMaterial | null = null;
    for (const [pose, node] of [['asleep', asleep], ['awake', awake]] as const) {
      const parts: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh); });
      for (const p of parts) {
        const m = p.material as THREE.MeshStandardMaterial;
        if (!this.materials.includes(m)) this.materials.push(m);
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
    if (spot.awake) { this.mind.settle(spot.cosy); this.hold(); } else { this.group.position.set(...spot.at); this.group.rotation.y = spot.turn; }
  }

  prompt(): string { return '摸摸猫'; }
  interact(): void { this.stroked = PETTED; if (this.spot.awake) this.mind.pet(PETTED); this.onPet?.(this.spot.awake); }
  /** 0..1: how loudly it purrs. */
  get purr(): number { return Math.min(1, this.stroked / 2); }

  /** Puts skin, face and shade where its mind has got to. */
  private hold(): void {
    const { mind, body, group } = this; body.solve(mind.pose, mind.motion);
    this.bones.forEach((b, i) => { b.matrix.copy(body.bones[i]); b.matrixWorldNeedsUpdate = true; }); this.face.matrix.copy(body.bones[4]); this.face.matrixWorldNeedsUpdate = true;
    const { x, y: z } = mind.at; const rug = this.rugs.reduce((m, r) => Math.max(m, r.base[1] - 0.3 < 0.1 ? Math.min(1, Math.max(0, Math.min(r.size[0] / 2 - Math.abs(x - r.base[0]), r.size[2] / 2 - Math.abs(z - r.base[2])) / 0.12 + 0.5)) * r.size[1] : 0), 0);
    group.position.set(x, FLOOR + rug, z); group.rotation.y = mind.yaw;
    this.shade.material.uniforms.low.value = THREE.MathUtils.clamp((0.205 - mind.pose.hipY) / 0.12, 0, 1);
  }

  /** Returns whether the sun's shadows have changed: on the move it throws none, they would lag behind. */
  update(dt: number, eye: THREE.Vector3, inSight: boolean): boolean {
    this.time += dt; this.stroked = Math.max(0, this.stroked - dt);
    const { mind, spot } = this; const near = eye.y > 0.3 && eye.y < 3.1;
    if (spot.awake) mind.update(dt, near ? { x: eye.x, z: eye.z, up: eye.y - FLOOR } : null);
    let changed = false; const throws = !spot.awake || mind.settled;
    for (const c of this.coats) if (c.castShadow !== throws) { c.castShadow = throws; changed = spot.awake; }
    const far = eye.distanceTo(this.group.position);
    this.group.visible = inSight && far < 16;
    if (spot.awake) { if (this.group.visible) this.hold(); else { this.group.position.x = mind.at.x; this.group.position.z = mind.at.y; } }
    if (!this.group.visible) return changed;
    // From across the room its hairs are finer than a dot.
    const skins = far > 7 ? 4 : far > 3.2 ? 9 : SHELLS;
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
