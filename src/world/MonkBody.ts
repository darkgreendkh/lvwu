import * as THREE from 'three';
import { housed, roams, type Surfaces } from '../render/surfaces';
import type { MonkClipName, MonkData } from './monkData';

const WIDE = 1024;
const V = new THREE.Vector3(); const Q = new THREE.Quaternion(); const Q2 = new THREE.Quaternion(); const DOWN = new THREE.Vector3(0, -1, 0); const X = new THREE.Vector3(1, 0, 0); const Y = new THREE.Vector3(0, 1, 0);
const half = THREE.DataUtils.toHalfFloat;

/** What he holds, or has beside him. */
export type MonkThing = 'broom' | 'ladle' | 'bowl' | 'incense' | 'pail' | 'stool';

/** His figure: skin on bones, and a robe that falls as it was once seen to fall. Any mixture of his recorded pictures can be shown. */
const TO = new THREE.Vector3(); const grip = (): MonkBody['held']['broom'] => ({ share: 0, at: new THREE.Vector3(), turn: new THREE.Quaternion(), foot: new THREE.Vector3() });
export class MonkBody {
  readonly group = new THREE.Group(); readonly things = {} as Record<MonkThing, THREE.Mesh>;
  readonly materials: THREE.MeshStandardMaterial[] = [];
  /** How much of the sky he sees. */
  readonly air = { out: { value: 1 }, open: { value: 0.8 } };
  private readonly bones: THREE.Bone[]; private readonly names: string[]; private readonly rest: THREE.Vector3[];
  private readonly ways: { value: THREE.Vector4[] };
  private readonly co: Float32Array; private readonly turn: Int16Array; private readonly place: Float32Array; private readonly props: Float32Array; private readonly keep: number; private readonly wide: number;
  /** Shares of the pictures in the mixture. */
  private mix: { frame: number; share: number }[] = [];
  /** Which way his head is turned besides, radians: sideways, up. */
  readonly look = { yaw: 0, pitch: 0 }; shut = 0;
  /** 0..1: how far the bowl is tipped. */
  tip = 0;

