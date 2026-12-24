import * as THREE from 'three';

const MOST = 260;

/** Tracks in the snow: the last few hundred steps. */
export class Footprints {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private side = 1;
  private readonly made: THREE.InstancedBufferAttribute;
  private readonly count = { value: 0 };

  constructor() {
    const g = new THREE.PlaneGeometry(0.15, 0.33, 1, 1).rotateX(-Math.PI / 2);
    g.setAttribute('made', this.made = new THREE.InstancedBufferAttribute(new Float32Array(MOST).fill(-1e6), 1));
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      uniforms: { count: this.count },
      vertexShader: 'attribute float made; uniform float count; varying vec2 vAt; varying float vFresh; void main() { vAt = vec2(position.x, position.z); vFresh = smoothstep(0.0, 40.0, float(' + MOST + ') - (count - made)); gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vAt; varying float vFresh;
        float oval(vec2 p, vec2 c, vec2 r) { return length((p - c) / r) - 1.0; }
        void main() {
          // Sole and heel, pressed in: shaded within, brightest where the rim has been pushed up.
          float sole = oval(vAt, vec2(0.004, -0.055), vec2(0.049, 0.088)); float heel = oval(vAt, vec2(0.0, 0.088), vec2(0.037, 0.048)); float d = min(sole, heel);
          float in_ = 1.0 - smoothstep(-0.28, 0.05, d); float rim = smoothstep(-0.05, 0.10, d) * (1.0 - smoothstep(0.10, 0.42, d));
          float tread = 0.94 + 0.06 * step(0.5, fract(vAt.y * 55.0));
          vec3 c = mix(vec3(1.0), vec3(0.58, 0.64, 0.74) * tread, in_) * (1.0 + 0.06 * rim);
          gl_FragColor = vec4(mix(vec3(1.0), c, vFresh), 1.0);
        }`,
    }), MOST);
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MOST; i++) this.mesh.setMatrixAt(i, none);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false;
  }

  /** A foot comes down at `p`, the walker going toward `yaw`. `slope`: height of the ground around. */
  press(p: THREE.Vector3Like, yaw: number, height: (x: number, z: number) => number): void {
    this.side = -this.side;
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)]; const [x, z] = [p.x + Math.cos(yaw) * 0.095 * this.side, p.z - Math.sin(yaw) * 0.095 * this.side];
    const rise = (height(x + fx * 0.15, z + fz * 0.15) - height(x - fx * 0.15, z - fz * 0.15)) / 0.3; const tilt = (height(x + fz * 0.1, z - fx * 0.1) - height(x - fz * 0.1, z + fx * 0.1)) / 0.2;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.atan(rise), yaw - this.side * 0.1, Math.atan(-tilt), 'YXZ'));
    if (this.side < 0) m.scale(new THREE.Vector3(-1, 1, 1));
    m.setPosition(x, p.y + 0.012, z);
    this.mesh.setMatrixAt(this.next, m); this.mesh.instanceMatrix.needsUpdate = true;
    this.made.setX(this.next, ++this.count.value); this.made.needsUpdate = true;
    this.next = (this.next + 1) % MOST;
    this.mesh.visible = true;
  }

  clear(): void { this.mesh.visible = false; for (let i = 0; i < MOST; i++) this.made.setX(i, -1e6); this.made.needsUpdate = true; }
}
