import { describe, expect, it } from 'vitest';
import { FIRST, SCENES, SEASONS, isMade, sceneId, sceneName, weatherName, type Season } from '../src/scenes';
import { withoutNarrow } from '../src/weather/shelter';

describe('seasons and weather', () => {
  it('make eight scenes, with snow in place of winter rain', () => {
    const ids = (Object.keys(SEASONS) as Season[]).flatMap((s) => [sceneId(s, 'clear'), sceneId(s, 'wet')]);
    expect(new Set(ids).size).toBe(8);
    expect(sceneId('winter', 'wet')).toBe('winter-snow');
    expect(sceneId('autumn', 'wet')).toBe('autumn-rain');
    expect(weatherName('winter', 'wet')).toBe('雪');
    expect(sceneName('summer', 'wet')).toBe('夏天的雨');
    expect(Object.keys(SCENES).filter((id) => !ids.includes(id as never))).toEqual([]);
  });

  it('start on a sunny summer day, which exists', () => {
    expect(sceneId(FIRST.season, FIRST.weather)).toBe('summer-clear');
    expect(isMade(FIRST.season, FIRST.weather)).toBe(true);
  });

  it('are described sensibly', () => {
    for (const [id, s] of Object.entries(SCENES)) {
      expect(s.wet > 0, id).toBe(s.fall === 'rain');
      // Overcast skies have neither sun nor shadows.
      if (s.fall) expect(s.sun.intensity, id).toBe(0);
      for (const v of Object.values(s.exposure)) expect(v, id).toBeGreaterThan(0);
    }
  });
});

describe('what keeps the rain off', () => {
  it('is a roof with its exact edge, not a rail or a slat', () => {
    const n = 40; const y = new Float32Array(n * n).fill(0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (i >= 20 && j >= 10) y[j * n + i] = 3; if (i === 5 || i === 9) y[j * n + i] = 1; }
    const open = withoutNarrow(y, n, 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) expect(open[j * n + i], `${i},${j}`).toBe(i >= 20 && j >= 10 ? 3 : 0);
  });
});
