# 门廊和院门 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 入户门外换成带顶门廊、带顶院门、石板路和一条接到环湖小路的林边小路；先算好 `summer-clear` 一套，停下来给用户看。

**Architecture:** 尺寸只写一份：`layout/house.json` 的新段 `porch`，页面由 `src/layout/porch.ts` 读，Blender 由 `blender/porch.py` 读。木石部分并进 `outside` 组，和外墙一起算光影；秋千椅和院门的两扇门也在这一组里，但各是一个原点在转轴上的单独物件，带着算好的光影动，所以不进 `extras.glb` / `doors.glb`。绣球和玉簪由页面代码长出来（四季要变样），Blender 从 `build/layout.json` 读同一份位置来投影子。

**Tech Stack:** three.js + TypeScript、vitest、Rapier、Blender 5 (Cycles)。

**Spec:** `docs/superpowers/specs/2026-12-28-front-door-design.md`（已批准）

执行：用户说“先排施工步骤，再做”，由本会话自己依次做，不等计划再审。工作目录 `D:/vibe/lvwu-porch`，分支 `porch`。

## Global Constraints

- 没有风声、湖水声，不加一直响的声音；屋里往外看不过曝。
- 湖、树、远山、现有的路、屋内布局不动；树的位置一棵不差：小路**只进 `pathMask`，不进 `pathDistance`**，`clearing`、`housePad` 不动。
- 1080p 下 95 % 的帧 ≤ 15 ms；从院门看家多出的绘制命令 ≤ 10，湖边 ≤ 4；最重一套下载多出 ≤ 3 MB；不下载新素材。
- 尺寸照设计文档末尾的表，一个字不改；要改先说。
- 用户的 5173 端口、Chrome 和主目录不碰；这里用 5191 端口。算光影时不开测试用的 Chrome，不改 `blender/*.py`。
- 只算 `summer-clear`；用户点头前不并入 `main`、不推送。
- 提交信息用中文，结尾 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`。

## Review Focus

1. 站在门扇会扫过的地方按 E 关院门：人不被夹住、不被弹飞，门等人让开（和屋里的门一样）。→ 任务 3
2. 秋千椅还在荡时站起来、或一坐下就按走路键：脚落在地板上，不落到半空，也不卡在椅子里。→ 任务 3
3. 从门廊没有台阶的一侧走下去，或挤进柴火、绣球、墙、石墙之间的缝：都走得出来，不困住。→ 任务 2
4. 手机/十帧时跑着冲上石阶、穿过院门：不卡在门槛或柱子上。→ 任务 2
5. 按 V 从身后看、站在门廊玻璃顶或院门小顶下：镜头不跑到屋顶上面。→ 任务 4

---

### Task 1: 尺寸和碰撞

**Files:** Create `src/layout/porch.ts`、`tests/porch.test.ts`；Modify `layout/house.json`（新段 `porch`；`glasshouse.steps` 加 `glasshouse-step-north`；`glasshouse-leaf-ne` 搬到门廊 (−5.55, −5.42)）、`layout/grounds.json`（`porch`、`porch-step` 换成新平台，加 `footpath`）、`src/layout/house.ts`、`src/layout/grounds.ts`、`src/layout/types.ts`

**Interfaces — Produces:**
```ts
export const PORCH: { x0; x1; z0; z1; floor; roof: { x0; x1; z0; z1; split; atWall; atEave } };
export const porchRoofAt = (z: number): number;             // 3.12 靠墙 … 2.66 檐口
export const underPorch = (p: Vector3Like): boolean;        // 屋顶投影之内，且在屋顶之下
export const porchDistance = (x: number, z: number): number;// 到地板和石阶的距离，0 = 在上面
export const GATE: { x; z; turn; half; y; roof: { long; wide; eave; ridge }; leaves: [number, number] };
export const gatePoint = (x: number, z: number): [number, number];   // 院门自己的坐标 → 世界
export const underGate = (p: Vector3Like): boolean;
export const WAY: readonly [number, number][];              // 石板路中线，已磨圆
export const wayDistance = (x: number, z: number): number;  // 到石板边，负数 = 在石板上
export const wallDistance = (x: number, z: number): number; // 到石墙表面
export const NORTH_STONES: readonly [x, z, r][];            // 踏石，碰撞体 id 'stone-north-<i>'
export const PATH_LIGHTS: readonly [x, z][];                // 三盏路灯
export function porchSolids(): Solid[];                     // 柱、柴火、院门柱、石墙（kind 'glasshouse' 的盒子，可带 rotY）
```
`grounds.ts`：`footpath` 折线进 `pathMask`。门廊地板和两级石阶仍是 `platforms`，id 以 `porch` 开头。

- [ ] 写 `tests/porch.test.ts`：地板四边、屋顶高、`porchRoofAt(-5)=3.12`、`porchRoofAt(-8.15)≈2.66`；门前 x −2.6..0.6、z −7.4..−5.1 齐胸高没有任何碰撞；从院门中线到门口的视线（眼高 1.5，沿 `WAY` 每 0.2 m 一点到门的左、中、右三点）不碰柱子；小路每点 `pathMask ≈ 1`、离树干中心 ≥ 1.2、离 (0,25) < 42、坡度 < 0.4；`treeSpots()` 的摘要等于改动前记下的值；踏石两两相距 0.65–0.95。先跑，看它因为没有 `porch.ts` 而失败。
- [ ] 改 json、写 `porch.ts`、接进 `expandHouse()` 和 `pathMask`；跑 `npx vitest run tests/porch.test.ts tests/layout.test.ts tests/glasshouse.test.ts`，通过。
- [ ] 改掉仍指着旧门廊的地方：`undergrowth.ts` 六丛手放的蕨 → 路边、院门边、墙根的蕨；`put` 避开门廊、石板路、院门、石墙；`litter.ts`、`grass.ts`、`terrain.ts snowDepth`（石板路和门廊边无雪堆，石板路上按扫过的路算）；`Outdoors.ts` 萤火虫不进门廊。对应测试照新尺寸改，全部通过，提交。

### Task 2: 走得通

**Files:** Modify `tests/walk.test.ts`、`tests/footing.test.ts`；需要时改碰撞尺寸

- [ ] 加测试：环湖小路 → 林边小路 → 院门 → 石板路 → 石阶 → 入户门 → 客厅 → 花廊 → 踏石 → 门廊西阶，来回，各跑“走 / 跑 / 十帧”三种；门廊四边走下去再回来；二十四个方向从门廊、院门、绣球后、柴火后各撞五秒后仍能走回门前。
- [ ] 跑，修到通过，提交。

### Task 3: 秋千椅和院门

**Files:** Create `src/world/Swing.ts`、`tests/swing.test.ts`；Modify `src/world/Door.ts`、`src/layout/types.ts`（`DoorSpec.open?: readonly number[]`，每扇各自的开门角，弧度）、`src/world/World.ts`、`src/world/Household.ts`、`src/world/places.ts`、`src/main.ts`、`src/audio/*`

**Interfaces — Produces:** `class Swing implements Interactable { seat: SeatSpec; attach(node: THREE.Object3D): void; update(dt: number): boolean; onSit?: (s: SeatSpec) => void; onCreak?: (gain: number) => void }`；院门的 `DoorSpec` id `'gate'`、name `院门`、type `'double'`，一开始是开着的；模型节点名 `porch-swing`、`gate-0`、`gate-1`（在 `models.outside`）。
**Consumes:** Task 1 的 `GATE`；秋千椅中心、宽、座高、吊点来自 `house.json` 的 `porch.swing`。

- [ ] 测试：坐下后 10 s 内停（角度 < 0.0005）、眼睛前后移动 ≤ 3 cm、停着时不动且 `update` 返回 false；荡的中途站起来落在 y 0.30 且离椅子不碰；绳子声 2–3 次；院门两扇开角 74°、52°，关上时挡人、开着能过，人站在扫过的地方时等。
- [ ] 实现：摆动 `a(t) = A·e^(−t/τ)·sin(2πt/T)`，T 2.8 s，A 取让座位移动 3.5 cm，τ 使 9 s 时归零；提示“坐到秋千椅上”。门声用现有木门声，音高 1.2、音量 0.7。`main.ts` 的 `outside` 不含院门。
- [ ] 通过，提交。

### Task 4: 雨、声音、镜头、灯、数字键

**Files:** Modify `src/weather/{shelter,GlassRoof,wet}.ts`、`src/audio/soundscape.ts`、`src/person/Follow.ts`、`src/render/warmth.ts`、`src/layout/house.ts`（灯）、`layout/house.json`（门廊灯）、`src/views.ts`、`src/main.ts`、`src/ui/Hud.ts`、`README.md`；Tests `porch`、`lights`、`night`、`follow`、`shaders`

**Interfaces — Produces:** `coverRoofs(heights, n)`（花廊玻璃 + 门廊整片屋顶）；`SHELTER_GLSL` 里院门小顶按尺寸算（它在 24 m 见方之外）；`isOpen` 同一套；`new GlassRoof(sheet)`，`sheet = { corners(x, z), y(x, z), 流向 }`，花廊、门廊各一片；`OutdoorFixture` 新增 `{ type: 'woven' | 'eaves', at, y, base: 'f1' | 'ground', up }`，灯都在 `porch` 组。

- [ ] 测试：门廊中间、院门正下方 `isOpen` 为假，旁边一米为真；门廊里 `levelsAt` 有屋顶雨声；`surfaceAt`：门廊 wood、石板和踏石 stone、小路 gravel；`porch` 组共 8 盏灯，位置和 Blender 的 `bulbs()` 一致；`Digit0` 去 `gate`；镜头不穿过两处屋顶。
- [ ] 实现，全部测试加 `npx tsc --noEmit` 通过，提交。

### Task 5: 模型

**Files:** Create `blender/porch.py`；Modify `blender/house.py`（拆旧雨棚、旧灯、拉杆；落水管止于 y 3.2）、`blender/things.py`（门垫、雨靴、雨伞、草帽到新位置）、`blender/lanterns.py`、`blender/glasshouse.py`（苔藓沿新边、`masonry()` 画新石阶）、`blender/scene.py`、`blender/bake.py`（石板下的地面光补亮）、`src/render/assets.ts`（`porch-swing`、`gate-0/1`、`porch-glass` 不并）、`src/render/surfaces.ts` / `blender/lib.py`（新材料 `slate`、`shingle`、`rattan`，用现有贴图）

**Interfaces — Produces:** `porch.build() -> {'outside': [...], 'glass': [...]}`；`lanterns.bulbs()` 含新灯。

- [ ] 把 `build/door-sketch/{kit,draw}.py` 里定稿用到的函数移进 `porch.py`，尺寸全从 `house.json` 读。木瓦两面共约 250 片，看不见的底面不做。
- [ ] `blender -P build/look…` 出三张快图（院门外、门廊上、门口），和 `look.jpg` 并排看；数面数：新增三角面 ≤ 60 k。
- [ ] `tests/models.test.ts` 加节点名；提交。

### Task 6: 花草和爬山虎

**Files:** Create `src/layout/border.ts`、`src/world/Border.ts`、`blender/border.py`、`tests/border.test.ts`；Modify `src/layout/creeper.ts`、`layout/house.json`（`creeper.roots.north` 加起点高度、`creeper.climb`）、`scripts/export-layout.mjs`、`tests/creeper.test.ts`

**Interfaces — Produces:** `border(): readonly { kind: 'hydrangea' | 'hosta'; x; y; z; size; turn }[]`；`class Border { group; wear(plants: SceneSpec['plants']): void }`。

- [ ] 测试：没有一株伸进石板路中线 0.45 m 之内、压在石阶上或高过厨房窗台 1.4；冬天没有玉簪、绣球只剩枯花球，春天没有花；爬山虎没有一片叶在门廊屋顶以下的墙面上，柱子上有，路上没有枝悬在 2.2 m 以下。
- [ ] 实现：叶和花球用实例化网格，远处减半；光取地面光影（同林下的蕨）。提交。

### Task 7: 夏天白天一套

- [ ] 全部测试、类型、`npm run build` 通过后，后台跑 `blender/lanterns.py`，再跑 `blender/bake.py -- summer-clear 192 outside,glasshouse,ground`（一次只跑一个 Blender）。
- [ ] 进网页看：院门外、石板路中段、门廊上、秋千椅上、门口、门廊朝院子、小路、花廊北口、客厅和厨房窗、V 身后、傍晚开灯；和 `look.jpg` 并排。量流畅度、绘制命令、下载大小。厨房窗和改动前比亮度。
- [ ] 毛病修好、测试再跑一遍，提交；出图，**停下来给用户看**。

### 用户点头以后（不在这一轮）

积雪（`blender/snow.py`）、春天 / 冬天雪天 / 夏天雨夜三套试样 → 整夜算其余 → 二十四套逐套看 → 比对底片、开始页底图、README → 并入 `main`。
