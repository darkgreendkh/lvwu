import * as THREE from 'three';
import { INTERACT } from '../config';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Interactable } from './Interactable';

const CENTER = new THREE.Vector2(0, 0);

interface SavedEmissive {
  material: THREE.MeshStandardMaterial;
  color: THREE.Color;
  intensity: number;
}

export class InteractionSystem {
  private readonly raycaster = new THREE.Raycaster();
  private readonly hits: THREE.Intersection[] = [];
  private readonly saved: SavedEmissive[] = [];
  private current: Interactable | null = null;
  private lastPrompt: string | null | undefined = undefined;

  /** How far the eyes have opened: the highlight is dimmed by as much, so it looks alike in sun and in dark rooms. */
  exposure = 1;

  constructor(
    private readonly hud: { setPrompt(text: string | null): void },
    /** Called right after an item is used, with the prompt it showed (for its sound). */
    private readonly onInteract?: (item: Interactable, prompt: string | null) => void,
  ) {}

  /** Has it used by somebody with hands: `then` is what happens when they get there. Without it, it happens at once. */
  use?: (item: Interactable, spot: THREE.Vector3, then: () => void) => void;

  /** Where on the thing one looks at the look falls. */
  readonly spot = new THREE.Vector3();

  /** Picks, highlights, prompts; calls interact() when `pressed`. Returns the picked item. */
  update(
    camera: THREE.Camera,
    physics: PhysicsWorld | null,
    items: readonly Interactable[],
    pressed: boolean,
    enabled: boolean,
    /** The eyes of whoever reaches, where the camera is not theirs. */
    from?: THREE.Vector3,
  ): Interactable | null {
    if (!enabled) {
      this.clear();
      return null;
    }

    camera.updateMatrixWorld();
    this.raycaster.setFromCamera(CENTER, camera);

    const behind = from ? from.distanceTo(this.raycaster.ray.origin) : 0;
    let bestItem: Interactable | null = null;
    let bestDist = Infinity;
    let bestPrompt: string | null = null;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const text = item.prompt();
      if (text === null) continue;
      const reach = item.reach ?? INTERACT.reach;
      this.raycaster.near = 0;
      this.raycaster.far = reach + behind;
      this.hits.length = 0;
      this.raycaster.intersectObject(item.object, true, this.hits);
      for (let h = 0; h < this.hits.length; h++) {
        const hit = this.hits[h];
        if ((from ? hit.point.distanceTo(from) : hit.distance) <= reach && hit.distance < bestDist) {
          this.spot.copy(hit.point);
          bestDist = hit.distance;
          bestItem = item;
          bestPrompt = text;
        }
        break;
      }
    }

    if (bestItem !== null && physics !== null) {
      // Invisible guards (railings, fences) keep the player in but never hide what is behind them.
      const occ = physics.castRay(this.raycaster.ray.origin, this.raycaster.ray.direction, bestDist, { throughGuards: true });
      if (occ !== null && occ < bestDist - INTERACT.occlusionSlack) {
        bestItem = null;
        bestPrompt = null;
      }
    }

    if (bestItem !== this.current) {
      this.restoreHighlight();
      this.current = bestItem;
      if (bestItem) this.applyHighlight(bestItem.glows ?? bestItem.object);
    }

    this.emitPrompt(bestPrompt);

    if (bestItem && pressed) {
      const item = bestItem; const said = bestPrompt; const then = (): void => { item.interact(); this.onInteract?.(item, said); };
      if (this.use) this.use(item, this.spot, then); else then();
    }
    return bestItem;
  }

  /** Drops the highlight and the prompt (scene switch, pause). */
  clear(): void {
    this.restoreHighlight();
    this.current = null;
    this.emitPrompt(null);
  }

  private emitPrompt(text: string | null): void {
    if (text === this.lastPrompt) return;
    this.lastPrompt = text;
    this.hud.setPrompt(text);
  }

  private applyHighlight(root: THREE.Object3D): void {
    const seen = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || seen.has(m)) continue;
        seen.add(m);
        const pm = m as THREE.MeshStandardMaterial;
        if (pm.isMeshStandardMaterial) {
          this.saved.push({
            material: pm,
            color: pm.emissive.clone(),
            intensity: pm.emissiveIntensity,
          });
          pm.emissive.setHex(INTERACT.highlightColor);
          pm.emissiveIntensity = INTERACT.highlightIntensity / this.exposure;
        }
      }
    });
  }

  private restoreHighlight(): void {
    for (let i = 0; i < this.saved.length; i++) {
      const s = this.saved[i];
      s.material.emissive.copy(s.color);
      s.material.emissiveIntensity = s.intensity;
    }
    this.saved.length = 0;
  }
}
