import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import type { RoomId } from './rooms';
import { hitbox } from './hitbox';

const SHELLS = 16;
/** Length of its coat, metres. */
const COAT = 0.0075;
const PETTED = 9;
/** Where the head turns, sitting. */
const NECK = new THREE.Vector3(0, 0.268, -0.048);

export interface CatSpot { at: [number, number, number]; turn: number; awake: boolean; room: RoomId }

/** Where it lies: by the fire when that burns, on the bench at the foot of the bed at night, else in the light by the big window. */
export function catSpot(o: { fire: boolean; night: boolean; fall: boolean; lamps: boolean }): CatSpot {
  if (o.night && !o.fire) return { at: [-3.62, 3.76, -2.3], turn: -1.7, awake: false, room: 'bed' };
  if (o.fire) return { at: [-4.62, 0.325, 0.98], turn: -0.68, awake: false, room: 'hall' };
  if (o.fall) return { at: [-4.62, 0.325, 0.98], turn: -0.68, awake: false, room: 'hall' };
  return { at: [-1.55, 0.302, 3.0], turn: o.lamps ? Math.PI + 0.5 : Math.PI - 0.25, awake: true, room: 'hall' };
}

/** The house cat, a ginger tabby. It sleeps, or sits and looks about; stroked, it purrs. */
export class Cat implements Interactable {
  readonly group = new THREE.Group();
  readonly object = hitbox([0.46, 0.34, 0.46], { x: 0, y: 0.14, z: 0 });
  readonly materials: THREE.MeshStandardMaterial[] = [];
  spot: CatSpot = catSpot({ fire: false, night: false, fall: false, lamps: false });
  private readonly u = { breath: { value: 0 }, look: { value: 0 }, nod: { value: 0 }, coat: { value: COAT }, shells: { value: SHELLS } };
  private readonly furs: THREE.InstancedMesh[] = [];
  private readonly face = new THREE.Group();
  private readonly poses: Record<'asleep' | 'awake', THREE.Group> = { asleep: new THREE.Group(), awake: new THREE.Group() };
  private time = 0;
  private wish = 0;
  private until = 0;
  private stroked = 0;
  /** Told when it is stroked: `awake` cats may answer. */
  onPet?: (awake: boolean) => void;

