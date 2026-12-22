import data from '../layout/scenes.json';
import type { RoomId } from './world/rooms';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** `wet` is rain, or snow in winter. */
export type Weather = 'clear' | 'wet';
export type SceneId = `${Season}-clear` | `${Exclude<Season, 'winter'>}-rain` | 'winter-snow';

type Rgb = [number, number, number];
/** One season and weather: what layout/scenes.json says about it. The Blender scripts read the same file. */
export interface SceneSpec {
  /** Picture in public/assets/sky. */
  sky: string;
  /** How much brighter the sky is shown than it lights: a pale winter sky. Left out: as it is. */
  glow?: number;
  /** Intensity 0: overcast, no sun and no shadows. */
  sun: { azimuthDeg: number; elevationDeg: number; color: Rgb; intensity: number };
  /** Without sun the colour is light from the sky's rim and dims with the picture; with sun it is a fixed tint. */
  fog: { color: Rgb; density: number };
  /** Eye adaptation next to a sunny summer day; `doors`: daylight on the two outside doors.
   *  `rooms`: one factor for all, or per room [looking away from the big windows, looking toward them]; a room left out stays as it is. */
  exposure: { outside: number; rooms: number | Partial<Record<RoomId, [number, number]>>; doors: number };
  /** 0..1: how wet everything under the open sky is. */
  wet: number;
  /** 1: snow lies on everything under the open sky, and the lake freezes along its shore. */
  snow: number;
  fall: 'rain' | 'snow' | null;
  /** How heavy the rain is, 0..1; left out: 1. */
  drops?: number;
  /** Whose pictures the plants wear (public/assets/plants/<season>). */
  plants: Season;
  /** Whether the hearth burns when one arrives. */
  fire: boolean;
}

/** What covers the ground in some seasons: a surface in layout/textures.json. */
export const GROUND_COVER: Partial<Record<Season, string>> = { winter: 'snow', autumn: 'leaf-litter' };

export const SEASONS: Record<Season, string> = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
/** The scenes made so far. */
export const SCENES = data as unknown as Partial<Record<SceneId, SceneSpec>>;
export const FIRST: { season: Season; weather: Weather } = { season: 'summer', weather: 'clear' };

export const isSeason = (v: unknown): v is Season => typeof v === 'string' && Object.hasOwn(SEASONS, v);
export const isWeather = (v: unknown): v is Weather => v === 'clear' || v === 'wet';

export function sceneId(season: Season, weather: Weather): SceneId {
  if (weather === 'clear') return `${season}-clear`;
  return season === 'winter' ? 'winter-snow' : `${season}-rain`;
}
export const isMade = (season: Season, weather: Weather): boolean => sceneId(season, weather) in SCENES;
export const weatherName = (season: Season, weather: Weather): string => (weather === 'clear' ? '晴' : season === 'winter' ? '雪' : '雨');
export const sceneName = (season: Season, weather: Weather): string => `${SEASONS[season]}天的${{ 晴: '晴天', 雨: '雨', 雪: '雪' }[weatherName(season, weather)]}`;
