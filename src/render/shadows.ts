import * as THREE from 'three';
import { OUTER } from '../layout/house';

/** Shadow edges with 12 fixed samples in place of three's 5 dithered ones, whose dots show along sunlit floor edges. */
export function installSoftShadows(): void {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const from = chunk.indexOf('float phi = interleavedGradientNoise( gl_FragCoord.xy )');
  const to = chunk.indexOf(') * 0.2;', from);
  if (from < 0 || to < 0) { console.warn('three changed its shadow code; keeping the built-in filter'); return; }
  THREE.ShaderChunk.shadowmap_pars_fragment = `${chunk.slice(0, from)}
    shadow = 0.0;
    for (int i = 0; i < 12; i++) shadow += texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(i, 12, 0.4) * radius, shadowCoord.z));
    shadow /= 12.0;${chunk.slice(to + ') * 0.2;'.length)}`;
}

/** Middle of the live shadow box. */
export const SHADOW_CENTRE = { value: new THREE.Vector3() };
/** How much of the moon shows on things indoors: next to a lit lamp nobody sees moonlight on the floor. 1 by day. */
export const MOON_INDOORS = { value: 1 };

/** Beyond the live shadows, rooms count as shaded: from across the lake the sun must not shine through the walls.
 *  `at` holds the world position. `solid`: a face turned away from the sun gets none of it, whichever way the bumps of its picture lean. */
export function withDarkRooms(at: string, solid = false): string {
  return THREE.ShaderChunk.lights_fragment_begin.replace(
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \][^;]*) : 1\.0;/,
    `vec3 inHouse = step(abs(${at} - vec3(${((OUTER.x0 + OUTER.x1) / 2).toFixed(3)}, 4.4, ${((OUTER.z0 + OUTER.z1) / 2).toFixed(3)})), vec3(${((OUTER.x1 - OUTER.x0) / 2 - 0.2).toFixed(3)}, 4.4, ${((OUTER.z1 - OUTER.z0) / 2 - 0.2).toFixed(3)}));
     float beyond = smoothstep(17.0, 21.0, distance(${at}.xz, shadowCentre.xz)) * inHouse.x * inHouse.y * inHouse.z;
     directLight.color *= $1${solid ? ' * smoothstep(-0.02, 0.05, dot(nonPerturbedNormal, directLight.direction))' : ''} * (1.0 - beyond) * mix(1.0, moonIndoors, inHouse.x * inHouse.y * inHouse.z);`);
}
