# 收音机放自己的音乐：实施计划

**目标：** 暂停页选一次本机的音乐文件夹，收音机边读边放里面的音频。

**设计：** [2026-12-28-radio-own-music-design.md](../specs/2026-12-28-radio-own-music-design.md)

**做法：** 分四块。`songs.ts` 是不碰浏览器的规则；`Folder.ts` 管文件夹和允许；`Deck.ts` 用 `<audio>` 边读边放并调匀响度；`Programme.ts` 决定放哪首、从哪里放。`Sound` 只把 `Deck` 接进收音机原来那一路，所以远近、隔墙、回声和小喇叭都不变。原来的三首也走 `Deck`，只留一条路。

## 不能破的

- 不加依赖，不联网，不动模型和光影。
- 收：mp3、m4a、aac、flac、wav、ogg、opus。
- 没选文件夹时和现在一样：每次打开换一首，共三首。
- 选了文件夹：关掉再开、刷新页面，都从停下的地方继续。

## 最可能出毛病的地方

1. 正在放的歌被删掉或改名：接着放排在它后面的那首。
2. 全部放不了：回到原来的三首，不能一直空转。
3. 滚轮转得快：只放最后停下的那首，不逐首解码。
4. 扫描还没完就关掉收音机：不能又自己响起来。
5. 记住的位置坏了，或者浏览器不让存：当作没有，不报错。

## 第一步：规则（`src/audio/songs.ts`，`tests/radio.test.ts`）

- `interface Song { path: string; title: string; open(): Promise<Blob | string> }`
- `sorts(name): 'song' | 'odd' | null`：能放的、放不了的音频、别的文件；点开头的不算。
- `inOrder<T extends { path: string }>(songs: T[]): T[]`：逐级按名字，数字按大小。
- `beside<T extends { path: string }>(songs: T[], path: string | null, step: 1 | -1): T | null`：绕圈；`path` 已经不在时，取它原来位置后面（或前面）的那首。
- `loadPlace(store?)`、`savePlace(place | null, store?)`：`{ path, at }`，键 `lvwu.radio`。
- `notches()`：把滚轮的零碎转动凑成一格一格。

## 第二步：放哪首（`src/audio/Programme.ts`，测试同上）

- `interface Player { play(song, from): void; stop(): void; readonly at: number; onEnd?; onBad?; onTime? }`
- `class Programme(player, look: () => Promise<Song[]>, made: Song[], say, store?)`：`on`、`switch(on)`、`turn(step)`、`reshelve()`。
- 用假的 `Player` 测：续播、换曲、放完接下一首、加歌、删歌、坏文件、全坏、扫描途中关掉。

## 第三步：文件夹和播放（`Folder.ts`、`Deck.ts`、`Sound.ts`）

- `Folder`：`state: 'none' | 'open' | 'ask' | 'lost'`，`name`、`songs`、`odd`、`recall()`、`choose()`、`allow()`、`forget()`、`look()`、`onChange`；句柄存在 IndexedDB。
- `Deck implements Player`：换曲前停半秒；十分钟以内先用 8000 Hz 解一遍量响度，更长的边放边调；标签页藏起来就停。
- `Sound.hold('radio', …)` 只管音量和位置，音频从 `sound.deck` 来。

## 第四步：接起来（`Radio.ts`、`Hud.ts`、`main.ts`、`README.md`）

- 暂停页的那一行；滚轮；提示；曲名。

## 第五步：核对

- `npx tsc`、`npx vitest run`、`npx vite build`。
- 真的 Chrome：用浏览器自己的私有文件夹代替选文件夹的窗口，走一遍设计里“怎么算做好”那几条。
