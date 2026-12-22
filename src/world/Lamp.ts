import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import type { PlacedItem } from '../layout/types';

/** A lamp the player can switch: its shade glows and a small light joins in. */
export class Lamp implements Interactable {
  readonly object: THREE.Object3D;
  private readonly shade: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly light: THREE.PointLight;
  private on = false;
  /** The finished shade, when the modelled lamp has replaced the box. */
  private model: { mesh: THREE.Mesh; off: THREE.Material; lit: THREE.Material } | null = null;
  readonly id: string;

  constructor(item: PlacedItem, body: THREE.Object3D) {
    this.object = body;
    this.id = item.id;
    const [w, h, d] = item.size;
    const shadeHeight = item.type === 'pendant' ? h : Math.min(0.3, h * 0.45);
    this.shade = new THREE.Mesh(new THREE.BoxGeometry(w, shadeHeight, d), new THREE.MeshBasicMaterial());
    this.shade.position.y = h - shadeHeight / 2;
    this.light = new THREE.PointLight(0xffc98a, 0, 7, 2);
    this.light.position.y = item.type === 'pendant' ? -0.1 : h + 0.1;
    body.add(this.shade, this.light);
    // Table lamps stand close to a wall, in rooms the eyes have opened wide for.
    this.strength = item.type === 'tablelamp' ? 0.35 : 1;
    this.name = item.lamp ?? '灯';
    this.show();
  }

  private readonly name: string;
  private readonly strength: number;

  setShade(mesh: THREE.Mesh): void {
    const off = mesh.material as THREE.MeshStandardMaterial;
    this.model = { mesh, off, lit: new THREE.MeshBasicMaterial({ map: off.map, color: new THREE.Color(1.5, 0.95, 0.5).multiplyScalar(this.strength), side: THREE.DoubleSide }) };
    mesh.castShadow = false;
    this.show();
  }

  prompt(): string { return `${this.on ? '关掉' : '打开'}${this.name}`; }
  interact(): void { this.on = !this.on; this.show(); }

  private show(): void {
    this.shade.material.color.set(this.on ? 0xffe2b0 : 0xcfc8bb);
    this.light.intensity = this.on ? (this.model ? 1.1 * this.strength : 6) : 0;
    if (this.model) this.model.mesh.material = this.on ? this.model.lit : this.model.off;
  }
}
