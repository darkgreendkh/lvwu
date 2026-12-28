import { describe, expect, it } from 'vitest';
import { Folder } from '../src/audio/Folder';
import { Programme, type Player } from '../src/audio/Programme';
import { beside, inOrder, loadPlace, notches, savePlace, sorts, type Song } from '../src/audio/songs';

const song = (path: string): Song => ({ path, title: path.replace(/^.*\/|\.\w+$/g, ''), open: async () => path });
const paths = (list: { path: string }[]): string[] => list.map((s) => s.path);
const memory = () => { const kept = new Map<string, string>(); return () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }); };

describe('a folder of songs', () => {
  it('takes what Chrome plays, counts other audio, and leaves the rest alone', () => {
    for (const n of ['a.mp3', 'a.M4A', 'a.aac', 'a.flac', 'a.wav', 'a.ogg', 'a.opus', '夜曲.live.mp3']) expect(sorts(n), n).toBe('song');
    for (const n of ['a.ncm', 'a.qmc0', 'a.qmcflac', 'a.mflac', 'a.mgg1', 'a.kgm', 'a.wma', 'a.ape']) expect(sorts(n), n).toBe('odd');
    for (const n of ['cover.jpg', 'a.lrc', 'mp3', '._a.mp3', 'a.mp3.crdownload']) expect(sorts(n), n).toBeNull();
  });

  it('goes by name, numbers by size, folder by folder', () => {
    expect(paths(inOrder(['10 c.mp3', '2 b.mp3', 'b/1.mp3', 'a/2.mp3', 'a/10.mp3', '1 a.mp3'].map(song)))).toEqual(['1 a.mp3', '2 b.mp3', '10 c.mp3', 'a/2.mp3', 'a/10.mp3', 'b/1.mp3']);
    expect(paths(inOrder(['夜曲.mp3', '安静.mp3', 'Yesterday.mp3', '歌10.mp3', '歌2.mp3', '1.mp3'].map(song)))).toEqual(['1.mp3', 'Yesterday.mp3', '安静.mp3', '歌2.mp3', '歌10.mp3', '夜曲.mp3']);
  });

  it('goes round, and past a song that is gone', () => {
    const list = ['a', 'c', 'e'].map(song);
    expect(beside(list, 'a', 1)?.path).toBe('c'); expect(beside(list, 'e', 1)?.path).toBe('a'); expect(beside(list, 'a', -1)?.path).toBe('e');
    expect(beside(list, 'b', 1)?.path).toBe('c'); expect(beside(list, 'b', -1)?.path).toBe('a'); expect(beside(list, 'f', 1)?.path).toBe('a');
    expect(beside(list, null, 1)?.path).toBe('a'); expect(beside([], 'a', 1)).toBeNull();
  });

  it('remembers the place, and survives nonsense or forbidden storage', () => {
    const store = memory();
    expect(loadPlace(store)).toBeNull();
    savePlace({ path: 'a.mp3', at: 12.5 }, store); expect(loadPlace(store)).toEqual({ path: 'a.mp3', at: 12.5 });
    savePlace(null, store); expect(loadPlace(store)).toBeNull();
    for (const bad of ['{', 'null', '3', '{"path":4,"at":1}', '{"path":"a","at":-1}', '{"path":"a"}']) { store().setItem('lvwu.radio', bad); expect(loadPlace(store), bad).toBeNull(); }
    const none = () => { throw new Error('forbidden'); };
    expect(loadPlace(none)).toBeNull(); expect(() => savePlace({ path: 'a', at: 0 }, none)).not.toThrow();
  });

  it('makes whole notches of small turns of the wheel', () => {
    const turn = notches();
    expect([turn(1, 0), turn(-1, 1000), turn(3, 2000)]).toEqual([1, -1, 1]);
    expect([0.4, 0.4, 0.4].map((t, i) => turn(t, 3000 + i * 50))).toEqual([0, 0, 1]);
    // Left half done long ago, or turned the other way: begins again.
    expect([turn(0.6, 4000), turn(0.6, 6000), turn(-0.6, 6050), turn(-0.6, 6100)]).toEqual([0, 0, 0, -1]);
  });
});

