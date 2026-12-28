import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GROUNDS, WATER_Y, groundHeight, shoreDistance } from '../layout/grounds';
import { WEATHER } from '../weather/state';
import { RINGS_GLSL } from '../weather/wet';
import { HEAD_LAYER } from '../person/people';
import { withTwins } from '../render/twins';
import { FIELD, type OutdoorUniforms } from './shared';
import { WAKES, WAKES_GLSL } from './wakes';
import { RIPPLE_GLSL, Waves } from './waves';

/** The mirror picture reaches this much past the edges of the view: ripples and quick turns look there. */
const SPARE = 1.1;

/** How near the things in the mirror picture are, from its depth: one divided by the metres from the mirrored eye, a little smoothed, so that it can be read between dots. */
class Nearness {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  private readonly back = new THREE.Matrix4();
  private readonly quad: FullScreenQuad;

  constructor(depth: THREE.DepthTexture) {
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { depth: { value: depth }, back: { value: this.back }, dot1: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        uniform highp sampler2D depth; uniform mat4 back; uniform vec2 dot1; varying vec2 vUv;
        float near(vec2 uv) {
          float d = texture2D(depth, uv).x; if (d > 0.999999) return 0.0;
          vec4 q = back * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return 1.0 / max(length(q.xyz / q.w), 0.1);
        }
        void main() { gl_FragColor = vec4((near(vUv) * 2.0 + near(vUv + dot1 * vec2(1.5, 0.5)) + near(vUv + dot1 * vec2(-0.5, 1.5)) + near(vUv + dot1 * vec2(-1.5, -0.5)) + near(vUv + dot1 * vec2(0.5, -1.5))) / 6.0, 0.0, 0.0, 1.0); }`,
    }));
  }

  get texture(): THREE.Texture { return this.target.texture; }

  /** `lens`: the projection the mirror picture was drawn with, bent depth and all. */
  draw(renderer: THREE.WebGLRenderer, lens: THREE.Matrix4, width: number, height: number): void {
    this.back.copy(lens).invert();
    ((this.quad.material as THREE.ShaderMaterial).uniforms.dot1.value as THREE.Vector2).set(1 / width, 1 / height);
    this.target.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target); this.quad.render(renderer); renderer.setRenderTarget(before);
  }
}

/** So many places where something struck the water spread rings at a time, for so many seconds. */
const STRUCK = 8; const SPREADS = 7;
/** Each: place, when, and how hard; and whether any rings are about at all. */
export class Struck {
  readonly at = { value: Array.from({ length: STRUCK }, () => new THREE.Vector4(0, 0, -1e3, 0)) }; readonly any = { value: 0 };
  private next = 0; private last = -1e3;
  add(x: number, z: number, time: number, force: number): void { this.at.value[this.next++ % STRUCK].set(x, z, time, force); this.last = time; }
  update(time: number): void { this.any.value = time - this.last < SPREADS ? 1 : 0; }
}
const STRUCK_GLSL = /* glsl */`
uniform vec4 struck[${STRUCK}]; uniform float struckAny;
vec2 struckRings(vec2 at, float t, float wide) {
  vec2 sum = vec2(0.0);
  for (int i = 0; i < ${STRUCK}; i++) {
    vec4 s = struck[i]; float age = t - s.z; if (age < 0.0 || age > ${SPREADS.toFixed(1)} || s.w <= 0.0) continue;
    vec2 d = at - s.xy; float r = length(d); float front = 0.10 + 0.46 * age - 0.012 * age * age; float behind = front - r; if (behind < -0.03) continue;
    // Few rings and close together at first, wider apart the longer they travel; the water calms down from the middle.
    float gap = 0.10 + 0.030 * age; float x = max(behind, 0.0);
    float size = smoothstep(-0.03, gap * 0.4, behind) * exp(-x * 2.4 / (0.25 + 0.45 * front)) * smoothstep(0.0, 0.05, r) * smoothstep(0.0, 0.08, age) * pow(1.0 - age / ${SPREADS.toFixed(1)}, 1.6) / (1.0 + 0.9 * front);
    sum += d / max(r, 1e-4) * sin(6.2832 * x / gap) * size * s.w * (1.0 - smoothstep(0.5, 1.6, wide / gap));
  }
  return sum;
}`;

/** The lake: a live mirror at half size, broken by small ripples, clear at the shore and dark farther out. */
export function buildWater(u: OutdoorUniforms, noise: THREE.Texture, toSun: THREE.Vector3, sun: THREE.Color, hide: () => THREE.Object3D[]): THREE.Mesh {
  const [cx, cz] = GROUNDS.lake.center;
  // Small squares over all the water and a strip of bank, so that any outline will do. The shader finds the edge by the depth.
  const step = 0.4; const nx = Math.ceil(56 / step); const nz = Math.ceil(48 / step);
  const pos: number[] = []; const depth: number[] = []; const index: number[] = [];
  const known = new Map<number, number>();
  const at = (i: number, j: number): [number, number] => [-28 + i * step, -23 + j * step];
  const corner = (i: number, j: number): number => {
    const key = j * (nx + 1) + i; let k = known.get(key);
    if (k === undefined) {
      known.set(key, k = depth.length);
      const [x, z] = at(i, j);
      // The mirror wants its plane in xy, facing +z.
      pos.push(x, -z, 0); depth.push(WATER_Y - groundHeight(cx + x, cz + z));
    }
    return k;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const [x, z] = at(i + 0.5, j + 0.5);
    if (shoreDistance(cx + x, cz + z) > 0.6) continue;
    const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  g.computeVertexNormals();

  const shader = {
    name: 'Lake',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: /* glsl */`
      attribute float depth;
      varying vec3 vFlat; varying vec3 vAt; varying float vDepth;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vFlat = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xyz; vDepth = depth;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform sampler2D nearness; uniform mat4 textureMatrix; uniform vec2 mirrorSize;
      uniform vec2 fieldCorner; uniform sampler2D ripples; uniform float time; uniform vec3 toSun; uniform vec3 sunColor; uniform float rainfall; uniform vec3 haze; uniform float mist; uniform float snow; uniform float day; uniform sampler2D groundLight; uniform sampler2D groundSun;
      varying vec3 vFlat; varying vec3 vAt; varying float vDepth;
      #include <common>
      #include <fog_pars_fragment>
      ${RINGS_GLSL}
      ${RIPPLE_GLSL}
      ${STRUCK_GLSL}
      ${WAKES_GLSL}
      // Places are counted from the middle of the lake here, as the mirror does: east, north, up.
      vec2 seenAt(vec3 p) { vec4 q = textureMatrix * vec4(p, 1.0); return q.xy / q.w; }
      // How far beyond the water (itself far metres from the eye) the thing is that the mirror picture shows at uv.
      float reach(vec2 uv, float far) { return clamp(1.0 / max(texture2D(nearness, uv).r, 0.0025) - far, 0.02, 400.0); }
      void main() {
        vec3 v = cameraPosition - vAt; float far = length(v); v /= far;
        // Patches of breeze between smooth water; they travel with the wind.
        float breeze = smoothstep(0.34, 0.72, texture2D(ripples, vAt.xz / 41.0 - time * vec2(0.0062, 0.0050)).b * 0.75 + texture2D(ripples, vAt.zx / 13.0 - time * vec2(0.012, 0.015)).b * 0.25);
        float wide = max(length(dFdx(vAt.xz)), length(dFdy(vAt.xz)));
        float deep = smoothstep(-0.05, 0.5, vDepth); float lost;
        vec2 s = ripple(vAt.xz, vec3(0.010, 0.013, 0.021) * mix(vec3(0.7, 0.4, 0.16), vec3(1.0), breeze) * deep, wide, lost);
        float ringed = 0.0;
        if (rainfall > 0.0) {
          // Rings close by; farther off the struck water just turns rough.
          float near = 1.0 - smoothstep(9.0, 24.0, far);
          if (near > 0.0) {
            vec2 ring = rings(vAt.xz, time, wide) * 0.36 * near * rainfall; s += ring;
            // The mirror picture knows no sky overhead, where clouds are brightest: the far side of each ring throws it to the eye, the near side the dark woods.
            ringed = clamp(dot(ring, normalize(v.xz + 1e-4)) * 3.2, -0.38, 0.75);
          }
          lost += 0.0016 * max(1.0 - near, smoothstep(0.010, 0.040, wide)) * rainfall;
        }
        if (struckAny > 0.5) { vec2 ring = struckRings(vAt.xz, time, wide) * 0.9; s += ring; ringed = clamp(ringed + dot(ring, normalize(v.xz + 1e-4)) * 3.0, -0.5, 0.9); }
        // Behind ducks and boat. As with the rings, the sloped water shows more or less of the bright sky overhead, which the mirror picture does not know.
        if (duckWhere.w + boatWhere.w > 0.5) { vec2 wake = waked(duckWaves, duckWhere, vAt.xz) + waked(boatWaves, boatWhere, vAt.xz); s += wake; ringed = clamp(ringed + dot(wake, normalize(v.xz + 1e-4)) * 3.0, -0.5, 0.9); }
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        // Uneven water never quite lies edge on.
        float f = 0.02 + 0.98 * pow(1.0 - min(1.0, sqrt(pow2(max(dot(n, v), 0.0)) + lost)), 5.0);
        vec2 uv = seenAt(vFlat);
        // Where the bent ray meets what is mirrored: things that touch the water keep still, treetops and clouds sway. That also holds a picture one frame old in its place while one walks.
        float off = reach(uv, far); vec3 way = reflect(-v, n); way.y = max(way.y, 0.004); way = vec3(way.x, -way.z, way.y);
        off = min(off, reach(seenAt(vFlat + way * off), far));
        vec2 to = seenAt(vFlat + way * off);
        // Ripples too small to see smear the picture, up and down far more than sideways; where it is squeezed together, a coarser copy is read.
        vec2 dots = to * mirrorSize; float squeeze = max(length(dFdx(dots)), length(dFdy(dots)));
        vec2 along = seenAt(vFlat + normalize(way + vec3(0.0, 0.0, 2.0 * sqrt(lost) + 0.0015)) * off) - to;
        float lod = clamp(log2(max(squeeze * 0.8, length(along * mirrorSize) * 0.6)), 0.0, 5.0); vec3 mirror = vec3(0.0);
        for (int i = -2; i <= 2; i++) mirror += textureLod(tDiffuse, to + along * float(i) * 0.75, lod).rgb * (i == 0 ? 0.32 : abs(i) == 1 ? 0.24 : 0.10);
        float clear = exp(-max(vDepth, 0.0) * 1.5);
        vec3 body = mix(vec3(0.016, 0.040, 0.030), vec3(0.011, 0.018, 0.019), snow) * (0.35 * sunColor.g + 0.9 * day);
        // The sun breaks up into sparks; the finer the ripples, the wider they are strewn.
        vec2 bend = fwidth(s); float spread = 1.0 / (1.0 + 12000.0 * (lost * 4.0 + dot(bend, bend) * 0.5 + 0.00002));
        float glint = pow(max(dot(reflect(-v, n), toSun), 0.0), 12000.0 * spread) * 700.0 * spread;
        float alpha = 1.0 - (1.0 - f) * clear * step(0.0, vDepth);
        float veil = 1.0 - exp(-mist * far);
        vec3 c = (f * (mirror + sunColor * glint) + (1.0 - f) * (1.0 - clear) * body) * (1.0 + ringed);
        if (snow > 0.5) {
          // Ice grows out from the shore: snowed over by the land, then grey and bare, then a ragged edge with loose plates.
          float wide = texture2D(ripples, vAt.xz / 13.0).b; float mid = texture2D(ripples, vAt.zx / 3.7).b; float small = texture2D(ripples, vAt.xz / 0.9).b;
          float reach = vDepth + (wide - 0.5) * 1.15 + (mid - 0.5) * 0.28;
          float edge = max(fwidth(reach) * 1.5, 0.012);
          float ice = 1.0 - smoothstep(1.02 - edge, 1.02 + edge, reach);
          float plates = smoothstep(0.60, 0.60 + edge * 2.0, texture2D(ripples, vAt.xz / 5.3 + 0.37).b + (small - 0.5) * 0.05) * (1.0 - smoothstep(1.5, 1.9, reach));
          ice = max(ice, plates);
          if (ice > 0.0) {
            float cover = smoothstep(0.0, 0.22, 0.86 - reach * 0.62 + (mid - 0.5) * 0.7 + (small - 0.5) * 0.25);
            vec2 spot = (vAt.xz - fieldCorner) / vec2(100.0, 200.0);
            vec3 light = texture2D(groundLight, spot).rgb + sunColor * toSun.y / PI * texture2D(groundSun, spot).r;
            float fi = 0.035 + 0.6 * pow(1.0 - max(v.y, 0.0), 5.0);
            vec3 dull = texture2D(tDiffuse, uv + (vec2(mid, small) - 0.5) * 0.02).rgb;
            vec3 bare = light * mix(vec3(0.10, 0.125, 0.13), vec3(0.26, 0.28, 0.29), smoothstep(0.35, 0.7, small * 0.4 + mid * 0.6)) + dull * fi;
            vec3 rim = light * 0.62 * smoothstep(1.02 - edge - 0.05, 1.02 - edge, reach) * (1.0 - smoothstep(1.02, 1.05, reach));
            c = mix(c, mix(bare + rim, light * vec3(0.76, 0.78, 0.81) * (0.92 + 0.16 * small), cover), ice);
            alpha = mix(alpha, 1.0, ice);
          }
        }
        c = mix(c, haze, veil); alpha = mix(alpha, 1.0, veil);
        gl_FragColor = vec4(c / max(alpha, 1e-3), alpha * mix(smoothstep(-0.02, 0.05, vDepth), smoothstep(-0.05, -0.02, vDepth), snow));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  };
  const water = new Reflector(g, { textureWidth: 960, textureHeight: 540, clipBias: 0.02, multisample: 0, shader });
  const mat = water.material as THREE.ShaderMaterial;
  const picture = water.getRenderTarget(); const waves = new Waves(); const mirrorSize = new THREE.Vector2();
  picture.depthTexture = new THREE.DepthTexture(960, 540, THREE.FloatType); const nearness = new Nearness(picture.depthTexture);
  picture.texture.generateMipmaps = true; picture.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const struck = new Struck(); water.userData.struck = struck;
  Object.assign(mat.uniforms, WAKES.uniforms, { struck: struck.at, struckAny: struck.any, waves: { value: waves.texture }, nearness: { value: nearness.texture }, mirrorSize: { value: mirrorSize }, time: u.time, ripples: { value: noise }, toSun: { value: toSun }, sunColor: { value: sun }, rainfall: WEATHER.rain, haze: WEATHER.haze, mist: WEATHER.mist, snow: WEATHER.snow, day: WEATHER.day, groundLight: u.groundLight, groundSun: u.groundSun, fieldCorner: { value: new THREE.Vector2(FIELD.x0, FIELD.z0) } });
  mat.transparent = true;
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, WATER_Y, cz);
  water.renderOrder = 2;
  const mirror = water.onBeforeRender;
  // Drawing all that is mirrored costs a second view, so it is done every other frame, and not in one that draws shadows anew. The shader puts the old picture where it belongs by its depth.
  const drawn = { at: new THREE.Vector3(1e9, 0, 0), gaze: new THREE.Vector3(), age: 0 }; const spot = new THREE.Vector3(); const gaze = new THREE.Vector3();
  water.onBeforeRender = function (...args) {
    const camera = args[2] as THREE.PerspectiveCamera;
    waves.draw(args[0], u.time.value); WAKES.draw(args[0], u.time.value); struck.update(u.time.value);
    spot.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(gaze);
    const jumped = spot.distanceToSquared(drawn.at) > 0.25 || gaze.dot(drawn.gaze) < 0.985;
    if (!jumped && ++drawn.age < (water.userData.busy ? 3 : 2)) return;
    drawn.at.copy(spot); drawn.gaze.copy(gaze); drawn.age = 0;
    water.getReflectionCamera(camera).layers.enable(HEAD_LAYER);
    const hidden = hide().filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    const lens = camera.projectionMatrix.elements; const [w, h] = [lens[0], lens[5]];
    lens[0] /= SPARE; lens[5] /= SPARE;
    try { withTwins(args[1], () => mirror.apply(this, args)); } finally { lens[0] = w; lens[5] = h; }
    nearness.draw(args[0], water.getReflectionCamera(camera).projectionMatrix, picture.width, picture.height);
    mirrorSize.set(picture.width, picture.height);
    for (const o of hidden) o.visible = true;
  };
  return water;
}
