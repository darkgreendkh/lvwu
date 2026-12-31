import { describe, expect, it } from 'vitest';
import { FIRST, SCENES, SEASONS, isMade, sceneId, sceneName, weatherName, type SceneId, type Season } from '../src/scenes';
import * as THREE from 'three';
import { paneEdges } from '../src/weather/Panes';
import { SQUARE, isOpen, withoutNarrow } from '../src/weather/shelter';

describe('seasons and weather', () => {
  it('make sixteen scenes by day and night and eight at dawn and dusk, with snow in place of winter rain', () => {
    const ids = (Object.keys(SEASONS) as Season[]).flatMap((s) => (['day', 'night'] as const).flatMap((t) => [sceneId(s, 'clear', t), sceneId(s, 'wet', t)])).concat((Object.keys(SEASONS) as Season[]).flatMap((s) => [sceneId(s, 'clear', 'dawn'), sceneId(s, 'clear', 'dusk')]));
    expect(new Set(ids).size).toBe(24);
    expect(sceneName('autumn', 'clear', 'dusk')).toBe('秋天的黄昏'); expect(isMade('autumn', 'wet', 'dusk')).toBe(false);
    expect(sceneId('winter', 'wet')).toBe('winter-snow');
    expect(sceneId('autumn', 'wet')).toBe('autumn-rain');
    expect(weatherName('winter', 'wet')).toBe('雪');
    expect(sceneName('summer', 'wet')).toBe('夏天的雨');
    expect(sceneName('summer', 'clear', 'night')).toBe('夏天的晴夜'); expect(sceneName('winter', 'wet', 'night')).toBe('冬天的雪夜');
    expect(Object.keys(SCENES).filter((id) => !ids.includes(id as never))).toEqual([]);
  });

  it('start on a sunny summer day, which exists', () => {
    expect(sceneId(FIRST.season, FIRST.weather, FIRST.time)).toBe('summer-clear');
    expect(isMade(FIRST.season, FIRST.weather)).toBe(true);
  });

  it('keep a night like its day in everything but the light', () => {
    for (const [id, s] of Object.entries(SCENES)) {
      expect(s.night ?? false, id).toBe(id.endsWith('-night'));
      if (!s.night) continue;
      const day = SCENES[id.replace('-night', '') as SceneId]!;
      for (const k of ['plants', 'wet', 'snow', 'fall', 'drops'] as const) expect(s[k], `${id} ${k}`).toEqual(day[k]);
      expect(s.sun.intensity, id).toBeLessThan(0.5);
      expect(Math.max(...s.fog.color), id).toBeLessThan(0.1);
    }
  });

  it('have a low sun at dawn and dusk, in the east and in the west, with lamps lit in the evening only', () => {
    for (const [id, s] of Object.entries(SCENES)) {
      const [season] = id.split('-') as [Season]; const dusk = id.endsWith('-dusk'); const dawn = id.endsWith('-dawn');
      expect(!!s.lamps, id).toBe(dusk); expect(!!s.fog.low, id).toBe(dawn);
      if (!dusk && !dawn) continue;
      const day = SCENES[sceneId(season, 'clear')]!;
      for (const k of ['plants', 'wet', 'snow', 'fall'] as const) expect(s[k], `${id} ${k}`).toEqual(day[k]);
      expect(s.sun.elevationDeg, id).toBeLessThan(18); expect(s.sun.azimuthDeg > 180, id).toBe(dusk);
      expect(s.sun.color[0] / s.sun.color[2], id).toBeGreaterThan(day.sun.color[0] / day.sun.color[2]);
      expect(s.sun.intensity, id).toBeLessThan(day.sun.intensity);
    }
  });

  it('are described sensibly', () => {
    for (const [id, s] of Object.entries(SCENES)) {
      expect(s.wet > 0, id).toBe(s.fall === 'rain');
      // Snow never lies in a wet or a green world.
      expect(s.snow > 0, id).toBe(s.plants === 'winter');
      if (s.snow) expect(s.wet, id).toBe(0);
      if (s.fall === 'snow') expect(s.snow, id).toBe(1);
      // Overcast skies have neither sun nor shadows.
      if (s.fall) expect(s.sun.intensity, id).toBe(0);
      for (const v of [s.exposure.outside, s.exposure.doors, ...(typeof s.exposure.rooms === 'number' ? [s.exposure.rooms] : Object.values(s.exposure.rooms).flat())]) expect(v, id).toBeGreaterThan(0);
    }
    expect(SCENES['winter-snow']!.fall).toBe('snow');
    // Winter sun: low enough to reach deep into the living room.
    expect(SCENES['winter-clear']!.sun.intensity).toBeGreaterThan(0);
    expect(SCENES['winter-clear']!.sun.elevationDeg).toBeLessThan(SCENES['summer-clear']!.sun.elevationDeg - 10);
  });
});

