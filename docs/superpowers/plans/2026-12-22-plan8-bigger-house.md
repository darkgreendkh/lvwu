# 房子扩大、灯、遮阳布 实施计划

**目标：** 按 `docs/superpowers/specs/2026-12-22-bigger-house-design.md` 扩大房子，加九组可开关的灯和一块伸缩遮阳布。

**做法：** 尺寸只改 `layout/house.json`、`layout/grounds.json`；代码里写死的旧尺寸全部改成从布局读出。灯光按“一个通道一组灯”烘焙到现有的光照贴图坐标上，所有场景共用。遮阳布由网页生成并变形，雨、雪、湿、天光各处都读同一组遮挡参数。

**全局约束：** 每帧 ≤16.6 ms；下载 ≤150 MB；不下载新素材；haer 只读；先改测试再改代码；GPU 上同一时间只有一个 Blender 烘焙。

## 文件

| 文件 | 职责 |
| --- | --- |
| `layout/house.json` | 新尺寸；`hut`（顶层小屋外框）；`lights`（灯组：名字、房间、通道、灯具、开关、默认） |
| `src/layout/house.ts` | 导出 `OUTER`、`INNER`、`HUT`、`LIGHTS`；`handrail` 代替 `slats`；梯下封板 |
| `src/world/rooms.ts`、`render/tone.ts`、`render/shadows.ts`、`outdoors/grass.ts`、`audio/soundscape.ts` | 从上面的常量取范围 |
| `src/world/Circuit.ts` | 一组灯：开关状态、渐亮，给着色器的 `LAMPS`（每个房间一个 vec4） |
| `src/render/surfaces.ts` | `lamp@组名` 材质；灯光贴图相加 |
| `src/render/assets.ts` | 载入 `lamps-<组>.exr`（RGB）和 `lamps-<组>-a.exr`（第四通道），合成一张 |
| `src/world/Awning.ts` | 遮阳布的形状 `clothRow()`、伸缩、变干和退雪的快慢 |
| `src/weather/shelter.ts` | `AWNING` 参数；`roofAt`、`openSky`、`isOpen` 都认得遮阳布 |
| `blender/fixtures.py` | 灯具、开关、烘焙用的光源 |
| `blender/house.py`、`things.py`、`upstairs.py`、`furniture.py`、`terrace.py` | 新尺寸；扶手；遮阳架 |
| `blender/bake.py`、`scene.py` | `lamps` 模式；天光里不再算灯 |

## 任务

- [x] **1 布局和行走**：先改 `layout.test.ts`、`walk.test.ts`、`rooms.test.ts` 的尺寸，再改数据和代码
  - 检查：每跑净宽 1.4；走廊两侧门口都站得下人；从湖边走到露台再回来；贴着扶手上下、跑步、慢帧都不掉下去；梯下小角落走得进、出得来
- [x] **2 灯的数据和开关**：`tests/lights.test.ts`
  - 检查：每组至少一个灯具和一个开关；开关贴在墙上且人够得着、不在门后；同一房间的通道不重复；默认只开楼梯、走廊、浴室、镜前；渐亮中途可反向
- [x] **3 遮阳布**：`tests/awning.test.ts`
  - 检查：任何伸出程度布的长度不变（误差 5% 内）；只有伸出的部分挡雨；中途可反向；冬天晴天收回后不长雪
- [x] **4 Blender 模型**：新尺寸、扶手、灯具、开关、遮阳架；低采样渲染逐个机位看
- [x] **5 灯光烘焙**：`bake.py -- lamps`；关门烘焙，不穿墙
- [x] **6 网页里试看**：低采样光照，调每组灯的强度和曝光
- [x] **7 合并季节那边的提交**
- [x] **8 八套光照、炉火、灯光全部重算**
- [x] **9 收尾**：测试、类型检查、全部机位、帧时间、下载量、README、推送

## 容易出错的地方

- 门开着时，隔壁房间的灯在门洞地上留下光斑 → 烘焙时所有门都关上
- 细小的面会借用旁边格子的光；布局要在挪动之前保存，否则后面几套算不到那些格子，会变黑
- 冬天布下的雪会退掉 → 算露台和木板的光时先去掉那片雪，否则露出来是黑的
- 从二楼看得见楼梯井下面那段 → 一楼的模型不能藏，走廊灯的光也要算到那里
- 全黑的贴图格子被当成空白，填进邻居的光 → 用法线判断哪里有面
- 遮阳布伸出时换季节 → 状态保留，雪和湿立刻按遮住的样子出现
- 坐在躺椅上时布在动 → 视线不受影响，影子照常更新
- 开着灯看向窗外 → 窗外不能变黑，曝光只降一部分
