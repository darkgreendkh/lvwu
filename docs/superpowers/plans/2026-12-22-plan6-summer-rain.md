# 场景切换框架与夏天的雨 实施计划

**目标：** 暂停页可选季节和天气；做好 `summer-rain` 整套；壁炉能点燃。设计稿：`docs/superpowers/specs/2026-12-22-seasons-weather-design.md`，第 8 节第 1 步。

**做法：** 房屋模型、家具和照片纹理只加载一次；天空、光照贴图、雾、曝光、天气效果属于“场景”，由 `World.enter()` 整套换上。雨的一切遮挡都查同一张俯视高度图。

**全局约束：** 默认 `summer-clear`，画面与改动前一致；1080p 每帧 ≤16.6 ms；一套场景下载 ≤150 MB；显存 ≤2.5 GB；只下载设计稿第 9 节列出的素材；haer 不改动。

## 文件

| 文件 | 职责 |
| --- | --- |
| `layout/scenes.json` | 八套场景的数据，Blender 和网页共用 |
| `src/scenes.ts` | `Season`、`Weather`、`SceneId`、`sceneId(season, weather)`、`sceneName(id)`、`SCENES` |
| `src/render/assets.ts` | `loadAssets()` 加载共用部分；`loadScene(id)` 加载一套场景 |
| `src/weather/shelter.ts` | 俯视高度图，`SHELTER_GLSL` 提供 `openSky(p)` |
| `src/weather/wet.ts` | 湿润、水洼、涟漪的着色器片段 |
| `src/weather/Rain.ts` | 雨丝和水花 |
| `src/weather/Panes.ts` | 玻璃上的水珠和水痕 |
| `src/world/Fire.ts` | 火苗、余烬、闪动、点燃和熄灭 |
| `blender/bake.py` | 按场景算光；沿用同一份光照坐标；炉火层 |

## 任务

- [x] **1 场景数据与选项**
  - `tests/scenes.test.ts`：八套齐全；`sceneId('winter','wet') === 'winter-snow'`，其余季节的 `wet` 是 `-rain`；默认夏、晴；保存的无效季节或天气回到默认；`ready` 为真的场景文件齐全
  - `Settings` 增加 `season`、`weather`；暂停页两行按钮，未做好的置灰；冬天的第二个天气按钮显示“雪”
- [x] **2 加载拆分**
  - `loadScene(id): Promise<SceneAssets>`；`World.enter(scene, renderer)` 换天空、六张光照、地面光、雾、太阳、曝光，重拍房间反射，再释放旧贴图
  - 连点以最后一次为准；失败留在原场景并提示
  - 夏晴文件移到 `public/assets/scenes/summer-clear/`，五个固定机位与改动前逐像素对比
- [x] **3 算光按场景**
  - `bake.py` 参数改为 `<场景> <采样> [组]`；`summer-clear` 生成模型和坐标并存 `build/uv/<组>.npz`，其他场景读取它
  - `manifest.json` 记录模型版本和每套光照对应的模型版本，不一致就报错；测试同步
  - 炉火层 `bake.py fire`：`public/assets/house/fire-shell.exr`、`fire-room.exr`
- [x] **4 雨和湿润**
  - 高度图、雨丝、水花；木平台、露台、小路、石头、草、树叶的湿润；湖面涟漪；雾和远山
- [x] **5 玻璃水珠**：外侧玻璃面，折射窗外画面
- [x] **6 壁炉**：火苗、炉火层、按 E 点燃和熄灭
- [x] **7 声音**：林中雨、隔玻璃的雨、炉火；雨天没有鸟叫
- [x] **8 检查**：测试、类型检查、两套场景全部机位、四处帧时间、来回切换十次显存不涨

## 容易出错的地方

- 还没加载完又点了别的 → 旧的结果到达时丢弃，并释放它的贴图
- 保存的是还没做好的场景 → 回到默认，不报错
- 站在屋里换场景 → 曝光直接到位，不从旧亮度慢慢过渡
- 从室内拍的房间反射里混进雨丝和水珠 → 拍摄时藏起来
- 湖面倒影和卫生间镜子里重复画雨 → 画倒影时藏起来
- 推拉门打开后，门扇上的水珠要跟着门走