  constructor(asleep: THREE.Object3D, awake: THREE.Object3D) {
    for (const [pose, node] of [['asleep', asleep], ['awake', awake]] as const) {
      const parts: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh); });
      for (const p of parts) {
        const m = p.material as THREE.MeshStandardMaterial;
        if (!this.materials.includes(m)) this.materials.push(m);
        if (m.name !== 'fur') { (pose === 'awake' ? this.face : this.poses.asleep).add(p); p.position.set(0, 0, 0); p.castShadow = false; continue; }
        this.poses[pose].add(this.grow(p.geometry, m, pose === 'awake'));
      }
    }
    // The head turns about the neck; eyes and nose with it.
    for (const c of this.face.children) c.position.set(-NECK.x, -NECK.y, -NECK.z);
    this.face.position.copy(NECK);
    this.poses.awake.add(this.face);
    this.group.add(this.poses.asleep, this.poses.awake, this.object);
  }

  /** Many thin skins one over the other, each with fewer and finer hairs. */
  private grow(geometry: THREE.BufferGeometry, base: THREE.MeshStandardMaterial, turns: boolean): THREE.InstancedMesh {
    const m = base.clone(); m.name = 'fur'; m.userData = { ...base.userData };
    const { onBeforeCompile } = base; const key = base.customProgramCacheKey.call(base);
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r);
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute float skin; uniform float breath; uniform float look; uniform float nod; uniform float coat; varying vec3 vRest; varying float vSkin;
          vec3 aboutNeck(vec3 p, float w) {
            float a = look * w; p = vec3(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a));
            float b = nod * w; return vec3(p.x, p.y * cos(b) - p.z * sin(b), p.y * sin(b) + p.z * cos(b));
          }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          const vec3 neck = vec3(${NECK.x.toFixed(3)}, ${NECK.y.toFixed(3)}, ${NECK.z.toFixed(3)});
          float turning = ${turns ? 'smoothstep(-0.05, 0.03, position.y - neck.y)' : '0.0'};
          objectNormal = aboutNeck(objectNormal, turning);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vRest = position; vSkin = skin;
          // Sides rise and fall with the breath; hairs lie back a little and hang.
          transformed += normal * breath * 0.0035 * smoothstep(0.02, 0.07, position.y) * (1.0 - turning);
          transformed += normalize(normal + vec3(0.0, -0.35, 0.25)) * coat * skin * color.a;
          transformed = neck + aboutNeck(transformed - neck, turning);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vRest; varying float vSkin;
          float hash31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 cell = vRest * 820.0; vec3 id = floor(cell); float hair = hash31(id);
          if (vSkin > 0.0 && (hair < vSkin * 0.92 || length(fract(cell) - 0.5) > 0.80 - 0.42 * vSkin)) discard;
          diffuseColor.rgb *= mix(0.7, 1.5, vSkin) * (0.88 + 0.24 * hair);`);
    };
    m.customProgramCacheKey = () => `${key}-coat-${turns}`;
    this.materials.push(m);
    const g = geometry.clone();
    g.setAttribute('skin', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, i) => i / (SHELLS - 1)), 1));
    const fur = new THREE.InstancedMesh(g, m, SHELLS); const still = new THREE.Matrix4();
    for (let i = 0; i < SHELLS; i++) fur.setMatrixAt(i, still);
    fur.castShadow = fur.receiveShadow = true;
    this.furs.push(fur);
    return fur;
  }

  /** Moves it to where it belongs in this scene. */
  settle(spot: CatSpot): void {
    this.spot = spot;
    this.group.position.set(...spot.at); this.group.rotation.y = spot.turn;
    this.poses.asleep.visible = !spot.awake; this.poses.awake.visible = spot.awake;
    this.stroked = 0; this.u.look.value = this.u.nod.value = 0;
  }

  prompt(): string { return '摸摸猫'; }
  interact(): void { this.stroked = PETTED; this.onPet?.(this.spot.awake); }
  /** 0..1: how loudly it purrs. */
  get purr(): number { return Math.min(1, this.stroked / 2); }

  update(dt: number, eye: THREE.Vector3, inSight: boolean): void {
    this.time += dt; this.stroked = Math.max(0, this.stroked - dt);
    const far = eye.distanceTo(this.group.position);
    this.group.visible = inSight && far < 16;
    if (!this.group.visible) return;
    // From across the room its hairs are finer than a dot.
    const skins = far > 7 ? 4 : far > 3.2 ? 9 : SHELLS;
    for (const f of this.furs) f.count = skins;
    this.u.breath.value = Math.sin(this.time * (this.spot.awake ? 2.3 : 1.55)) + 0.35 * Math.sin(this.time * 88) * this.purr * 0.4;
    if (!this.spot.awake) return;
    if (this.time > this.until) { this.wish = (Math.random() - 0.5) * 1.3; this.until = this.time + 2.5 + Math.random() * 6; }
    // It looks up at whoever comes close.
    const near = far < 2.6; let to = this.wish; let tip = 0;
    if (near) {
      const dx = eye.x - this.group.position.x; const dz = eye.z - this.group.position.z;
      to = THREE.MathUtils.euclideanModulo(Math.atan2(-dx, -dz) - this.group.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
      tip = Math.abs(to) < 1.5 ? 0.32 : 0; to = Math.abs(to) < 1.5 ? THREE.MathUtils.clamp(to, -0.95, 0.95) : this.wish;
    }
    const k = 1 - Math.exp(-dt * 3.2);
    this.u.look.value += (to - this.u.look.value) * k; this.u.nod.value += (tip - this.u.nod.value) * k;
    this.face.rotation.set(0, this.u.look.value, 0); this.face.rotateX(this.u.nod.value);
  }
}

