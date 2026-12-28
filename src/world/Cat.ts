import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { expandHouse } from '../layout/house';
import { snowDepth } from '../outdoors/terrain';
import { housed, roams } from '../render/surfaces';
import data from '../../layout/cat.json';
import { BONES, CatBody, HEAD, REST_HEAD } from './CatBody';
import { CatMind } from './CatMind';
import { DOORS, footing, isOut, onBoards } from './CatWalk';
import type { RoomId } from './rooms';
import type { Locks } from './catLocks';
import { hitbox } from './hitbox';

const SHELLS = 20;
/** Length of its coat, metres. */
const COAT = 0.0095;
const PETTED = 9;
/** How thick snow lies on boards (blender/snow.py), and what share of any snow a paw goes down. */
export const BOARD_SNOW = 0.07; const SINKS = 0.3;
/** The eyes at rest: their middles, size, and which way out, up and forward is for each. */
const TILT = new THREE.Matrix4().makeRotationX(data.eye.tilt * Math.PI / 180); const EYE = data.eye.radius * data.eye.scale;
const EYES = [1, -1].map((s) => {
  const looks = new THREE.Vector3(...data.eye.looks as [number, number, number]).normalize(); const out = new THREE.Vector3(1, 0, 0).addScaledVector(looks, -looks.x).normalize(); const up = new THREE.Vector3(0, 1, 0).addScaledVector(looks, -looks.y); up.addScaledVector(out, -out.y).normalize();
  const own = (v: THREE.Vector3): THREE.Vector3 => { v.x *= s; return v.transformDirection(TILT); };
  return { mid: new THREE.Vector3(data.eye.at[0] * s, data.eye.at[1], data.eye.at[2]).multiplyScalar(data.eye.scale).applyMatrix4(TILT).add(REST_HEAD), looks: own(looks), out: own(out), up: own(up) };
});

/** The coat as painted by blender/cat.py. */
export interface Coats { asleep: THREE.Texture; awake: THREE.Texture }
export interface CatSpot { at: [number, number, number]; turn: number; awake: boolean; room: RoomId; /** 0..1: how gladly it goes out. */ outing: number; /** Whether it sits in the arbour: not while it snows. */ porch: boolean; /** Whether it keeps to the hearth. */ cosy: boolean }

/** At night it sleeps, by the fire when that burns, else on the bench at the foot of the bed. By day it is up and about, in the hall and out of doors. */
export function catSpot(o: { fire: boolean; night: boolean; fall: boolean; snow: boolean }): CatSpot {
  const cosy = o.fire || o.fall; const outing = o.night || o.fall ? 0 : o.snow ? 0.5 : 1; const porch = !(o.fall && o.snow);
  if (o.night) return cosy ? { at: [-4.62, 0.325, 0.98], turn: -0.68, awake: false, room: 'hall', cosy, outing, porch } : { at: [-3.62, 3.76, -2.3], turn: -1.7, awake: false, room: 'bed', cosy, outing, porch };
  return { at: [-1.55, 0.302, 3.0], turn: Math.PI - 0.25, awake: true, room: 'hall', cosy, outing, porch };
}

