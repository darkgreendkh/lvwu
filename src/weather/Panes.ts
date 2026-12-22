import * as THREE from 'three';
import { WEATHER } from './state';

/** Drops and trickles on the outer faces of windows and glass rails. Each drop is a small lens: it shows the picture behind it, already drawn, bent and upside down. */
export class Panes {
  readonly meshes: THREE.Mesh[] = [];
  private readonly behind = new THREE.FramebufferTexture(16, 16);
  private readonly size = new THREE.Vector2();
  private readonly material: THREE.ShaderMaterial;
  private copied = -1;

  constructor() {
    this.behind.minFilter = this.behind.magFilter = THREE.LinearFilter;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, forceSinglePass: true,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      uniforms: { behind: { value: this.behind }, screen: { value: this.size }, clock: WEATHER.clock, amount: WEATHER.rain },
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
        uniform sampler2D behind; uniform vec2 screen; uniform float clock; uniform float amount;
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
          if (abs(vOut.y) > 0.5 || (ns ? vOut.z * vWorld.z : vOut.x * vWorld.x) < 0.0) discard;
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
          if (dot(vOut, cameraPosition - vWorld) < 0.0) bend.x *= ns == (vOut.z * vWorld.z > 0.0) ? 1.0 : -1.0;
          vec3 c = texture2D(behind, clamp(uv + bend, 0.002, 0.998)).rgb;
          // Dark toward the top rim, a spark of sky low inside.
          c *= 1.0 - 0.42 * smoothstep(0.25, 1.0, len) * smoothstep(-0.5, 0.9, d.y);
          c += 0.16 * smoothstep(0.35, 0.0, length(d.xy - vec2(0.15, -0.5)));
          gl_FragColor = vec4(c, a);
        }`,
    });
  }

  /** Lays the wet skin over every pane found under `root`; it moves with it. */
  cover(root: THREE.Object3D, isGlass: (m: THREE.Mesh) => boolean): void {
    const panes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh && isGlass(o as THREE.Mesh)) panes.push(o as THREE.Mesh); });
    for (const p of panes) {
      const skin = new THREE.Mesh(p.geometry, this.material);
      skin.renderOrder = 6;
      skin.raycast = () => {};
      skin.onBeforeRender = (renderer) => {
        // One copy per picture is enough for all panes.
        if (this.copied === renderer.info.render.frame) return;
        this.copied = renderer.info.render.frame;
        renderer.getDrawingBufferSize(this.size);
        if (this.behind.image.width !== this.size.x || this.behind.image.height !== this.size.y) {
          this.behind.dispose();
          this.behind.image = { width: this.size.x, height: this.size.y };
          this.behind.needsUpdate = true;
        }
        renderer.copyFramebufferToTexture(this.behind);
      };
      p.add(skin);
      this.meshes.push(skin);
    }
  }

  set visible(v: boolean) { for (const m of this.meshes) m.visible = v; }
}
