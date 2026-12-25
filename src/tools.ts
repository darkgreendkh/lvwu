import * as THREE from 'three';
import type { Sound } from './audio/Sound';
import type { Input } from './core/Input';
import type { PlayerController } from './player/PlayerController';
import type { Walker } from './person/Walker';
import type { Surfaces } from './render/surfaces';
import type { Pick, Season, Time, Weather } from './scenes';
import { STILLS, VIEWS, type View } from './views';
import type { World } from './world/World';

/** What the page hands over with `?debug=1`. */
export interface Bench {
  surfaces: Surfaces | undefined;
  player: PlayerController; walker: Walker; input: Input; world: World; camera: THREE.PerspectiveCamera; sound: Sound; renderer: THREE.WebGLRenderer; canvas: HTMLCanvasElement;
  frame(dt: number): void;
  sharpness(): number;
  resize(): void;
  /** Fixes the camera at a spot; undefined gives it back to the player. */
  show(v: View | undefined): void;
  /** The same, as one step of a walk: eyes do not start afresh. */
  step(v: View): void;
  showing(): View | undefined;
  go(v: View): void;
  pick(wish: Pick): Promise<void>;
}

const spot = (v: string | View): View => (typeof v === 'string' ? [...VIEWS, ...STILLS].find((o) => o.id === v)! : v);

