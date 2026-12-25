import * as THREE from 'three';
import { NEAR_LAMPS, NEAR_LAMPS_GLSL } from '../render/warmth';
import { WEATHER } from './state';

/** Three numbers a corner, however tightly the model file has them packed. */
export function plain(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
  return out;
}

/** For every corner of every separate pane in one mesh: the pane's lowest and highest y, and its two ends along the wall.
 *  `framed`: how much of the rim sits hidden in a frame. */
export function paneEdges(position: Float32Array, normal: Float32Array, index: ArrayLike<number>, framed = 0): Float32Array {
  const n = position.length / 3;
  const parent = Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const corners = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map((k) => Math.round(position[i * 3 + k] * 2000)).join();
    const same = corners.get(key);
    if (same === undefined) corners.set(key, i); else parent[root(i)] = root(same);
  }
  for (let t = 0; t < index.length; t += 3) { parent[root(index[t])] = root(index[t + 1]); parent[root(index[t + 1])] = root(index[t + 2]); }
  const box = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    const b = box.get(root(i));
    if (!b) box.set(root(i), [x, x, y, y, z, z]);
    else { b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); b[4] = Math.min(b[4], z); b[5] = Math.max(b[5], z); }
  }
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const b = box.get(root(i))!; const alongX = Math.abs(normal[i * 3 + 2]) > 0.7;
    out.set([b[2] + framed, b[3] - framed, (alongX ? b[0] : b[4]) + framed, (alongX ? b[1] : b[5]) - framed], i * 4);
  }
  return out;
}

/** Whether rain strikes a pane at `at` on the face that looks along `out`: the one turned away from the `middle` (x, z) of its building. The shaders below say the same. */
export function rainStrikes(out: readonly number[], at: readonly number[], middle: readonly [number, number]): boolean {
  return (Math.abs(out[2]) > 0.7 ? out[2] * (at[2] - middle[1]) : out[0] * (at[0] - middle[0])) > 0;
}

