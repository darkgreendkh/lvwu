# 有身体的人 实施计划

> **动手的人：** 用 superpowers:executing-plans 逐项做，做完一项勾一项。用户说了四段依次做完、中途不问，所以不停下来请他审。

**目标：** 按 [设计](../specs/2026-12-25-lvwu-person-design.md) 给走动的人一个看得见的身体和一整套动作。

**做法：** 人体、衣服、头发在 Blender 里用脚本做成静止姿势的网格，骨架的关节位置写进 `layout/person.json`，模型和网页共用（和猫一样）。真人动作离线转成“相对静止姿势的转动”，网页里混合、再用反向推算把手脚放准，算出每根骨头的矩阵。眼睛和镜头分开：`PlayerController` 只管眼睛，镜头平时照抄眼睛，按 V 时绕着人转。

**用到的：** Blender 5.2.6、Python 3 + numpy、three r187、Rapier、vitest。

## 全局约束

- 没有风声湖水声；窗外不过曝；每帧 ≤16.6 ms（1080p）；每套场景 ≤150 MB；人和当季衣服 ≤8 MB；动作 ≤0.6 MB。
- 不动屋子模型和烘焙光。只用已下好的三处素材；MPFB2 的程序不抄。
- 人始终穿衣服：衣服盖住的皮肤不导出，贴图上也抹平；检查图只看穿好的样子或头和手。
- `?view=` 和 `npm run pictures` 里没有人，旧底片不变。
- 走 2.1、跑 4.6、蹲 0.9、楼梯 1.5 米/秒；眼高 1.5，蹲 0.95；跳 0.35 米。
- 步频：蹲 1.6、楼梯 2.5、走 2.5、跑 3.0 步/秒。坐下起身 1.3 秒。
- 按键：C 蹲、空格 跳、Z 坐地、V 身后、H 挥手；其余用 E，左键扔石子和喝茶。
- 材质编译后不再改；所有新着色器在加载页后面编译。
- 提交信息用中文，结尾带 Co-Authored-By。Blender 和测速的 Chrome 不同时跑。

## 最容易出错、又没写进设计的

- 在很窄的地方按 V（卫生间、楼梯间）：镜头不能穿到墙外看见空屋 → `Follow` 的测试沿楼梯和卫生间走一圈。
- 坐着、端着茶、船上时换季节：手里的东西和姿势不能卡住 → `Acts` 的测试对每个状态调一次 `reset()`。
- 帧率掉到 10 帧：脚步锁定、跳跃、石子不能炸开 → 纯计算的模块都用 dt = 0.1 再测一遍。
- 人物没下载完就按 C、Z、V：没有身体也不能报错 → `Person` 缺席时的测试。
- 猫、门、湖面倒影仍然跟着人而不是跟着退到身后的镜头 → `world.update` 的两个位置各有测试。

## 文件

