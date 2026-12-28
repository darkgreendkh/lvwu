# 院门外的山：竹林、茶室、温泉和寺庙 施工计划

> 直接在本会话里逐项做（用户 2026-12-28 晚：「满意，开始做吧 / 全部所有套都做了，中间不需要再征求我的意见了，我明早来时看成果」）。

**Goal:** 院门外多出一整片能走进去的山：竹林石板路、水塘边的竹茶室、林中温泉、59 级石阶上的寺庙和一位自己走动的老僧，24 套光影都算好。

**Architecture:** 所有尺寸放在 `layout/hill.json`，`src/layout/hill.ts` 从它算出地面高度、距离、碰撞和座位，经 `build/layout.json` 交给 Blender，两边同一份。地面的烘焙光由一张方图变成上下两半的一张（下半旧地块，上半新地块），着色器只多一个取址函数。新建筑分两组模型 `hill`（茶室、温泉、石阶）和 `temple`，各一张光照图，网页开始之后才进来。雪和雨靠第二张顶盖高度图。灯光用第六张灯光图里空着的两个通道。

**Tech Stack:** three.js、TypeScript、Rapier、Blender 5.2 (Cycles)、vitest。

**Spec:** 用户认可的参考图 `D:/vibe/lvwu/build/hill/board.jpg` 和草图代码 `D:/vibe/lvwu/build/hill/*.py`。

## Global Constraints
- 1080p 下 95% 的画面不超过 15 毫秒；绘制次数是瓶颈，尽量少加。
- 不加风声、水声、持续响的声音；撞钟、倒茶这类一下一下的声音可以。
- 不下载新素材；开始页不变慢（新模型在开始之后进来）。
- 旧地块 z > -13 处地面高度一毫米不变；`treeSpots` 旧树的位置不变，只删挡路的。
- 老僧只在寺庙里走，不穿墙、不穿香炉、不穿人。

## Review Focus
- 人走到院门外圆形边界处不能被隐形墙挡住；新地块四周走不出去。
- 寺庙在 18 米高：所有按绝对高度判断楼层、室内、草的代码要当作在地面上。
- 冬天屋檐下、殿内、茶室里不积雪，下雨时不淋雨。
- 夜里灯笼照亮石阶；没灯的夜路仍看得见。
- 坐在温泉或茶室时切换季节、存档读档不会把人放错地方。

## Tasks
1. `layout/hill.json`、`src/layout/hill.ts`、`grounds.ts`、`trees.ts`、`undergrowth.ts`、`bamboo.ts`；测试 `tests/hill.test.ts`：旧地面不变、路面平顺（坡度 < 40°）、59 级、茶室/温泉/山门的路程 31/47/64 米、竹林面积、路上无树、寺庙里无树。
2. `shared.ts` 两半的地面光；`terrain.ts`、`grass.ts`、`forest.ts`、`lake.ts`、`bamboo.ts`（画竹子）；`colliders.ts` 开墙、围栏、台阶。测试：能从院门走到大殿，走不出围栏。
3. `blender/hill.py`、`blender/temple.py`：从草图移来；`scene.py`、`bake.py`、`fixtures.py`、`scripts/export-layout.mjs`。
4. `assets.ts`、`World.ts`、`glow.ts`、`Circuit.ts`、`shelter.ts`：进网页。
5. 夏天白天一套：烘焙、逐处看、测速。
6. 其余 23 套、雪、灯光（在后台排队算），同时做 7、8。
7. 老僧：`blender/monk.py` 模型和骨架，`src/world/Monk.ts`、`MonkMind.ts`。
8. 煮茶、泡温泉、撞钟、上香、坐处、脚步声。
9. 全部测试、比对底片、标题图、说明、合并、推送、记忆。
