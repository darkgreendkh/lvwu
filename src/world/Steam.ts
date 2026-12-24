import * as THREE from 'three';
import { noiseTexture } from '../outdoors/shared';

/** Soft puffs that rise, drift and thin out: steam over a kettle or a cup, smoke over the chimney. */
export class Steam {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly u;

  /** `up`: metres risen before a puff is gone; `size`: from, to; `lean`: metres it is carried sideways on the way. */
  constructor(o: { count: number; up: number; size: [number, number]; seconds: number; lean: [number, number]; thick: number; color: THREE.Color }) {
    this.u = { time: { value: 0 }, level: { value: 0 }, up: { value: o.up }, size: { value: new THREE.Vector2(...o.size) }, pace: { value: 1 / o.seconds }, lean: { value: new THREE.Vector2(...o.lean) }, thick: { value: o.thick }, tint: { value: o.color }, noise: { value: noiseTexture(128, 4, 77) as THREE.Texture } };
    const g = new THREE.PlaneGeometry(2, 2);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: o.count }, (_, i) => i / o.count), 1));
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: /* glsl */`
        attribute float seed; uniform float time; uniform float up; uniform vec2 size; uniform float pace; uniform vec2 lean; varying vec2 vAt; varying float vAge; varying float vSeed;
        void main() {
          float age = fract(time * pace + seed); float turn = floor(time * pace + seed); float own = fract(sin(seed * 91.7 + turn * 7.3) * 437.5);
          vAge = age; vSeed = own;
          vec3 at = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          // Quick at first, then slower as it cools; wandering more and more.
          at.y += up * (1.0 - pow(1.0 - age, 1.6));
          at.xz += lean * age * age + vec2(sin(own * 40.0 + age * 3.0), cos(own * 31.0 + age * 2.3)) * size.y * 0.35 * age;
          float r = mix(size.x, size.y, pow(age, 0.7)) * (0.8 + 0.4 * own); float a = own * 6.28 + age * (own - 0.5) * 2.0;
          vAt = position.xy; vec4 v = viewMatrix * vec4(at, 1.0);
          v.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * r;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D noise; uniform float level; uniform float thick; uniform vec3 tint; varying vec2 vAt; varying float vAge; varying float vSeed;
        void main() {
          float r = length(vAt); if (r > 1.0) discard;
          float ragged = texture2D(noise, vAt * 0.16 + vSeed * 7.0).b;
          float a = thick * level * smoothstep(0.0, 0.12, vAge) * pow(1.0 - vAge, 1.5) * (1.0 - r * r) * (1.0 - r * r) * smoothstep(0.25, 0.75, ragged + 0.18);
          gl_FragColor = vec4(tint, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), o.count);
    const still = new THREE.Matrix4();
    for (let i = 0; i < o.count; i++) this.mesh.setMatrixAt(i, still);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  tint(r: number, g: number, b: number): void { this.u.tint.value.setRGB(r, g, b); }

  /** `level`: 0..1; at 0 nothing is drawn. */
  update(dt: number, level: number): void {
    this.u.time.value += dt; this.u.level.value = level;
    this.mesh.visible = level > 0.004;
  }
}
