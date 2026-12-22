import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import type { PlacedItem } from '../layout/types';

/** A lamp the player can switch: its shade glows and a small light joins in. */
export class Lamp implements Interactable {
  readonly object: THREE.Object3D;
  private readonly shade: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly light: THREE.PointLight;
  private on = false;

  constructor(item: PlacedItem, body: THREE.Object3D) {
    this.object = body;
    const [w, h, d] = item.size;
    const shadeHeight = item.type === 'pendant' ? h : Math.min(0.3, h * 0.45);
    this.shade = new THREE.Mesh(new THREE.BoxGeometry(w, shadeHeight, d), new THREE.MeshBasicMaterial());
    this.shade.position.y = h - shadeHeight / 2;
    this.light = new THREE.PointLight(0xffc98a, 0, 7, 2);
    this.light.position.y = item.type === 'pendant' ? -0.1 : h + 0.1;
    body.add(this.shade, this.light);
    this.name = item.lamp ?? '灯';
    this.show();
  }

  private readonly name: string;

  prompt(): string { return `${this.on ? '关掉' : '打开'}${this.name}`; }
  interact(): void { this.on = !this.on; this.show(); }

  private show(): void {
    this.shade.material.color.set(this.on ? 0xffe2b0 : 0xcfc8bb);
    this.light.intensity = this.on ? 6 : 0;
  }
}
