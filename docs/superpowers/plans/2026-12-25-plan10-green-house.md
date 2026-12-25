# 綠屋 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目标：** 木屋漆成墨绿、种上爬山虎、客厅西墙外接一间玻璃花房，名字改成“綠屋”；二十四套光影只在最后重算一次。

**做法：** 尺寸只写在 `layout/house.json`，网页和 Blender 读同一份。花房是新的一组模型和光照；爬山虎由网页里的代码长出来，不用下载，Blender 只拿它算墙上的暗影。全程在单独的工作目录和分支里做，最后并一次。

**用到的：** three r187、TypeScript、Vite 8、Rapier、vitest；Blender 5.2、Python 3。

**设计：** [2026-12-25-green-house-design.md](../specs/2026-12-25-green-house-design.md)。两份一起看：尺寸和颜色照设计。

## 先说要紧的

- **什么时候开工**：「家居布局优化」并入 `main` 以后。写这份计划时它还在重算光影。
- **要用户出面三次**：现在看计划；任务 11 看第一套完整的样子；任务 13 定一个晚上重算光影，四到五个小时，显卡得空着。
- **尺寸已经试走过**：把花房、两扇门、踏脚石和家具放进现在的物理世界，正着、倒着、跑着、每秒只有十帧，都走得通；门关上挡得住人，正在关的时候朝它走，它自己让开。
- **用户点头以后改了四处**（设计里也已照改）：小藤桌往湖那边挪 15 厘米（原来碰着扶手椅）；花房东头露在房角外面的 70 厘米补上矮墙和玻璃（草图里漏了）；雨声不用新做，屋里现在那段本来就是在温室里录的；藤叶由网页生成，不从 Blender 导出，省下载，也能自动查有没有遮住窗。

## 全局约束

