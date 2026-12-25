import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Texels of the shadow picture kept aside round the body: at 13 mm each more than three metres. */
const PATCH = 256;
/** A layer nothing is on: a camera that sees only this draws the shadows and nothing else. */
const NOTHING = 30;

/** The sun's shadow picture is drawn only when the house or the garden has changed. Whoever walks about changes all the time: so a patch of it round them is put back as it was,
 *  kept aside where they are now, and their body drawn into it. */
export class BodyShadow {
  private readonly scene = new THREE.Scene();
  private readonly paint = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.BackSide });
  private mesh: THREE.SkinnedMesh | null = null;
  private readonly kept: THREE.WebGLRenderTarget; private map: THREE.WebGLRenderTarget | null = null;
  /** Where in the picture the kept patch belongs; null when nothing is drawn into it. */
  private spot: THREE.Vector2 | null = null;
  private readonly blind = new THREE.PerspectiveCamera(); private readonly speck = new THREE.WebGLRenderTarget(1, 1);
  private readonly at = new THREE.Vector3(); private readonly from = new THREE.Box2(new THREE.Vector2(), new THREE.Vector2(PATCH, PATCH));

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly sun: THREE.DirectionalLight) {
    const depth = new THREE.DepthTexture(PATCH, PATCH, THREE.UnsignedIntType); this.kept = new THREE.WebGLRenderTarget(PATCH, PATCH, { depthTexture: depth });
    this.blind.layers.set(NOTHING); sun.layers.enable(NOTHING); sun.shadow.camera.layers.enable(NOTHING); this.scene.matrixWorldAutoUpdate = false;
    // Whoever has the picture drawn afresh: the body is no longer in it, nor is the patch what belongs there.
    const { shadowMap } = renderer as unknown as { shadowMap: { needsUpdate: boolean; autoUpdate: boolean; render(...a: unknown[]): void } }; const draw = shadowMap.render;
    shadowMap.render = (...a) => { if ((shadowMap.needsUpdate || shadowMap.autoUpdate) && (a[0] as unknown[]).length) this.spot = null; draw.apply(shadowMap, a); };
  }

  /** Takes over somebody's body: one mesh of all that is drawn of them. */
  wear(meshes: readonly THREE.SkinnedMesh[]): void {
    if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh = null; } if (!meshes.length) return;
    const g = mergeGeometries(meshes.map((m) => { const out = new THREE.BufferGeometry(); for (const n of ['position', 'skinIndex', 'skinWeight']) out.setAttribute(n, m.geometry.getAttribute(n)); out.setIndex(m.geometry.index); return out; }))!;
    const m = this.mesh = new THREE.SkinnedMesh(g, this.paint); m.bindMode = THREE.DetachedBindMode; m.bind(meshes[0].skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.matrixAutoUpdate = false; this.scene.add(m);
  }

  /** Before the picture of the frame. `origin`: where the body is drawn from; null when nobody is there. `scene`: what else throws shadows. */
  update(scene: THREE.Scene, origin: THREE.Vector3 | null): void {
    const { renderer, sun, mesh, kept } = this; const { shadow } = sun; const target = renderer.getRenderTarget(); const auto = renderer.autoClear;
    // Its turn would come in the middle of the frame, too late for the body.
    if (renderer.shadowMap.needsUpdate) { renderer.setRenderTarget(this.speck); renderer.render(scene, this.blind); }
    const map = shadow.map as THREE.WebGLRenderTarget | null; if (map !== this.map) { this.map = map; this.spot = null; } if (!map?.depthTexture) { renderer.setRenderTarget(target); return; }
    if (this.spot) { renderer.copyTextureToTexture(kept.depthTexture!, map.depthTexture, this.from, this.spot); this.spot = null; }
    if (mesh && origin && sun.intensity > 0) {
      renderer.initRenderTarget(kept); const p = this.at.copy(origin); p.y += 0.85; p.applyMatrix4(shadow.camera.matrixWorldInverse).applyMatrix4(shadow.camera.projectionMatrix); const { width: n } = map;
      const x = Math.round((p.x * 0.5 + 0.5) * n - PATCH / 2); const y = Math.round((p.y * 0.5 + 0.5) * n - PATCH / 2);
      if (x >= 0 && y >= 0 && x + PATCH <= n && y + PATCH <= n) {
        const spot = this.spot = new THREE.Vector2(x, y); renderer.copyTextureToTexture(map.depthTexture, kept.depthTexture!, new THREE.Box2(spot, new THREE.Vector2(x + PATCH, y + PATCH)), ZERO);
        mesh.matrix.setPosition(origin); mesh.matrixWorld.copy(mesh.matrix); renderer.autoClear = false; renderer.setRenderTarget(map); renderer.render(this.scene, shadow.camera);
      }
    }
    renderer.autoClear = auto; renderer.setRenderTarget(target);
  }
}
const ZERO = new THREE.Vector2();
