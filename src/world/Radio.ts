import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { hitbox } from './hitbox';

/** The set on the low bookcase. What it plays is for `Programme` to say. */
export class Radio implements Interactable {
  readonly object: THREE.Mesh;
  on = false;
  onSwitch?: (on: boolean) => void;

  /** The set itself is baked into the room, on its shelf (blender/furniture.py). */
  constructor(at: THREE.Vector3, turn: number) {
    this.object = hitbox([0.32, 0.24, 0.2], { x: at.x, y: at.y + 0.1, z: at.z }, turn);
  }

  prompt(): string { return this.on ? '关掉收音机　滚轮换曲' : '打开收音机'; }
  interact(): void { this.on = !this.on; this.onSwitch?.(this.on); }
}
