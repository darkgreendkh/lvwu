import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import type { PlacedItem } from '../layout/types';
import type { Circuit } from './Circuit';

/** A lamp the player can switch by itself: a circuit of one (src/world/Circuit.ts). Its light is baked like that of the fixed lamps. */
export class Lamp implements Interactable {
  readonly object: THREE.Object3D;
  readonly id: string;
  /** Only in the plain white model, which has no baked light. */
  private plain: { shade: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; light: THREE.PointLight } | null;

  constructor(item: PlacedItem, body: THREE.Object3D, private readonly circuit: Circuit) {
    this.object = body;
    this.id = item.id;
    const [w, h, d] = item.size;
    const shadeHeight = item.type === 'pendant' ? h : Math.min(0.3, h * 0.45);
    const shade = new THREE.Mesh(new THREE.BoxGeometry(w, shadeHeight, d), new THREE.MeshBasicMaterial());
    shade.position.y = h - shadeHeight / 2;
    const light = new THREE.PointLight(0xffc98a, 0, 7, 2);
    light.position.y = item.type === 'pendant' ? -0.1 : h + 0.1;
    body.add(shade, light);
    this.plain = { shade, light };
    this.show();
  }

  /** What makes a shade glow; its program is made ready with this on. */
  static glowing(shade: THREE.Mesh): THREE.MeshStandardMaterial {
    const m = shade.material as THREE.MeshStandardMaterial;
    m.emissive.setRGB(1.5, 0.95, 0.5); m.emissiveMap = m.map;
    return m;
  }

  /** The finished room is there: no more live light. */
  dress(shade: THREE.Mesh | undefined): void {
    this.plain?.light.removeFromParent();
    this.plain = null;
    if (!shade) return;
    this.object.attach(shade);
    shade.castShadow = false;
    this.circuit.shade(Lamp.glowing(shade));
  }

  prompt(): string { return `${this.circuit.on ? '关掉' : '打开'}${this.circuit.spec.name}`; }
  interact(): void { this.circuit.flip(); this.show(); }

  private show(): void {
    if (!this.plain) return;
    this.plain.shade.material.color.set(this.circuit.on ? 0xffe2b0 : 0xcfc8bb);
    this.plain.light.intensity = this.circuit.on ? 6 : 0;
  }
}
