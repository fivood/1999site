# 1999story Wiki 项目说明

## 项目目的

《重返未来：1999》剧情 wiki，最终服务于用户写**塞梅尔维斯 × 瓦伦缇娜**的 CP 同人文（最高优先级）。

## 目录结构

- `raw/` — 游戏原始素材（角色档案、活动剧情、小径碎片、沙盘解构、立绘）
- `wiki/` — 整理后的 wiki 条目（Markdown），按 角色/剧情概要/世界观/组织/地点/轶事 分类
- `web/` — wiki 静态站点构建器（`node web/build.js` 生成 `web/dist/`，站点根）
- `site/` — 3D 星图站「暴雨档案馆」（Astro + R3F），挂 `/archive/`，astro 直接输出进 `web/dist/archive`

构建命令（整站一次构建，仓库根）：`npm run setup`（首次装依赖）→ `npm run build`
顺序：site sync（词条 + `site/src/data/universe.json`）→ `node web/build.js`（含暴雨彩蛋数据）→ astro build。
只改 wiki 时仍可单跑 `node web/build.js`。3D 站子路径唯一来源 `site/site-base.mjs`。
部署：根 `.github/workflows/deploy.yml`，push main → Cloudflare Pages 项目 `1999site`（需本仓库配 CF secrets）。

### 官方原文（/official/，私有仓库 + Cloudflare Access）

- raw/ 下的剧情与对白文本（目录表见 `web/official.js` 的 `TEXT_DIRS`）不进本仓库，备份在**私有仓库** `fivood/1999site-raw`（本地克隆 `G:\1999wiki-raw`）。
  入库新剧情后同步：`node web/raw-sync.js G:/1999wiki-raw`，再到克隆目录 commit + push。
- build 时若 raw 文本存在，生成 `/official/<目录>/<文件>.html` 原文页与 `official/index.html` 目录，导航多一个「官方」分组；
  词条按 front matter 的 `sources` / `raw_files` 解析出原文（区间写法 `X-01 ~ X-20`、`X-01..08`、同前缀恰好两项且相邻均可；三项以上视为逐篇列举），
  页面顶部出现「原文对照」按钮，右侧抽屉 iframe 载入原文；剧情概要页正文里的原文代号与“第 N 节 / 间章·第 N 节”自动变成对照链接。
- 未登录时不跳 Cloudflare 整页：`template.html` 的登录卡片（抽屉内 / 普通链接用 `<dialog>`）开小窗走 Access 登录，
  小窗回到本站 `/official/` 即自动关窗并继续。Access 登录页禁止 iframe 嵌入，整页自定义模板需付费版。
