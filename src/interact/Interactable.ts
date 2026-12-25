import type * as THREE from 'three';

export interface Interactable {
  /** Meshes under this object are hit-tested (recursive). They must own their materials. */
  readonly object: THREE.Object3D;
  /** What lights up when it is aimed at, where that is not `object`. */
  readonly glows?: THREE.Object3D;
  /** Prompt text without the key; null = not interactable now (no highlight, no prompt). */
  prompt(): string | null;
  interact(): void;
  /** How many hands it takes: 0 where one goes there with the whole body, 2 where both must be free. One, unless said otherwise. */
  readonly hands?: 0 | 1 | 2;
  /** Overrides INTERACT.reach (metres from the camera). */
  readonly reach?: number;
}
