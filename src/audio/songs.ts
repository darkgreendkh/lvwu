/** One thing the radio can play. `open` gives the file itself, or where to fetch it. */
export interface Song { /** From the folder down, with slashes: what it is known by. */ path: string; title: string; open(): Promise<File | string> }
/** Where one stopped listening: which song, and how many seconds into it. */
export interface Place { path: string; at: number }

/** What Chrome and Edge play. */
const PLAYS = /\.(mp3|m4a|aac|flac|wav|ogg|opus)$/i;
/** Audio all the same, but locked by the shop it came from or unknown to browsers. */
const ODD = /\.(ncm|qmc\w*|mflac\w*|mgg\w*|bkc\w+|tkm|kgma?|vpr|kwm|xm|wma|ape|aiff?|tak|tta|wv|dsf|dff|amr)$/i;

/** Whether a file is a song, audio that will not play here, or none of the radio's business. */
export function sorts(name: string): 'song' | 'odd' | null { return name.startsWith('.') ? null : PLAYS.test(name) ? 'song' : ODD.test(name) ? 'odd' : null; }
export const titleOf = (name: string): string => name.replace(/\.\w+$/, '');

const names = new Intl.Collator('zh-CN', { numeric: true });
const HAN = /\p{Script=Han}/u;
/** As Windows shows them: Chinese by its sound, after Latin letters; the browser's own order puts it before. */
function byName(a: string, b: string): number {
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [x, y] = [HAN.test(a[i] ?? ''), HAN.test(b[i] ?? '')];
  return x !== y && i < a.length && i < b.length ? (x ? 1 : -1) : names.compare(a, b);
}
function compare(a: string, b: string): number {
  const [x, y] = [a.split('/'), b.split('/')];
  for (let i = 0; i < Math.min(x.length, y.length); i++) { const d = byName(x[i], y[i]); if (d) return d; }
  return x.length - y.length;
}
/** By name, 2 before 10, what is in one folder together. */
export function inOrder<T extends { path: string }>(songs: T[]): T[] { return [...songs].sort((a, b) => compare(a.path, b.path)); }

/** The song after (1) or before (-1) `path`, round and round. Where `path` itself is gone, the one that stood next to it. */
export function beside<T extends { path: string }>(songs: T[], path: string | null, step: 1 | -1): T | null {
  if (!songs.length) return null;
  const n = songs.length;
  if (path === null) return songs[step > 0 ? 0 : n - 1];
  const i = songs.findIndex((s) => s.path === path);
  if (i >= 0) return songs[(i + step + n) % n];
  return (step > 0 ? songs.find((s) => compare(s.path, path) > 0) ?? songs[0] : [...songs].reverse().find((s) => compare(s.path, path) < 0) ?? songs[n - 1]);
}

const KEY = 'lvwu.radio';
export type Store = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Throws where the browser forbids storage. */
const local: Store = () => localStorage;
export function loadPlace(store: Store = local): Place | null {
  try {
    const p = JSON.parse(store().getItem(KEY) ?? 'null') as Partial<Place> | null;
    return typeof p?.path === 'string' && typeof p.at === 'number' && p.at >= 0 ? { path: p.path, at: p.at } : null;
  } catch { return null; }
}
export function savePlace(place: Place | null, store: Store = local): void {
  try { if (place) store().setItem(KEY, JSON.stringify(place)); else store().removeItem(KEY); } catch { /* not remembered */ }
}

/** Gathers what the wheel turns, `ms` being when, into whole steps: a mouse gives one a notch, a touchpad many crumbs. */
export function notches(): (turns: number, ms: number) => 1 | -1 | 0 {
  let sum = 0; let last = -Infinity;
  return (turns, ms) => {
    if (ms - last > 500 || sum * turns < 0) sum = 0;
    last = ms; sum += turns;
    if (Math.abs(sum) < 0.99) return 0;
    const step = sum > 0 ? 1 : -1; sum = 0;
    return step;
  };
}