| 文件 | 职责 |
| --- | --- |
| `blender/person.py` | 底模加体型 → 两个人的头、手脚皮肤、眼睛、眉睫、鞋；关节位置写 `layout/person.json` |
| `blender/clothes.py` | 上衣、裤子、围巾：从底模的紧身衣外撑、布料模拟、套骨架 |
| `blender/hair.py` | 发片：低马尾、短发 |
| `scripts/person_pictures.py` | 皮肤（盖住处抹平）、眉睫、发丝、针织、汗布、牛仔、帆布的贴图 |
| `scripts/motions.py` | CMU 的 BVH → `public/assets/person/motions.bin` |
| `src/person/rig.ts` | 关节表、姿势（转动和胯的位置）、混合、正向推算 |
| `src/person/ik.ts` | 两节肢体的反向推算 |
| `src/person/Clips.ts` | 读 `motions.bin`，取样 |
| `src/person/Gait.ts` | 唯一的走路钟：速度 → 步频、相位、落脚 |
| `src/person/stances.ts` | 摆出来的姿势：坐、抱膝、垂腿、躺、半躺、靠栏杆、蹲、划船 |
| `src/person/Body.ts` | 状态 → 每根骨头的矩阵；脚锁在地上，手伸向目标 |
| `src/person/Person.ts` | 网格、材质、受光、谁看得见头 |
| `src/person/Follow.ts` | 退到身后的镜头 |
| `src/person/Hands.ts` | 伸手、拿着的东西、摸猫 |
| `src/person/Acts.ts` | 按键和 E 引出的动作：坐地、躺、靠、挥手、伸懒腰、喝茶、扔 |
| `src/render/bodyShadow.ts` | 影子图里人附近的一小块 |
| `src/world/footing.ts` | 某处脚下多高，楼梯按台阶 |
| `src/outdoors/Stones.ts` | 石子怎么飞、怎么跳 |
| 改 | `main.ts`、`PlayerController.ts`、`movement.ts`、`World.ts`、`Household.ts`、`Kettle.ts`、`Boat.ts`、`Book.ts`、`InteractionSystem.ts`、`lake.ts`、`Hud.ts`、`settings.ts`、`config.ts`、`assets.ts`、`tools.ts` |

## 共用的接口

```ts
// rig.ts —— 静止姿势面朝 -Z，左手在 -X，脚底 y = 0
export type Who = 'woman' | 'man';
export const JOINTS: readonly string[];            // hips belly waist chest neck neck2 head eyeL.. clavL armL arm2L foreL fore2L handL thumb1L..little3L thighL thigh2L shinL shin2L footL toesL（R 同）tail1..4
export const PARENT: readonly number[];
export interface Build { rest: THREE.Vector3[]; eyes: THREE.Vector3 }    // 每个人一份，来自 layout/person.json
export class Pose { hips: THREE.Vector3; turn: THREE.Quaternion[]; copy(p: Pose): this; mix(p: Pose, share: number): this }  // turn：相对父关节的转动，静止时全为单位
export function spread(build: Build, pose: Pose, at: THREE.Vector3[], turned: THREE.Quaternion[]): void;     // 正向推算
// ik.ts
export function reach(from: V3, long: number, short: number, to: V3, toward: V3): { mid: V3; end: V3 };      // toward：膝或肘朝哪边
// Clips.ts
export class Clips { static load(url): Promise<Clips>; sample(name: string, t: number, out: Pose): Pose; info(name): { seconds: number; loop: boolean; speed: number } }
// Gait.ts
export type Pace = 'walk' | 'crouch' | 'stairs';
export class Gait { phase: number; update(dt: number, speed: number, pace: Pace): void; onStep?: (foot: 0 | 1, weight: number) => void }  // 相位 0 左脚着地，0.5 右脚着地
// Body.ts
export interface Doing { feet: V3; facing: number; gaze: { yaw: number; pitch: number }; velocity: V3; grounded: boolean; rise: number; crouch: number; seat: SeatSpec | null; settle: number; ... }
export class Body { constructor(build: Build, clips: Clips, floor: (x: number, z: number, near: number) => number); update(dt: number, d: Doing): void; readonly matrices: THREE.Matrix4[]; readonly eye: THREE.Vector3 }
```

## 任务

### 第一段：有身体

- [ ] **1 素材入库**：`assets/sources.json`（压缩包可列要取出的文件）、`CREDITS.md`、`fetch-assets.mjs`、构建步骤 `person`
  - 检查：删掉一个原件后重跑 `fetch` 能补回，校验值一致
- [ ] **2 人体**：`person.py`；测试 `tests/person-model.test.ts`
  - `eyes at 1.5 m, soles on the floor`：两人眼睛 y = 1.50±0.005，最低点 0±0.003，头顶 1.60–1.66
  - `no skin under clothes`：皮肤网格在 0.2 < y < 1.25 且 |x| < 0.2 处没有顶点
  - `weights add up`：每个顶点权重和 1±0.01；关节编号都在表内；左右关节对称到 2 mm
