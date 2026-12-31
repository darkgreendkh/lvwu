# 大树石院 施工计划

**Spec:** `docs/superpowers/specs/2026-12-31-front-court-design.md`；草图在 `D:/vibe/lvwu/build/yard-sketch/ring/`。

1. 尺寸和地面：`layout/court.json`、`court-ground.json`、`src/layout/court.ts`、`scripts/shape_court.py`；院门、灯、花、石头、小径跟着搬。
2. 模型：`blender/pile.py`、`blender/court.py`、`blender/maples.py`；`scripts/grow_maples.py` 长树；`scripts/make_tiles.py` 画花岗石和苔藓。
3. 网页：`src/world/Maples.ts`、新的光照组 `court`、座位、碰撞、脚步声、雪。
4. 测试：路能走、院子平、树不挡、坐得下、走不出去；旧测试里写死的门的位置跟着改。
5. 第一景试算，网页里走一遍，改到好。
6. 24 景重算 `outside,court,ground` 和 `tea,hill`，再算 `glow`、`glow-snow`、冬天的雪。不动 `temple`、`glasshouse`、`upper`、`terrace`。
7. 逐景看图，合进 main 并推送。
8. 全项目性能：先量后改，前后各一份数字。
