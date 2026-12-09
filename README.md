# 语法断桥 Grammar Bridge

初一英语语法单选 100 题的 3D 修桥冒险游戏 (Three.js + Vite)。句子就是桥，空格就是断口：选对木块，小狐狸才能过桥。

在线游玩：https://leverly.github.io/grammar-bridge/

- 5 个世界 × 20 题（晨曦草桥 / 晴空石桥 / 落日木桥 / 星夜晶桥 / 云巅虹桥）
- 答对即时鼓励，连击越高反馈越强；选错木块会碎裂坠河，并给出中文解析与再试鼓励
- 通关授勋：按一次修好的比例颁发铜/银/金桥勋章 + 专属称号，仪式结束后解锁下一关
- 裂纹桥错题本、进度、勋章与星星保存在 localStorage；首页可「清空重来一次」
- 模型、贴图、音效、音乐全部由代码程序化生成（Three.js + Web Audio）

操作：鼠标/触屏点选木块，或键盘 `1–4` / `A–D`；点右上角灯泡或猫头鹰、或按 `H` 看线索（只发光，不弹文字）。

## 本地开发

```bash
npm install
npm run dev        # http://localhost:4173
npm run build      # 产物输出到 dist/
```

## 部署

推送到 `main` 分支后，GitHub Actions 会自动构建并发布到 GitHub Pages
（工作流见 `.github/workflows/pages.yml`）。也可以在 Actions 页面手动触发
`Deploy to GitHub Pages`。
