import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { noiseTexture } from '../outdoors/shared';
import { WEATHER } from '../weather/state';

/** The open firebox in the chimney breast (blender/house.py): the logs lie along z round here. */
export const HEARTH = new THREE.Vector3(-5.34, 0.62, 0.3);
/** Sheets of flame one behind the other: offset toward the room, height, width along the logs. */
const SHEETS: [number, number, number][] = [[-0.12, 0.46, 0.60], [-0.04, 0.40, 0.56], [0.05, 0.30, 0.50]];
/** Share of the light baked by firelight() in blender/scene.py. */
const STRENGTH = 0.6;

/** The hearth: flames, embers, and how strongly its baked glow lies on the hall right now. */
export class Fire implements Interactable {
  readonly object: THREE.Object3D;
  readonly flames = new THREE.Group();
  readonly back: THREE.Mesh;
  onChange?: (lit: boolean) => void;
  private lit = false;
  private level = 0;
  private time = 0;
  private readonly uniforms = { time: { value: 0 }, level: { value: 0 }, noise: { value: noiseTexture(128, 4, 77) as THREE.Texture } };

  constructor() {
    // What the crosshair meets: the front of the firebox.
    this.object = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 1.0), new THREE.MeshBasicMaterial({ visible: false }));
    this.object.position.set(-5.14, 0.85, 0.3);
    const flame = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, uniforms: this.uniforms,
      vertexShader: /* glsl */`
        attribute float seed; varying vec2 vUv; varying float vSeed;
        void main() {
          vUv = uv; vSeed = seed;
          vec3 stem = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
          vec3 toEye = cameraPosition - stem; vec3 side = normalize(vec3(toEye.z, 0.0, -toEye.x));
          vec3 p = stem + side * position.x * length(instanceMatrix[0].xyz) + vec3(0.0, position.y * length(instanceMatrix[1].xyz), 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D noise; uniform float time; uniform float level; varying vec2 vUv; varying float vSeed;
        void main() {
          float t = time * (0.92 + 0.16 * vSeed); float y = vUv.y; float x = vUv.x * 2.0 - 1.0;
          // Rising swirls push the flame sideways, more the higher it gets.
          float slow = texture2D(noise, vec2(vUv.x * 0.13 + vSeed, y * 0.09 - t * 0.10)).b - 0.5;
          float fast = texture2D(noise, vec2(vUv.x * 0.30 + vSeed * 3.1, y * 0.16 - t * 0.21)).b - 0.5;
          float at = x + (slow * 1.1 + fast * 0.5) * y;
          // Tongues that grow, lean and shrink along the logs, lower toward the ends.
          float tongue = texture2D(noise, vec2(at * 0.20 + vSeed * 1.7, t * 0.055)).b;
          float tall = level * (0.16 + 0.95 * smoothstep(0.28, 0.78, tongue)) * (1.0 - pow(min(abs(at), 1.0), 3.0));
          float up = y / max(tall, 0.02);
          float body = 1.0 - smoothstep(0.25, 1.0, up + fast * 0.9 * up);
          float heat = body * (1.0 - 0.45 * up) * smoothstep(-0.05, 0.34, y);
          vec3 c = mix(vec3(1.0, 0.10, 0.006), vec3(1.0, 0.33, 0.045), smoothstep(0.05, 0.55, heat));
          c = mix(c, vec3(1.0, 0.60, 0.19), smoothstep(0.55, 1.0, heat));
          // Thin at the root, where the gas has not caught yet.
          gl_FragColor = vec4(c * body * body * 0.30 * smoothstep(0.0, 0.32, y), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const tongues = new THREE.InstancedMesh(g, flame, SHEETS.length);
    SHEETS.forEach(([x, h, w], i) => tongues.setMatrixAt(i, new THREE.Matrix4().makeScale(w, h, 1).setPosition(HEARTH.x + x, HEARTH.y, HEARTH.z)));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from(SHEETS, (_, i) => (i * 0.37 + 0.13) % 1), 1));
    tongues.frustumCulled = false;
    tongues.renderOrder = 1;
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.66).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D noise; uniform float time; uniform float level; varying vec2 vUv;
        void main() {
          float coal = texture2D(noise, vUv * vec2(0.55, 1.1)).b; float breath = texture2D(noise, vUv * 0.3 + vec2(time * 0.012, time * 0.007)).b;
          vec2 e = abs(vUv - 0.5) * 2.0; float rim = (1.0 - smoothstep(0.55, 1.0, e.x)) * (1.0 - smoothstep(0.6, 1.0, e.y));
          float glow = smoothstep(0.50, 0.85, coal * 0.75 + breath * 0.4) * rim * level;
          gl_FragColor = vec4(vec3(1.0, 0.20, 0.025) * glow * 0.22, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    bed.position.set(HEARTH.x, 0.578, HEARTH.z);
    bed.renderOrder = 1;
    this.flames.add(tongues, bed);
    this.flames.visible = false;
    // The stones' relief comes through the lining at the back: a sooty plate in front of them, lit from below by the fire.
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.60).rotateY(Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, fire: WEATHER.fire },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D noise; uniform float fire; varying vec2 vUv;
        void main() {
          float soot = 0.6 + 0.8 * texture2D(noise, vUv * vec2(0.8, 0.6)).b;
          float lit = exp(-3.2 * length((vUv - vec2(0.5, 0.12)) * vec2(1.1, 0.9)));
          gl_FragColor = vec4(vec3(0.0016, 0.0015, 0.0014) * soot + vec3(1.0, 0.34, 0.08) * lit * soot * fire * 0.16, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.back.position.set(-5.562, 0.85, 0.3);
  }

  get burning(): boolean { return this.lit; }
  /** Strength of its glow without the flicker. */
  get glow(): number { return STRENGTH * this.level ** 1.5; }
  prompt(): string { return this.lit ? '熄灭壁炉' : '点燃壁炉'; }
  interact(): void { this.lit = !this.lit; this.onChange?.(this.lit); }

  /** Without fading: on arriving in a scene. */
  set(lit: boolean): void { this.lit = lit; this.level = lit ? 1 : 0; this.time = 0; this.update(0); }

  /** True once, when it has just burnt up or gone out. */
  update(dt: number): boolean {
    const goal = this.lit ? 1 : 0; const before = this.level;
    // Catches slowly, dies down faster.
    this.level += THREE.MathUtils.clamp(goal - this.level, -dt / 1.2, dt / 3);
    this.time += dt;
    const t = this.time;
    const flicker = 1 + 0.07 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1) + 0.05 * Math.sin(t * 2.7) + 0.03 * Math.sin(t * 17.3 + 2);
    this.uniforms.time.value = t;
    this.uniforms.level.value = this.level;
    this.flames.visible = this.level > 0.01;
    WEATHER.fire.value = this.glow * flicker;
    return before !== this.level && this.level === goal;
  }
}
