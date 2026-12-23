import * as THREE from 'three';
import { groundHeight } from '../layout/grounds';
import { OUTDOOR_LIGHTS, bulbsOf } from '../layout/house';
import { LAMP_COLOR } from '../render/warmth';
import { WEATHER } from '../weather/state';

/** How strongly each kind of lamp blooms, and how wide, metres. */
const BLOOM: Record<string, [strength: number, radius: number]> = { lantern: [1, 0.55], downlight: [0.5, 0.35], candle: [0.35, 0.22], post: [0.6, 0.4], string: [0.45, 0.24] };

/** The soft glow round every lamp out of doors: in the eye on a clear night, wider in rain and falling snow. */
export class Halos {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly levels = new THREE.Vector3();
  private readonly strength = { value: 1 };

  constructor() {
    const all = OUTDOOR_LIGHTS.flatMap((g, i) => g.fixtures.flatMap((f) => bulbsOf(f, groundHeight).map((at) => ({ at, i, bloom: BLOOM[f.type] }))));
    const g = new THREE.PlaneGeometry(2, 2);
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap(({ i, bloom }) => [i, ...bloom])), 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { levels: { value: this.levels }, mist: WEATHER.mist, strength: this.strength },
      vertexShader: /* glsl */`
        attribute vec3 kind; uniform vec3 levels; uniform float mist; uniform float strength; varying vec2 vAt; varying float vGlow;
        void main() {
          vAt = position.xy;
          float level = kind.x < 0.5 ? levels.x : kind.x < 1.5 ? levels.y : levels.z;
          float wet = min(1.0, mist * 160.0);
          vec4 v = viewMatrix * instanceMatrix[3]; float far = length(v.xyz);
          // In front of the lamp's own frame.
          v.xyz *= max(0.0, far - 0.12) / far;
          v.xy += position.xy * kind.z * (1.0 + 1.1 * wet) * (0.8 + 0.02 * min(far, 40.0));
          vGlow = strength * level * kind.y * (1.0 + 0.7 * wet) * exp(-mist * far) * smoothstep(0.25, 1.2, far);
          gl_Position = vGlow > 0.001 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vAt; varying float vGlow;
        void main() {
          float r = length(vAt); if (r > 1.0) discard;
          float soft = 1.0 - r;
          gl_FragColor = vec4(vec3(${LAMP_COLOR.map((v) => v.toFixed(2)).join(', ')}) * vGlow * (0.055 * soft * soft * soft + 0.10 * exp(-r * 11.0) * soft), 1.0);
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

  /** 0..1 for porch, garden and roof. By day (`strength` 0) lamps have no halo; at dusk eyes are less open than at night, so it takes more. */
  show(strength: number, porch: number, garden: number, roof: number): void {
    this.strength.value = strength;
    this.levels.set(porch, garden, roof);
    this.mesh.visible = strength > 0 && porch + garden + roof > 0;
  }
}
