import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { HEAD_LAYER } from '../person/people';
import { withTwins } from './twins';

/** A live round mirror in place of the modelled disc. It only redraws while `active()`: every redraw is a whole extra view. */
export function buildMirror(disc: THREE.Object3D, active: () => boolean, hide: () => THREE.Object3D[]): Reflector {
  const box = new THREE.Box3().setFromObject(disc);
  const size = box.getSize(new THREE.Vector3());
  const mirror = new Reflector(new THREE.CircleGeometry(size.y / 2, 64), { textureWidth: 640, textureHeight: 640, clipBias: 0.003, multisample: 4, color: 0x787a79 });
  box.getCenter(mirror.position);
  // The washstand looks west.
  mirror.rotation.y = -Math.PI / 2;
  const draw = mirror.onBeforeRender;
  mirror.onBeforeRender = function (...args) {
    if (!active()) return;
    mirror.getReflectionCamera(args[2]).layers.enable(HEAD_LAYER);
    const hidden = hide().filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    withTwins(args[1], () => draw.apply(this, args));
    for (const o of hidden) o.visible = true;
  };
  return mirror;
}
