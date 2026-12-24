import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Metres round a point that can shade it, and how far away corners still get their soft shade. */
const REACH = 0.16; const FAR = 24;

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Metres in front of the eye, from the depth picture. */
const DEPTH_GLSL = /* glsl */`
  uniform vec2 nearFar;
  // The nearest three tenths belong to a book held before the eyes (src/world/Book.ts).
  float metres(float d) { if (d < 0.3) d /= 0.3; return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }`;

/** What is laid over the finished picture before it goes to the screen: a soft shade where things touch, and the sun's glare.
 *  The picture is drawn just as it would be onto the canvas (tone curve included), only into a texture, so that its depth can be read afterwards. */
export class Finish {
  /** Soft shade in corners; without it the picture is only passed on. */
  shades = true;
  /** 0..1: how far everything behind a book held before the eyes is out of focus. */
  focus = 0;
  private readonly soft = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }));
  private readonly blur: THREE.ShaderMaterial; private warm = false;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly shade = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, format: THREE.RGFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  private readonly size = new THREE.Vector2();
  private readonly shader: THREE.ShaderMaterial;
  private readonly blend: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  private readonly at = new THREE.Vector4();

  constructor() {
    const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, depthTexture: depth, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    // The numbers in it are what the screen will show; nothing may convert them on the way.
    this.target.texture.internalFormat = 'RGBA8';
    // three then treats it like the canvas: same programs, tone curve in the materials.
    (this.target as { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
    const shared = { nearFar: { value: new THREE.Vector2() } };
    this.shader = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERTEX,
      uniforms: { ...shared, depth: { value: depth }, lens: { value: new THREE.Vector2() }, pixel: { value: new THREE.Vector2() } },
      fragmentShader: /* glsl */`
        uniform highp sampler2D depth; uniform vec2 lens; uniform vec2 pixel; varying vec2 vUv;
        ${DEPTH_GLSL}
        vec3 place(vec2 uv) {
          // The depth belongs to the middle of a dot of the full picture.
          uv = (floor(uv / pixel) + 0.5) * pixel; float z = metres(texture2D(depth, uv).x); return vec3((uv * 2.0 - 1.0) * lens * z, -z); }
        void main() {
          vec2 here = (floor(vUv / pixel - 0.5) + 0.5) * pixel;
          float z = metres(texture2D(depth, here).x);
          gl_FragColor = vec4(1.0, min(1.0, z / ${FAR.toFixed(1)}), 0.0, 1.0);
          if (z > ${FAR.toFixed(1)}) return;
          vec3 p = vec3((here * 2.0 - 1.0) * lens * z, -z);
          // Of both neighbours take the nearer one: across an edge the other lies on something else.
          vec3 l = p - place(here - vec2(pixel.x, 0.0)), r = place(here + vec2(pixel.x, 0.0)) - p, d = p - place(here - vec2(0.0, pixel.y)), u = place(here + vec2(0.0, pixel.y)) - p;
          vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
          vec2 cell = mod(gl_FragCoord.xy, 4.0);
          float turn = (cell.x * 4.0 + cell.y + 0.5) / 16.0; turn = fract(turn * 5.0 + floor(cell.y) * 0.25) * 6.2832;
          vec2 reach = min(vec2(0.16), ${REACH.toFixed(2)} / (z * lens * 2.0));
          float dark = 0.0;
          for (int i = 0; i < 10; i++) {
            float k = (float(i) + 0.5) / 10.0; float a = turn + float(i) * 2.39996;
            vec3 v = place(here + vec2(cos(a), sin(a)) * reach * (0.12 + 0.88 * k)) - p; float dd = dot(v, v);
            dark += max(0.0, dot(v, n) - 0.02 - 0.0035 * z) / (dd + 0.004) * max(0.0, 1.0 - dd / ${(REACH * REACH).toFixed(4)}) * 0.16;
          }
          gl_FragColor.r = 1.0 - min(1.0, dark) * (1.0 - smoothstep(${(FAR * 0.5).toFixed(1)}, ${FAR.toFixed(1)}, z));
        }`,
    });
    // What is out of focus: a picture a quarter as wide, without the book in front, smeared along one way, then along the other. Alpha counts how much of each dot was background.
    this.blur = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERTEX, uniforms: { picture: { value: this.target.texture }, depth: { value: depth }, along: { value: new THREE.Vector2() }, first: { value: 1 } },
      fragmentShader: /* glsl */`
        uniform sampler2D picture; uniform highp sampler2D depth; uniform vec2 along; uniform float first; varying vec2 vUv;
        void main() {
          vec4 sum = vec4(0.0);
          for (int i = -8; i <= 8; i++) {
            vec2 at = vUv + along * float(i); vec4 c = texture2D(picture, at); if (first > 0.5) c = vec4(c.rgb * c.rgb, 1.0) * step(0.3, texture2D(depth, at).x);
            // A lens spreads a point evenly over a disc, hardly less at its rim.
            sum += c * (1.0 - 0.0085 * float(i * i));
          }
          gl_FragColor = sum / 13.53;
        }`,
    });
    this.blend = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, defines: { SHADES: '' },
      uniforms: { ...shared, focus: { value: 0 }, soft: { value: this.soft[1].texture }, picture: { value: this.target.texture }, depth: { value: depth }, shade: { value: this.shade.texture }, pixel: { value: new THREE.Vector2() }, sun: { value: new THREE.Vector4(0, 0, 0, 1) }, sunColor: { value: new THREE.Color() } },
      vertexShader: /* glsl */`
        uniform highp sampler2D depth; uniform vec4 sun; varying vec2 vUv; varying float vSun;
        void main() {
          vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0);
          // How much of the sun is free: spots round its middle where nothing stands in front of the sky.
          vSun = 0.0;
          if (sun.z > 0.0) {
            for (int i = 0; i < 24; i++) {
              float a = float(i) * 2.39996; vec2 at = sun.xy + vec2(cos(a) / sun.w, sin(a)) * 0.016 * sqrt((float(i) + 0.5) / 24.0);
              if (all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) vSun += step(0.99999, texture2D(depth, at).x) / 24.0;
            }
            vSun *= sun.z;
          }
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D picture; uniform sampler2D shade; uniform highp sampler2D depth; uniform vec2 pixel; uniform vec4 sun; uniform vec3 sunColor; uniform float focus; uniform sampler2D soft; varying vec2 vUv; varying float vSun;
        ${DEPTH_GLSL}
        void main() {
          vec3 seen = texture2D(picture, vUv).rgb;
          #ifdef SHADES
            float d = texture2D(depth, vUv).x; float z = metres(d) / ${FAR.toFixed(1)};
            // A book before the eyes knows its own shade; this one would be too coarse so near.
            if (z < 1.0 && d >= 0.3) {
              // The shade was worked out at half size with a pattern of 4 by 4 dots: average one pattern, and only over what lies as far away.
              float sum = 0.0, weight = 0.0001;
              for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
                vec2 s = texture2D(shade, vUv + (vec2(float(i), float(j)) - 1.5) * pixel).rg;
                float w = max(0.0, 1.0 - abs(s.g - z) / (0.006 + 0.03 * z)); sum += s.r * w; weight += w;
              }
              float open = weight > 0.01 ? sum / weight : 1.0;
              // Things that shine or lie in full sun keep more of their light.
              float bright = max(seen.r, max(seen.g, seen.b));
              seen *= mix(1.0, open, 0.38 - 0.19 * smoothstep(0.7, 1.0, bright));
            }
          #endif
          if (focus > 0.0 && texture2D(depth, vUv).x >= 0.3) {
            vec4 far = texture2D(soft, vUv); seen = mix(seen, sqrt(far.rgb / max(far.a, 1e-3)), smoothstep(0.0, 0.25, focus) * step(1e-3, far.a)) * (1.0 - 0.16 * focus);
          }
          if (vSun > 0.0) {
            vec2 off = (vUv - sun.xy) * vec2(sun.w, 1.0); float r = length(off);
            float glare = vSun * (0.34 * exp(-r * 9.0) + 0.16 * exp(-r * 2.6) + 0.35 * exp(-r * r * 900.0));
            seen = 1.0 - (1.0 - seen) * (1.0 - min(vec3(0.95), sunColor * glare));
          }
          gl_FragColor = vec4(seen, 1.0);
        }`,
    });
  }

  /** Draws the view onto the canvas. `sun`: where it stands, its colour, and how much it dazzles (0: there is none). */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, sun: { to: THREE.Vector3; color: THREE.Color; glare: number }): void {
    const { size, target, shade, shader, blend, quad } = this;
    renderer.getDrawingBufferSize(size);
    if (target.width !== size.x || target.height !== size.y) { target.setSize(size.x, size.y); shade.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2)); for (const t of this.soft) t.setSize(Math.ceil(size.x / 4), Math.ceil(size.y / 4)); }
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const eye = camera as THREE.PerspectiveCamera; const m = eye.projectionMatrix.elements;
    // Plans seen from above have no depth worth the name.
    const shades = this.shades && eye.isPerspectiveCamera;
    if (('SHADES' in blend.defines!) !== shades) { if (shades) blend.defines!.SHADES = ''; else delete blend.defines!.SHADES; blend.needsUpdate = true; }
    if (eye.isPerspectiveCamera) (shader.uniforms.nearFar.value as THREE.Vector2).set(eye.near, eye.far);
    const auto = renderer.autoClear; renderer.autoClear = false;
    if (shades) {
      (shader.uniforms.lens.value as THREE.Vector2).set(1 / m[0], 1 / m[5]);
      (shader.uniforms.pixel.value as THREE.Vector2).set(1 / size.x, 1 / size.y);
      renderer.setRenderTarget(shade); quad.material = shader; quad.render(renderer);
    }
    // Once at the start too, so that nothing has to be compiled when a book is picked up.
    if (this.focus > 0 || !this.warm) {
      this.warm = true; const { blur, soft: [a, b] } = this; const reach = 0.0030 * this.focus; const along = blur.uniforms.along.value as THREE.Vector2; quad.material = blur;
      blur.uniforms.picture.value = target.texture; blur.uniforms.first.value = 1; along.set(reach * size.y / size.x, 0); renderer.setRenderTarget(a); quad.render(renderer);
      blur.uniforms.picture.value = a.texture; blur.uniforms.first.value = 0; along.set(0, reach); renderer.setRenderTarget(b); quad.render(renderer);
    }
    blend.uniforms.focus.value = this.focus;
    (blend.uniforms.pixel.value as THREE.Vector2).set(1 / shade.width, 1 / shade.height);
    const at = this.at.set(sun.to.x, sun.to.y, sun.to.z, 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    const ahead = eye.isPerspectiveCamera && at.w > 0;
    (blend.uniforms.sun.value as THREE.Vector4).set(at.x / at.w * 0.5 + 0.5, at.y / at.w * 0.5 + 0.5, ahead ? sun.glare : 0, size.x / size.y);
    (blend.uniforms.sunColor.value as THREE.Color).copy(sun.color);
    renderer.setRenderTarget(null); quad.material = blend; quad.render(renderer);
    renderer.autoClear = auto;
  }
}