/** The house cat, a Ragdoll. At night it sleeps; by day it goes where it likes. Stroked, it purrs. */
export class Cat implements Interactable {
  readonly group = new THREE.Group();
  readonly object = hitbox([0.40, 0.36, 0.50], { x: 0, y: 0.17, z: -0.02 });
  readonly materials: THREE.MeshStandardMaterial[] = [];
  readonly mind = new CatMind();
  spot: CatSpot = catSpot({ fire: false, night: false, fall: false, snow: false });
  /** Snow lies out there. */
  snow = false;
  /** How wide the light makes its pupils, 0..1. */
  bright = 0.2;
  /** Whether there is a sun to throw shadows. */
  sunny = true;
  private readonly air = { out: { value: 0 }, open: { value: 1 } };
  private readonly u = { breath: { value: 0 }, coat: { value: COAT } };
  /** How wide its pupils are, 0..1. */
  private readonly pupil = { value: 0.2 };
  private readonly furs: THREE.InstancedBufferGeometry[] = [];
  private readonly coats: THREE.Mesh[] = []; private readonly long: THREE.BufferGeometry[] = [];
  /** Eyes, nose and whiskers go with the head. */
  private readonly face = new THREE.Group();
  private readonly lids: Lids;
  private readonly body = new CatBody();
  private readonly bones = Array.from({ length: BONES }, () => new THREE.Bone());
  private readonly skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly poses: Record<'asleep' | 'awake', THREE.Group> = { asleep: new THREE.Group(), awake: new THREE.Group() };
  private readonly rugs = expandHouse().furniture.filter((f) => f.type === 'rug');
  private time = 0;
  private stroked = 0;
  private blink = 0; private blinkAt = 3; private closed = 0;
  /** Told when it is stroked: `awake` cats may answer. */
  onPet?: (awake: boolean) => void;
  /** A forepaw comes down in the snow. */
  onPaw?: (at: THREE.Vector3, yaw: number) => void;
  private readonly lifted = [false, false];

