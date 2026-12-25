import * as THREE from 'three';
import type { Body } from './Body';
import { HIPS } from './rig';

/** Half the width and length of the dark under a foot, and under the whole body, metres. */
const FOOT = [0.11, 0.21] as const; const WHOLE = [0.42, 0.36] as const;
/** Over the floor by this much. */
const OVER = 0.004;

/** The soft dark on the ground beneath somebody: one patch under each foot, fainter as it lifts, and a wide faint one. */
export class Shade {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.BufferAttribute(new Float32Array(36), 3).setUsage(THREE.DynamicDrawUsage); private readonly dark = new THREE.BufferAttribute(new Float32Array(12), 1).setUsage(THREE.DynamicDrawUsage);

  constructor() {
    const g = new THREE.BufferGeometry(); const uv: number[] = []; const index: number[] = []; for (let i = 0; i < 3; i++) { uv.push(0, 0, 1, 0, 1, 1, 0, 1); const o = i * 4; index.push(o, o + 2, o + 1, o, o + 3, o + 2); }
    g.setAttribute('position', this.at); g.setAttribute('dark', this.dark); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide,
      vertexShader: 'attribute float dark; varying vec2 vAt; varying float vDark; void main() { vAt = uv * 2.0 - 1.0; vDark = dark; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vAt; varying float vDark; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, vDark * pow(max(0.0, 1.0 - length(vAt)), 1.5)); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }

  private patch(i: number, x: number, y: number, z: number, yaw: number, wide: number, long: number, dark: number): void {
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)]; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => { this.at.setXYZ(i * 4 + k, x + c * a * wide + s * b * long, y, z - s * a * wide + c * b * long); this.dark.setX(i * 4 + k, dark); });
  }

  /** `origin`: where the body is drawn from. */
  follow(body: Body, origin: THREE.Vector3, seen: number): void {
    const { gait: { feet, airborne, stairs }, build, root } = body;
    feet.forEach((f, k) => { const over = Math.max(0, f.ankle.y - build.ankle - f.print.at.y); this.patch(k, f.ankle.x - Math.sin(f.yaw) * 0.075 - origin.x, f.print.at.y + OVER - origin.y, f.ankle.z - Math.cos(f.yaw) * 0.075 - origin.z, f.yaw, FOOT[0], FOOT[1], 0.5 * seen * Math.exp(-over / 0.05) * (airborne ? 0 : 1)); });
    const hips = body.figure.at[HIPS]; const on = body.rested; const mix = (a: number, b: number): number => a + (b - a) * on;
    // Whoever sits darkens what they sit on.
    this.patch(2, mix(root.x, hips.x) - origin.x, mix(root.y, hips.y - 0.10) + OVER - origin.y, mix(root.z, hips.z) - origin.z, body.heading, WHOLE[0], WHOLE[1], stairs ? 0 : 0.22 * seen); this.at.needsUpdate = this.dark.needsUpdate = true;
  }
}
