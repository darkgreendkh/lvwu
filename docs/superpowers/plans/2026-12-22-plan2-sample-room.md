# 样板间 实施计划

> **For agentic workers:** 用 superpowers:executing-plans 在当前会话逐项执行。步骤用 `- [ ]` 跟踪。

**Goal:** 一楼客厅和窗外一片湖景达到最终画质，验证"Blender 建模 + 实拍纹理 + 预先算光 → 网页"整条流程。

**Architecture:** `scripts/export-layout.mjs` 把 `src/layout` 展开的结果写到 `build/layout.json`；`blender/*.py` 读它来建模、展 UV、算光、导出 `public/assets/`；网页按材质名绑定纹理和光照贴图。Blender 与网页共用 `layout/materials.json`，保证参考图和网页用的是同一套材质。

**Tech Stack:** Blender 5.2.6（后台运行）、Python、three 0.187

**Spec:** `docs/superpowers/specs/2026-12-22-lakeside-house-design.md` 第 7 节、第 9 节第 2 步

## Global Constraints

- 模型全部由脚本生成，不提交 `.blend`；只借用照片，不用素材库的模型。
- 只用 `assets/sources.json` 里用户已同意的文件；不再下载其他素材。
- 硬边倒角 2–5 毫米；布料用布料模拟；客厅至少 5 件生活痕迹的小物。
- 阳光实时算；天光和反弹光预先算，阳光只算反弹部分。
- 1080p、RTX 4060：每帧不超过 16.6 毫秒，三角形不超过 350 万，绘制调用不超过 500。

## 光照单位（两边必须一致）

- 阳光：Blender 太阳灯强度 = three `DirectionalLight.intensity`。
- 天空：同一张去掉太阳圆盘的全景图，同一个强度。
- 光照贴图：Blender 漫反射光照（不含颜色）= 辐照度 / π，所以 three 的 `lightMapIntensity` = π。

## Review Focus

1. 素材缺失或加载失败：显示能看懂的提示，不是黑屏。
2. 从暗处走到户外：亮度平滑过渡，不闪、不过曝到看不清。
3. 门打开、坐下、开灯：换成新模型后仍然全部可用（现有互动测试覆盖）。
4. 新模型的外形超出碰撞盒：人会穿进沙发（用测试核对模型范围和布局尺寸）。
5. 光照贴图和模型对不上（只重做了一半）：导出时写同一个版本号，加载时核对。

## Tasks

- [x] **1 流程打通**：布局导出、材质表、后台运行 Blender、导出一个带光照贴图的房间壳并在网页显示
- [x] **2 客厅模型**：地板、墙、天花板、窗框、壁炉、沙发、单人椅、茶几、地毯、落地灯、矮书架和书、小物；餐厨家具做到初版
- [x] **3 窗外**：天空、湖面、草地、碎石路、阔叶树、远山
- [x] **4 光照**：天光与反弹光贴图、房间反射、室内外亮度适应
- [x] **5 对比**：同机位 Blender 参考图与网页并排，调到接近
- [x] **6 收尾**：测试、帧时间、提交推送
