import * as THREE from 'three';

/** Two pictures of the ground in one, the lake's side first (v 0..0.5), the hill's after it (0.5..1): so the shaders need no more pictures than before. */
export function stacked(lake: THREE.DataTexture, hill: THREE.DataTexture): THREE.DataTexture {
  const a = lake.image; const b = hill.image;
  if (a.width !== b.width || a.height !== b.height || lake.format !== hill.format || lake.type !== hill.type) throw new Error('两张地面光照图大小不一样，请重新运行 npm run assets bake');
  const from = a.data as unknown as Uint16Array; const and = b.data as unknown as Uint16Array; const all = new Uint16Array(from.length + and.length); all.set(from); all.set(and, from.length);
  const t = new THREE.DataTexture(all, a.width, a.height * 2, lake.format as THREE.PixelFormat, lake.type);
  t.colorSpace = lake.colorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  lake.dispose(); hill.dispose();
  return t;
}

/** The same for photos: where the sun reaches the ground. */
export function stackedPhotos(lake: THREE.Texture, hill: THREE.Texture): THREE.Texture {
  const a = lake.image as HTMLImageElement; const b = hill.image as HTMLImageElement; const canvas = document.createElement('canvas'); canvas.width = a.width; canvas.height = a.height * 2;
  const c = canvas.getContext('2d')!; c.drawImage(b, 0, 0, a.width, a.height); c.drawImage(a, 0, a.height);
  const t = new THREE.CanvasTexture(canvas); lake.dispose(); hill.dispose();
  return t;
}
