# 白模 实施计划

> **For agentic workers:** 用 superpowers:executing-plans 在当前会话逐项执行。步骤用 `- [ ]` 跟踪。

**Goal:** 不带材质的三层木屋、小湖和周围地形，能用键鼠从湖边一路走到三楼露台，让用户确认大小和布局。

**Architecture:** `layout/*.json` 是尺寸的唯一来源（以后 Blender 脚本也读它）。`src/layout/` 把它展开成实心盒子、斜坡和洞口；碰撞（`src/world/colliders.ts`）和白模网格都由同一份展开结果生成。行走、互动代码从 haer 搬来改。

**Tech Stack:** TypeScript 7、three 0.187、@dimforge/rapier3d-compat 0.21、Vite 8、Vitest 5（与 haer 同版本）

**Spec:** `docs/superpowers/specs/2026-12-22-lakeside-house-design.md`（本计划只覆盖第 9 节第 1 步）

## Global Constraints

- 单位米；X 向东，Y 向上，Z 向南（朝湖）；朝向 0 度面向 -Z，角度增大向左转。
- 外轮廓 12 × 8，外墙 0.25；楼面 0.30 / 3.30 / 6.30；楼梯每层 17 级，踏步深 0.28。
- 湖心 (0, 34)，半径 18 ± 1.5，水面 -1.0；可走范围圆心 (0, 25) 半径 42。
- 步行 1.5、小跑 3.5 米/秒；胶囊半径 0.25；没有跳跃。
- 不装 Blender，不下载素材，不改动 haer。

## Review Focus

1. 从露台、栈桥或岸边直直往外走：应被挡住，不掉下去也不进水（行走测试）。
2. 站在门洞里关门：门应弹回，不把人夹住（门测试）。
3. 从每个座位起身：落脚点必须是空地，不卡在桌子里（布局测试）。
4. 切走标签页再回来、单帧时间很长：人不能穿墙（行走测试，dt 取上限 0.1）。
5. 楼梯上反复上下、贴着边走：不卡住、不穿楼板（行走测试）。

## Tasks

### Task 1: 工程和布局数据
**Files:** `package.json` `tsconfig.json` `vite.config.ts` `index.html` `.gitignore`；`layout/house.json` `layout/grounds.json`；`src/layout/{types,house,grounds}.ts`；`tests/layout.test.ts`
**Produces:** `expandHouse(data): { solids: Solid[]; ramps: Ramp[]; glass: Solid[]; doors: DoorSpec[]; furniture: PlacedItem[]; seats: SeatSpec[]; lamps: LampSpec[] }`；`Solid = { id; kind; min: Vec3; max: Vec3; rotY? }`；`shoreRadius(angle)`、`shoreDistance(x, z)`、`groundHeight(x, z)`
- [x] 测试：17 级正好升 3.0；门净宽 ≥ 0.8；洞口不超出墙；家具互不重叠、不穿墙、不挡门；每个座位的起身点是空地；房子周围地面平整；栈桥起点能一步踏上
- [x] 实现到测试通过，提交

### Task 2: 行走与碰撞
**Files:** `src/config.ts` `src/core/Input.ts` `src/player/*` `src/physics/PhysicsWorld.ts` `src/interact/*` `src/world/colliders.ts`；`tests/walk.test.ts` `tests/door.test.ts`
**Consumes:** Task 1 的 `expandHouse`、`groundHeight`　**Produces:** `buildColliders(physics, house)`、`PlayerController`（去掉跳跃）、`Door`
- [x] 测试：沿路线走完 湖边→平台→客厅→厨房→楼梯→二楼三个房间→露台→下楼→入户门→环湖一圈→栈桥；Review Focus 1、2、4、5
- [x] 实现到测试通过，提交

### Task 3: 白模画面和界面
**Files:** `src/world/{houseMesh,furniture,doors,lamps,groundsMesh,sky}.ts` `src/ui/Hud.ts` `src/main.ts`
- [x] 墙体、玻璃、楼梯、家具占位、湖、地形、占位树、远山；西南方 35° 太阳和软阴影
- [x] 准星提示、开始遮罩、数字键 1–8 直达各处（只用于白模检查）、`?view=` 固定机位、`plan1/2/3` 俯视剖面
- [x] 浏览器里逐个机位截图检查，量帧时间，提交并推送
