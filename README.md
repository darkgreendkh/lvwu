# 湖边木屋

在浏览器里运行的第一人称 3D 漫游小品：湖边一栋温馨的三层木屋（13.5×9 米），四周绿树青山，可以随意走动。

目前**全部房间和户外都已精装**：客厅餐厨、卧室、书房、卫生间、露台，以及木屋外墙、带湖湾和岬角的湖、栈桥、草地、树林和远山。全部模型由 Blender 脚本生成，配 CC0 照片纹理、CC0 录音和预先算好的光照。

季节、天气和白天黑夜可以选，十六种组合每种单独做一整套：春、夏、秋的晴天和雨天，冬天的晴天和雪天，各有白天和夜晚。默认是**夏天晴朗的白天**。晴夜有月亮和星星，月光在地上照出树影，湖上一道月光；雨夜和雪夜漆黑，灯光从窗里铺到平台和雪地上。夏天的晴夜有萤火虫。秋天橡树橙红、山毛榉铜黄、桦树亮黄，落叶铺在林下、路边和平台上；春天是稀疏的新叶，屋旁和湖边有几棵开白花的野樱。

## 运行

需要 Node.js 22.12 或更高版本，用 Chrome 或 Edge 打开。

```bash
npm install
npm run dev      # 开发服务器，默认 http://localhost:5173
npm test         # 测试
npm run build    # 类型检查并打包到 dist/
```

## 操作

| 按键 | 作用 |
| --- | --- |
| WASD / 鼠标 | 走动 / 转视角（点击画面进入） |
| Shift | 小跑 |
| E 或左键 | 开关门、坐下、开关灯、点燃或熄灭壁炉、拉开或收起露台的遮阳布；走动即起身 |
| 1–8 | 直达湖边、木平台、客厅、餐厨、卧室、书房、卫生间、露台 |
| Esc | 暂停；暂停页可选季节、天气、白天或夜晚、画质（高 / 中）、调音量，会记住 |

### 灯

每个房间的主灯由墙上的开关控制，开关在门边或楼梯口；楼梯灯在三层都能开关。进来时楼梯、走廊和卫生间的灯亮着，其余关着。落地灯、餐桌吊灯、床头灯和台灯直接对着灯按。

屋外有三组灯：门廊灯（开关在大门内）、平台灯（南墙两端的壁灯、小路旁和栈桥上的矮灯，开关在推拉门旁和平台西端的墙上）、露台串灯（开关在顶层小屋门外）。白天和夜晚各记各的开关：第一次到夜晚，屋外的灯和屋里几盏主要的灯已经亮着。

### 流畅度

显卡跟不上时画面会自动降一点清晰度（最多降三成），缓过来再升回去。还是卡的话，先看暂停页底部有没有黄字提示：电脑有两块显卡时，浏览器可能用了慢的那块。再不行把画质调到“中”。

## 重新生成素材

成品素材已在 `public/assets`，只想运行不用管这一节。改了 `blender/` 或 `layout/` 之后：

```bash
npm run assets               # 全部步骤：fetch layout textures sky plants bake
npm run assets layout bake   # 只重算房屋和每套天气的光照（十六套，加上炉火和灯，约三小时）
```

只重算某一套的光照、不动模型：`tools/blender/blender.exe -b --factory-startup -P blender/bake.py -- summer-rain 256 light`。

湖岸线、环湖小路、卵石滩和岬角都在 `layout/grounds.json`。只改了湖和树、没动房子时，先 `npm run assets layout`，再给每套天气只重算地面：`… -- summer-clear 256 ground light`（一套一分多钟；夜晚共用的灯光是 `… -- glow 192 ground light`）。

需要 Python 3（numpy、opencv-python、Pillow、scipy）和 Blender 5.2（放在 `tools/blender`，或用环境变量 `BLENDER` 指定路径）。算光需要 NVIDIA 显卡。

## 地址参数

- `?view=<id>`：固定机位，适合截图。`plan1`、`plan2`、`plan3` 是三层的俯视剖面，其余机位见 `src/views.ts`
- `?white=1`：只看白模
- `?season=summer&weather=wet`：指定季节（`spring` `summer` `autumn` `winter`）和天气（`clear` `wet`），只管这一次
- `?time=night`：夜晚（`day` 或 `night`），同样只管这一次
- `?quality=medium`：指定画质（`high` 或 `medium`）
- `?debug=1`：显示帧率和坐标，控制台有 `__lvwu.bench()` 测帧时间、`__lvwu.walk(['lakeside', 'deck', 'living'])` 走一趟并列出最慢的几帧、`__lvwu.look('deck')` 换机位、`__lvwu.sheet(['stairs', 'bath'], 2)` 把几个机位拼成一张图

## 目录

```
layout/      房屋和场地的尺寸，模型与碰撞的唯一数据来源；scenes.json 是每套季节天气的参数
src/layout/  把尺寸展开成墙体、洞口、楼梯和地形
src/world/   白模网格、碰撞、门、灯和开关、壁炉、遮阳布、房间范围和曝光
src/weather/ 雨、雪花、湿润或积雪的表面、玻璃上的水珠和霜、哪里有屋顶遮着
src/scenes.ts 季节、天气与昼夜的组合
src/player/  第一人称行走与坐下
src/audio/   雨声、炉火、鸟鸣、蟋蟀和蛙鸣、脚步和门的声音
src/settings.ts 季节、天气、昼夜、画质与音量
src/render/  精装素材加载、材质、色调、夜里灯光照到屋外的混合
src/outdoors/ 地面、草地、树林、林下植物、湖水、远山、星星和月亮
blender/     生成房屋、家具、灯具、植物、积雪并计算光照的脚本
scripts/     下载和处理纹理、压小模型文件、一键生成素材
assets/      素材来源清单与致谢（原图不入库）
public/assets/ 网页直接使用的成品素材；scenes/ 里每套一个文件夹
public/audio/  录音，来源见其中的 CREDITS.md
tests/       布局、行走、门和互动测试
docs/        设计文档与实施计划
```