/** Tools for looking at and measuring the finished page, as `__lvwu`. Loaded only with `?debug=1`; scripts/compare.mjs uses them too. */
export function installTools(b: Bench): void {
  const { renderer, camera, canvas, world } = b;
  const gl = renderer.getContext(); const pixel = new Uint8Array(4);
  const finish = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  /** Runs something with the canvas at another size. */
  const at = <T>(width: number, height: number, run: () => T): T => {
    renderer.setPixelRatio(1); renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
    const before = b.showing();
    try { return run(); } finally { b.show(before); renderer.setPixelRatio(b.sharpness()); b.resize(); }
  };
  const tell = (v: number[]): Record<string, number> => { const s = [...v].sort((x, y) => x - y); const q = (p: number): number => Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10; return { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) }; };

  Object.assign(window, { __lvwu: {
    surfaces: b.surfaces, player: b.player, walker: b.walker, input: b.input, world, camera, sound: b.sound, renderer,
    /** Same as picking it on the pause page. */
    pick: (season: Season, weather: Weather, time: Time): Promise<void> => b.pick({ season, weather, time }),
    go: (id: string): void => b.go(spot(id)),
    /** Moves the fixed camera of a `?view=` page without reloading. */
    look: (to: string | View): void => b.show(spot(to)),
    /** One frame more, a sixtieth of a second later. */
    step: (dt = 1 / 60): void => b.frame(dt),
    info: () => ({ ...renderer.info.render }),

    /** Lays pictures of several spots over the page, `columns` in a row, to compare them at a glance. No spots: takes them away. */
    sheet(ids: (string | View)[] = [], columns = 3): void {
      document.querySelector('#sheet')?.remove();
      if (!ids.length) { b.show(undefined); return; }
      const c = document.createElement('canvas'); const w = Math.floor(innerWidth / columns); const h = Math.round((w * innerHeight) / innerWidth);
      Object.assign(c, { id: 'sheet', width: w * columns * 2, height: h * Math.ceil(ids.length / columns) * 2 });
      c.style.cssText = `position:fixed;inset:0;z-index:99;width:${w * columns}px`;
      const pen = c.getContext('2d')!; pen.font = '24px sans-serif'; pen.fillStyle = 'red';
      ids.map(spot).forEach((v, i) => {
        b.show(v);
        for (let k = 0; k < 3; k++) b.frame(1 / 60);
        const [x, y] = [(i % columns) * w * 2, Math.floor(i / columns) * h * 2];
        pen.drawImage(canvas, x, y, w * 2, h * 2); pen.fillText(v.name, x + 10, y + 30);
      });
      document.body.append(c);
    },

    /** Pictures of the person as they walk about: `turn` degrees round them (0: from ahead), `far` metres off, looking at `high` above the ground. `own`: through their own eyes. `go`: what they do before each picture, frame by frame. */
    portrait: (o: { turn?: number; far?: number; high?: number; up?: number; fov?: number; own?: boolean; frames?: number; n?: number; width?: number; height?: number }, go?: (i: number) => void): string[] => at(o.width ?? 900, o.height ?? 900, () => {
      const { turn = 30, far = 2.4, high = 0.85, up = 0.25, fov = 40, frames = 30, n = 1 } = o; const before = camera.fov; const out: string[] = []; const flat = document.createElement('canvas'); flat.width = canvas.width; flat.height = canvas.height; const pen = flat.getContext('2d', { alpha: false })!;
      if (!o.own) { camera.fov = fov; camera.updateProjectionMatrix(); b.walker.spy = (c) => { const { body } = b.walker.person; const y = (body?.heading ?? 0) + THREE.MathUtils.degToRad(turn); const h = body?.figure.at[0]; const p = h ? { x: h.x, y: h.y - 0.85, z: h.z } : b.player.position; c.position.set(p.x - Math.sin(y) * far, p.y + high + up, p.z - Math.cos(y) * far); c.lookAt(p.x, p.y + high, p.z); }; }
      for (let k = 0; k < n; k++) { for (let i = 0; i < frames; i++) { go?.(k * frames + i); b.frame(1 / 60); } pen.drawImage(canvas, 0, 0); out.push(flat.toDataURL('image/webp', 0.92)); }
      b.walker.spy = null; camera.fov = before; camera.updateProjectionMatrix(); return out;
    }),

    /** Mean milliseconds per frame over `n` frames at 1920x1080, waiting for the GPU. */
    bench: (n = 60): number => at(1920, 1080, () => {
      const run = (k: number): number => { const t = performance.now(); for (let i = 0; i < k; i++) { b.frame(1 / 60); finish(); } return (performance.now() - t) / k; };
      run(5);
      return run(n);
    }),

    /** Walks from spot to spot at 1920x1080, `n` frames for each stretch, and tells how long frames took: `cpu` until everything was handed over, `all` until the GPU was done. The slowest ones are named by their number. */
    walk: (ids: (string | View)[], n = 90): Record<string, unknown> => at(1920, 1080, () => {
      const spots = ids.map(spot); const cpu: number[] = []; const all: number[] = [];
      b.show(spots[0]); b.frame(0); b.frame(1 / 60);
      for (let s = 1; s < spots.length; s++) for (let i = 1; i <= n; i++) {
        const [from, to] = [spots[s - 1], spots[s]]; const k = i / n; const mix = (x: number, y: number): number => x + (y - x) * k;
        b.step({ id: 'walk', name: '', feet: [0, 1, 2].map((c) => mix(from.feet[c], to.feet[c])) as [number, number, number], yaw: from.yaw + ((((to.yaw - from.yaw) % 360) + 540) % 360 - 180) * k, pitch: mix(from.pitch ?? 0, to.pitch ?? 0) });
        const t = performance.now(); b.frame(1 / 60); cpu.push(performance.now() - t);
        finish(); all.push(performance.now() - t);
      }
      return { cpu: tell(cpu), all: tell(all), slowest: all.map((ms, i) => [i, Math.round(ms * 10) / 10, Math.round(cpu[i] * 10) / 10]).sort((x, y) => y[1] - x[1]).slice(0, 8) };
    }),

    /** Pictures of one frame after another at 60 a second, on the way from one spot to another: shows what shakes or crawls while walking. `part`: which piece of the picture to keep, in shares of it. */
    film: (from: string | View, to: string | View, n = 8, time = 20, width = 1280, part: [number, number, number, number] = [0, 0, 1, 1]): string[] => at(width, Math.round((width * 9) / 16), () => {
      const [a, z] = [spot(from), spot(to)]; const mix = (x: number, y: number, k: number): number => x + (y - x) * k; const lead = 6;
      b.show(a); world.clock = time; b.frame(0);
      const flat = document.createElement('canvas'); flat.width = Math.round(canvas.width * part[2]); flat.height = Math.round(canvas.height * part[3]); const pen = flat.getContext('2d', { alpha: false })!;
      const out: string[] = [];
      for (let i = 0; i < n + lead; i++) {
        const k = i / Math.max(1, n + lead - 1);
        b.step({ id: 'film', name: '', feet: [0, 1, 2].map((c) => mix(a.feet[c], z.feet[c], k)) as [number, number, number], yaw: mix(a.yaw, z.yaw, k), pitch: mix(a.pitch ?? 0, z.pitch ?? 0, k) });
        b.frame(1 / 60);
        if (i < lead) continue;
        pen.drawImage(canvas, -Math.round(canvas.width * part[0]), -Math.round(canvas.height * part[1])); out.push(flat.toDataURL('image/png'));
      }
      return out;
    }),

    /** A repeatable picture from a named spot: same size, wind and rain at a fixed moment. */
    shot: (id: string | View, time = 0, width = 1280): string => at(width, Math.round((width * 9) / 16), () => {
      b.show(spot(id));
      world.clock = time;
      for (let i = 0; i < 2; i++) { b.show(spot(id)); b.frame(0); }
      // Leaf edges leave the canvas half transparent; over black, as on the page, that does not show.
      const flat = document.createElement('canvas'); flat.width = canvas.width; flat.height = canvas.height;
      flat.getContext('2d', { alpha: false })!.drawImage(canvas, 0, 0);
      return flat.toDataURL('image/png');
    }),
  } });
}