- [ ] **3 衣服、鞋**：三套 × 两人；渲染图逐套看，关节弯到坐姿再看一遍
  - 测试：每人每季合计 ≤8 MB、≤60k 三角形；上衣最低点低于裤腰最高点至少 6 cm（弯腰不露）
- [ ] **4 头发、眉睫、眼睛**：渲染图看正面、侧面、背面
- [ ] **5 动作文件**：`motions.py`；测试 `tests/motions.test.ts`
  - `loops close`：循环的首尾每个关节差 <2°；`says how fast it goes`：着地那只脚相对胯的速度与标明的速度差 <10%；`small`：≤0.6 MB；`at their true rate`：143、141 号按 60 帧
- [ ] **6 骨架和步子**：`rig.ts`、`ik.ts`、`Clips.ts`、`Gait.ts`、`Body.ts`；测试 `tests/person-body.test.ts`
  - `reach` 够得着时误差 <1 mm，够不着时伸直不出 NaN；步频在 2.1、4.6、0.9、1.5 米/秒时为 2.5、3.0、1.6、2.5
  - 直走 5 秒（dt 1/60 和 0.1），着地的脚滑动 <1 cm；膝盖只向前弯；脚底不低于地面 5 mm
- [ ] **7 人进网页**：`Person.ts`、`Follow.ts`、`footing.ts`；`main.ts` 眼睛和镜头分开；`world.update(dt, feet, camera, from)`，`from` 是镜头脚下；暂停页“人物”；镜子、湖面看得见头
  - 测试：V 的镜头在卫生间、楼梯、客厅里转一圈不穿墙；没有人物时一切照旧；`settings.person` 记得住，坏值回到 `woman`
- [ ] **8 影子**：`bodyShadow.ts`；拖慢不超过 0.3 ms；人离开后影子不留痕
- [ ] **9 蹲、跳、楼梯、原有座位和船**：`PlayerController`；测试加进 `tests/walk.test.ts`
  - 蹲下过得去 1.2 米高的洞、洞里站不起来；跳起 0.35±0.02 米；从地板跳不上 0.43 米的沙发；露台任何站得到的地方跳起后脚底都低于栏杆；上楼 1.5 米/秒
- [ ] **10 第一段检查、合并、推送**

### 第二段：能歇着

- [ ] **11 躺、坐地、靠栏杆**：`stances.ts`、`Acts.ts`；`SeatSpec` 加 `posture: 'chair' | 'boat' | 'ground' | 'edge' | 'bed' | 'lounger' | 'rail'`
  - 测试：栈桥边、平台边选 `edge`，草地选 `ground`，陡坡和贴墙处坐不下；猫在床上时没有“躺下”；花箱前没有“靠着”
- [ ] **12 挥手、换重心、伸懒腰**：站 60±10 秒后伸一次，动一下就重新计时
- [ ] **13 第二段检查、合并、推送**

### 第三段：手会动

- [ ] **14 伸手**：`Hands.ts`；`InteractionSystem.update` 返回命中点；碰到（0.25 秒）才 `interact()`
  - 测试：够不着时也在 0.25 秒后生效；0.25 秒内走开仍生效一次、不重复
- [ ] **15 摸猫、捧书、划桨、喝茶**：`Kettle` 的杯子能拿走、放下；`Book.update` 收眼睛，不收镜头
  - 测试：六口喝完；端着茶不能看书划船；换场景时杯子回到台面
- [ ] **16 第三段检查、合并、推送**

### 第四段：湖边玩

- [ ] **17 打水漂**：`Stones.ts`；`lake.ts` 加八处涟漪
  - 测试：平扔跳 3–9 下，朝下 40° 扔不跳；每次弹起都比上次低；冬天在冰上滑停；dt 0.1 也不穿湖底
- [ ] **18 脚放进水里、鞋脱在旁边、淋湿和落雪**
- [ ] **19 全部场景看一遍、测速、README、按键说明、记忆、合并、推送**
