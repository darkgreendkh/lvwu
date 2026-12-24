import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** One train of waves: how many fit into the square each way, its share of the slope, where it starts, and how fast it turns (radians a second). */
export interface Train { i: number; j: number; slope: number; start: number; turn: number }

/** How fast a wave of so many radians a metre goes up and down: gravity drives the long ones, surface tension the short ones. Nothing on water travels slower than 23 cm a second. */
export const pace = (k: number): number => Math.sqrt(9.81 * k + 7.4e-5 * k ** 3);

/** Two squares of water that repeat, in metres: the long ripples and the fine ones. No whole ratio, so that together they never repeat. */
export const LONG = 9.7; export const FINE = 2.3;
const TRAINS = 26; const SIZE = 256;
/** Where the breeze blows to. */
const WIND = Math.atan2(0.62, 0.78);

/** Waves for a square of `tile` metres with lengths from `least` to `most`, most of them running with the wind. Together their slope is 1 (root mean square). */
export function trains(tile: number, least: number, most: number, seed: number): Train[] {
  let a = seed; const rnd = (): number => { a = (Math.imul(a, 1664525) + 1013904223) | 0; return (a >>> 0) / 4294967296; };
  const out: Train[] = []; const taken = new Set<string>();
  for (let tries = 0; out.length < TRAINS && tries < 4000; tries++) {
    const length = most * (least / most) ** ((out.length + rnd()) / TRAINS);
    // Two numbers at chance added: most near the wind's way, a few far off it, where banks have thrown them back.
    const way = WIND + (rnd() + rnd() - 1) * (out.length % 5 === 4 ? Math.PI : 1.15);
    const i = Math.round((tile / length) * Math.cos(way)); const j = Math.round((tile / length) * Math.sin(way));
    if (!i && !j || taken.has(`${i} ${j}`)) continue;
    taken.add(`${i} ${j}`);
    const k = (2 * Math.PI * Math.hypot(i, j)) / tile;
    out.push({ i, j, slope: 0.6 + 0.8 * rnd(), start: 2 * Math.PI * rnd(), turn: pace(k) });
  }
  const all = Math.sqrt(out.reduce((sum, t) => sum + t.slope ** 2 / 2, 0));
  for (const t of out) t.slope /= all;
  return out;
}

/** The slope of rippled water, drawn anew for every picture: many small trains of waves, each at the speed water gives it. rg: long ripples (east, south), ba: fine ones. */
export class Waves {
  private readonly target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 });
  private readonly sets = [trains(LONG, 0.34, 2.6, 71), trains(FINE, 0.055, 0.36, 1213)];
  private readonly values = this.sets.map((s) => s.map(() => new THREE.Vector4()));
  private readonly quad = new FullScreenQuad(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { coarse: { value: this.values[0] }, fine: { value: this.values[1] } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      // Waves a square (x, y), slope, and where they are now.
      uniform vec4 coarse[${TRAINS}]; uniform vec4 fine[${TRAINS}]; varying vec2 vUv;
      void main() {
        vec2 a = vec2(0.0), b = vec2(0.0);
        for (int i = 0; i < ${TRAINS}; i++) {
          a += normalize(coarse[i].xy) * coarse[i].z * cos(6.2831853 * dot(coarse[i].xy, vUv) - coarse[i].w);
          b += normalize(fine[i].xy) * fine[i].z * cos(6.2831853 * dot(fine[i].xy, vUv) - fine[i].w);
        }
        gl_FragColor = vec4(a, b);
      }`,
  }));
  private at = NaN;

  get texture(): THREE.Texture { return this.target.texture; }

  /** Moves the water on to `time` seconds. */
  draw(renderer: THREE.WebGLRenderer, time: number): void {
    if (time === this.at) return;
    this.at = time;
    // Turned here, not in the shader: after an hour its numbers would be too coarse.
    this.sets.forEach((set, s) => set.forEach((t, n) => this.values[s][n].set(t.i, t.j, t.slope, (t.start + t.turn * time) % (2 * Math.PI))));
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target); this.quad.render(renderer); renderer.setRenderTarget(before);
  }
}

/** `ripple(p, sharp)`: slope of the water at `p` (metres on the plan); `lost` is how much of its unevenness (mean square) is too small to see from here, for a dot that covers `wide` metres. */
export const RIPPLE_GLSL = /* glsl */`
uniform sampler2D waves;
const mat2 ASKEW = mat2(0.788, 0.616, -0.616, 0.788);
vec2 ripple(vec2 p, vec3 heights, float wide, out float lost) {
  vec2 a = texture2D(waves, p / ${LONG.toFixed(2)}).rg;
  // The long ones once more, larger and at another angle: no eye finds the square that repeats.
  vec2 c = texture2D(waves, ASKEW * p / ${(LONG * 1.83).toFixed(2)} + 0.31).rg * ASKEW;
  vec2 b = texture2D(waves, p / ${FINE.toFixed(2)}).ba;
  vec3 gone = smoothstep(vec3(0.5, 0.15, 0.03), vec3(4.0, 2.0, 0.28), vec3(wide)) * heights;
  lost = dot(gone, gone) * 0.5;
  return c * heights.x + a * heights.y + b * heights.z;
}`;