- 没有风声、湖水声，不加一直响的声音。从屋里看花房和窗外，都不过曝。
- 不动：湖、树林、远山、小路、房间布局、厨房、餐厅。东墙不长藤。
- 1080p 下 95% 的帧 ≤15 毫秒，并入人物以后 ≤16 毫秒。室外多出的绘制命令 ≤20 条（现在湖边 198、平台 68）。地面着色器的 16 张贴图已满。
- 最重的一套首次下载 ≤130 MB，綠屋自己 ≤12 MB。爬山虎 ≤12000 片叶子、≤80000 个三角形，叶子、藤各一条绘制命令。
- 不再下载东西：字体已在 `build/font/LXGWWenKai-Medium.ttf`（不入库），其余用仓库里现成的。
- “綠屋”用繁体“綠”，界面其余是简体。《湖边手记》、`lvwu.settings`、`__lvwu`、仓库名、文件夹名不改。
- `OUTER`、`housePad` 不改，花房不写进 `walls`。花房的方块不用 `stone`、`glass`、`slab` 这三种 `kind`：`house.py` 会把它们拼进壁炉、窗和楼板。
- 不碰用户的主目录和 5173 上的网页（这边开 5190），不往 `main` 放半成品。
- Blender 用主目录里的 `D:/vibe/lvwu/tools/blender/blender.exe`，下面写作 `$BLENDER`，`npm run assets` 也认这个环境变量。显卡上同时只跑一个；算光时不开网页、不测速。
- 提交信息用中文，结尾 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`。

## 最容易出错、设计里没写的

1. 关双开门时，有人或猫站在门扇扫过的地方 → 门退开，不从身上穿过去（任务 2、4）。
2. 掉到十帧、跑着进出花房 → 不掉下去，不卡在门槛和踏脚石上（任务 2）。
3. 画质“中”或离得远，叶子画得少 → 变稀，不秃出一块（任务 8）。
4. 第一次打开就在夜里、家具没到就往西看 → 帘子挡住空屋，花房灯已经亮着（任务 2、7）。
5. 改名后打开老页面 → 以前存的灯、季节、画质都在（任务 9）。

## 新文件

| 文件 | 职责 |
|---|---|
| `src/layout/glasshouse.ts` | 花房在哪、多高、什么算在里面；它的方块和西门 |
| `src/layout/creeper.ts` | 藤怎么长：枝、叶、要绕开的洞 |
| `src/world/Creeper.ts` | 叶和藤的网格，四季颜色，远近疏密 |
| `src/weather/GlassRoof.ts` | 玻璃屋面上往下淌的雨水 |
| `blender/glasshouse.py`、`blender/creeper.py` | 花房的模型；算光时在场的藤和叶 |
| `scripts/make_sign.py`、`layout/sign.json` | 从字体取门牌两个字的轮廓；取好的轮廓 |
| `tests/` 下五个 | `glasshouse`、`creeper`、`materials`、`name`；`light` 是从 `models` 拆出的“模型和光是不是同一次算的” |

## 共用的接口

```ts
// src/layout/types.ts：Solid.kind 加 'glasshouse' | 'glasshouse-glass'；DoorSpec.type 加 'double'
// src/layout/glasshouse.ts —— 只引用 house.json、grounds.ts 和类型；house.ts 引用它
export const GLASSHOUSE: Record<'x0' | 'z0' | 'x1' | 'z1' | 'mid' | 'floor' | 'sill' | 'eave' | 'ridge' | 'wall' | 'bays', number>;
export const STEPS: readonly { id: string; rect: number[]; top: number }[];
export const STONES: readonly [x: number, z: number, r: number][];
export const stoneTop: (x: number, z: number) => number;            // 草地高度 + 0.025
export const glassAt: (z: number) => number;                        // 屋面在 z 处多高
export const inGlasshouse: (p: Vector3Like, grow?: number) => boolean;
export const glasshouseDistance: (x: number, z: number) => number;  // 离外墙，里面为 0
export const stoneDistance: (x: number, z: number) => number;       // 离最近的踏脚石或石阶的边，踩在上面为负
export function glasshouseSolids(): Solid[];
export function glasshouseDoor(): DoorSpec;                         // 'glasshouse-west'，朝外开，打开网页时关着
// src/layout/creeper.ts
export type Side = 'north' | 'west' | 'south';                      // 沿墙的坐标 u：南北墙是 x，西墙是 z
export interface Leaf { side: Side; at: Vec3; down: Vec3; face: Vec3; size: number; tone: number; age: number }  // tone 0..1 挑颜色；age 0 枝尖、1 根部
export interface Shoot { side: Side; points: Vec3[]; radius: number }
export const HOLES: Record<Side, [u0: number, u1: number, y0: number, y1: number][]>;
export function creeper(): { leaves: Leaf[]; shoots: Shoot[] };     // 每次一样；叶子已打乱次序，只画前一段就是均匀变稀
export function leafShare(metres: number, quality: Quality): number;
```

模型里的名字：`glasshouse`（算好光的一组）；`glass` 里加 `glasshouse-glass`、`glasshouse-roof`；`doors` 里加 `glasshouse`、`glasshouse-west`；新的 `garden`（实时受光），节点 `glasshouse-plants`、`glasshouse-hanging`、`moss`。

## 任务

每个任务同一个节奏：先写列出的测试，`npx vitest run tests/<文件>` 看它红；写代码到它绿；`npx vitest run` 和 `npx tsc --noEmit` 同时跑，全过；提交，信息用任务标题。任务 6 到 13 之间只有 `tests/light.test.ts` 可以红：另外二十三套光还没跟上新模型。

### Task 1：花房的位置、尺寸和素模

**文件：** 新建 `src/layout/glasshouse.ts`、`tests/glasshouse.test.ts`；改 `layout/house.json`、`src/layout/types.ts`、`house.ts`、`src/world/palette.ts`、`tests/layout.test.ts`、`rooms.test.ts`

- [ ] 确认厨房那轮已在 `main` 上，`/d/vibe/lvwu-kitchen` 没有未提交的改动。不是就停下。
- [ ] 开工作目录，带上不入库的东西和文档，第一个提交只放文档：

```bash
M=/d/vibe/lvwu; git -C $M worktree add ../lvwu-green -b green-house main && cd /d/vibe/lvwu-green && mkdir -p assets build
cp -r $M/node_modules . && cp -r $M/assets/raw assets/ && cp -r $M/build/{sky,plants,font,green-sketch} build/
cp -r $M/docs/superpowers/specs/2026-12-25-green-house* docs/superpowers/specs/ && cp $M/docs/superpowers/plans/*plan10* docs/superpowers/plans/
```

- [ ] 测试（`hit(x, z)`：1.5 米高处这一点有没有挡着的方块）：

```ts
it('has the size of the design and stays under the bedroom window', () => {
  expect([G.x0, G.z0, G.x1, G.z1]).toEqual([-10.7, 0.2, OUTER.x0, 4.7]);
  expect([0.2, 1.325, 2.45].map((z) => +glassAt(z).toFixed(2))).toEqual([2.75, 3.34, 3.93]);
  expect(footOf('f2-west-window-glass') - G.ridge).toBeGreaterThan(0.1);
});
it('can be entered by two doorways and nowhere else', () => {
  for (let x = -10.65; x < -6; x += 0.1) expect(hit(x, 0.29) && hit(x, 4.61)).toBe(true);
  for (let z = 0.22; z < 4.7; z += 0.1) expect(hit(-10.61, z)).toBe(Math.abs(z - 2.45) > 0.5);
  for (let z = 0.22; z < 3.9; z += 0.1) expect(hit(-5.875, z)).toBe(z < 1.65 || z > 3.25);
  for (let z = 4.05; z < 4.7; z += 0.1) expect(hit(-6.09, z)).toBe(true);
});
```

  - `lays its stones one step apart`：相邻两块 0.65–0.85 米；头一块离西门石阶、末一块离平台西阶的边都 <0.6。
  - `knows what is within`：(−8, 0.3, 2.4) 在里面；(−8, 4.2, 2.45)、(−5.8, 0.3, 2.45)、(−11, 0.2, 2.45)、(−8, 0.3, 4.9) 不在；`glasshouseDistance(-8, 5.7)` 是 1，`stoneDistance(-11.75, 2.55)` 是 −0.33。
  - `layout.test.ts`：门的名单加这两扇，“the leaf free to swing”认得双开门；新增 `keeps the aisle of the glasshouse free and its chair facing the lake`：z 1.8..3.1、高 0.3..2.3 之间没有家具，扶手椅的朝向离正南不到 32°。
- [ ] 数据。`f1-west` 的窗换成 `{ "id": "glasshouse", "type": "double", "at": 7.2, "width": 1.6, "sill": 0, "height": 2.5, "swing": [-1, 0], "name": "花房门" }`。加一节 `glasshouse`：`rect`、`floor`、`sill`、`eave`、`ridge`、`bays`、`stones`、`baskets` 照设计的尺寸表，`wall` 0.18，`door` `{ "at": 2.45, "width": 1, "height": 2.1, "name": "花房后门" }`，`steps` 是 `glasshouse-step` [−11.25, 1.8, −10.7, 3.1] 顶 0.19、`deck-step-west` [−5.9, 5.35, −5.5, 6.85] 顶 0.15。
- [ ] 家具（一楼，位置照设计）：`glasshouse-orange` 0.9×2.2×0.9；四盆阔叶按设计里的次序 `glasshouse-leaf-nw` 0.6×1.8×0.6、`-ne` 0.55×1.8×0.55、`-sw` 0.5×1.5×0.5、`-n` 0.4×1.2×0.4；`glasshouse-shrub` 0.5×1.2×0.5；`glasshouse-staging` 1.5×0.85×0.5；`glasshouse-table` 0.42×0.5×0.42；`glasshouse-armchair` 0.8×0.8×0.85，`rot` 205，`seat` `{ "h": 0.42, "stand": [-0.78, 0] }`；客厅 `plant-living` 0.5×1.8×0.5。
- [ ] 写 `glasshouse.ts`：矮墙到 `sill`，上面是玻璃，方块都厚 0.18（真正的薄玻璃由 Blender 画）；西门两侧、门上方和东头 z 4.0–4.7 都要有。踏脚石的方块取半径的 0.85 倍，顶面 `stoneTop`。`expandHouse()` 并入方块和西门。`rooms.test.ts` 查家具在不在房间里时跳过花房的；`models.test.ts` 查家具节点时先跳过 `glasshouse-*` 和 `plant-living`，任务 6 去掉这个例外。

### Task 2：两处门，走通一圈

**文件：** 改 `src/world/Door.ts`、`Blinds.ts`、`World.ts`、`src/interact/doorShut.ts`、`src/main.ts`；测试 `door.test.ts`、`walk.test.ts`
**接口：** 产出 `inSwing(feet: Vector3Like | null, spec: DoorSpec): boolean`（`doorShut.ts`）、`blindPlaces(): { at: Vector3; size: Vector3 }[]`（`Blinds.ts`）、认得 `double` 的 `Door`

- [ ] 测试：
  - `open both leaves of the double door square to the wall`：两扇的外沿 x 约 −6.8，z 离 1.65 和 3.25 都不到 0.08。
  - `do not shut on anybody standing where the leaves pass`：`inSwing` 在 (−6.5, 1.9)、(−6.6, 3.0) 为真，在 (−7.3, 2.45)、(−5.2, 1.4) 为假；人站在 (−6.6, 3.0) 关门，三秒后 `isOpen` 仍是真。
  - `hide the empty hall behind the double door until the furniture is there`：`blindPlaces()` 有一处在 (−5.705, 2.85, 2.45)，宽 1.7。
  - `lets nobody through the glasshouse doors while they are shut, and anybody while they are closing`。

```ts
const LOOP: Point[] = [[-4.9, 2.45, 0.3], [-6.9, 2.45, 0.3], [-10.2, 2.45, 0.3], [-11, 2.45, 0.19], ...STONES.map(([x, z]): Point => [x, z]), [-5, 6.1, 0.3], [0, 5.5, 0.3], [0, 2.6, 0.3]];
it.each([['walking', false, 1 / 60], ['running', true, 1 / 60], ['at ten pictures a second', true, 0.1]] as const)('goes round through the glasshouse and back, %s', async (_how, run, dt) => {
  const w = await makeWorld(true); w.start(0, 0.3, 2.6); w.route(LOOP, run, dt); w.route([...LOOP].reverse(), run, dt);
});
```

- [ ] 双开门两扇各半宽，合页在墙的外皮（`center + swing × thickness / 2`），z 1.65 和 3.25 各一；两扇用同一个模型，第二扇转 π。`inSwing`：在 `swing` 那一侧，离任一合页不到半个门宽加 0.25 米；只有 `double` 关门时多查这一条。
- [ ] `glasshouse` 和 `slider` 一样，打开网页时是开的。`main.ts` 里通室外的门加上这两扇，声音按合页门。任务 6 之前模型里还没有这两扇，先用素模的门扇，不报错。

### Task 3：花房哪些算屋里，哪些算室外

**文件：** 改 `src/world/rooms.ts`、`src/weather/shelter.ts`、`src/audio/soundscape.ts`、`echo.ts`、`Sound.ts`、`src/main.ts`、`src/layout/undergrowth.ts`、`litter.ts`、`src/outdoors/grass.ts`、`terrain.ts`、`Outdoors.ts`、`wildlife.ts`；测试 `glasshouse`、`audio`、`undergrowth`
**接口：** 产出 `coverGlasshouse(heights: Float32Array, n: number): void`（`shelter.ts`）、`Opening.glass?: true`、`ECHOES: Record<RoomId | 'glasshouse', Echo>`

- [ ] 测试：
  - `has a roof everywhere, and open sky right beside it`：高度图填 −100 后 `coverGlasshouse`；x −10.6..−6.05、z 0.3..4.65 每 15 厘米一点，`isOpen` 都是假；(−8, 4.2, 2.45)、(−11, 0.2, 2.45)、(−8, 0.3, 5) 是真。
  - `is out of doors for the eyes, near the house for the shadows`：(−8, 0.3, 2.4) 的 `insideness` 是 0；`farFromHouse` 在 (−10.5, 0.3, 2.45) 为假，在 (−10.7, 0, 8.7) 为真。
  - `grows nothing inside or on the stones`：每株草木离花房和石头都 >0.2 米，每片躺着的落叶离花房 >0.1 米。
  - `sounds of stone and glass`：花房里、平台西阶上、第一块踏脚石上，`surfaceAt` 都是 `stone`；下雨时 `rainIndoors` 依次变小：花房里 > 客厅门口门开着 > 门关着 > 客厅东头；不下雨是 0；花房里 `outside` <0.6。
- [ ] 数值。`coverGlasshouse` 把 `glassAt(z)` 写进高度图（取大的），`mapShelter` 去掉细东西之后再调用。`farFromHouse` 加 `&& !inGlasshouse(p, 0.5)`。花房里 `rainIndoors` = 1.15 × 雨，`outside` = 0.35 + 0.5 × 西门开度 /（1 +（距离 / 2.6）²）；客厅加 0.35 × 雨 ×（0.35 + 0.65 × 双开门开度）/（1 +（距离 / 2.6）²）；`glass` 的门透进来的室外声只算三成半。回声 `{ seconds: 0.5, wet: 0.24, bright: 7000, walls: [2.1, 2.3, 3.4, 4.6] }`。
- [ ] 草离花房和石头 0.1 米，植物 0.2 米加自身半径；`snowDepth` 离花房 0.2–1.0 米渐薄；蝴蝶和萤火虫的去处去掉离花房 1.5 米以内的。雾（十二米外才起）、鸟（二十六米以上）、飘着的叶子和花瓣（离花房五米以上）量过，不用改。

### Task 4：猫去花房

**文件：** 改 `src/world/CatWalk.ts`、`CatMind.ts`、`Cat.ts`、`Household.ts`、`World.ts`；测试 `cat.test.ts`
**接口：** 产出 `zoneOf(x: number, z: number): 'hall' | 'glasshouse' | 'garden'`、`isOut(x, z)`、`CatWalk.open: { slider: boolean; glasshouse: boolean }`、`CatMind.between(door: 'slider' | 'glasshouse'): boolean`；`Haunt.likes` 的第三个数是雨雪天有多想去

- [ ] 测试（原来的 `floor.open = …` 改成 `floor.open.slider = …`；`[-7, 2]` 移到走得到的那张表；“等人开门”那条改成两扇门、门里门外都跑）：

```ts
it('goes into the glasshouse by the double door only', () => {
  const floor = new CatWalk(); const glass: Spot = [-8.4, 2.5]; expect(floor.way([-3, 2.4], glass)).not.toBeNull();
  floor.open.glasshouse = false; for (const from of [[-3, 2.4], [-3, 5.5]] as Spot[]) expect(floor.way(from, glass)).toBeNull();
});
```

  - `visits the glasshouse on rainy days without ever going out`：雨天跑半小时，`zoneOf` 只出现 `hall` 和 `glasshouse`，两个都有。
  - `is noticed by the door it stands in`：猫在 (−5.9, 2.45) 和 (−6.5, 2.0) 时 `between('glasshouse')` 为真，`between('slider')` 为假。
- [ ] `LAND.x0` 改 −11；`CLUTTER` 里柴筐那块的 z1 改 1.45；`footing` 加花房地面、门槛、平台西阶。两处新去处：(−7.2, 2.95) 趴着晒太阳；(−10.2, 2.95) 朝西坐在玻璃前，雨雪天最想去。等门的点各离门 0.45 米。两扇门的 `heed` 都问 `between`。

### Task 5：墙色、木框和屋里的绿

**文件：** 改 `layout/materials.json`、`blender/house.py`、`furniture.py`、`upstairs.py`、`things.py`、`src/render/surfaces.ts`（`tint`）、`src/weather/wet.ts`；新建 `tests/materials.test.ts`
**接口：** 产出材质 `deck-skirt`、`celadon`、`wool-moss`、`glasshouse-frame`、`gilt`；`SurfaceDef.sealed?: number`；`wetShade(soaked: number, sealed: number): number`（着色器用同一个式子）

- [ ] 测试：`stains the boards and leaves the deck its old wood`：`deck-skirt` 是 `cladding` 贴图、[1.35, 1.28, 1.2]，`cladding` [0.4455, 0.8448, 0.696]，`frame` 是 `oak`、[0.62, 0.42, 0.27]、0.9，`celadon` 是 `zellige`、[0.60, 0.80, 0.68]。`lets soaked paint stay green, not black`：`wetShade(1, 0)` 是 0.42，`wetShade(1, cladding.sealed)` >0.7，`wetShade(0, 0)` 是 1。
- [ ] `cladding` 的 `sealed` 0.6，`wetShade = 1 − 0.58 × soaked × (1 − sealed)`，走 `tint` 写的 `gloss` 第三个数。竖直的墙多查一次往外 0.35 米处的天空，屋檐或门廊顶挡着的只湿四成。`wool-moss` 用 `wool` 贴图、[0.34, 0.41, 0.29]；`gilt` [0.70, 0.52, 0.26]、0.45、`metal` 0.7；`glasshouse-frame` 照设计。
- [ ] Blender：平台侧板用 `deck-skirt`；`frame` 的木纹顺着长边；卫生间两行 `zellige` 改 `celadon`，厨房的不动；沙发盖毯和一个靠垫、床尾盖毯用 `wool-moss`；书墙顶上两盆垂下来的绿植；客厅 `plant-living`。黑色金属件都不变。
- [ ] 看：`npm run assets layout`，再 `$BLENDER -b --factory-startup -P blender/preview.py -- house+room+suite+terrace+ground lakeside,living,bath,bedroom,books 64 960`，和 `look.jpg` 并排。墙不发亮、不发黑，屋里不到处是绿。

### Task 6：花房的模型和它自己的光

**文件：** 新建 `blender/glasshouse.py`、`tests/light.test.ts`；改 `blender/scene.py`、`bake.py`、`doors.py`、`src/render/assets.ts`、`surfaces.ts`、`src/world/World.ts`、`src/views.ts`；测试 `models.test.ts`
**接口：** `GROUPS` 加 `glasshouse`，`PLAIN` 加 `garden`；`LeafLight` 的 `z` 改成 `axis: 'x' | 'z'` 和 `at: number`；`VIEWS` 第九个 `{ id: 'glasshouse', name: '花房', feet: [-6.75, 0.3, 2.3], yaw: 115, pitch: -6 }`

- [ ] 测试：`models.test.ts` 各张名单加上 `glasshouse`、`garden`，花盆的叶子可伸出 0.6 米，150 MB 改 130；`come from the same bake` 那条连同 `glasshouse` 搬进 `light.test.ts`；新增 `keep the glasshouse plants under the glass and the baskets above the head`：`glasshouse-plants` 在 x −10.65..−6、z 0.25..4.65、y <3.8 之内，`glasshouse-hanging` 最低处 ≥2.3。
- [ ] `glasshouse.py`：`build()` 返回 `{'glasshouse': […], 'glass': […], 'garden': […]}`，由 `assemble` 并入各组。照草图 `build/green-sketch/green.py` 的 `glasshouse()`、`jungle()` 重做：竖框 0.045，檐口 0.055，半坡横档 0.028，屋脊 0.07；矮墙压顶宽 0.22；石板地。橘子直径 4 厘米、约 45 个；盆、花台、藤桌、茶杯、吊篮。植物合计 ≤6 万三角形；脚本自己查走道（z 1.8..3.1，y 0.3..2.3）里没有叶子，有就报错停下。
- [ ] `doors.py`：`glasshouse` 一扇宽 0.79 的木框玻璃门，0.95 高处横档，两面黄铜把手；`glasshouse-west` 同花房框。算光时西门关着、双开门敞着。`SIZE['glasshouse'] = 1024`；`$BLENDER -b --factory-startup -P blender/bake.py -- summer-clear 16` 出模型和粗光。
- [ ] 网页：`glasshouse` 和外壳一起最先加载；朝西的门按 x 分里外；花房进影子图和湖面倒影，盆、花台、桌椅这些小东西不进倒影；扶手椅不进 `storeys.ground`，不然从卧室西窗看下去它会消失；雪天只藏 `moss`，花房的植物留着。`npm run dev -- --port 5190`，看 `?view=glasshouse`、`living`、`lakeside`。

### Task 7：花房灯

**文件：** 改 `layout/house.json`、`src/layout/house.ts`、`blender/lanterns.py`、`fixtures.py`、`bake.py`、`src/render/glow.ts`、`warmth.ts`、`assets.ts`、`surfaces.ts`、`src/world/Circuit.ts`、`Halos.ts`；测试 `lights.test.ts`
**接口：** `OutdoorFixture` 加 `pendant`；`GLOW[5] = ['glasshouse']`，`GLOW_PICTURES` 加 `f`，`GLOW_PARTS` 加 `glasshouse`；产出 `powerOf(ids: readonly string[], level: (id: string) => number): [number, number, number]`（`glow.ts`）、`GLASS_LAMP: { value: number }`（`Circuit.ts`）

- [ ] 测试（室外灯名单加 `glasshouse`）：`has a lamp in the glasshouse, lit on the first night, above every head`：灯泡在 (−8.35, 2.6, 2.45)，名字“花房灯”，`NIGHT_ON` 里有它，`powerOf(['glasshouse'], () => 0.7)` 是 [0.7, 0, 0]。`sends its light into the hall in the place Blender put it`：`fixtures.py` 里 `'-b'` 那张是 `{'dining-pendant': RGB[0], 'fridge': RGB[1], 'glasshouse': RGB[2]}`。
- [ ] 数据：`{ "id": "glasshouse", "name": "花房灯", "rooms": [], "channel": 12, "on": false, "fixtures": [{ "type": "pendant", "level": "f1", "at": [-8.35, 2.45], "y": 2.3 }], "switches": [{ "level": "f1", "at": [-5.75, 1.42], "y": 1.15, "face": [1, 0] }] }`。墨绿搪瓷罩，罩底不低于 y 2.5。
- [ ] 光：第六张图；花房这一组也收客厅灯和炉火。照进客厅的那份放在 `-b` 的蓝通道（去掉 `bake.py` 里把它清零的那行），网页把它挪进炉火那张图空着的 alpha，乘 `GLASS_LAMP`；两张图大小不同就报错。`LAMP_TUNING.glasshouse` `{ power: 3, shine: 0.8, eyes: 0 }`；`SPOTS` 加 (−8.35, 2.5, 2.45)：花房灯 1.3、客厅灯 0.1、炉火 0.06；`BLOOM.pendant` [0.45, 0.4]。花房里的曝光走室外那条式子，和平台灯下一样，不另写。
- [ ] 看：粗算 `lamps 32`、`glow 32`、`summer-clear-night 16 … light`。夜里关掉客厅所有的灯，门口地板上看得见花房灯的光；花房图里除灯罩外，亮度 ≥250 的像素少于 1%。

### Task 8：爬山虎

**文件：** 新建 `src/layout/creeper.ts`、`src/world/Creeper.ts`、`blender/creeper.py`、`tests/creeper.test.ts`；改 `layout/house.json`、`scripts/export-layout.mjs`、`blender/scene.py`、`src/world/World.ts`、`src/layout/litter.ts`

- [ ] 测试（`along(leaf)`：沿墙的坐标 u）：

```ts
const { leaves, shoots } = creeper();
it('grows alike every time, within its budget', () => {
  expect(creeper()).toEqual({ leaves, shoots }); expect(leaves.length).toBeGreaterThan(9000); expect(leaves.length).toBeLessThanOrEqual(12000);
  expect(leaves.length * 6 + shoots.reduce((n, s) => n + (s.points.length - 1) * 4, 0)).toBeLessThanOrEqual(80000);
});
it('hangs before no window, door, lamp, switch or name board, and not in the glasshouse', () => {
  for (const l of leaves) {
    expect(HOLES[l.side].some(([u0, u1, y0, y1]) => along(l) > u0 && along(l) < u1 && l.at[1] > y0 && l.at[1] < y1)).toBe(false);
    expect(inGlasshouse({ x: l.at[0], y: l.at[1], z: l.at[2] }, 0.03)).toBe(false);
  }
});
it('grows thinner, not bald, when fewer leaves are drawn', () => {
  const perMetre = (some: Leaf[]): Map<string, number> => some.reduce((m, l) => { const s = `${l.side} ${Math.floor(along(l))} ${Math.floor(l.at[1])}`; return m.set(s, (m.get(s) ?? 0) + 1); }, new Map());
  const quarter = perMetre(leaves.slice(0, leaves.length / 4));
  for (const [square, n] of perMetre(leaves)) if (n >= 150) expect((quarter.get(square) ?? 0) / n).toBeGreaterThan(0.14);
});
```

  - `keeps clear of what is mounted on the walls`：`HOLES` 含门牌 (北, −1.87, 1.5)、入户门 (北, −1.1, 1.2)、平台灯和开关 (南, −5.55, 2.15 和 1.45)、大窗 (南, 0, 1.5)、卧室西窗 (西, 2.4, 4.8)。
  - `covers about two fifths of the north wall, most of it west of the door`：叶子中心 ±0.4 倍大小碰到的 10 厘米格子占北墙 13.5 × 6 米的 0.32–0.48；x < −1.6 的密度是 x > −0.6 的 1.5 倍以上。
  - `leaves the lake side open`：南墙 x −1.2..4.3 没有叶子，x > −5.28 的都在 y 5.8 以上。
  - `leafShare`：高画质 5、28、60 米是 1、0.5、0.25；“中”5 米是 0.6。
- [ ] 数据（根是 [u, 长几米, 往一边歪几度]，垂藤是 [从, 到, 每米几缕]）：

```json
"creeper": { "seed": 4, "top": 6.45,
  "roots": { "west": [[-4.7, 9, 4], [-3.9, 8.5, -6], [-2.7, 8, -14], [-1.4, 8, -18]], "south": [[-5.9, 7, 3], [-5.8, 7, -12]], "north": [[-5.6, 8, -8], [-4.4, 8, 5], [-2.6, 7.5, -6], [0.5, 6.5, 9]] },
  "hang": { "south": [[-5.9, -1.2, 24], [4.3, 7.3, 15]], "west": [[-3.4, 3.9, 18]] } }
```

- [ ] `creeper.ts`：移植草图 `climber()` 和 `trailing()`，步长、分叉、绕洞的转角、叶子的散布都照抄。改的：叶子 0.09–0.18 米，每节片数是草图的 0.22 倍（零头按概率取舍）；枝每三步留一个点；垂藤最长 0.48 米，每 4.5 厘米一片 0.05–0.085 米的叶子。`HOLES` = 门窗洞外扩 0.07，加灯、开关、门牌、门廊顶，再加两块：门廊地面（北，x −2.15..−0.05，y 0.4 以下），南墙 x −5.35 以东、y 5.8 以下整片。西墙只爬到 z 0.6，花房屋面以下不长。用纯计算试过，这组数十二个种子里有四个一次满足全部检查；网页的随机数不一样，要重挑种子，或把 0.22 微调。`leafShare`：14 米内全画，22–34 米一半，46 米外四分之一，中间渐变；“中”再乘 0.6。
- [ ] `Creeper.ts`：叶子三个尖、往下垂，每片 6 个三角形，`InstancedMesh`，只改 `count`；藤贴着墙，做成半圆的条，每段 4 个三角形；画得少时放大 `share^-0.5`，不超过 1.5 倍；受光、淋湿、夜里的灯和露台植物同一套。颜色随 `SEASON`：夏秋照设计，秋天五色按 6 : 5 : 4 : 2 : 1.2；春天 (.13, .20, .04)、(.10, .17, .035)，大小六成，枝尖的不画；冬天只剩藤。叶子不动。进湖面倒影和影子图，疏密变了不重画影子。
- [ ] `export-layout.mjs` 写出 `creeper`；`blender/creeper.py` 按季节搭出藤和叶，算光时在场、不导出。秋天北墙、西墙脚和门口石阶加三十来片落叶。粗算一遍，走到墙跟前、墙角、平台上看。

### Task 9：名字、门牌和门口

**文件：** 新建 `scripts/make_sign.py`、`layout/sign.json`、`tests/name.test.ts`；改 `index.html`、`src/ui/Hud.ts`、`Photo.ts`、`README.md`、`assets/CREDITS.md`、`blender/house.py`、`glasshouse.py`（`moss`）、`src/layout/undergrowth.ts`；测试 `household.test.ts`、`undergrowth.test.ts`
**接口：** `sign.json`：`{ font, unitsPerEm: 1000, glyphs: { 綠, 屋 } }`，每个字是一组轮廓，轮廓是 `[x, y, 在线上]` 的列表；`PlantSpot.byHand?: true`

- [ ] 测试：`is called 綠屋 wherever a name is shown`：`index.html`、`README.md`、`Hud.ts`、`Photo.ts` 都有“綠屋”，都没有“湖边木屋”。`still finds the settings kept under the old name`：`settings.ts` 的 `KEY` 仍是 `lvwu.settings`。`carves both characters from the credited font`：綠 7 条轮廓、屋 3 条，`CREDITS.md` 有 LXGW WenKai 和 OFL。`household.test.ts` 的照片名改 `綠屋 秋天的黄昏 2026-01-05 07.03.09.png`；`undergrowth.test.ts` 的“离房子一米以上”跳过 `byHand`，另查雪天没有蕨。
- [ ] 门牌：北墙 (−1.87, 中心 y 1.50)，0.28 × 0.68 × 0.035 胡桃木；字高 0.225，中心 y 1.65 和 1.35，刻进去 4 毫米，底和壁用 `gilt`。小图标换墨绿的屋。README 的按键“1–8”改“1–9”。
- [ ] 门口：蕨六丛，(−2.45, −5.5) (−2.60, −6.0) (−2.40, −6.5) (0.25, −5.6) (0.40, −6.1) (0.20, −6.6)；`moss` 沿门廊石阶边和北墙脚的石头，照草图 `cushion_of_moss`，≤1.5 万三角形，冬天不画。看 `?view=porch`、`north`。

### Task 10：玻璃上的雨、雪和夜里的倒影

**文件：** 新建 `src/weather/GlassRoof.ts`；改 `src/weather/Panes.ts`、`src/render/assets.ts`（`Reflections`）、`src/world/World.ts`、`blender/snow.py`、`scene.py`；测试 `glasshouse.test.ts`、`models.test.ts`
**接口：** `Panes.cover(root, isGlass, framed = 0, middle: readonly [number, number] = [0, 0])`；产出 `rainStrikes(out, at, middle: readonly [number, number]): boolean`（着色器用同一条式子）、`class GlassRoof { readonly mesh: Mesh; update(): void }`

- [ ] 测试：`gets wet on the outer face of every pane`：每块竖直玻璃的两面，朝外 0.4 米处不在花房里的那面 `rainStrikes` 为真，另一面为假。`leave the upper half of the glass roof clear of snow`：雪的模型在花房屋面 y 3.45 以上没有点。
- [ ] 雨：竖直的玻璃照现有的雨滴，按各自的 `middle` 分里外；屋面的水顺坡一道道往下淌，只在下雨时画，一条绘制命令。雪：`snow.py` 里玻璃屋面只积 y ≤3.34 的下半截，边缘参差 ±0.12 米，厚 5 厘米；石阶、踏脚石照常盖雪。霜照现有窗子，只在下沿和角上。
- [ ] 倒影：`Reflections` 加 `glasshouse`，人在花房里、夜里才用，`PANE` 取花房的盒子；开关灯后重拍一次。动手前看 `rain-panes` 分支并入没有，它也改 `Panes.ts`。

### Task 11：夏天晴天，一套完整的样子，停下给用户看

- [ ] 告诉用户要占显卡约半小时。关掉这边的网页，依次跑 `summer-clear 256`、`fire 64`、`lamps 96`、`fridge 512`、脚本 `lanterns`、`extras`。
- [ ] 逐处看：湖边、平台、客厅、扶手椅上、花房里、入户门外、西侧、卧室西窗、卫生间、书墙。对照设计“做坏了会是什么样”七条，不对就改了再算。
- [ ] 给用户六张图（和 `look.jpg` 同一角度的放在一起）和 `http://localhost:5190`，说明这时只能看夏天晴天。**等用户点头再往下。**

### Task 12：最难的五套，粗算定色

- [ ] `glow 48`；`autumn-clear`、`winter-clear-dusk`、`summer-rain`、`winter-snow-night`、`autumn-rain-night` 各跑 `32 … light`；清晨另看一套 `summer-clear-dawn`。
- [ ] 每套看六处，并量：白天和黄昏三套，湖边、入户门外两张里墙面平均的绿比红和蓝都高 10% 以上；夜里两套，门廊灯照到的墙绿高过红；从客厅看西边，亮度 ≥250 的像素少于 2%；雪夜和雨夜花房里没有雨雪；黄昏客厅地上有叶影。只改颜色、曝光、灯的强弱，不动模型。

### Task 13：合并 `main`，二十四套一起算

- [ ] `git merge main`。人物已经并入的话，按那边测试的写法各补一条：坐扶手椅脚着地；手碰得到两扇门的把手；V 退到身后时镜头不穿玻璃。花房里凡是问“人在哪”的地方都用脚下的位置，不用镜头。
- [ ] 模型从此冻结：`npm run assets layout`，`summer-clear` 重出一次模型。
- [ ] 和用户定一个晚上。脚本仿照 `/d/vibe/lvwu-kitchen/build/rebake/run.sh`：做完的记下来，断了能接着跑，出错就停；`fire 256`、`lamps 384`、`fridge 2048`、`glow 192`、`glow-snow 192`、`lanterns`、`extras` 也在里面。跑完 `tests/light.test.ts` 要绿。提交（光照走 Git LFS，约 0.4 GB）。

### Task 14：收尾、并入、推送

- [ ] 二十四套 × 六处（湖边、平台、客厅、花房、入户门外、卧室西窗）拼成对照图逐张看；湖面倒影里有花房和藤。
- [ ] 显卡空着时测流畅度：`?debug=1`，`__lvwu.bench()` 和 `__lvwu.walk()` 走原来三条路加新的一圈，夏天、雨天、雪夜各一遍，再用 `__lvwu.info()` 数湖边和平台的绘制命令。量首次下载：最重的一套、和 `main` 相比多出多少。流畅度超了就依次减：远处叶子再减半；花房小东西不进倒影；花台上的小盆。墙色、木框、花房本身不减。
- [ ] 底片：`STILLS` 加 `west`（[−15, 0, 6.5]，yaw 302）和 `bed-west`（[−4.6, 3.3, 2.4]，yaw 90，pitch −12），`compare.mjs` 的 `ALL` 加 `glasshouse`、`porch`、`west`、`bed-west`，108 张变 116 张，`npm run pictures -- --keep`。
- [ ] 换开始页的图 `title.webp`；README 写花房、藤、门牌、“四到五个小时”；全部测试和 `npm run build`。
- [ ] 主目录里没入库的文档和图，先确认和分支里的一样，再挪开。并入 `main`，推送，更新记忆。

## 容易出错的地方

- `loadScene` 见到哪一组光和模型不是同一次算的就拒绝加载：从任务 6 起，这边的网页只能看重新算过的那几套。
- 只算了场景、没重算 `lamps` 时，卫生间和水槽会发黑，不是模型的错。
- 双开门在 `walls` 里仍是一个洞，所以 `GAPS` 照样有它，客厅还是八处。
- 小零件多了会挤掉整张光照图的精度：花房单独一张，`unwrap` 的间距保持 2.5。
- 花盆、家具挪动以后重跑 `cat.test.ts`：猫的路按 10 厘米的格子算。
