import data from '../layout/scenes.json';
import type { RoomId } from './world/rooms';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** `wet` is rain, or snow in winter. */
export type Weather = 'clear' | 'wet';
export type Time = 'dawn' | 'day' | 'dusk' | 'night';
export const TIMES: Record<Time, string> = { dawn: '清晨', day: '白天', dusk: '黄昏', night: '夜晚' };
type DayId = `${Season}-clear` | `${Exclude<Season, 'winter'>}-rain` | 'winter-snow';
/** Dawn and dusk need a sun, so only clear days have them. */
export type SceneId = DayId | `${DayId}-night` | `${Season}-clear-${'dawn' | 'dusk'}`;

type Rgb = [number, number, number];
/** One season, weather and time of day: what layout/scenes.json says about it. The Blender scripts read the same file. */
export interface SceneSpec {
  /** Picture in public/assets/sky. */
  sky: string;
  /** How much brighter the sky is shown than it lights: a pale winter sky. Left out: as it is. */
  glow?: number;
  /** Moonlight in place of sunlight, stars, lamps; the baked light is stored KEEP times as strong as it is. */
  night?: boolean;
  /** Dusk: lamps are lit when one arrives, and what they throw on the world outside shows. */
  lamps?: boolean;
  /** Intensity 0: overcast, no sun and no shadows. At night this is the moon. */
  sun: { azimuthDeg: number; elevationDeg: number; color: Rgb; intensity: number };
  /** Without sun the colour is light from the sky's rim and dims with the picture; with sun it is a fixed tint. */
  fog: { color: Rgb; density: number; /** Mist lying over the lake on a clear morning. */ low?: boolean };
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
/** What one picks on the pause page. */
export interface Pick { season: Season; weather: Weather; time: Time }
export const FIRST: Pick = { season: 'summer', weather: 'clear', time: 'day' };
/** Night light is so weak that its files hold it this many times stronger (blender/bake.py). */
export const KEEP = 16;

export const isSeason = (v: unknown): v is Season => typeof v === 'string' && Object.hasOwn(SEASONS, v);
export const isWeather = (v: unknown): v is Weather => v === 'clear' || v === 'wet';
export const isTime = (v: unknown): v is Time => typeof v === 'string' && Object.hasOwn(TIMES, v);
/** Whether the lamps' light on the world outside is worth reckoning. */
export const lamplit = (s: SceneSpec): boolean => !!s.night || !!s.lamps;

export function sceneId(season: Season, weather: Weather, time: Time = 'day'): SceneId {
  const day: DayId = weather === 'clear' ? `${season}-clear` : season === 'winter' ? 'winter-snow' : `${season}-rain`;
  return (time === 'day' ? day : `${day}-${time}`) as SceneId;
}
export const isMade = (season: Season, weather: Weather, time: Time = 'day'): boolean => sceneId(season, weather, time) in SCENES;
export const weatherName = (season: Season, weather: Weather): '晴' | '雨' | '雪' => (weather === 'clear' ? '晴' : season === 'winter' ? '雪' : '雨');
export const sceneName = (season: Season, weather: Weather, time: Time = 'day'): string =>
  `${SEASONS[season]}天的${time === 'dawn' || time === 'dusk' ? TIMES[time] : (time === 'night' ? { 晴: '晴夜', 雨: '雨夜', 雪: '雪夜' } : { 晴: '晴天', 雨: '雨', 雪: '雪' })[weatherName(season, weather)]}`;
