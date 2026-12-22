# 1999story Wiki 项目说明

## 项目目的

《重返未来：1999》剧情 wiki，最终服务于用户写**塞梅尔维斯 × 瓦伦缇娜**的 CP 同人文（最高优先级）。

## 目录结构

- `raw/` — 游戏原始素材（角色档案、活动剧情、小径碎片、沙盘解构、立绘）
- `wiki/` — 整理后的 wiki 条目（Markdown），按 角色/剧情概要/世界观/组织/地点/轶事 分类
- `web/` — 静态站点构建器（`node web/build.js` 生成 `web/dist/`）
- `site/` — 3D 星图站，挂 `/archive/`，输出进 `web/dist/archive`

整站构建：仓库根 `npm run setup`（首次装依赖）→ `npm run build`；只改 wiki 时可单跑 `node web/build.js`

### Web 双主题与导航

两套主题、圆环菜单、骰子和 3D 图书馆的说明见 `CLAUDE.md` 的「Web 双主题」一节；改 `web/` 前先读那一节。

## Wiki 维护铁律

1. **YAML front-matter 完整**：type / title / aliases / tags / sources / updated
2. **角色页路径必须匹配立绘**：`wiki/角色/{org}/{charName}.md` 与 `raw/立绘/{org}/{charName}/` 同 org
3. **单品加粗内容 = 图片文件名 stem**：含全角/半角标点必须一致，否则 inline 图片注入失败
4. **中文引号**：用 `“ ”`，不要用 ASCII `"`，不要反向 `”X“`
5. **主线章节 H1**：用游戏菜单名（"第N章：菜单名"），不用 Arc 副题
6. **CP 相关**：剧情准确性 > 一切，疑问就核查 raw

## Git 工作流偏好

- **直接合并进 main**，不走分支+PR 流程
- 每次任务结束 commit + push
- commit message 第一行 ≤72 字符，正文用清晰条目列改动

## 词条文风

写或改 `wiki/` 正文前，先读 `.claude/skills/wiki-prose/SKILL.md`：叙述取官方文案（单品、简介、文化、小径、沙盘、尤提姆）的综合笔法，不用用户的个人文风。

## 五木文风（仅 CP 创作时）

调用 `semmelweis-valentina-style` skill，遵循冷幽默 / 英式克制 / 双线对位 / 五木文风规范。**结局4为正典**。
