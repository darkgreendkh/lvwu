import * as THREE from 'three';
import { groundHeight } from '../layout/grounds';
import uphill from '../../layout/hill-lamps.json';
import { LIGHTS, OUTDOOR_LIGHTS, bulbsOf, expandHouse, rotate } from '../layout/house';
import type { Vec3 } from '../layout/types';
import { FIRE_COLOR, LAMP_COLOR } from '../render/warmth';
import { WEATHER } from '../weather/state';

/** How strongly each kind of lamp blooms, and how wide, metres. */
const BLOOM: Record<string, [strength: number, radius: number]> = {
  lantern: [1, 0.55], downlight: [0.5, 0.35], candle: [0.35, 0.22], post: [0.6, 0.4], string: [0.45, 0.24], pendant: [0.45, 0.4], woven: [0.4, 0.42], eaves: [0.55, 0.34], paper: [0.5, 0.62],
  drum: [0.45, 0.6], dome: [0.5, 0.3], opal: [0.75, 0.42], disc: [0.4, 0.3], sconce: [0.6, 0.32], arm: [0.25, 0.2], bulb: [0.4, 0.2],
  'floor-lamp': [0.45, 0.5], 'dining-pendant': [0.4, 0.26], 'bed-lamp': [0.45, 0.34], 'desk-lamp': [0.3, 0.26], fire: [0.7, 1.0],
};
/** Middle of an indoor lamp's light: up from its place, and out of the wall it hangs on (SHINE and STANDING in blender/fixtures.py). */
const LIFT: Record<string, [up: number, out: number]> = { drum: [0, 0], dome: [0.045, 0], opal: [-0.165, 0], disc: [-0.055, 0], sconce: [0.02, 0.09], arm: [-0.09, 0.54], bulb: [0, 0] };
const STANDS: Record<string, Vec3[]> = { 'floor-lamp': [[0, 1.46, 0]], 'dining-pendant': [[-0.28, 0.095, 0], [0, 0.095, 0], [0.28, 0.095, 0]], 'bed-lamp': [[0, 0.325, 0]], 'desk-lamp': [[0, 0.375, -0.02]] };

/** The front door's lamps are let into that wall. */
const NORTH: [number, number] = [0, -1];

/** Every bulb there is, indoors and out, by the circuit that lights it; and the hearth. */
function bulbs(): { at: Vec3; id: string; kind: string; /** Which way the wall looks that it hangs on. */ face?: [number, number]; outside?: boolean }[] {
  const { furniture, levels } = expandHouse();
  return [
    ...OUTDOOR_LIGHTS.flatMap((g) => g.fixtures.flatMap((f) => (f.type === 'strip' ? [] : bulbsOf(f, groundHeight)).map((at) => ({ at, id: g.id as string, kind: f.type as string, face: f.type === 'downlight' ? NORTH : (f as { face?: [number, number] }).face, outside: true })))),
    ...LIGHTS.flatMap((g) => g.fixtures.map((f) => { const [up, out] = LIFT[f.type]; const [fx, fz] = f.face ?? [0, 0]; return { at: [f.at[0] + fx * out, levels[f.level] + f.y + up, f.at[1] + fz * out] as Vec3, id: g.id, kind: f.type as string, face: f.face as [number, number] | undefined }; })),
    ...furniture.filter((f) => f.id in STANDS).flatMap((f) => STANDS[f.id].map(([x, y, z]) => { const [dx, dz] = rotate(x, z, f.rotY); return { at: [f.base[0] + dx, f.base[1] + y, f.base[2] + dz] as Vec3, id: f.id, kind: f.id }; })),
    ...(['tea', 'temple'] as const).flatMap((id) => (uphill[id] as number[][]).map(([x, y, z, , r]) => ({ at: [x, y, z] as Vec3, id, kind: r < 0.035 ? 'candle' : 'post', outside: true }))),
    { at: [-5.2, 0.86, 0.3], id: 'fire', kind: 'fire' },
  ];
}

/** The soft glow round every lamp: in the eye on a clear night, wider in rain and falling snow. */
export class Halos {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly ids: string[];
  private readonly levels: number[];
  private readonly strength = { value: 1 };
  /** How far the eyes are open: a glow in the eye looks alike in a bright room and in the dark. */
  readonly open = { value: 1 };
  /** 1 while one looks from inside the house: no rain hangs before the lamps in there. */
  readonly within = { value: 0 };

  constructor() {
    const all = bulbs();
    this.ids = [...new Set(all.map((b) => b.id))];
    this.levels = this.ids.map(() => 0);
    const g = new THREE.PlaneGeometry(2, 2);
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap(({ id, kind }) => [this.ids.indexOf(id), ...BLOOM[kind]])), 3));
    g.setAttribute('wall', new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap(({ face, outside }) => [...face ?? [0, 0], outside ? 1 : 0])), 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { levels: { value: this.levels }, mist: WEATHER.mist, strength: this.strength, open: this.open, within: this.within },
      vertexShader: /* glsl */`
        attribute vec3 kind; attribute vec3 wall; uniform float within; uniform float levels[${this.ids.length}]; uniform float mist; uniform float strength; uniform float open; varying vec2 vAt; varying vec3 vGlow;
        void main() {
          vAt = position.xy;
          float level = levels[int(kind.x + 0.5)];
          vec4 v = viewMatrix * instanceMatrix[3]; float far = length(v.xyz);
          float wet = min(1.0, mist * 160.0) * smoothstep(2.0, 6.0, far) * max(wall.z, 1.0 - within);
          // Not through the wall it hangs on: the round glow would reach out on the other side.
          vec2 off = cameraPosition.xz - instanceMatrix[3].xz; float before = dot(wall.xy, wall.xy) < 0.5 ? 1.0 : smoothstep(-0.05, 0.1, dot(off, wall.xy));
          // In front of the lamp's own frame.
          v.xyz *= max(0.0, far - 0.12) / far;
          v.xy += position.xy * kind.z * (1.0 + 1.1 * wet) * (0.8 + 0.02 * min(far, 40.0));
          float glow = before * strength / open * level * kind.y * (1.0 + 0.7 * wet) * exp(-mist * far) * smoothstep(0.25, 1.2, far);
          vGlow = glow * (int(kind.x + 0.5) == ${this.ids.indexOf('fire')} ? vec3(${FIRE_COLOR.map((v) => v.toFixed(3)).join(', ')}) : vec3(${LAMP_COLOR.map((v) => v.toFixed(2)).join(', ')}));
          gl_Position = glow * open > 0.001 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vAt; varying vec3 vGlow;
        void main() {
          float r = length(vAt); if (r > 1.0) discard;
          float soft = 1.0 - r;
          gl_FragColor = vec4(vGlow * (0.055 * soft * soft * soft + 0.10 * exp(-r * 11.0) * soft), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, all.length);
    all.forEach(({ at }, i) => this.mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...at)));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** `level`: 0..1 for every circuit and the 'fire'. `strength`: 1 at night, less while there is daylight for eyes to go by. */
  show(strength: number, level: (id: string) => number): void {
    this.strength.value = 18 * strength;
    this.ids.forEach((id, i) => { this.levels[i] = level(id); });
    this.mesh.visible = this.levels.some((v) => v > 0);
  }
}
