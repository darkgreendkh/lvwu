import * as THREE from 'three';
import { groundHeight } from '../layout/grounds';
import { POND, SPRING } from '../layout/hill';
import { withTwins } from '../render/twins';
import { WEATHER } from '../weather/state';
import { RINGS_GLSL } from '../weather/wet';
import { GROUND_LIGHT_GLSL, bindGround, type OutdoorUniforms } from './shared';

interface Kind { at: readonly number[]; r: readonly number[]; y: number; /** What one looks into, where it is deep. */ body: string; /** How fast it swallows what lies on its bed, per metre. */ murk: number; hot: boolean }
const KINDS: Record<'pond' | 'spring', Kind> = {
  pond: { ...POND, body: 'vec3(0.020, 0.046, 0.026)', murk: 2.6, hot: false },
  // Milky with minerals.
  spring: { ...SPRING, body: 'vec3(0.150, 0.235, 0.215)', murk: 2.1, hot: true },
};

/** The lily pond by the tea house and the hot spring. Too small for a live mirror: each carries a picture of all that stands round it, taken once for every scene. */
export class Pools {
  readonly group = new THREE.Group();
  private readonly pools: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; at: THREE.Vector3; picture: THREE.WebGLCubeRenderTarget }[] = [];

  constructor(u: OutdoorUniforms, noise: THREE.Texture, toSun: THREE.Vector3, sun: THREE.Color) {
    this.group.name = 'pools';
    for (const kind of Object.values(KINDS)) {
      const { at: [cx, cz], r: [rx, rz], y } = kind; const pos: number[] = []; const depth: number[] = []; const index: number[] = []; const rings = 14; const sides = 56;
      for (let i = 0; i <= rings; i++) for (let k = 0; k < sides; k++) { const p = 1.16 * i / rings; const a = k / sides * Math.PI * 2; const x = cx + rx * p * Math.cos(a); const z = cz + rz * p * Math.sin(a); pos.push(x, y, z); depth.push(y - groundHeight(x, z)); }
      for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) { const j = (k + 1) % sides; const [a, b, c, d] = [i * sides + k, i * sides + j, (i + 1) * sides + k, (i + 1) * sides + j]; index.push(a, b, d, a, d, c); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1)); g.setIndex(index);
      const picture = new THREE.WebGLCubeRenderTarget(384, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); const at = new THREE.Vector3(cx, y + 0.35, cz);
      const m = new THREE.ShaderMaterial({
        transparent: true, fog: false,
        uniforms: { around: { value: picture.texture }, middle: { value: at }, time: u.time, ripples: { value: noise }, toSun: { value: toSun }, sunColor: { value: sun }, rainfall: WEATHER.rain, haze: WEATHER.haze, mist: WEATHER.mist, snow: WEATHER.snow },
        vertexShader: /* glsl */`
          attribute float depth; varying vec3 vAt; varying float vDepth;
          void main() { vAt = position; vDepth = depth; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */`
          uniform samplerCube around; uniform vec3 middle; uniform float time; uniform sampler2D ripples; uniform vec3 toSun; uniform vec3 sunColor; uniform float rainfall; uniform vec3 haze; uniform float mist; uniform float snow;
          varying vec3 vAt; varying float vDepth;
          #include <common>
          ${GROUND_LIGHT_GLSL}
          ${RINGS_GLSL}
          vec2 slope(vec2 p) { return texture2D(ripples, p).rg - 0.5; }
          void main() {
            vec3 v = cameraPosition - vAt; float far = length(v); v /= far; float wide = max(length(dFdx(vAt.xz)), length(dFdy(vAt.xz)));
            // Hardly any air moves among the trees${kind.hot ? '; the hot water wells up and never quite rests' : ''}.
            vec2 s = (slope(vAt.xz / 3.7 + time * vec2(0.010, 0.007)) + slope(vAt.zx / 1.9 - time * vec2(0.013, 0.009))) * ${kind.hot ? '0.085' : '0.030'} * smoothstep(0.0, 0.25, vDepth);
            if (rainfall > 0.0) s += rings(vAt.xz, time, wide) * 0.30 * rainfall * (1.0 - smoothstep(9.0, 20.0, far));
            vec3 n = normalize(vec3(-s.x, 1.0, -s.y)); float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
            vec3 ray = reflect(-v, n); ray.y = max(ray.y, 0.01);
            // The picture was taken from the middle; the woods stand some eleven metres round it.
            vec3 from = vAt - middle; float b = dot(from, ray); float t = -b + sqrt(max(b * b - dot(from, from) + 121.0, 0.0)); vec3 mirror = textureLod(around, from + ray * t, 0.6).rgb;
            float sunny = farSun(vAt, 1.0, 1.0); vec3 light = bakedSky(vAt) / PI + sunColor * max(toSun.y, 0.0) / PI * sunny;
            float clear = exp(-max(vDepth, 0.0) * ${kind.murk.toFixed(2)}); vec3 body = ${kind.body} * light * 3.0;
            float glint = pow(max(dot(reflect(-v, n), toSun), 0.0), 3000.0) * 90.0 * sunny;
            float alpha = 1.0 - (1.0 - f) * clear; vec3 c = f * (mirror + sunColor * glint) + (1.0 - f) * (1.0 - clear) * body;
            ${kind.hot ? '' : `if (snow > 0.5) {
              // Frozen over, and snow on the ice, thin in places.
              float a = texture2D(ripples, vAt.xz / 5.1).b; float d = texture2D(ripples, vAt.zx / 1.3).b; float cover = smoothstep(0.30, 0.52, a * 0.7 + d * 0.3);
              vec3 bare = light * mix(vec3(0.10, 0.125, 0.13), vec3(0.24, 0.26, 0.27), smoothstep(0.35, 0.7, d)) + mirror * (0.03 + 0.5 * pow(1.0 - max(v.y, 0.0), 5.0));
              c = mix(bare, light * vec3(0.76, 0.78, 0.81) * (0.92 + 0.16 * d), cover); alpha = 1.0;
            }`}
            float veil = 1.0 - exp(-mist * far); c = mix(c, haze, veil); alpha = mix(alpha, 1.0, veil);
            gl_FragColor = vec4(c / max(alpha, 1e-3), alpha * smoothstep(-0.02, 0.03, vDepth));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      bindGround(m as unknown as THREE.WebGLProgramParametersWithUniforms, u);
      const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 2; this.group.add(mesh); this.pools.push({ mesh, at, picture });
    }
  }

  /** Takes the pictures anew. `ready`: gathers everything round a spot, whichever way one looks. */
  photograph(renderer: THREE.WebGLRenderer, scene: THREE.Scene, ready: (at: THREE.Vector3) => void): void {
    this.group.visible = false; const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    for (const { at, picture } of this.pools) { ready(at); const eye = new THREE.CubeCamera(0.3, 900, picture); eye.position.copy(at); withTwins(scene, () => eye.update(renderer, scene)); }
    renderer.toneMapping = tone; this.group.visible = true;
  }

  /** Neither shows from the lake's side, nor from the court. */
  show(eye: THREE.Vector3, looking: boolean): void { for (const { mesh, at } of this.pools) mesh.visible = !looking || Math.hypot(eye.x - at.x, eye.z - at.z) < 42 && eye.z < -17; }
}
