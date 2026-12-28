import { inOrder, sorts, titleOf, type Song } from './songs';

/** Chrome and Edge have these; TypeScript's own list does not. */
type Leave = 'granted' | 'denied' | 'prompt';
interface Directory extends FileSystemDirectoryHandle {
  queryPermission?(o: { mode: 'read' }): Promise<Leave>;
  requestPermission?(o: { mode: 'read' }): Promise<Leave>;
}
type Picker = (o: { id: string; mode: 'read'; startIn: 'music' }) => Promise<Directory>;
const picker = (): Picker | undefined => (window as { showDirectoryPicker?: Picker }).showDirectoryPicker;

/** Folders within folders, and songs, beyond which it does not look: somebody may pick a whole disk. */
const DEEP = 8; const MANY = 5000;

/** The user's own folder of music. The browser remembers which one it is, never what is in it. */
export class Folder {
  /** 'ask': the browser wants the user's leave again. 'lost': it is no longer where it was. */
  state: 'none' | 'open' | 'ask' | 'lost' = 'none';
  /** Songs that play, and audio that does not. Unknown until it has been looked through. */
  found: { songs: number; odd: number } | null = null;
  onChange?: () => void;
  private dir: Directory | null = null;
  private looking: Promise<Song[]> | null = null;

  static get possible(): boolean { return !!picker(); }
  get name(): string { return this.dir?.name ?? ''; }

  /** The folder picked on an earlier visit. */
  async recall(): Promise<void> {
    const dir = await kept('get').catch(() => null);
    if (!dir || this.dir) return;
    const leave = await dir.queryPermission?.({ mode: 'read' }).catch(() => 'prompt' as const) ?? 'granted';
    if (!this.dir) this.take(dir, leave === 'granted' ? 'open' : 'ask');
  }

  /** Call from a click. True: another folder was picked. */
  async choose(): Promise<boolean> {
    let dir: Directory;
    try { dir = await picker()!({ id: 'lvwu-music', mode: 'read', startIn: 'music' }); } catch (err) {
      // Closing the window without picking is no mishap.
      if (!(err instanceof DOMException && err.name === 'AbortError')) console.warn('Folder could not be opened:', err);
      return false;
    }
    this.take(dir, 'open');
    await kept('put', dir).catch((err: unknown) => console.warn('Folder will not be remembered:', err));
    return true;
  }

  /** Asks for leave again; call from a click. */
  async allow(): Promise<boolean> {
    const { dir } = this;
    const leave = await dir?.requestPermission?.({ mode: 'read' }).catch(() => 'denied' as const);
    if (!dir || dir !== this.dir || leave !== 'granted') return false;
    this.take(dir, 'open');
    return true;
  }

  async forget(): Promise<void> { this.take(null, 'none'); await kept('delete').catch(() => {}); }

  /** What is in it right now, in order; nothing where it cannot be read. */
  look(): Promise<Song[]> {
    const { dir } = this;
    if (!dir || this.state === 'ask') return Promise.resolve([]);
    return this.looking ??= this.search(dir).finally(() => { if (this.dir === dir) this.looking = null; });
  }

  private async search(dir: Directory): Promise<Song[]> {
    const songs: Song[] = []; let odd = 0;
    const walk = async (d: Directory, at: string, deep: number): Promise<void> => {
      for await (const entry of d.values()) {
        if (songs.length >= MANY) return;
        if (entry.kind === 'directory') {
          // One that may not be read (Windows has such) does not spoil the rest.
          if (deep < DEEP && !entry.name.startsWith('.')) await walk(entry as Directory, `${at}${entry.name}/`, deep + 1).catch(() => {});
          continue;
        }
        const sort = sorts(entry.name);
        if (sort === 'song') songs.push({ path: at + entry.name, title: titleOf(entry.name), open: () => (entry as FileSystemFileHandle).getFile() });
        else if (sort === 'odd') odd++;
      }
    };
    try { await walk(dir, '', 0); } catch (err) {
      if (this.dir === dir) { this.found = null; this.state = err instanceof DOMException && err.name === 'NotAllowedError' ? 'ask' : 'lost'; this.onChange?.(); }
      return [];
    }
    if (this.dir !== dir) return [];
    this.state = 'open'; this.found = { songs: songs.length, odd }; this.onChange?.();
    return inOrder(songs);
  }

  private take(dir: Directory | null, state: Folder['state']): void {
    this.dir = dir; this.state = state; this.found = null; this.looking = null;
    this.onChange?.();
  }
}

/** The one thing kept in the browser's own database: the way to the folder. */
function kept(what: 'get' | 'delete'): Promise<Directory | null>;
function kept(what: 'put', dir: Directory): Promise<Directory | null>;
function kept(what: 'get' | 'put' | 'delete', dir?: Directory): Promise<Directory | null> {
  return new Promise((ok, no) => {
    const open = indexedDB.open('lvwu', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('radio');
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const db = open.result; const deal = db.transaction('radio', what === 'get' ? 'readonly' : 'readwrite'); const store = deal.objectStore('radio');
      const asked = what === 'get' ? store.get('folder') : what === 'put' ? store.put(dir, 'folder') : store.delete('folder');
      deal.oncomplete = () => { db.close(); ok(what === 'get' ? (asked.result as Directory | undefined) ?? null : null); };
      deal.onerror = deal.onabort = () => { db.close(); no(deal.error); };
    };
  });
}
