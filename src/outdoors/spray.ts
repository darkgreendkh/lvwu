import * as THREE from 'three';
import { WATER_Y } from '../layout/grounds';

const MOST = 160; const LASTS = 0.7;

/** Drops thrown up where a duck puts its head in, falls back on the water or shakes itself. Each flies its own arc; one draw, and none while nothing splashes. */
export class Spray {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly from = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4).fill(-1e3), 4); private readonly way = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private next = 0; private last = -1e3;

  constructor(light: { value: THREE.Color }, private readonly clock: { value: number }) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.from.setUsage(THREE.DynamicDrawUsage); this.way.setUsage(THREE.DynamicDrawUsage); g.setAttribute('start', this.from); g.setAttribute('way', this.way); g.instanceCount = MOST;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { light, clock },
      vertexShader: /* glsl */`
        attribute vec4 start; attribute vec4 way; uniform float clock; varying vec2 vAt; varying float vFaint;
        void main() {
          float t = clock - start.w; vec3 p = start.xyz + way.xyz * t - vec3(0.0, 4.905 * t * t, 0.0); vAt = position.xy;
          if (t < 0.0 || t > ${LASTS.toFixed(1)} || p.y < ${(WATER_Y - 0.004).toFixed(3)}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vFaint = 0.0; return; }
          vec4 at = viewMatrix * vec4(p, 1.0); vec2 v = (viewMatrix * vec4(way.xyz - vec3(0.0, 9.81 * t, 0.0), 0.0)).xy; float pace = length(v); vec2 along = pace > 1e-3 ? v / pace : vec2(0.0, 1.0);
          // Never thinner than a dot of the picture: fainter instead. An eye sees them drawn out a little as they fly.
          float thin = max(way.w, -at.z * 0.0009); vFaint = way.w / thin; float long_ = thin + pace * 0.006;
          at.xy += along * position.y * long_ + vec2(along.y, -along.x) * position.x * thin; gl_Position = projectionMatrix * at;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 light; varying vec2 vAt; varying float vFaint;
        void main() {
          float r = dot(vAt, vAt); if (r > 1.0) discard;
          // Clear water: bright where the sky comes through, dark along the rim.
          gl_FragColor = vec4(light * mix(1.5, 0.35, smoothstep(0.1, 0.9, r)), 0.75 * vFaint * (1.0 - smoothstep(0.7, 1.0, r)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4;
  }

  burst(x: number, z: number, drops: number, up: number, high = 0): void {
    const now = this.clock.value; this.last = now;
    for (let i = 0; i < drops; i++) {
      const k = this.next++ % MOST; const a = Math.random() * Math.PI * 2; const hard = 0.45 + 0.55 * Math.random(); const out = up * (0.25 + 0.55 * Math.random());
      this.from.setXYZW(k, x + Math.cos(a) * 0.035, WATER_Y + high * Math.random(), z + Math.sin(a) * 0.035, now); this.way.setXYZW(k, Math.cos(a) * out, up * 1.35 * hard, Math.sin(a) * out, 0.0014 + 0.0026 * Math.random() ** 2);
    }
    this.from.needsUpdate = this.way.needsUpdate = true;
  }

  update(): void { const t = this.clock.value - this.last; this.mesh.visible = t >= 0 && t < LASTS; }
}
