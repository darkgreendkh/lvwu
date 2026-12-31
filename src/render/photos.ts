import * as THREE from 'three';

/** Until the next picture has been drawn; in a hidden page, a moment. */
export const breath = (): Promise<void> => new Promise((resolve) => { const t = setTimeout(done, 120); function done(): void { clearTimeout(t); resolve(); } requestAnimationFrame(done); });

/** Loads photos. Each is unpacked in the background and handed to the graphics card as soon as it is here: left to itself the browser unpacks a picture in the middle of the first drawing that needs it, and everything waits. */
export class Photos extends THREE.Loader<THREE.Texture> {
  /** Unpacked, a large photo takes 64 MB; only so many at a time. */
  private static free = 6;
  private static readonly queue: (() => void)[] = [];
  /** Once somebody walks about, the card gets no more than one with every picture that is drawn. */
  static gently = false;
  private static turn: Promise<void> = Promise.resolve();

  constructor(private readonly renderer: THREE.WebGLRenderer, manager?: THREE.LoadingManager) { super(manager); }

  /** What the texture is to be like (`flipY`, colours, repeats) may be set on it until the end of the task that asked for it. */
  override load(url: string, onLoad?: (t: THREE.Texture) => void, _onProgress?: unknown, onError?: (err: unknown) => void): THREE.Texture {
    const t = new THREE.Texture(); const item = `${url}#`; const { manager } = this;
    // Not here before it is unpacked, as far as anyone counting is concerned.
    manager.itemStart(item);
    new THREE.FileLoader(manager).setResponseType('blob').loadAsync(url).then(async (blob) => {
      if (Photos.free > 0) Photos.free--; else await new Promise<void>((go) => { Photos.queue.push(go); });
      try {
        const picture = await createImageBitmap(blob as unknown as Blob, { imageOrientation: t.flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        t.image = picture; t.needsUpdate = true;
        const give = (): void => { this.renderer.initTexture(t); picture.close(); };
        if (Photos.gently) await (Photos.turn = Photos.turn.then(breath).then(give)); else give();
      } finally { const next = Photos.queue.shift(); if (next) next(); else Photos.free++; }
      onLoad?.(t);
    }).catch((err: unknown) => { t.dispose(); onError?.(err); }).finally(() => manager.itemEnd(item));
    return t;
  }

  /** The same, counted by somebody else. */
  under(manager: THREE.LoadingManager): Photos { return new Photos(this.renderer, manager); }

  override loadAsync(url: string): Promise<THREE.Texture> { return this.get(url); }
  /** `set`: what the texture is to be like. */
  get(url: string, set?: (t: THREE.Texture) => void): Promise<THREE.Texture> { return new Promise((resolve, reject) => { const t = this.load(url, resolve, undefined, reject); set?.(t); }); }
}
