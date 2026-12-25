import * as THREE from 'three';

/** Whitebox colours: just enough tone to tell materials apart. Replaced by real textures from step 2 on. */
export const TONES = {
  wall: 0xeeebe5, 'wall-exterior': 0xcfc6b8, slab: 0xddd3c4, frame: 0x55534f, rail: 0xa9c6cf, glass: 0xa9c6cf,
  stone: 0xb9b5ae, roof: 0x8c867d, tread: 0xcdb99c, landing: 0xcdb99c, handrail: 0xcdb99c, furniture: 0xbfae98, deck: 0xc2ad8f,
  soft: 0xd6cfc4, dark: 0x8b7a66, rug: 0xd9d2c5, plant: 0x9fb58b, ceramic: 0xf3f2ee, door: 0xb59b7a,
  glasshouse: 0xa9b0a4, 'glasshouse-glass': 0xa9c6cf,
} as const;
export type Tone = keyof typeof TONES;

export function material(tone: Tone): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: TONES[tone], roughness: 0.9 });
  if (tone === 'glass' || tone === 'rail' || tone === 'glasshouse-glass') {
    m.transparent = true;
    m.opacity = 0.22;
    m.roughness = 0.1;
    m.depthWrite = false;
  }
  return m;
}
