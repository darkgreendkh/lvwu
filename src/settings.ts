import { PEOPLE, type Who } from './person/people';
import { FIRST, isMade, isSeason, isTime, isWeather, type Pick as ScenePick } from './scenes';

export type Quality = 'high' | 'medium';
export interface Settings extends ScenePick { quality: Quality; volume: number; /** Mouse, next to the usual speed. */ look: number; /** Degrees seen from top to bottom. */ fov: number; /** Whose body one walks about in. */ person: Who }
/** Least, most and step of what the sliders on the pause page set. */
export const RANGES = { volume: [0, 1, 0.05], look: [0.3, 2.5, 0.1], fov: [50, 85, 1] } as const;
export type Slider = keyof typeof RANGES;

const KEY = 'lvwu.settings';

/** What each picture quality costs. */
export const QUALITY: Record<Quality, { pixelRatio: number; shadowMap: number; lake: [number, number]; mirror: number; grass: number; rain: number; /** Soft shade where things touch. */ shades: boolean }> = {
  high: { pixelRatio: 1.5, shadowMap: 4096, lake: [960, 540], mirror: 640, grass: 1, rain: 1, shades: true },
  medium: { pixelRatio: 1, shadowMap: 2048, lake: [480, 270], mirror: 384, grass: 0.5, rain: 0.6, shades: false },
};

type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** Throws where the browser forbids storage; callers catch. */
const local = (): Store => localStorage;

export function loadSettings(store: () => Store = local): Settings {
  const s: Settings = { quality: 'high', volume: 0.8, look: 1, fov: 65, person: 'woman', ...FIRST };
  try {
    const saved = JSON.parse(store().getItem(KEY) ?? '{}') as Partial<Settings> | null;
    if (saved?.quality === 'high' || saved?.quality === 'medium') s.quality = saved.quality;
    for (const k of Object.keys(RANGES) as Slider[]) { const v = saved?.[k]; if (typeof v === 'number' && v >= RANGES[k][0] && v <= RANGES[k][1]) s[k] = v; }
    if (PEOPLE.includes(saved?.person as Who)) s.person = saved!.person!;
    if (isSeason(saved?.season) && isWeather(saved?.weather) && isMade(saved.season, saved.weather)) { s.season = saved.season; s.weather = saved.weather; if (isTime(saved.time) && isMade(saved.season, saved.weather, saved.time)) s.time = saved.time; }
  } catch { /* unreadable: start afresh */ }
  return s;
}

export function saveSettings(s: Settings, store: () => Store = local): void {
  try { store().setItem(KEY, JSON.stringify(s)); } catch { /* not remembered, still in force */ }
}
