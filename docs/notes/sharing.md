# 备忘：给别人看

2026-12-23 决定：先不做，自己打磨成熟了再谈。这里记下当时查到的，到时不用重查（数字可能已变，动手前核对一次）。

## 两条路

- **网页链接**：对方点开就能走。放在 GitHub Pages 或 Cloudflare Pages，都有免费额度。
- **桌面程序**：打包成一个安装包，离线能用，不怕网速；对方要下载安装。

倾向网页链接：最省事，也最像“发给朋友看看”。

## 限制（2026-12 查）

| | GitHub Pages | Cloudflare Pages |
|---|---|---|
| 整站 | 不超过 1 GB | 免费 20,000 个文件 |
| 单个文件 | 仓库限制 100 MB | 不超过 25 MiB |
| 流量 | 每月约 100 GB（软限制） | 静态文件不限 |

- 来源：[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)、[Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)。
- 第一次打开若按 142 MB 算，GitHub Pages 一个月约够 700 次。

## 动手前要先有

1. 第一次打开够快：模型压缩、先进门再补远处（这一轮在做）。
2. 素材地址改成相对路径：现在有些写死成 `/assets/...`，放在子目录下会找不到。
3. 加一页说明：建议的电脑配置，浏览器要开硬件加速。
4. 确认公开的内容：仓库里的素材都是 CC0 或自制，见 `public/audio/CREDITS.md` 和 README。

## 到时要问用户的

- 公开给所有人，还是只给拿到链接的人？
- 用自己的域名吗？