  constructor(private readonly data: MonkData, surfaces: Surfaces) {
    const { meta, get } = data; this.names = meta.bones.map((b) => b.name); this.rest = meta.bones.map((b) => new THREE.Vector3(...b.at)); this.bones = meta.bones.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = true; return b; });
    this.co = get('robeCo'); this.turn = get('turn'); this.place = get('place'); this.props = get('props'); this.keep = meta.robe.keep; this.wide = meta.props.length * 7 + 1; this.ways = { value: Array.from({ length: this.keep / 4 }, () => new THREE.Vector4()) };
    this.group.name = 'monk'; this.group.add(...this.bones);
    const geometry = (name: string, more: Record<string, [string, number, boolean]>): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(get<Float32Array>(`${name}P`), 3)); for (const [to, [from, size, norm]] of Object.entries(more)) g.setAttribute(to, new THREE.BufferAttribute(get<Float32Array>(from), size, norm)); g.setIndex(new THREE.BufferAttribute(get<Uint16Array>(`${name}Tri`), 1)); return g; };
    const lit = (m: THREE.MeshStandardMaterial, before?: (s: THREE.WebGLProgramParametersWithUniforms) => void, key = ''): THREE.MeshStandardMaterial => { housed(m); if (before) { const { onBeforeCompile } = m; const k = m.customProgramCacheKey.call(m); m.onBeforeCompile = (s, r) => { onBeforeCompile.call(m, s, r); before(s); }; m.customProgramCacheKey = () => `${k}-${key}`; } roams(m, this.air); this.materials.push(m); return m; };
    const skeleton = new THREE.Skeleton(this.bones, this.rest.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z))); const hung = (g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean): THREE.SkinnedMesh => { const o = new THREE.SkinnedMesh(g, m); o.bind(skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = true; this.group.add(o); return o; };

    const skin = lit(new THREE.MeshStandardMaterial({ color: new THREE.Color(1.62, 1.50, 1.40), map: data.skin, normalMap: data.relief, roughness: 0.56, normalScale: new THREE.Vector2(1, 1) })); hung(geometry('skin', { normal: ['skinN', 3, true], uv: ['skinUv', 2, false], skinIndex: ['skinB', 4, false], skinWeight: ['skinW', 4, true] }), skin, true);
    const grey = (from: string, tone: readonly number[], g: THREE.BufferGeometry): THREE.BufferGeometry => { const c = get<Uint8Array>(from); const out = new Float32Array(c.length * 3); for (let i = 0; i < c.length; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = (c[i] / 255) * tone[k]; g.setAttribute('color', new THREE.BufferAttribute(out, 3)); return g; };
    hung(grey('footC', [0.80, 0.75, 0.66], geometry('foot', { normal: ['footN', 3, true], skinIndex: ['footB', 4, false], skinWeight: ['footW', 4, true] })), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })), true);
    // Eyes, brows and beard go with the head.
    const head = this.bones[this.names.indexOf('head')]; const h = this.rest[this.names.indexOf('head')]; const eyes = new THREE.Mesh(geometry('eye', { normal: ['eyeN', 3, false], uv: ['eyeUv', 2, false] }).translate(-h.x, -h.y, -h.z), lit(new THREE.MeshStandardMaterial({ map: data.eye, roughness: 0.12, color: 0xc8c4be })));
    const hair = new THREE.Mesh(grey('hairC', [0.80, 0.785, 0.74], geometry('hair', { normal: ['hairN', 3, true] })).translate(-h.x, -h.y, -h.z), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }), (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')); }, 'hair')); for (const o of [eyes, hair]) { o.frustumCulled = false; o.receiveShadow = true; } head.add(eyes, hair);

    this.group.add(this.robe(surfaces, lit));
    const wood = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }), undefined);
    for (const n of ['broom', 'ladle', 'bowl', 'incense', 'pail', 'stool'] as const) { const o = new THREE.Mesh(geometry(n, { normal: [`${n}N`, 3, true], color: [`${n}C`, 3, false] }), wood); o.castShadow = n !== 'incense'; o.receiveShadow = true; this.things[n] = o; }
  }

  /** Robe, bands and beads in one: every corner looks up how it moves in two pictures. */
  private robe(surfaces: Surfaces, lit: (m: THREE.MeshStandardMaterial, before: (s: THREE.WebGLProgramParametersWithUniforms) => void, key: string) => THREE.MeshStandardMaterial): THREE.Mesh {
    const { meta, get } = this.data; const { cloth, band, beads, scaleP, scaleN } = meta.robe; const K = this.keep; const spots = cloth + band + beads; const P = get<Int16Array>('robeP'); const N = get<Int8Array>('robeN');
    const picture = (from: ArrayLike<number>, scale: number[], most: number): THREE.DataTexture => { const high = Math.ceil(spots * K / WIDE); const out = new Uint16Array(WIDE * high * 4); for (let i = 0; i < spots; i++) for (let k = 0; k < K; k++) { const a = (i * K + k) * 4; const b = (i * K + k) * 3; for (let c = 0; c < 3; c++) out[a + c] = half(from[b + c] / most * scale[k]); } const t = new THREE.DataTexture(out, WIDE, high, THREE.RGBAFormat, THREE.HalfFloatType); t.needsUpdate = true; return t; };
    // Beads are small balls, each corner of them hanging on the bead's middle.
    const ball = new THREE.SphereGeometry(0.0074, 8, 6); const bp = ball.getAttribute('position'); const bi = ball.getIndex()!; const n = cloth + band + beads * bp.count; const mean = get<Float32Array>('robeMean'); const meanN = get<Float32Array>('robeMeanN'); const restAt = get<Float32Array>('robeRest');
    const position = new Float32Array(n * 3); const normal = new Float32Array(n * 3); const spot = new Float32Array(n); const color = new Float32Array(n * 3); const rest = new Float32Array(n * 3); const own = new Float32Array(n);
    position.set(mean.subarray(0, (cloth + band) * 3)); normal.set(meanN.subarray(0, (cloth + band) * 3)); rest.set(restAt); rest.set(mean.subarray(cloth * 3, (cloth + band) * 3), cloth * 3); for (let i = 0; i < cloth + band; i++) { spot[i] = i; color.set(i < cloth ? [0.50, 0.335, 0.165] : [0.17, 0.105, 0.058], i * 3); own[i] = 1; }
    const index = [...get<Uint16Array>('robeTri'), ...get<Uint16Array>('bandTri')]; let v = cloth + band;
    for (let b = 0; b < beads; b++) { const first = v; const c = cloth + band + b; for (let i = 0; i < bp.count; i++, v++) { V.fromBufferAttribute(bp, i); for (let k = 0; k < 3; k++) { position[v * 3 + k] = mean[c * 3 + k] + V.getComponent(k); normal[v * 3 + k] = V.getComponent(k) / 0.0074; } spot[v] = c; color.set([0.105, 0.042, 0.020], v * 3); } for (let i = 0; i < bi.count; i++) index.push(first + bi.getX(i)); }
    const g = new THREE.BufferGeometry(); for (const [name, a, size] of [['position', position, 3], ['normal', normal, 3], ['spot', spot, 1], ['color', color, 3], ['rest', rest, 3], ['cloth', own, 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(a, size)); g.setIndex(index);
    const weave = surfaces.texture('linen', 'color', false); const uniforms = { waysP: { value: picture(P, scaleP, 32767) }, waysN: { value: picture(N, scaleN, 127) }, ways: this.ways, weave: { value: weave } };
    const MOVES = /* glsl */`
      attribute float spot; uniform highp sampler2D waysP; uniform highp sampler2D waysN; uniform vec4 ways[${K / 4}];
      ivec2 wayAt(int k) { int i = int(spot + 0.5) * ${K} + k; return ivec2(i % ${WIDE}, i / ${WIDE}); }
      vec3 wayP() { vec3 s = vec3(0.0); for (int k = 0; k < ${K / 4}; k++) s += texelFetch(waysP, wayAt(4 * k), 0).xyz * ways[k].x + texelFetch(waysP, wayAt(4 * k + 1), 0).xyz * ways[k].y + texelFetch(waysP, wayAt(4 * k + 2), 0).xyz * ways[k].z + texelFetch(waysP, wayAt(4 * k + 3), 0).xyz * ways[k].w; return s; }
      vec3 wayN() { vec3 s = vec3(0.0); for (int k = 0; k < ${Math.min(K, 32) / 4}; k++) s += texelFetch(waysN, wayAt(4 * k), 0).xyz * ways[k].x + texelFetch(waysN, wayAt(4 * k + 1), 0).xyz * ways[k].y + texelFetch(waysN, wayAt(4 * k + 2), 0).xyz * ways[k].z + texelFetch(waysN, wayAt(4 * k + 3), 0).xyz * ways[k].w; return s; }`;
    const m = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MOVES}\nattribute vec3 rest; attribute float cloth; varying vec3 vRest; varying float vCloth; varying float vHigh;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(normal + wayN() + vec3(0.0, 1e-5, 0.0));').replace('#include <begin_vertex>', 'vec3 transformed = position + wayP(); vRest = rest; vCloth = cloth; vHigh = transformed.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying float vCloth; varying float vHigh; uniform sampler2D weave;')
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          if (vCloth > 0.5) {
            // The weave runs with the cloth as it was cut; its folds take it along.
            vec3 at = vRest * 5.2; float a = texture2D(weave, at.xy).g; float b = texture2D(weave, at.zy).g; vec3 cut = abs(normalize(cross(dFdx(vRest), dFdy(vRest)))); float thread = mix(a, b, smoothstep(0.4, 0.6, cut.x / (cut.x + cut.z + 1e-4)));
            diffuseColor.rgb *= 0.55 + 0.52 * thread;
            // Inside, it is in its own shade; and worn paler at the folds.
            if (!gl_FrontFacing) diffuseColor.rgb *= 0.42;
          }`);
    }, 'robe');
    const o = new THREE.Mesh(g, m); o.name = 'monk-robe'; o.frustumCulled = false; o.castShadow = o.receiveShadow = true;
    const far = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); far.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MOVES}`).replace('#include <begin_vertex>', 'vec3 transformed = position + wayP();'); }; o.customDepthMaterial = far; return o;
  }

  /** Begins a new mixture; then `add` clips at moments; then `show`. */
  begin(): void { this.mix = []; }
  add(name: MonkClipName, seconds: number, share: number): void {
    if (share <= 0) return; const c = this.data.meta.clips[name]; const n = c.frames; const f = c.loop ? THREE.MathUtils.euclideanModulo(seconds / c.seconds, 1) * n : THREE.MathUtils.clamp(seconds / c.seconds, 0, 1) * (n - 1); const i = Math.floor(f); const t = f - i; const j = c.loop ? (i + 1) % n : Math.min(i + 1, n - 1);
    this.mix.push({ frame: c.start + i, share: share * (1 - t) }, { frame: c.start + j, share: share * t });
  }
  clip(name: MonkClipName): MonkData['meta']['clips'][MonkClipName] { return this.data.meta.clips[name]; }

  show(): void {
    const total = this.mix.reduce((s, m) => s + m.share, 0); const K = this.keep; const ways = new Float32Array(K); for (const { frame, share } of this.mix) for (let k = 0; k < K; k++) ways[k] += this.co[frame * K + k] * share / total; this.ways.value.forEach((w, i) => w.fromArray(ways, i * 4));
    const nb = this.bones.length;
    for (let b = 0; b < nb; b++) {
      const bone = this.bones[b]; bone.position.set(0, 0, 0); let x = 0; let y = 0; let z = 0; let w = 0;
      for (const { frame, share } of this.mix) { const s = share / total; const p = (frame * nb + b) * 3; bone.position.x += this.place[p] * s; bone.position.y += this.place[p + 1] * s; bone.position.z += this.place[p + 2] * s; const q = (frame * nb + b) * 4; const t = this.turn; const sign = x * t[q] + y * t[q + 1] + z * t[q + 2] + w * t[q + 3] < 0 ? -s : s; x += t[q] * sign; y += t[q + 1] * sign; z += t[q + 2] * sign; w += t[q + 3] * sign; }
      bone.quaternion.set(x, y, z, w).normalize();
    }
    // The head turns about the neck, each joint its part of the way.
    const id = (n: string): number => this.names.indexOf(n); const order = ['neck2', 'head', 'lidL', 'lidR'].map(id); const [n2, hd, l, r] = order;
    for (const [at, share] of [[n2, 0.4], [hd, 0.6]] as const) { Q.setFromAxisAngle(Y, this.look.yaw * share).multiply(Q2.setFromAxisAngle(X, this.look.pitch * share)); const pivot = this.bones[at].position; for (const b of order.slice(order.indexOf(at))) { const o = this.bones[b]; if (b !== at) o.position.sub(pivot).applyQuaternion(Q).add(pivot); o.quaternion.premultiply(Q); } }
    if (this.shut > 0) for (const b of [l, r]) this.bones[b].quaternion.multiply(Q.setFromAxisAngle(X, -0.55 * this.shut));
    this.hold(total);
  }

  /** How surely each thing is in his hand now, 0..1, and how it is held there. */
  readonly held: Record<'broom' | 'ladle' | 'incense', { share: number; at: THREE.Vector3; turn: THREE.Quaternion; foot: THREE.Vector3 }> = { broom: grip(), ladle: grip(), incense: grip() };
  private hold(total: number): void {
    this.tip = 0; for (const { frame, share } of this.mix) this.tip += this.props[(frame + 1) * this.wide - 1] * share / total;
    this.data.meta.props.forEach((n, i) => {
      const g = this.held[n as 'broom']; g.share = 0; const a = V.set(0, 0, 0); const to = TO.set(0, 0, 0);
      for (const { frame, share } of this.mix) { const p = frame * this.wide + i * 7; const s = this.props[p + 6] * share / total; g.share += s; a.x += this.props[p] * s; a.y += this.props[p + 1] * s; a.z += this.props[p + 2] * s; to.x += this.props[p + 3] * s; to.y += this.props[p + 4] * s; to.z += this.props[p + 5] * s; }
      if (g.share < 1e-3) return; g.at.copy(a.divideScalar(g.share)); g.foot.copy(to.divideScalar(g.share)); const d = to.sub(a).normalize(); g.turn.setFromUnitVectors(DOWN, d); if (n === 'incense') g.at.copy(g.foot);
    });
  }
}
