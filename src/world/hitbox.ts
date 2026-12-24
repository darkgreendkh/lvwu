import * as THREE from 'three';

/** An unseen box for the crosshair to meet: easier to aim at than a small thing itself. */
export function hitbox(size: [number, number, number], at: THREE.Vector3Like, turn = 0): THREE.Mesh {
  const box = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
  box.visible = false;
  box.position.copy(at);
  box.rotation.y = turn;
  return box;
}