  constructor(asleep: THREE.Object3D, awake: THREE.Object3D, private readonly painted: Coats, long?: Locks) {
    let plain: THREE.MeshStandardMaterial | null = null;
    for (const [pose, node] of [['asleep', asleep], ['awake', awake]] as const) {
      const parts: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh); });
      for (const p of parts) {
        const m = p.material as THREE.MeshStandardMaterial;
        if (!this.materials.includes(m)) { this.materials.push(m); if (pose === 'awake') roams(m, this.air); }
        if (m.name === 'eye') this.iris(m); if (m.name === 'paper') this.whiskers(m);
        if (m.name !== 'fur') { (pose === 'awake' ? this.face : this.poses.asleep).add(p); p.position.set(0, 0, 0); p.castShadow = false; continue; }
        plain = m; this.poses[pose].add(this.grow(p.geometry, m, pose));
      }
    }
    if (long) for (const pose of ['asleep', 'awake'] as const) this.poses[pose].add(this.locks(long[pose], long.map, pose));
    for (const o of [this.face, ...this.bones]) o.matrixAutoUpdate = false;
    this.lids = new Lids(plain!); this.face.add(this.lids.mesh);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.92).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { low: { value: 0 } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // The lower it is, the darker and narrower the shade beneath.
      fragmentShader: 'uniform float low; varying vec2 vAt; void main() { float r = length(vAt * vec2(1.0, mix(1.0, 1.25, low))); gl_FragColor = vec4(0.0, 0.0, 0.0, mix(0.30, 0.52, low) * pow(max(0.0, 1.0 - r), 1.6)); }',
    }));
    this.shade.position.set(0, 0.003, -0.01); this.shade.renderOrder = 1;
    this.poses.awake.add(this.face, ...this.bones, this.shade);
    this.group.add(this.poses.asleep, this.poses.awake, this.object);
    this.hold();
  }

  /** Many thin skins one over the other, each with fewer and finer hairs. The one that is awake hangs on its bones. */
  private grow(geometry: THREE.BufferGeometry, base: THREE.MeshStandardMaterial, pose: keyof Coats): THREE.Mesh {
    const moves = pose === 'awake'; const m = base.clone(); m.name = 'fur'; m.userData = { ...base.userData }; m.vertexColors = false; m.map = this.painted[pose]; m.roughness = 0.66; m.envMapIntensity = moves ? 1.75 : 1.9; m.alphaToCoverage = true;
    const { onBeforeCompile } = base; const key = base.customProgramCacheKey.call(base);
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r);
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute float skin; attribute vec4 comb; uniform float breath; uniform float coat; varying vec3 vRest; varying float vSkin; varying float vLong; varying vec3 vLie;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vRest = position; vSkin = skin; vLong = comb.a; vec3 lie = comb.xyz * 2.0 - 1.0;
          // Sides rise and fall with the breath.
          transformed += normal * breath * ${moves ? '0.0016 * smoothstep(0.13, 0.17, position.y) * (1.0 - smoothstep(0.02, 0.09, position.z)) * smoothstep(-0.14, -0.08, position.z)' : '0.0032 * smoothstep(0.02, 0.07, position.y)'};
          // A hair leaves the skin at a slant and lies down the more the longer it gets.
          transformed += (normal * skin * (1.0 - 0.42 * skin) + lie * skin * (0.55 + 0.75 * skin)) * coat * comb.a;
          #ifdef USE_SKINNING
            lie = (skinMatrix * vec4(lie, 0.0)).xyz;
          #endif
          vLie = normalMatrix * lie;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vRest; varying float vSkin; varying float vLong; varying vec3 vLie; vec3 hairTurn = vec3(0.0);
          vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float furry = smoothstep(0.03, 0.16, vLong);
          vec3 cell = vRest * 1500.0; vec3 dice = hash33(floor(cell)); vec3 tuft = vRest * 560.0; vec3 lock = hash33(floor(tuft) + 7.0);
          // From farther off single hairs are finer than the picture, only tufts are seen; farther still only how thick it is counts.
          float grain = length(fwidth(cell)); float near = 1.0 - smoothstep(0.6, 1.7, grain); float mid = 1.0 - smoothstep(1.8, 5.0, grain); float edge = max(0.10, grain * 0.5);
          // Each hair stands somewhere in its own cell and gets thinner toward the tip; hairs of a tuft are much of a length.
          if (vSkin > 0.0) {
            float hair = smoothstep(vSkin * 0.92 - 0.05, vSkin * 0.92 + 0.05, dice.x * 0.65 + lock.x * 0.35) * (1.0 - smoothstep(-edge, edge, length(fract(cell) - 0.5 - (dice - 0.5) * 0.34) - (0.80 - 0.46 * vSkin)));
            float bunch = smoothstep(vSkin * 1.02 - 0.10, vSkin * 1.02 + 0.10, 0.18 + 0.82 * lock.x) * (1.0 - 0.75 * smoothstep(0.50, 0.95, length(fract(tuft) - 0.5) + 0.45 * vSkin)) * (1.0 - 0.8 * vSkin * vSkin);
            diffuseColor.a = furry * mix(mix(0.92 * pow(1.0 - vSkin, 1.3), bunch, mid), hair, near);
            if (diffuseColor.a < 0.08) discard;
          }
          // Down between them it is dark; tips catch the light.
          diffuseColor.rgb *= mix(1.0, mix(mix(0.68, 0.88, smoothstep(0.25, 0.60, diffuseColor.g)), 1.10, pow(vSkin, 0.75)) * (1.0 + near * 0.24 * (dice.y - 0.5) + mid * 0.22 * (lock.y - 0.5)), furry);
          hairTurn = ((dice - 0.5) * 0.5 * near + (lock - 0.5) * 0.55 * mid) * furry * (0.35 + 0.65 * vSkin);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          // Light slides along hairs rather than off the skin beneath: each leans its own way, all of them backward.
          normal = normalize(normal + hairTurn + 0.18 * furry * vLie);`);
    };
    m.customProgramCacheKey = () => `${key}-coat-${moves}`;
    this.materials.push(m);
    const g = new THREE.InstancedBufferGeometry(); g.index = geometry.index; const names: Record<string, string> = { color: 'comb', _joints: 'skinIndex', _weights: 'skinWeight' };
    for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(names[name] ?? name, a);
    g.setAttribute('skin', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, i) => i / (SHELLS - 1)), 1)); g.instanceCount = SHELLS;
    let fur: THREE.Mesh;
    if (moves) { const s = new THREE.SkinnedMesh(g, m); s.bind(this.skeleton, new THREE.Matrix4()); fur = s; this.coats.push(s); } else fur = new THREE.Mesh(g, m);
    // Its bounds are those of its rest.
    fur.frustumCulled = false; fur.castShadow = fur.receiveShadow = true;
    // One skin is enough to throw a shadow.
    let skins = SHELLS; fur.onBeforeShadow = () => { skins = g.instanceCount; g.instanceCount = 1; }; fur.onAfterShadow = () => { g.instanceCount = skins; };
    this.furs.push(g);
    return fur;
  }

  /** The long hair of ruff, britches and tail, in locks. */
  private locks(g: THREE.BufferGeometry, map: THREE.Texture, pose: keyof Coats): THREE.Mesh {
    const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, alphaToCoverage: true, envMapIntensity: 1.75 }); m.name = 'locks'; housed(m); if (pose === 'awake') roams(m, this.air); const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m);
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r);
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `float along = vMapUv.y; float grain = diffuseColor.r; float cut = diffuseColor.a; diffuseColor.a = clamp((cut - mix(0.30, 0.45, along)) / max(fwidth(cut), 0.10) + 0.5, 0.0, 1.0); if (diffuseColor.a < 0.06) discard;
          diffuseColor.rgb = vColor.rgb * mix(0.84, 1.06, smoothstep(0.0, 0.7, along)) * (0.86 + 0.22 * grain);`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize(vNormal); normal = normalize(normal + 0.25 * (grain - 0.75) * vec3(1.0, 0.4, 0.0));');
    };
    m.customProgramCacheKey = () => `${key}-locks`; this.materials.push(m);
    let s: THREE.Mesh; if (pose === 'awake') { const hung = new THREE.SkinnedMesh(g, m); hung.bind(this.skeleton, new THREE.Matrix4()); s = hung; } else s = new THREE.Mesh(g, m);
    this.long.push(g); s.frustumCulled = false; s.castShadow = false; s.receiveShadow = true; s.renderOrder = 1; return s;
  }

  /** A whisker is thinner than a dot of the picture from a few steps away: it is drawn one dot wide then, and the fainter. */
  private whiskers(m: THREE.MeshStandardMaterial): void {
    const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m); m.alphaToCoverage = true; m.color.setRGB(0.92, 0.90, 0.86);
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFaint;').replace('#include <begin_vertex>', `#include <begin_vertex>
          float dot_ = distance(cameraPosition, (modelMatrix * vec4(position, 1.0)).xyz) * 0.00050 / max(projectionMatrix[1][1] * 0.5, 0.1); vFaint = clamp(0.00016 / dot_, 0.0, 1.0); transformed += normal * max(0.0, dot_ - 0.00016);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFaint;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a = vFaint; if (vFaint < 0.12) discard;');
    };
    m.customProgramCacheKey = () => `${key}-whiskers`;
  }

  /** Paints iris and pupil onto the balls of its eyes: a slit in bright light, wide and round in the dark; both lie a little way in behind the clear front. */
  private iris(m: THREE.MeshStandardMaterial): void {
    const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m); m.vertexColors = false; m.roughness = 0.05; const [{ looks, out, up }] = EYES; const n = (v: THREE.Vector3): string => `vec3(${v.toArray().map((x) => x.toFixed(5)).join(', ')})`;
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r); s.uniforms.pupil = this.pupil;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vEye; varying vec3 vInto; varying float vSide;').replace('#include <begin_vertex>', `#include <begin_vertex>
          vSide = sign(position.x);
          vEye = uv * 2.0 - 1.0; vec3 into = transpose(mat3(modelMatrix)) * (cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz); into.x *= sign(position.x); vInto = vec3(dot(into, ${n(out)}), dot(into, ${n(up)}), dot(into, ${n(looks)}));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 vEye; varying vec3 vInto; varying float vSide; uniform float pupil;
          float grain1(float x) { float i = floor(x); float f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 127.1) * 43758.5), fract(sin((i + 1.0) * 127.1) * 43758.5), f); }`)
        .replace('#include <color_fragment>', `
          vec3 into = normalize(vInto); vec2 e = vEye - into.xy / max(into.z, 0.35) * 0.20 * smoothstep(0.95, 0.3, length(vEye)); float r = length(e); float turn = atan(e.y, e.x) * 14.0;
          float fibre = grain1(turn * 2.0 + 40.0 + 3.0 * grain1(r * 9.0)) * 0.6 + grain1(turn * 5.0 + 90.0 + r * 6.0) * 0.4;
          vec3 iris = mix(vec3(0.014, 0.036, 0.090), vec3(0.10, 0.21, 0.36), smoothstep(0.55, 0.88, r + 0.10 * (fibre - 0.5))) * (0.62 + 0.70 * fibre);
          iris *= 1.0 + 0.5 * smoothstep(0.2, -0.7, e.y); iris = mix(iris, vec3(0.006, 0.008, 0.016), smoothstep(0.86, 0.94, r));
          float tallest = mix(0.70, 0.80, pupil); float wide = mix(0.42, 0.80, pupil); float y = clamp(abs(e.y) / tallest, 0.0, 1.0); float edge = wide * mix(1.0 - y * y, sqrt(1.0 - y * y), smoothstep(0.0, 0.5, pupil));
          float black = 1.0 - smoothstep(-0.025, 0.025, abs(e.x) - edge); iris = mix(iris, vec3(0.0025), black * step(abs(e.y), tallest));
          // The lid above shades it.
          iris *= 1.0 - 0.60 * smoothstep(0.10, 0.62, vEye.y);
          // A bright window mirrored in the clear front, and a fainter gleam across from it.
          vec2 g = vec2(vEye.x * vSide, vEye.y); vec2 w = (g - vec2(0.22, 0.30)) / vec2(0.105, 0.13); float gleam = smoothstep(1.1, 0.8, length(w)) + 0.22 * smoothstep(1.0, 0.2, length((g - vec2(-0.26, -0.30)) / vec2(0.22, 0.14)));
          diffuseColor.rgb = mix(iris, vec3(0.95), min(1.0, gleam));`)
        // The lamps glint in them even when the room is dim.
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.20, 0.17, 0.13) * min(1.0, gleam);');
    };
    m.customProgramCacheKey = () => `${key}-iris`;
  }

  /** The pictures of the rooms are dim at night and its coat sinks into them; how much more of their light it takes then. */
  lit(share: number): void { this.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!m || !['fur', 'locks'].includes(m.name)) return; m.userData.sky ??= m.envMapIntensity; m.envMapIntensity = m.userData.sky * share; }); }

  /** Moves it to where it belongs in this scene. */
  settle(spot: CatSpot): void {
    this.spot = spot; this.stroked = 0;
    this.poses.asleep.visible = !spot.awake; this.poses.awake.visible = spot.awake;
    if (spot.awake) { this.mind.settle(spot.cosy, spot.outing, spot.porch); this.hold(); } else { this.group.position.set(...spot.at); this.group.rotation.set(0, spot.turn, 0); }
  }

  prompt(): string { return '摸摸猫'; }
  interact(): void { this.stroked = PETTED; if (this.spot.awake) this.mind.pet(PETTED); this.onPet?.(this.spot.awake); }
  /** 0..1: how loudly it purrs. */
  get purr(): number { return Math.min(1, this.stroked / 2); }

  /** Where its paws come to stand: on the floor, or a little way down in the snow. */
  private level(x: number, z: number): number {
    if (!this.snow || !isOut(x, z)) return footing(x, z);
    return footing(x, z) + (onBoards(x, z) ? BOARD_SNOW * THREE.MathUtils.smoothstep(z, 4.0, 4.2) : snowDepth(x, z)) * (1 - SINKS);
  }

  /** Lays it along the ground: up a step the breast goes first, and every paw finds its own footing. Across an edge it crouches, or its legs would be too short. */
  private stand(): void {
    const { mind, group, body } = this; const { x, y: z } = mind.at; const { under } = mind.motion; const [fx, fz] = [-Math.sin(mind.yaw), -Math.cos(mind.yaw)];
    const about = (ahead: number): number => [-0.09, -0.045, 0, 0.045, 0.09].reduce((s, d) => s + this.level(x + fx * (ahead + d), z + fz * (ahead + d)), 0) / 5;
    const fore = about(0.122); const hind = about(-0.148); const pitch = THREE.MathUtils.clamp(Math.atan2(fore - hind, 0.27), -0.5, 0.5); const y = (fore + hind) / 2 - Math.abs(fore - hind) * 0.4;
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
    this.bones.forEach((b, i) => { b.matrix.copy(body.bones[i]); b.matrixWorldNeedsUpdate = true; }); this.face.matrix.copy(body.bones[HEAD]); this.face.matrixWorldNeedsUpdate = true;
    shade.material.uniforms.low.value = THREE.MathUtils.clamp((0.206 - mind.pose.hipY) / 0.13, 0, 1);
    // Over the snow, which its paws sink into.
    const snowed = this.snow && (z > 4 || x < DOORS.glasshouse.x) && mind.out; shade.position.y = snowed ? 0.07 * SINKS + 0.004 : 0.003;
    // In the arbour it stands in daylight, though leaves take some of the sky.
    const west = DOORS.glasshouse.x - x; const side = mind.zone !== 'hall' || west > -0.5 && Math.abs(z - DOORS.glasshouse.z) < 1;
    air.out.value = Math.max(side ? THREE.MathUtils.smoothstep(west, -0.45, 0.75) : 0, THREE.MathUtils.smoothstep(z, 3.45, 4.5)); air.open.value = mind.zone === 'glasshouse' ? 0.62 : 0.42 + 0.44 * THREE.MathUtils.smoothstep(Math.max(z - 4, west - 1), 0, 4);
    if (snowed) this.tread();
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
    let changed = false; const goes = spot.awake && !mind.settled; const abroad = spot.awake && mind.zone !== 'hall'; const throws = !goes || abroad && this.sunny && far < 11;
    for (const c of this.coats) if (c.castShadow !== throws) { c.castShadow = throws; changed = spot.awake; }
    if (goes && throws) changed = true;
    this.group.visible = abroad ? far < 45 : inSight && far < 16;
    if (spot.awake) { if (this.group.visible) this.hold(); else { this.group.position.x = mind.at.x; this.group.position.z = mind.at.y; } }
    if (!this.group.visible) return changed;
    // From across the room its hairs are finer than a dot.
    const skins = far > 18 ? 2 : far > 7 ? 4 : far > 3.2 ? 9 : SHELLS;
    for (const f of this.furs) f.instanceCount = skins;
    const share = far > 18 ? 0.12 : far > 7 ? 0.25 : far > 3.2 ? 0.55 : 1; for (const g of this.long) if (g.index) g.setDrawRange(0, Math.floor(g.index.count / 18 * share) * 18);
    // Skins farther apart must still reach the ends of the hairs.
    this.u.coat.value = COAT * (SHELLS - 1) / Math.max(1, skins - 1) * (skins === SHELLS ? 1 : 0.92);
    this.u.breath.value = Math.sin(this.time * (spot.awake ? 2.1 : 1.55)) + 0.35 * Math.sin(this.time * 88) * this.purr * 0.4;
    // It blinks; when it is content, slowly and for long. Dozing, it keeps them shut.
    this.blinkAt -= dt; this.blink -= dt; const { drowsy } = mind;
    if (this.blinkAt < 0) { const content = drowsy > 0.2; this.blink = content ? 0.7 + Math.random() * 2.0 : 0.11; this.blinkAt = this.blink + (content ? 1.6 + Math.random() * 3 : 2.5 + Math.random() * 6); }
    const shut = this.blink > 0 || drowsy === 1 || mind.motion.wash > 0.5 ? 1 : 0.62 * drowsy; this.closed += (shut - this.closed) * (1 - Math.exp(-dt * (drowsy > 0.2 ? 5 : 26)));
    // Even wide awake its upper lids hang a little.
    if (spot.awake) this.lids.set(far < 9 ? Math.max(this.closed, 0.22) : 0);
    this.pupil.value += (this.bright - this.pupil.value) * (1 - Math.exp(-dt * 1.6));
    return changed;
  }
}

/** Upper and lower lids: pieces of a ball just outside that of the eye, which turn about its corners. */
class Lids {
  readonly mesh: THREE.Mesh;
  private readonly rest: { eye: typeof EYES[number]; upper: boolean; a: number; b: number }[] = [];
  private at = -1;

  constructor(skin: THREE.MeshStandardMaterial) {
    const colors: number[] = []; const index: number[] = []; const across = 44; const over = 10; const g = new THREE.BufferGeometry();
    for (const eye of EYES) for (const upper of [true, false]) {
      const first = this.rest.length;
      for (let i = 0; i <= over; i++) for (let j = 0; j <= across; j++) {
        this.rest.push({ eye, upper, a: (j / across) * Math.PI, b: (i / over) * 1.30 });
        // A dark rim, then the colour of the coat around.
        const hair = 0.91 + 0.18 * (Math.sin(j * 78.233 + (upper ? 0 : 5)) * 43758.5 % 1 + 1) % 1; const c = i === 0 ? [0.020, 0.012, 0.009] : (upper ? [0.040, 0.026, 0.019] : [0.046, 0.030, 0.022]).map((v, n) => hair * (v + ([0.055, 0.036, 0.026][n] - v) * Math.min(1, i / 6))); colors.push(...c, 1);
        if (i < over && j < across) { const p = first + i * (across + 1) + j; const q = p + across + 1; const flip = (eye === EYES[0]) === upper; for (const t of [[p, p + 1, q], [p + 1, q + 1, q]]) index.push(...(flip ? t : [t[0], t[2], t[1]])); }
      }
    }
    const n = this.rest.length * 3; for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n / 3 * 2), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, skin); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.set(0);
  }

  /** 0 open, 1 shut. */
  set(shut: number): void {
    this.mesh.visible = shut > 0.03;
    if (Math.abs(shut - this.at) < 0.004) return;
    this.at = shut; const g = this.mesh.geometry; const p = g.getAttribute('position') as THREE.BufferAttribute; const n = g.getAttribute('normal') as THREE.BufferAttribute; const v = new THREE.Vector3();
    // Where the edge of either lid stands, in radians above the middle: they meet a little below it.
    const upper = THREE.MathUtils.lerp(1.00, -0.30, shut); const lower = THREE.MathUtils.lerp(-0.92, -0.28, shut);
    this.rest.forEach(({ eye, upper: top, a, b }, i) => {
      // The corners stay where they are; between them the edge is a bow.
      const bow = Math.sin(a); const edge = (top ? upper : lower) * bow + 0.10 * Math.cos(a); const up = top ? edge + b : edge - b;
      v.set(0, 0, 0).addScaledVector(eye.out, Math.cos(a)).addScaledVector(eye.up, bow * Math.sin(up)).addScaledVector(eye.looks, bow * Math.cos(up)); n.setXYZ(i, v.x, v.y, v.z); // Shut, they cover the dark rim too, and go down into the skin beyond it.
      const wide = Math.hypot((Math.PI / 2 - a) / 1.27, (bow * up - 0.17 * (Math.PI / 2 - a)) / 0.92); const over = shut * shut * (0.004 + 0.046 * Math.min(1, wide * wide)); v.multiplyScalar(EYE * (1.034 + over - 0.09 * THREE.MathUtils.smoothstep(wide, 1, 1.4) - (b === 0 ? 0.003 : 0))).add(eye.mid); p.setXYZ(i, v.x, v.y, v.z);
    });
    p.needsUpdate = n.needsUpdate = true;
  }
}