describe('the folder itself', () => {
  type Entry = { kind: 'file' | 'directory'; name: string };
  const dir = (name: string, entries: () => Entry[], more = {}) => ({ kind: 'directory' as const, name, async *values() { yield* entries(); }, ...more });
  const file = (name: string): Entry => ({ kind: 'file', name });
  const pick = async (d: object): Promise<Folder> => { Object.assign(globalThis, { window: { showDirectoryPicker: async () => d } }); const f = new Folder(); expect(await f.choose()).toBe(true); return f; };
  const refuse = (name: string) => (): Entry[] => { throw new DOMException('no', name); };

  it('lists the songs in it and in the folders below, and passes over one it may not read', async () => {
    const f = await pick(dir('音乐', () => [file('b.mp3'), file('a.flac'), file('x.ncm'), file('cover.jpg'), dir('专辑', () => [file('1.m4a')]), dir('锁着', refuse('NotAllowedError'))]));
    expect(paths(await f.look())).toEqual(['a.flac', 'b.mp3', '专辑/1.m4a']); expect(f.found).toEqual({ songs: 3, odd: 1 }); expect(f.state).toBe('open');
    await f.forget(); expect(f.state).toBe('none'); expect(await f.look()).toEqual([]);
  });

  it('asks again when the browser wants leave, and comes back when a lost folder does', async () => {
    let wrong: string | null = 'NotAllowedError'; let answer = 'denied'; const seen: string[] = [];
    const f = await pick(dir('音乐', () => { if (wrong) throw new DOMException('no', wrong); return [file('a.mp3')]; }, { requestPermission: async () => answer })); f.onChange = () => seen.push(f.state);
    expect(await f.look()).toEqual([]); expect(f.state).toBe('ask'); wrong = null;
    expect(await f.allow()).toBe(false); expect(f.state).toBe('ask'); expect(await f.look()).toEqual([]);
    answer = 'granted'; expect(await f.allow()).toBe(true); expect(paths(await f.look())).toEqual(['a.mp3']);
    wrong = 'NotFoundError'; expect(await f.look()).toEqual([]); expect(f.state).toBe('lost'); expect(f.name).toBe('音乐');
    wrong = null; expect(paths(await f.look())).toEqual(['a.mp3']); expect(f.state).toBe('open'); expect(seen).toContain('lost');
  });

  it('stays as it is when the window is closed without picking', async () => {
    const f = await pick(dir('音乐', () => [file('a.mp3')])); Object.assign(globalThis, { window: { showDirectoryPicker: async () => { throw new DOMException('closed', 'AbortError'); } } });
    expect(await f.choose()).toBe(false); expect(f.name).toBe('音乐');
  });
});

describe('what the radio plays', () => {
  class Fake implements Player {
    at = 0; now: string | null = null; readonly log: string[] = [];
    onEnd?: () => void; onBad?: () => void; onTime?: () => void;
    play(s: Song, from: number): void { this.now = s.path; this.at = from; this.log.push(from ? `${s.path}@${from}` : s.path); }
    stop(): void { this.now = null; }
  }
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r));
  const radio = (own: string[], store = memory()) => {
    const player = new Fake(); const shelf = { songs: own.map(song) }; const said: string[] = [];
    const programme = new Programme(player, async () => shelf.songs, ['m1', 'm2', 'm3'].map(song), (title, note) => said.push(note + title), store);
    const flick = async (on: boolean): Promise<void> => { programme.switch(on); await settle(); };
    return { player, shelf, said, programme, flick, store };
  };

  it('has its own three pieces without a folder, another one each time it is switched on', async () => {
    const { player, programme, flick } = radio([]);
    const heard = new Set<string>();
    for (let i = 0; i < 3; i++) { await flick(true); heard.add(player.now!); player.at = 9; await flick(false); expect(player.now).toBeNull(); }
    expect([...heard].sort()).toEqual(['m1', 'm2', 'm3']); expect(player.log.every((l) => !l.includes('@'))).toBe(true);
    await flick(true); const was = player.now; programme.turn(1); await settle(); programme.turn(-1); await settle(); expect(player.now).toBe(was);
  });

  it('plays the folder in order, on from where it stopped, after a reload too', async () => {
    const { player, programme, flick, store, said } = radio(['a', 'b', 'c']);
    await flick(true); expect(player.now).toBe('a'); expect(said.at(-1)).toContain('a');
    player.onEnd!(); await settle(); expect(player.now).toBe('b');
    player.at = 42; await flick(false); await flick(true); expect(player.log.at(-1)).toBe('b@42');
    player.at = 50; programme.keep();
    const again = radio(['a', 'b', 'c'], store); await again.flick(true); expect(again.player.log).toEqual(['b@50']);
    again.programme.turn(-1); await settle(); expect(again.player.log.at(-1)).toBe('a');
  });

  it('finds songs added since, and goes on past one that is gone', async () => {
    const { player, shelf, flick } = radio(['a', 'c']);
    await flick(true); shelf.songs = ['a', 'b', 'c'].map(song); player.onEnd!(); await settle(); expect(player.now).toBe('b');
    player.at = 30; await flick(false); shelf.songs = ['a', 'c'].map(song); await flick(true); expect(player.log.at(-1)).toBe('c');
  });

  it('skips what will not play, and falls back on its own pieces when nothing does', async () => {
    const { player, said, programme, flick } = radio(['a', 'b', 'c']);
    await flick(true); player.onBad!(); await settle(); expect(player.now).toBe('b'); expect(said.at(-1)).toContain('a');
    programme.turn(-1); await settle(); expect(player.now).toBe('c');
    player.onBad!(); await settle(); player.onBad!(); await settle(); expect(player.now).toMatch(/^m/);
    // Whatever was wrong may have been put right.
    await flick(false); await flick(true); expect(player.now).toMatch(/^[abc]$/);
  });

  it('stays silent when switched off while it still looks, and settles on the last turn', async () => {
    const { player, programme } = radio(['a', 'b', 'c', 'd']);
    programme.switch(true); programme.switch(false); await settle(); expect(player.log).toEqual([]);
    programme.switch(true); await settle(); programme.turn(1); programme.turn(1); programme.turn(1); await settle(); expect(player.now).toBe('d');
    programme.switch(false); programme.turn(1); await settle(); expect(player.now).toBeNull();
  });

  it('changes over when another folder is picked while it plays', async () => {
    const { player, shelf, programme, flick } = radio([]);
    await flick(true); shelf.songs = ['x', 'y'].map(song); await programme.reshelve(); expect(player.now).toBe('x');
    const n = player.log.length; await programme.reshelve(); expect(player.log.length).toBe(n);
    shelf.songs = []; await programme.reshelve(); expect(player.now).toMatch(/^m/);
  });
});
