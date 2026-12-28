import * as THREE from 'three';
import { GLASSHOUSE, glassAt } from '../layout/glasshouse';
import { GATE, PORCH, gateRoofAt, inGate, porchRoofAt } from '../layout/porch';
import { AWNING, AWNING_GLSL } from './awning';
import { WEATHER } from './state';

/** The square round the house that roofs and floors are mapped for, metres. */
export const SQUARE = 24;
const SIZE = 1024;
/** Things narrower than twice this (rails, slats, chair arms) keep nothing dry. */
const NARROW = 0.2;
const LAYER = 5;
const NOTHING = -100;

/** Smallest (or largest) value within `r` cells along rows, then along columns. */
function spread(src: Float32Array, n: number, r: number, pick: (a: number, b: number) => number): Float32Array {
  let from = src;
  for (const [along, across] of [[1, n], [n, 1]]) {
    const to = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let v = from[j * across + i * along];
      for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) v = pick(v, from[j * across + k * along]);
      to[j * across + i * along] = v;
    }
    from = to;
  }
  return from;
}

/** Heights seen from above, without whatever is narrower than about 2r cells; broad roofs keep their exact edges. */
export function withoutNarrow(heights: Float32Array, n: number, r: number): Float32Array {
  return spread(spread(heights, n, r, Math.min), n, r, Math.max);
}

/** Puts the glass roofs of the arbour and the porch on the map of heights: worked out, since their thin bars and panes would not all come through `withoutNarrow`. */
export function coverRoofs(heights: Float32Array, n: number): void {
  cover(heights, n, GLASSHOUSE.roof, (x) => glassAt(x)); cover(heights, n, PORCH.roof, (_, z) => porchRoofAt(z));
}

function cover(heights: Float32Array, n: number, { x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }, y: (x: number, z: number) => number): void {
  const cell = (v: number): number => (v / SQUARE + 0.5) * n; const middle = (i: number): number => ((i + 0.5) / n - 0.5) * SQUARE;
  for (let j = Math.floor(cell(z0)); j < cell(z1); j++) for (let i = Math.floor(cell(x0)); i < cell(x1); i++) heights[j * n + i] = Math.max(heights[j * n + i], y(Math.min(x1, Math.max(x0, middle(i))), Math.min(z1, Math.max(z0, middle(j)))));
}

/** Looks straight down on the house once and notes how high the open surface is at every spot. */
export function mapShelter(renderer: THREE.WebGLRenderer, scene: THREE.Scene, solid: THREE.Object3D[]): THREE.DataTexture {
  const camera = new THREE.OrthographicCamera(-SQUARE / 2, SQUARE / 2, SQUARE / 2, -SQUARE / 2, 0.1, 40);
  camera.position.set(0, 25, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.layers.set(LAYER);
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const heights = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }',
  });
  const { background, overrideMaterial, environment } = scene;
  const clear = renderer.getClearColor(new THREE.Color()); const alpha = renderer.getClearAlpha();
  const marked: THREE.Object3D[] = [];
  for (const o of solid) o.traverse((c) => { c.layers.enable(LAYER); marked.push(c); });
  scene.background = null; scene.environment = null; scene.overrideMaterial = heights;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0, 0);
  renderer.clear();
  renderer.render(scene, camera);
  const raw = new Float32Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, raw);
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, alpha);
  Object.assign(scene, { background, environment, overrideMaterial });
  for (const c of marked) c.layers.disable(LAYER);
  target.dispose();
  heights.dispose();

  const y = new Float32Array(SIZE * SIZE);
  // Picture rows run from south to north.
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) { const k = ((SIZE - 1 - j) * SIZE + i) * 4; y[j * SIZE + i] = raw[k + 3] > 0 ? raw[k] : NOTHING; }
  const built = withoutNarrow(y, SIZE, Math.round((NARROW / SQUARE) * SIZE));
  coverRoofs(built, SIZE);
  const map = new THREE.DataTexture(built, SIZE, SIZE, THREE.RedFormat, THREE.FloatType);
  map.needsUpdate = true;
  return map;
}

const gateCovers = (x: number, z: number): number => { const [a, b] = inGate(x, z); return Math.abs(a) < GATE.roof.long / 2 && Math.abs(b) < GATE.roof.wide / 2 ? gateRoofAt(b) : NOTHING; };

/** Whether a spot lies under the open sky, by the same map the shaders read. */
export function isOpen(map: THREE.DataTexture | null, p: THREE.Vector3Like): boolean {
  const n = map?.image.width ?? 0;
  const i = Math.floor((p.x / SQUARE + 0.5) * n); const j = Math.floor((p.z / SQUARE + 0.5) * n);
  // The gate stands beyond the map.
  if (map && gateCovers(p.x, p.z) >= p.y + 0.15) return false;
  return !map || i < 0 || j < 0 || i >= n || j >= n || (map.image.data as unknown as Float32Array)[j * n + i] < p.y + 0.15;
}

/** What SHELTER_GLSL reads. */
export const shelterUniforms = (): Record<string, THREE.IUniform> => ({ shelterMap: WEATHER.shelterMap, awningArea: AWNING.area, awningState: AWNING.state });

const [C, S] = [Math.cos(GATE.turn).toFixed(5), Math.sin(GATE.turn).toFixed(5)];
/** `roofAt(xz)`: height of the open surface there, or far below everything beside the house. `openSky(p)`: 0..1, soft along the drip edge. */
export const SHELTER_GLSL = /* glsl */`
uniform highp sampler2D shelterMap;
${AWNING_GLSL}
/** The gate stands beyond the map; its little roof is reckoned from its size, as gateRoofAt in src/layout/porch.ts. */
float gateAt(vec2 xz) {
  vec2 d = xz - vec2(${GATE.x.toFixed(3)}, ${GATE.z.toFixed(3)});
  vec2 q = abs(vec2(d.x * ${C} - d.y * ${S}, d.x * ${S} + d.y * ${C}));
  return q.x < ${(GATE.roof.long / 2).toFixed(3)} && q.y < ${(GATE.roof.wide / 2).toFixed(3)} ? ${gateRoofAt(0).toFixed(4)} - q.y * ${(gateRoofAt(0) - gateRoofAt(1)).toFixed(4)} : ${NOTHING.toFixed(1)};
}
float builtAt(vec2 xz) {
  vec2 uv = xz / ${SQUARE.toFixed(1)} + 0.5;
  return uv == clamp(uv, 0.0, 1.0) ? textureLod(shelterMap, uv, 0.0).r : gateAt(xz);
}
/** The cloth on the terrace counts as far as it is drawn out. */
float roofAt(vec2 xz) {
  float cloth = awningState.y - awningState.z * (xz.y - awningArea.y);
  bool under = xz.x > awningArea.x && xz.x < awningArea.z && xz.y > awningArea.y && xz.y < awningState.x;
  return max(builtAt(xz), under ? cloth : ${NOTHING.toFixed(1)});
}
float openSky(vec3 p) {
  float s = step(builtAt(p.xz) - 0.08, p.y);
  s += step(builtAt(p.xz + vec2(0.09, 0.04)) - 0.08, p.y) + step(builtAt(p.xz + vec2(-0.04, 0.09)) - 0.08, p.y);
  s += step(builtAt(p.xz + vec2(-0.09, -0.04)) - 0.08, p.y) + step(builtAt(p.xz + vec2(0.04, -0.09)) - 0.08, p.y);
  // Under the cloth things dry only little by little.
  return s * 0.2 * (1.0 - clothDry(p));
}`;
