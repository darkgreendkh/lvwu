import * as THREE from 'three';
import type { Hud } from './Hud';

/** Degrees from top to bottom: from a wide lens to a long one. */
const RANGE = [18, 90] as const;
/** Height of the film, mm: tells people what lens a field of view would be. */
const FILM = 24;
const HINT = '滚轮 换镜头　左键 拍下来　P 收起相机';

/** Taking pictures: nothing but the view on the page, another lens, and the picture saved as a file. */
export class Photo {
  on = false;
  private wish = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly hud: Hud, private readonly usual: () => number) {}

  toggle(on = !this.on): void {
    if (on === this.on) return;
    this.on = on;
    this.wish = this.usual();
    this.hud.setCamera(on ? this.lens() : null, HINT);
    if (!on) this.look(this.wish);
  }

  /** `turns`: of the wheel, forward for a longer lens. */
  zoom(turns: number): void {
    this.wish = THREE.MathUtils.clamp(this.wish * 0.92 ** turns, ...RANGE);
    this.hud.setCamera(this.lens(), HINT);
  }

  private lens(): string { return `${Math.round(FILM / 2 / Math.tan(THREE.MathUtils.degToRad(this.wish) / 2))} mm`; }

  /** The mouse turns the view as far on the page as ever, however long the lens. */
  get calm(): number { return this.on ? Math.min(1, this.camera.fov / this.usual()) : 1; }

  update(dt: number): void {
    if (this.on && Math.abs(this.camera.fov - this.wish) > 0.02) this.look(this.camera.fov + (this.wish - this.camera.fov) * (1 - Math.exp(-dt * 9)));
  }
  private look(fov: number): void { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }

  /** Saves what `canvas` shows right now; call it right after drawing. */
  save(canvas: HTMLCanvasElement, name: string): void {
    // Leaf edges leave the canvas half transparent; over black, as on the page, that does not show.
    const flat = document.createElement('canvas'); flat.width = canvas.width; flat.height = canvas.height;
    flat.getContext('2d', { alpha: false })!.drawImage(canvas, 0, 0);
    flat.toBlob((blob) => {
      if (!blob) { this.hud.flash('这张没能存下来'); return; }
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = name; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 20000);
      this.hud.flash('照片已经存到下载文件夹');
    }, 'image/png');
  }
}

/** 湖边木屋 秋天的黄昏 2026-12-24 10.30.05.png */
export function pictureName(scene: string, at: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `湖边木屋 ${scene} ${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}.${two(at.getMinutes())}.${two(at.getSeconds())}.png`;
}