describe('snow', () => {
  it('lies in the open, not under a roof', () => {
    const n = 48; const y = new Float32Array(n * n).fill(-100);
    for (let j = 16; j < 32; j++) for (let i = 16; i < 32; i++) y[j * n + i] = 6;
    const map = new THREE.DataTexture(y, n, n, THREE.RedFormat, THREE.FloatType);
    expect(isOpen(map, { x: 0, y: 0.3, z: 0 })).toBe(false);
    expect(isOpen(map, { x: 0, y: 6, z: 0 })).toBe(true);
    expect(isOpen(map, { x: 8, y: 0, z: 0 })).toBe(true);
    expect(isOpen(map, { x: SQUARE, y: 0, z: 0 })).toBe(true);
  });

  it('gathers along the lower edge of each pane, however many share a mesh', () => {
    // Two panes in the wall plane, one above and beside the other.
    const position = new Float32Array([0, 0, 0, 1, 0, 0, 1, 2, 0, 0, 2, 0, 3, 5, 0, 5, 5, 0, 5, 6, 0, 3, 6, 0]);
    const normal = new Float32Array(24).map((_, i) => (i % 3 === 2 ? 1 : 0));
    const edges = paneEdges(position, normal, [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    for (let i = 0; i < 4; i++) expect([...edges.slice(i * 4, i * 4 + 4)]).toEqual([0, 2, 0, 1]);
    for (let i = 4; i < 8; i++) expect([...edges.slice(i * 4, i * 4 + 4)]).toEqual([5, 6, 3, 5]);
    expect([...paneEdges(position, normal, [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7], 0.25).slice(0, 4)]).toEqual([0.25, 1.75, 0.25, 0.75]);
  });
});

describe('what keeps the rain off', () => {
  it('is a roof with its exact edge, not a rail or a slat', () => {
    const n = 40; const y = new Float32Array(n * n).fill(0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (i >= 20 && j >= 10) y[j * n + i] = 3; if (i === 5 || i === 9) y[j * n + i] = 1; }
    const open = withoutNarrow(y, n, 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) expect(open[j * n + i], `${i},${j}`).toBe(i >= 20 && j >= 10 ? 3 : 0);
  });
  it('is found as looking at every spot round each would find it', () => {
    const n = 23; let s = 5; const y = Float32Array.from({ length: n * n }, () => (s = (s * 16807) % 2147483647) % 50);
    const slow = (from: Float32Array, r: number, pick: (...v: number[]) => number): Float32Array => from.map((_, k) => { const near: number[] = []; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const [x, z] = [(k % n) + i, Math.floor(k / n) + j]; if (x >= 0 && z >= 0 && x < n && z < n) near.push(from[z * n + x]); } return pick(...near); });
    for (const r of [0, 1, 3, 9, 30]) expect([...withoutNarrow(y, n, r)], `${r}`).toEqual([...slow(slow(y, r, Math.min), r, Math.max)]);
  });
});
