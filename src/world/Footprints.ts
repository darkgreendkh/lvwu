import * as THREE from 'three';

const MOST = 260;

/** Tracks in the snow: the last few hundred steps. */
export class Footprints {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private side = 1;
  private readonly made: THREE.InstancedBufferAttribute;
  private readonly count = { value: 0 };
  /** Where the light comes from, over the ground: x, z. */
  readonly sunward = new THREE.Vector2(0, 1);

  /** `paws`: a cat's, in place of boots. */
  constructor(paws = false) {
    const [wide, long] = paws ? [0.056, 0.062] : [0.15, 0.33];
    const g = new THREE.PlaneGeometry(wide, long, 1, 1).rotateX(-Math.PI / 2);
    g.setAttribute('made', this.made = new THREE.InstancedBufferAttribute(new Float32Array(MOST).fill(-1e6), 1));
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      uniforms: { count: this.count, sunward: { value: this.sunward } },
      vertexShader: /* glsl */`
        attribute float made; uniform float count; uniform vec2 sunward; varying vec2 vAt; varying float vFresh; varying vec2 vLight; varying float vSelf;
        void main() {
          vAt = position.xz; vFresh = smoothstep(0.0, 40.0, ${MOST}.0 - (count - made)); vSelf = made;
          vec3 across = normalize(instanceMatrix[0].xyz); vec3 along = normalize(instanceMatrix[2].xyz);
          vLight = vec2(dot(across.xz, sunward), dot(along.xz, sunward));
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vAt; varying float vFresh; varying vec2 vLight; varying float vSelf;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float grain(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
        // Metres outside the outline of a boot: ball and heel, drawn in at the waist.
        float boot(vec2 p) {
          float ball = (length((p - vec2(0.004, -0.058)) / vec2(0.047, 0.088)) - 1.0) * 0.047; float heel = (length((p - vec2(0.0, 0.092)) / vec2(0.034, 0.045)) - 1.0) * 0.034;
          float k = clamp(0.5 + 0.5 * (heel - ball) / 0.045, 0.0, 1.0);
          return mix(heel, ball, k) - 0.045 * k * (1.0 - k);
        }
        // The same for a paw: one pad and four toes.
        float paw(vec2 p) {
          float d = (length((p - vec2(0.0, 0.006)) / vec2(0.0105, 0.0085)) - 1.0) * 0.0085;
          for (int i = 0; i < 4; i++) { float s = float(i) - 1.5; d = min(d, length(p - vec2(s * 0.0072, -0.0105 + abs(s) * abs(s) * 0.0028)) - 0.0042); }
          return d;
        }
        // Height of the snow, 0 down in the print, 1 as it lay, a little more where it was pushed up and crumbled.
        float lie(vec2 p) {
          ${paws ? 'float pad = paw(p) + (grain(p * 420.0 + vSelf * 7.0) - 0.5) * 0.0035; return smoothstep(-0.004, 0.0025, pad) + 0.10 * smoothstep(0.0, 0.002, pad) * (1.0 - smoothstep(0.002, 0.007, pad));' : ''}
          float d = boot(p) + (grain(p * 95.0 + vSelf * 7.0) - 0.5) * 0.011 + (grain(p * 260.0 + vSelf) - 0.5) * 0.005;
          float up = smoothstep(0.0, 0.007, d) * (1.0 - smoothstep(0.007, 0.024, d));
          float bars = smoothstep(0.35, 0.65, abs(fract(p.y * 42.0) - 0.5) * 2.0) * (1.0 - smoothstep(-0.012, -0.004, d));
          return smoothstep(-0.011, 0.004, d) + 0.16 * up + 0.10 * bars;
        }
        void main() {
          float here = lie(vAt); vec2 s = vLight * ${paws ? '0.0025' : '0.007'};
          // Its near wall keeps the light off the floor, the far one catches it.
          float slope = lie(vAt - s) - lie(vAt + s); float wall = clamp(lie(vAt + vLight * ${paws ? '0.005' : '0.016'}) - here, 0.0, 1.0);
          float deep = 1.0 - clamp(here, 0.0, 1.0);
          vec3 c = mix(vec3(1.0), vec3(0.80, 0.835, 0.885), deep) * (1.0 - 0.20 * wall) * (1.0 + clamp(slope, -0.5, 0.6) * 0.22);
          float edge = smoothstep(${(wide / 2).toFixed(4)}, ${(wide * 0.4).toFixed(4)}, abs(vAt.x)) * smoothstep(${(long / 2).toFixed(4)}, ${(long * 0.45).toFixed(4)}, abs(vAt.y));
          gl_FragColor = vec4(mix(vec3(1.0), c, vFresh * edge), 1.0);
        }`,
    }), MOST);
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MOST; i++) this.mesh.setMatrixAt(i, none);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false;
  }

  /** A foot comes down at `p`, the walker going toward `yaw`. `slope`: height of the ground around. */
  press(p: THREE.Vector3Like, yaw: number, height: (x: number, z: number) => number, side?: 1 | -1): void {
    // The very foot: right or left.
    if (side) { this.side = side; this.lay(p.x, p.y + 0.028, p.z, yaw + side * 0.1, height); return; }
    this.side = -this.side;
    this.lay(p.x + Math.cos(yaw) * 0.095 * this.side, p.y + 0.028, p.z - Math.sin(yaw) * 0.095 * this.side, yaw, height);
  }

  /** One print, just there. */
  lay(x: number, y: number, z: number, yaw: number, height: (x: number, z: number) => number): void {
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const rise = (height(x + fx * 0.15, z + fz * 0.15) - height(x - fx * 0.15, z - fz * 0.15)) / 0.3; const tilt = (height(x + fz * 0.1, z - fx * 0.1) - height(x - fz * 0.1, z + fx * 0.1)) / 0.2;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.atan(rise), yaw - this.side * 0.1, Math.atan(-tilt), 'YXZ'));
    if (this.side < 0) m.scale(new THREE.Vector3(-1, 1, 1));
    m.setPosition(x, y, z);
    this.mesh.setMatrixAt(this.next, m); this.mesh.instanceMatrix.needsUpdate = true;
    this.made.setX(this.next, ++this.count.value); this.made.needsUpdate = true;
    this.next = (this.next + 1) % MOST;
    this.mesh.visible = true;
  }

  clear(): void { this.mesh.visible = false; for (let i = 0; i < MOST; i++) this.made.setX(i, -1e6); this.made.needsUpdate = true; }
}