/** Copies what has been drawn so far into `to`, in the middle of drawing. The picture is drawn with several samples a dot, and those the browser only hands over by a blit: a plain copy (copyFramebufferToTexture) is refused, and leaves black. */
export function copyDrawn(renderer: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget): void {
  const from = renderer.getRenderTarget(); const gl = renderer.getContext() as WebGL2RenderingContext; const { state } = renderer;
  const kept = from && renderer.properties.get(from) as { __webglFramebuffer: WebGLFramebuffer; __webglMultisampledFramebuffer?: WebGLFramebuffer };
  renderer.setRenderTarget(to);
  state.bindFramebuffer(gl.READ_FRAMEBUFFER, kept ? kept.__webglMultisampledFramebuffer ?? kept.__webglFramebuffer : null);
  gl.blitFramebuffer(0, 0, to.width, to.height, 0, 0, to.width, to.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  // three remembers what is bound: leave nothing behind that it does not expect.
  state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  renderer.setRenderTarget(from);
}

/** Drops and trickles on the outer faces of windows and glass rails. Each drop is a small lens: it shows the picture behind it, already drawn, bent and upside down.
 *  In winter: a little snow caught along the lower edge, and frost creeping in from the corners. */
export class Panes {
  readonly meshes: THREE.Mesh[] = [];
  /** What each skin wears in rain and in snow. */
  private readonly coats = new Map<THREE.Mesh, { rain: THREE.ShaderMaterial; snow: THREE.ShaderMaterial }>();
  // Same bytes as the picture itself (src/render/post.ts), or they could not be handed over.
  private readonly behind = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  private readonly size = new THREE.Vector2();
  private readonly material: THREE.ShaderMaterial;
  private readonly frost: THREE.ShaderMaterial;
  private copied = -1;

  constructor() {
    this.behind.texture.internalFormat = 'RGBA8';
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, forceSinglePass: true,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      uniforms: { behind: { value: this.behind.texture }, screen: { value: this.size }, clock: WEATHER.clock, amount: WEATHER.rain, day: WEATHER.day },
      vertexShader: /* glsl */`
        varying vec3 vAt; varying vec3 vWorld; varying vec3 vOut; varying vec3 vFace; varying float vFar;
        void main() {
          vAt = position; vFace = normal;
          vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
          vOut = normalize(mat3(modelMatrix) * normal);
          vec4 v = viewMatrix * w; vFar = -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */`
        uniform vec2 middle; uniform sampler2D behind; uniform vec2 screen; uniform float clock; uniform float amount; uniform float day;
        varying vec3 vAt; varying vec3 vWorld; varying vec3 vOut; varying vec3 vFace; varying float vFar;
        vec3 hash3(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
        // xy: where in the drop (-1..1), z: how solid it is
        vec3 beads(vec2 at, float cell, float share, float slow) {
          vec2 id = floor(at / cell); vec2 f = fract(at / cell) - 0.5;
          vec3 h = hash3(id + cell * 911.0);
          float beat = clock / slow + h.z * 9.0; vec3 g = hash3(id + floor(beat) * 7.13);
          float age = fract(beat);
          float r = (0.13 + 0.24 * g.z * g.z) * smoothstep(0.0, 0.04, age) * step(g.x, share);
          // Heavier drops sag a little.
          vec2 d = (f - (g.xy - 0.5) * 0.5) * vec2(1.0, 0.86);
          d.x += sin(d.y * 14.0 + h.x * 6.0) * 0.012;
          return vec3(d / max(r, 1e-3), r > 0.02 ? 1.0 - smoothstep(0.82, 1.0, length(d) / r) : 0.0) * vec3(1.0, 1.0, 1.0 - smoothstep(0.93, 1.0, age));
        }
        // Drops that run down now and then, wavering, and leave beads behind.
        vec3 runs(vec2 at) {
          float wide = 0.085; float col = floor(at.x / wide); vec3 h = hash3(vec2(col, 3.0));
          float every = 9.0 + 13.0 * h.y; float beat = clock / every + h.x * 5.0; float turn = floor(beat);
          vec3 g = hash3(vec2(col, turn + 11.0)); float t = fract(beat);
          // Stops and starts.
          float gone = 3.4 * (t * 1.25 + 0.05 * sin(t * 31.0 + g.x * 6.0) * (1.0 - t));
          float head = 2.9 - gone + 0.3 * g.y + floor(at.y / 3.0) * 3.0;
          float y = at.y;
          float x = (col + 0.3 + 0.4 * g.x) * wide + 0.006 * sin(y * 17.0 + g.z * 9.0) + 0.004 * sin(y * 41.0);
          vec2 d = vec2(at.x - x, (y - head) * (y > head ? 0.42 : 0.9)) / (0.0042 + 0.0022 * g.z);
          vec3 drop = vec3(d, 1.0 - smoothstep(0.85, 1.0, length(d)));
          // The track behind it.
          float up = y - head; float dx = (at.x - x) / (0.0021 + 0.0008 * g.y);
          float track = step(0.0, up) * (1.0 - smoothstep(0.7, 1.0, abs(dx))) * exp(-up * 2.6) * 0.75;
          return drop.z > track ? drop : vec3(dx * 0.7, 0.0, track);
        }
        void main() {
          // Only the skin that faces away from the house.
          bool ns = abs(vOut.z) > 0.7;
          vec2 away = vWorld.xz - middle;
          if (abs(vOut.y) > 0.5 || (ns ? vOut.z * away.y : vOut.x * away.x) < 0.0) discard;
          vec2 at = vec2(abs(vFace.z) > 0.7 ? vAt.x : vAt.z, vAt.y);
          float fine = max(fwidth(at.x), fwidth(at.y));
          vec3 d = runs(at);
          vec3 big = beads(at, 0.034, 0.42, 26.0); if (big.z > d.z) d = big;
          vec3 mid = beads(at + 3.17, 0.017, 0.5, 19.0); if (mid.z > d.z) d = mid;
          vec3 tiny = beads(at + 7.31, 0.0075, 0.55, 13.0); tiny.z *= 1.0 - smoothstep(0.0007, 0.002, fine); if (tiny.z > d.z) d = tiny;
          float a = d.z * (1.0 - smoothstep(0.004, 0.012, fine)) * amount;
          if (a < 0.01) discard;
          vec2 uv = gl_FragCoord.xy / screen;
          float len = dot(d.xy, d.xy);
          // Upside down, as through a tiny ball of water.
          vec2 bend = -d.xy * (0.35 + 0.65 * len) * vec2(screen.y / screen.x, 1.0) * clamp(0.075 / vFar, 0.012, 0.09);
          if (dot(vOut, cameraPosition - vWorld) < 0.0) bend.x *= ns == (vOut.z * away.y > 0.0) ? 1.0 : -1.0;
          vec3 c = texture2D(behind, clamp(uv + bend, 0.002, 0.998)).rgb;
          // Dark toward the top rim, a spark of sky low inside.
          c *= 1.0 - 0.42 * smoothstep(0.25, 1.0, len) * smoothstep(-0.5, 0.9, d.y);
          c += mix(0.012, 0.16, day) * smoothstep(0.35, 0.0, length(d.xy - vec2(0.15, -0.5)));
          gl_FragColor = vec4(c, a);
        }`,
    });
    this.frost = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      uniforms: { haze: WEATHER.haze, nearLamps: NEAR_LAMPS },
      vertexShader: /* glsl */`
        ${NEAR_LAMPS_GLSL}
        attribute vec4 pane; varying vec3 vLamps; varying vec4 vPane; varying vec3 vAt; varying vec3 vWorld; varying vec3 vOut; varying vec3 vFace;
        void main() {
          vAt = position; vFace = normal; vPane = pane;
          vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
          vOut = normalize(mat3(modelMatrix) * normal); vLamps = lampsNear(vWorld) * 0.318;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform vec2 middle; uniform vec3 haze; varying vec3 vLamps; varying vec4 vPane; varying vec3 vAt; varying vec3 vWorld; varying vec3 vOut; varying vec3 vFace;
        float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          bool ns = abs(vOut.z) > 0.7;
          vec2 away = vWorld.xz - middle;
          if (abs(vOut.y) > 0.5 || (ns ? vOut.z * away.y : vOut.x * away.x) < 0.0) discard;
          float u = abs(vFace.z) > 0.7 ? vAt.x : vAt.z;
          vec2 at = vec2(u + vPane.x * 7.0, vAt.y);
          float side = min(u - vPane.z, vPane.w - u); float up = vAt.y - vPane.x; float down = vPane.y - vAt.y;
          if (min(side, min(up, down)) < 0.0) discard;
          float fine = max(fwidth(vAt.y), 1e-4);
          // Caught along the bottom, deeper toward the corners.
          float lumps = noise(at * vec2(5.0, 1.0)) * 0.6 + noise(at * vec2(19.0, 3.0)) * 0.28 + noise(at * vec2(70.0, 9.0)) * 0.12;
          float deep = 0.018 + 0.030 * lumps + 0.055 * exp(-side / 0.07) * (0.5 + lumps);
          float snow = 1.0 - smoothstep(deep - max(fine, 0.004), deep + max(fine, 0.004), up);
          // Frost: feathers of ice that fade toward the middle.
          float from = min(min(side, up * 0.8), down * 1.6);
          float corner = exp(-(side + up) / 0.22);
          vec2 bent = mat2(0.8, 0.6, -0.6, 0.8) * at + 0.05 * vec2(noise(at * 13.0), noise(at.yx * 13.0 + 5.0));
          float feather = 0.6 * abs(noise(bent * vec2(61.0, 23.0)) - 0.5) * 2.0 + 0.4 * abs(noise(bent.yx * vec2(140.0, 47.0)) - 0.5) * 2.0;
          float reach = 0.02 + 0.07 * noise(at * 4.0 + 9.0) * noise(at * 17.0) * 2.0 + 0.15 * corner;
          float ice = (1.0 - smoothstep(0.0, reach, from)) * (0.25 + 0.75 * smoothstep(0.7, 0.1, feather)) * 0.42;
          float a = max(snow, ice);
          if (a < 0.01) discard;
          float body = 0.86 + 0.2 * smoothstep(0.0, deep, up) + 0.06 * noise(at * 160.0);
          gl_FragColor = vec4((haze + vLamps) * mix(1.05, 1.5 * body, snow), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  /** Lays the wet skin over every pane found under `root`; it moves with it. `middle`: of the building the panes belong to. */
  cover(root: THREE.Object3D, isGlass: (m: THREE.Mesh) => boolean, framed = 0, middle: readonly [number, number] = [0, 0]): void {
    // Without its uniforms while it is copied: they are to stay the same objects, not copies.
    const own = (m: THREE.ShaderMaterial): THREE.ShaderMaterial => { const { uniforms } = m; m.uniforms = {}; const c = m.clone(); m.uniforms = uniforms; c.uniforms = { ...uniforms, middle: { value: new THREE.Vector2(...middle) } }; return c; };
    const coat = { rain: own(this.material), snow: own(this.frost) };
    const panes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh && isGlass(o as THREE.Mesh)) panes.push(o as THREE.Mesh); });
    for (const p of panes) {
      const g = p.geometry;
      if (!g.getAttribute('pane') && g.index) g.setAttribute('pane', new THREE.BufferAttribute(paneEdges(plain(g.getAttribute('position')), plain(g.getAttribute('normal')), g.index.array, framed), 4));
      const skin = new THREE.Mesh(p.geometry, coat.rain);
      skin.renderOrder = 6;
      skin.raycast = () => {};
      skin.onBeforeRender = (renderer) => {
        // One copy per picture is enough for all panes; frost needs none.
        if (skin.material === coat.snow || this.copied === renderer.info.render.frame) return;
        this.copied = renderer.info.render.frame;
        renderer.getDrawingBufferSize(this.size);
        this.behind.setSize(this.size.x, this.size.y);
        copyDrawn(renderer, this.behind);
      };
      p.add(skin);
      this.meshes.push(skin); this.coats.set(skin, coat);
    }
  }

  set wears(what: 'rain' | 'snow' | null) { for (const [m, coat] of this.coats) { m.visible = what !== null; m.material = coat[what ?? 'rain']; } }
}