- CI 用 secret `RAW_REPO_KEY`（1999site-raw 的只读部署密钥私钥，不过期）拉原文；没配或拉取失败就照常构建、不生成原文页。
- **/official/* 必须由 Cloudflare Access 保护**（全文剧本不公开），原文不进 `search.json`。先配好 Access 再加密钥（已于 2026-12-11 配好 Access）。

### Web 双主题（重要）

站点有两套**互斥加载**的完整样式表，页头按钮即时切换，`localStorage('wiki-theme')` 记忆：

- `web/style.css` — **信笺版**（存储值 `classic`，羊皮纸浅色）
- `web/pixel.css` — **巴别馆版**（存储值 `pixel`，默认，深色；Three.js 3D 图书馆由 `web/babel.js` 渲染）

两套样式表各自完整，互不叠加，改一套不会同步到另一套；新增模板元素要两套都检查。
现有命名：巴别馆版专属元素用 `.bb-*`，信笺版专属元素用 `.cl-*`。

圆环菜单（仅信笺版显示）的样式在 `web/orb.css`（始终加载、排在主题表之后），规则只引用变量；
配色 `--orb-* / --die-*` 在 style.css 的 `:root` 定义。

**站点 logo**：倒置的 D20，中央的 9 = 上升的雨滴（字怀也是雨滴）。页头用 `template.html` 内联 SVG（线框随标题色，9 用 `--logo-nine`，布局在 orb.css）；
独立文件 `web/ui/logo.svg`（浅底用），小尺寸用实心简化版 `web/ui/favicon.svg`（3D 站共用）与 `apple-touch-icon.png`。

**图片缩放**：build 时所有 wiki 图片（`copyImgIfMissing`）经 sharp 缩到最长边 960（`IMG_MAX`），保留全彩，不做像素化（灯箱撑满 92vw×92vh）；raw 原图不动。
按"目标已存在"缓存——改 `IMG_MAX` 后需先删 `web/dist/assets` 再构建。

**彩蛋「暴雨」（与 site/ 3D 站联动，不跳站）**：build 时读 `site/src/data/universe.json`（可用 `STORM_SRC` 覆盖）
压成 `dist/storm.json`，D20 掷出天然 20 或在输入框外键入 `1999` 时按需加载 `web/storm.js`，全屏 canvas 画出暴雨档案馆星图
（金色漩涡=维尔汀原点、主线金线、内链星轨、向上的雨），点星体进 wiki 对应词条；universe.json 缺失时不生成，掷 20 照常进报纸。

巴别馆版桌面端：`#pxOrb` 隐藏，首页是 3D 图书馆（`web/babel.js`），目录是汉堡按钮打开的侧栏。

信笺版桌面端导航 = **圆环菜单 + D20 骰子**（`#pxOrb`，由 template.html 内脚本从 `.nav-tree` DOM
动态构建；body 三态：`px-home` 首页 / `px-shut` 收缩 / 默认展开）：骰子居环心，三环同心圆（r1 实线/r2 菜单环+刻度/r3
虚线反旋），一级分组为贴在 r2 上的**深棕底浅字条**（下称白条）——**只分布在右上 1/4 弧**（约 -32°..+56°，等间距），每条长轴径向指向骰子；
锚点为**内左边缘中心**（`translate(var(--r2)) translate(0, -50%)`），padding-right 平滑扩张 = 白条**向外伸长**（对应"选中"）；
当前组金色；首页（`px-home`）菜单占整页（hub 左中，骰子/环/字号按屏幕宽高一起放大，`--orb-fs` 管菜单与面板字号；移动端仍见封面）；信笺版宽屏（≥1200px）右侧为 `#homeSide`：今日人物（按日期轮换立绘+引文）+ 最近更新，面板展开（`body.px-menu`）时淡到后面，巴别馆版隐藏；
选中白条：仅切换 `.act` 触发 CSS padding-right 过渡，条外端引出**折线**（SVG `#pxLead`）连到环外一列的
**终端面板**（`#pxPanel`）：二级横排列表，按视口高度用 grid 纵向流自动折成多栏；子分组（带条数）点开在**面板内钻取**三级（标题栏 ◂ 返回）；
点词条/背景/Esc 时菜单**收缩成 54px
无数字旋转小骰**（`px-shut`，正文 padding 过渡挤占回页面，可见相互挤压动画），点小骰重新展开；内容页载入即收缩态+正文
展开进场（`px-enter`）；骰子为**真实二十面体**（姿态四元数在 template.html 里算，由 `web/die3d.js` 画到 canvas；对面和为 21；展开态闲置时绕倾斜轴 24s/圈缓慢自转）；
展开态点击掷骰、双轴翻滚减速后精确落到掷出面、落定数字变金后跳 `newspaper.html`（今日报纸独立成页，内容仅
掷骰后出现）；移动端回退汉堡侧边栏。注意 `--r1/r2/r3` 必须声明在 body 上（在 orb.css）（:root 会固化 `--dieD` 代入值，几何覆盖失效），
圆环 `border-radius` 需 `!important` 覆盖像素版全局直角重置。

## 模型与 subagent

当前会话用什么模型由 `/model` 或设置决定，用户在请求里指定模型时照办。

- **当前会话是 Opus 或更强的模型**：核查、CP 创作、润色、重构判断都直接做。subagent 看不到本次对话，还要重新读材料。
- **当前会话是 Sonnet**：下列任务交给 `wiki-deep`（Opus）：
  - 核查事实、查找矛盾，或综合 3 个以上 raw 文件
  - 哲学流派、历史年代、文学典故的归属
  - 塞梅尔维斯 × 瓦伦缇娜的描写、同人创作，或五木文风的写作与润色
  - 重新分类、目录调整这类结构判断
- **`wiki-ingest`（Sonnet）**：有几份互不依赖的 raw 要各自整理成词条时用；单个词条直接做。
- 交给 subagent 时，一次写清涉及的文件、已有结论和要交回的内容。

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

调用 `semmelweis-valentina-style:semmelweis-valentina-style` skill，遵循冷幽默 / 英式克制 / 双线对位 / 五木文风规范。**结局4为正典**。
