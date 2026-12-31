const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');
const { marked } = require('marked');
const ofc = require('./official');

// sharp 可选：用于将立绘/剧情图等比缩放到网页高清尺寸；未安装时退化为直接复制原图
let sharp = null;
try { sharp = require('sharp'); } catch (e) { console.warn('⚠ sharp 未安装，图片将直接复制原图（可运行 npm install sharp --save-dev 安装）'); }

const WIKI_DIR = path.join(__dirname, '..', 'wiki');
const RAW_DIR  = path.join(__dirname, '..', 'raw');
const DIST_DIR = path.join(__dirname, 'dist');
const TEMPLATE_PATH = path.join(__dirname, 'template.html');
const CSS_PATH = path.join(__dirname, 'style.css');
const PIXEL_CSS_PATH = path.join(__dirname, 'pixel.css');

const template = fs.readFileSync(TEMPLATE_PATH, 'utf-8');

/* ── 工具函数 ── */
function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function relativeRoot(urlPath) {
  const depth = urlPath.split('/').length - 1;
  return depth <= 0 ? '' : '../'.repeat(depth);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ── 给 QQ bot 的剧情资料导出（lore.json）：保留完整 Markdown 结构和 front-matter 元数据 ── */
function markdownForLore(content) {
  return String(content || '')
    .replace(/\r\n/g, '\n')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_, target) => String(target).split('/').pop())
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ── 立绘画廊 ── */
const IMG_EXTS = /\.(png|jpg|jpeg|webp)$/i;

/* 网页图片优化：最长边限制 IMG_MAX，保留全彩高清细节（raw 原图不动）。
   按「目标已存在」缓存；修改参数后需清理 web/dist/assets 才会重新生成 */
const IMG_MAX = 960;
const imgJobs = new Map();   // dest → src，构建末尾统一并发处理

function copyImgIfMissing(src, dest) {
  if (fs.existsSync(dest)) return;
  ensureDir(path.dirname(dest));
  if (sharp) imgJobs.set(dest, src);
  else fs.copyFileSync(src, dest);
}

async function flushImgJobs() {
  const jobs = [...imgJobs];
  imgJobs.clear();
  let done = 0;
  const worker = async () => {
    for (let job; (job = jobs.shift());) {
      const [dest, src] = job;
      try {
        let img = sharp(src).resize(IMG_MAX, IMG_MAX, { fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' });
        if (/\.png$/i.test(dest)) img = img.png({ compressionLevel: 6 });
        else if (/\.jpe?g$/i.test(dest)) img = img.jpeg({ quality: 88 });
        await img.toFile(dest);
      } catch (e) {
        console.warn(`⚠ 图片缩放失败，改为复制原图：${src}（${e.message}）`);
        fs.copyFileSync(src, dest);
      }
      done++;
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  if (done) console.log(`   优化图片：${done} 张`);
}

/** 将路径各段分别 encodeURIComponent，再用 / 拼接 */
function encodeUrlPath(...segments) {
  return segments.map(s => encodeURIComponent(s)).join('/');
}

function imgTag(url, label, cls = '') {
  const alt = escapeHtml(label);
  return `<img src="${url}" alt="${alt}" loading="lazy" class="lb-trigger${cls ? ' ' + cls : ''}" data-src="${url}">`;
}

/**
 * 为角色/npc 词条生成画廊 HTML，并把图片 copy 到 dist。
 * 命名规则：
 *   {角色名}_*.ext          → 主立绘
 *   衣着_{时装名}.ext        → 时装场景图
 *   衣着_{时装名}_L2D.ext    → 时装站绘
 *   {时装名}_{单品名}.ext    → 时装单品（时装名从衣着_*中自动发现）
 *   初始_{单品名}.ext        → 初始单品
 *   其他                    → 附图
 */
/** 同步读取 PNG 头部像素宽高（用于判定印章/爪印类大尺寸签名） */
function readImgSize(filePath) {
  try {
    const buf = Buffer.alloc(32);
    const fd = fs.openSync(filePath, 'r');
    const n = fs.readSync(fd, buf, 0, 32, 0);
    fs.closeSync(fd);
    if (n >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    }
  } catch (_) {}
  return null;
}

function buildCharGallery(file, root) {
  const type = file.meta?.type;
  if (type !== 'character' && type !== 'npc') return '';

  const parts = file.slug.split('/');
  if (parts[0] !== '角色' || parts.length < 3) return '';
  const org = parts[1];
  const charName = parts[2];

  const srcDir = path.join(RAW_DIR, '立绘', org, charName);
  if (!fs.existsSync(srcDir)) return '';

  const imgFiles = fs.readdirSync(srcDir)
    .filter(f => IMG_EXTS.test(f))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
  if (!imgFiles.length) return '';

  // 复制到 dist
  const distDir = path.join(DIST_DIR, 'assets', '立绘', org, charName);
  for (const f of imgFiles) copyImgIfMissing(path.join(srcDir, f), path.join(distDir, f));

  // 构造 URL 前缀（相对于当前页面的根）
  const urlBase = `${root}assets/${encodeUrlPath('立绘', org, charName)}/`;

  // ── 分类 ──────────────────────────────────────────────────────────
  const portraits   = [];                // {url, label}
  const costumeArts = {};                // name → {scene?, L2D?}
  const costumeItems = {};               // name → [{url, label}]
  const initialItems = [];
  const misc        = [];
  let   signature   = null;              // {url, label} —— {charName}_签名 收藏图

  // 先收集时装名，供后续匹配单品用
  // 命名规范：衣着_{名}_立绘.png + 衣着_{名}_L2D.png（双文件）；旧式 衣着_{名}.png 兼容
  const stripCostumeSuffix = (s) =>
    s.endsWith('_L2D') ? s.slice(0, -4) :
    s.endsWith('_立绘') ? s.slice(0, -3) : s;
  const costumeNames = new Set();
  for (const f of imgFiles) {
    const stem = f.replace(IMG_EXTS, '');
    if (stem.startsWith('衣着_')) {
      costumeNames.add(stripCostumeSuffix(stem.slice(3)));
    }
  }

  for (const f of imgFiles) {
    const stem  = f.replace(IMG_EXTS, '');
    const url   = urlBase + encodeURIComponent(f);

    if (stem === charName || stem.startsWith(charName + '_')) {
      const label = stem.replace(charName + '_', '') || charName;
      // 尤提姆作为行内注入，不进入立绘行
      if (label === '尤提姆') continue;
      // 签名为独立的收藏图，检测宽高比以区分宽幅手写体与印章/爪印类大尺寸签名
      if (label === '签名') {
        const sz = readImgSize(path.join(srcDir, f));
        const isStamp = !!(sz && sz.h > 0 && (sz.w / sz.h) <= 1.72);
        signature = { url, label: charName, isStamp };
        continue;
      }
      portraits.push({ url, label });

    } else if (stem.startsWith('衣着_')) {
      const rest = stem.slice(3);
      const isL2D = rest.endsWith('_L2D');
      const isLi  = rest.endsWith('_立绘');
      const name  = stripCostumeSuffix(rest);
      if (!costumeArts[name]) costumeArts[name] = {};
      // _L2D → L2D；_立绘 或 无后缀 → portrait（立绘版本）
      costumeArts[name][isL2D ? 'L2D' : 'portrait'] = { url, label: name };

    } else if (stem.startsWith('初始_')) {
      initialItems.push({ url, label: stem.slice(3) });

    } else {
      const sep = stem.indexOf('_');
      const prefix = sep > 0 ? stem.slice(0, sep) : '';
      if (prefix && costumeNames.has(prefix)) {
        if (!costumeItems[prefix]) costumeItems[prefix] = [];
        costumeItems[prefix].push({ url, label: stem.slice(sep + 1) });
      } else {
        misc.push({ url, label: stem });
      }
    }
  }

  // ── 构建单图聚焦档案展示台（.dossier-stage）+ 独立签名块 ──────────
  const allCostumes = [...new Set([...Object.keys(costumeArts), ...Object.keys(costumeItems)])].sort();
  const costumePortraitList = allCostumes.filter(n => costumeArts[n]?.portrait || costumeArts[n]?.L2D);

  // 按视觉表现力排序：全幅插画(洞悉_立绘) → 档案海报(基础) → 初始立绘 → 洞悉L2D → 其他 → 时装 → 附图
  const portraitRank = (label) => {
    if (label === '洞悉_立绘' || label === '洞悉') return 0;
    if (label === '基础') return 1;
    if (label === '初始' || label === '剧情立绘') return 2;   // 剧情立绘：NPC 从客户端拼出的剧情人像
    if (label === '洞悉_L2D') return 3;
    return 4;
  };
  const prettyLabel = (label) => {
    if (label === '洞悉_立绘') return '洞悉立绘';
    if (label === '洞悉_L2D') return '洞悉 L2D';
    if (label === '基础') return '档案海报';
    if (label === '初始') return '初始立绘';
    return label;
  };
  const kindOfPortrait = (label) => {
    if (label === '洞悉_立绘' || label === '洞悉') return 'splash';
    if (label === '基础') return 'poster';
    return 'cutout';
  };

  const slides = [];
  const sortedPortraits = [...portraits].sort((a, b) => portraitRank(a.label) - portraitRank(b.label));
  for (const x of sortedPortraits) {
    slides.push({ url: x.url, label: prettyLabel(x.label), kind: kindOfPortrait(x.label), skin: x.label });
  }
  for (const name of costumePortraitList) {
    const arts = costumeArts[name] || {};
    if (arts.portrait) slides.push({ url: arts.portrait.url, label: name, kind: 'splash', skin: name });
    if (arts.L2D) slides.push({ url: arts.L2D.url, label: `${name} · L2D`, kind: 'cutout', skin: name });
  }
  for (const m of misc) {
    slides.push({ url: m.url, label: m.label, kind: 'poster' });
  }

  // L2D 入口跟着时装走：只放在有对应模型的那一套的面板里
  const l2dSkins = (L2D.get(charName)?.models || []).map(m => m.skin);
  for (const s of l2dSkins) if (!slides.some(x => x.skin === s)) console.warn(`⚠ L2D：${charName}“${s}”没有同名立绘，词条上不会出现入口`);
  const l2dEntry = (skin) => l2dSkins.includes(skin)
    ? `<p class="l2d-entry"><a class="ofc-open" href="${root}l2d/${encodeURIComponent(charName)}.html?skin=${encodeURIComponent(skin)}">L2D 动态预览</a></p>` : '';

  let stageHtml = '';
  if (slides.length > 0) {
    stageHtml = '<div class="dossier-stage gallery-tab-group">';
    slides.forEach((s, i) => {
      stageHtml += `<div class="gallery-panel${i === 0 ? ' active' : ''}">`
        + `<figure class="dossier-fig kind-${s.kind}">${imgTag(s.url, s.label, '')}`
        + `<figcaption>${escapeHtml(s.label)}</figcaption></figure>${l2dEntry(s.skin)}</div>`;
    });
    if (slides.length > 1) {
      stageHtml += '<div class="gallery-tabs dossier-tabs" role="tablist">';
      slides.forEach((s, i) => {
        stageHtml += `<button class="gallery-tab${i === 0 ? ' active' : ''}" role="tab">${escapeHtml(s.label)}</button>`;
      });
      stageHtml += '</div>';
    }
    stageHtml += '</div>';
  }

  const sigClass = signature?.isStamp ? 'char-title-sig sig-stamp' : 'char-title-sig';
  const sigHtml = signature
    ? imgTag(signature.url, signature.label + '_签名', sigClass)
    : '';
  const sigIsStamp = !!signature?.isStamp;

  if (!stageHtml && !sigHtml) return null;
  return { stageHtml, sigHtml, sigIsStamp };
}

/**
 * 将角色展示台与「基础信息」编排为双栏档案开页（置于 H1 与开篇引语之后），
 * 并将手写签名图直接置于最上方 H1 角色名旁。
 */
function injectCharDossier(contentHtml, galleryData) {
  if (!galleryData) return contentHtml;
  const { stageHtml, sigHtml, sigIsStamp } = galleryData;
  let html = contentHtml;

  // 签名图直接放到最上方 H1 名字旁（无多余文字标签；大尺寸/印章类签名叠加在分割线上）
  if (sigHtml) {
    const rowCls = sigIsStamp ? 'char-title-row has-stamp' : 'char-title-row';
    html = html.replace(/(<h1[^>]*>[\s\S]*?<\/h1>)/, `<div class="${rowCls}">$1${sigHtml}</div>`);
  }

  if (!stageHtml) return html;

  // 匹配 <h2 id="基础信息..."> 到下一个 <h2 之前（或文末）
  const baseRe = /(<h2[^>]*>\s*基础信息\s*<\/h2>[\s\S]*?)(?=<h2\b|$)/;
  if (baseRe.test(html)) {
    return html.replace(baseRe, (match) => {
      return `<section class="char-dossier">`
        + `<div class="dossier-info">${match}</div>`
        + `${stageHtml}</section>`;
    });
  }

  // 回退：插在标题行（及紧随的开篇 blockquote）之后，而非压在标题上方
  const solo = `<section class="char-dossier char-dossier-solo">${stageHtml}</section>`;
  const afterHeroRe = /((?:<div class="char-title-row[^"]*"><h1[^>]*>[\s\S]*?<\/h1>[\s\S]*?<\/div>|<h1[^>]*>[\s\S]*?<\/h1>)(?:\s*<blockquote>[\s\S]*?<\/blockquote>)?)/;
  if (afterHeroRe.test(html)) {
    return html.replace(afterHeroRe, `$1\n${solo}`);
  }
  return solo + html;
}

/**
 * 构建"标签 → 图片URL"映射，用于行内注入：
 *   {charName}_尤提姆.png   → '尤提姆'
 *   初始_{单品名}.png       → '{单品名}'
 *   {时装名}_{单品名}.png   → '{单品名}'
 */
function buildInlineImgMap(file, root) {
  const type = file.meta?.type;
  if (type !== 'character' && type !== 'npc') return new Map();

  const parts = file.slug.split('/');
  if (parts[0] !== '角色' || parts.length < 3) return new Map();
  const org = parts[1];
  const charName = parts[2];

  const srcDir = path.join(RAW_DIR, '立绘', org, charName);
  if (!fs.existsSync(srcDir)) return new Map();

  const imgFiles = fs.readdirSync(srcDir).filter(f => IMG_EXTS.test(f));
  if (!imgFiles.length) return new Map();

  const distDir = path.join(DIST_DIR, 'assets', '立绘', org, charName);
  for (const f of imgFiles) copyImgIfMissing(path.join(srcDir, f), path.join(distDir, f));

  const urlBase = `${root}assets/${encodeUrlPath('立绘', org, charName)}/`;

  // 先收集时装名（支持 _L2D / _立绘 / 无后缀三种形式）
  const stripCostumeSuffix2 = (s) =>
    s.endsWith('_L2D') ? s.slice(0, -4) :
    s.endsWith('_立绘') ? s.slice(0, -3) : s;
  const costumeNames = new Set();
  for (const f of imgFiles) {
    const stem = f.replace(IMG_EXTS, '');
    if (stem.startsWith('衣着_')) {
      costumeNames.add(stripCostumeSuffix2(stem.slice(3)));
    }
  }

  const map = new Map();
  for (const f of imgFiles) {
    const stem = f.replace(IMG_EXTS, '');
    const url  = urlBase + encodeURIComponent(f);

    if (stem.startsWith(charName + '_')) {
      const label = stem.slice(charName.length + 1);
      if (label === '尤提姆') map.set('尤提姆', url);
      // 其他立绘变体（初始/洞悉/基础）不做行内注入

    } else if (stem.startsWith('初始_')) {
      map.set(stem.slice(3), url);

    } else if (!stem.startsWith('衣着_')) {
      const sep = stem.indexOf('_');
      const prefix = sep > 0 ? stem.slice(0, sep) : '';
      if (prefix && costumeNames.has(prefix)) {
        map.set(stem.slice(sep + 1), url);
      }
    }
  }
  return map;
}

/**
 * 在渲染好的 HTML 中，把 <strong>LABEL</strong>（位于 li 或 p 内）
 * 的左侧注入单品小图，使用 float:left 浮动排版。
 * 也支持 startsWith 匹配（如 "尤提姆 Udimo" 匹配 label="尤提姆"）。
 */
function injectInlineImages(html, inlineMap) {
  if (!inlineMap.size) return html;

  for (const [label, url] of inlineMap) {
    const alt = escapeHtml(label);
    const imgHtml = `<img class="item-inline-img lb-trigger" src="${url}" alt="${alt}" loading="lazy" data-src="${url}">`;
    const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // 匹配 <strong>{label}…</strong>（精确开头），在其前面插入图片
    // 只注入一次（第一次出现），避免重复
    const isUdimo = label === '尤提姆';
    const re = new RegExp(`(<strong>)(${isUdimo ? '[“"]?' : ''}${esc}[^<]*</strong>)`);
    // “尤提姆”单独成节时没有 strong，改插在该节首段开头
    const reHead = new RegExp(`<h[2-4][^>]*>[“"]?${esc}.*?</h[2-4]>\\s*<(?:p|li|ul>\\s*<li)>`);
    if (re.test(html)) {
      html = html.replace(re, `${imgHtml}$1$2`);
    } else if (isUdimo) {
      html = html.replace(reHead, `$&${imgHtml}`);
    }
  }
  return html;
}

/**
 * 解析 raw/角色/{charName}.md 的 # 单品 段，返回单品列表。
 * 每个单品块格式：第一行 = 中文名（可能带引号）；后续行 = 英文名/估值/描述。
 */
function loadRawItems(charName) {
  const rawPath = path.join(RAW_DIR, '角色', charName + '.md');
  if (!fs.existsSync(rawPath)) return null;
  const allLines = fs.readFileSync(rawPath, 'utf8').split(/\r?\n/);
  // 定位 # 单品 标题行
  let start = -1;
  for (let i = 0; i < allLines.length; i++) {
    if (/^#{1,6}\s*单品/.test(allLines[i])) { start = i + 1; break; }
  }
  if (start < 0) return null;
  // 截至下一个任意级别 heading 或 整行粗体标记（如 **文化**：）
  let end = allLines.length;
  for (let i = start; i < allLines.length; i++) {
    const ln = allLines[i].trim();
    if (/^#{1,6}\s/.test(allLines[i])) { end = i; break; }
    if (/^\*\*[^*]+\*\*[:：]?\s*$/.test(ln)) { end = i; break; }
  }
  const body = allLines.slice(start, end).join('\n')
    .replace(/^---+\s*$/gm, '')
    .trim();
  if (!body) return null;
  const blocks = body.split(/\n\s*\n+/).map(b => b.trim()).filter(Boolean);
  return blocks.map(block => {
    const lines = block.split('\n').map(s => s.trim()).filter(Boolean);
    const firstLine = lines[0] || '';
    // 图片文件名里的引号已全部剥掉，这里也全剥，否则“X”Y 这类名字对不上图
    const name = stripAllQuotes(firstLine);
    return { name, firstLine, lines, block };
  });
}

// 引号字符 class（ASCII / 中文 ""''/ 日文「」『』/ 德式 „‟）
const QUOTE_CHARS_ALL = /["'“”‘’„‟「」『』]/g;
// 只剥前后（用于宽容匹配）
function stripQuotes(s) {
  return s.replace(/^["'“”‘’„‟「」『』]+|["'“”‘’„‟「""’„‟「」『』]+$/g, '');
}
// 全剥（用于显示名，处理星锑 "X"Y、卡戎 "X" 等不规则用法）
function stripAllQuotes(s) {
  return s.replace(QUOTE_CHARS_ALL, '').trim();
}

/**
 * 把 raw 单品块渲染为 item-card HTML 片段。
 * 第一行 = 名称（h4）；第二行（若为纯英文/拼音）= meta；其余 = 段落正文。
 */
function renderItemCard(item, imgUrl) {
  // 显示名全剥引号；item.name（仅剥前后）保留用于匹配
  const escName = escapeHtml(stripAllQuotes(item.firstLine));
  const imgHtml = imgUrl
    ? `<img class="item-card-img lb-trigger" src="${imgUrl}" alt="${escName}" loading="lazy" data-src="${imgUrl}">`
    : '';
  const lines = item.lines.slice(); // 拷贝
  lines.shift(); // 移除第一行（名称）
  // 第二行若为纯英文（含空格、引号、连字符、数字），视为英文名 meta（保留）
  let meta = '';
  if (lines.length && /^[\s\w"‘-‟'\-.()&,!:;]+$/.test(lines[0])) {
    meta = `<p class="item-card-meta">${escapeHtml(lines.shift())}</p>`;
  }
  // 第三行若以 估值/信任 关键词开头，识别并丢弃（不显示）
  if (lines.length && /^(雨滴|利齿子儿|无估值|无信任|未估价|信任达到)/.test(lines[0])) {
    lines.shift();
  }
  const body = lines.map(l => `<p>${escapeHtml(l)}</p>`).join('');
  return `<div class="item-card">${imgHtml}<div class="item-card-body"><h4 class="item-card-name">${escName}</h4>${meta}${body}</div></div>`;
}

/**
 * 对渲染后的文章 HTML，找到"单品 / 随身物件"段落的 <ul>，
 * 按时装（初始 / 时装A / …）拆分成 gallery-tab-group。
 * 多组时才生成页卡；只有一组则保持原样。
 *
 * 若 rawItems 存在，直接用 raw 全文替换 wiki 单品段（单一信息源）。
 */
function injectItemsTabs(html, inlineMap, rawItems) {
  if (!inlineMap || inlineMap.size === 0) return html;

  // 从 inlineMap 推断每个 label 所属时装；key 双份：原 label + 剥引号 label
  const labelCostume = new Map();
  for (const [label, url] of inlineMap) {
    const fname = decodeURIComponent(url.split('/').pop()).replace(/\.(png|jpg|jpeg|webp)$/i, '');
    let costume;
    if (fname.startsWith('初始_')) {
      costume = '初始';
    } else {
      const sep = fname.indexOf('_');
      costume = sep > 0 ? fname.slice(0, sep) : '初始';
    }
    labelCostume.set(label, costume);
    const stripped = stripQuotes(label);
    if (stripped !== label) labelCostume.set(stripped, costume);
  }
  // inlineMap 也做去引号映射（用于 renderItemCard 取图）
  const stripInlineMap = new Map();
  for (const [k, v] of inlineMap) {
    stripInlineMap.set(k, v);
    const sk = stripQuotes(k);
    if (sk !== k) stripInlineMap.set(sk, v);
  }

  // 找"单品"标题（h2）后的第一个 <ul>
  const h2Re = /<h2[^>]*>[\s\S]*?单品[\s\S]*?<\/h2>/;
  const h2Match = html.match(h2Re);
  if (!h2Match) return html;
  const h2Start = html.indexOf(h2Match[0]);
  const h2End = h2Start + h2Match[0].length;

  // ── 优先路径：rawItems 存在时，完全替换 单品 段 ───────────────────
  if (rawItems && rawItems.length > 0) {
    // 找下一个 h2 或 文档末尾，作为 section 结尾
    const nextH2Re = /<h2[^>]*>/g;
    nextH2Re.lastIndex = h2End;
    const nextH2 = nextH2Re.exec(html);
    const sectionEnd = nextH2 ? nextH2.index : html.length;

    // 部分立绘文件名只截了单品名的前几个字（满开期 → 满开期飘落的小樱）：
    // 恰有一件单品以该 stem 开头时，也算匹配
    for (const k of [...stripInlineMap.keys()]) {
      const hits = rawItems.filter(i => i.name.startsWith(k));
      if (k.length < 2 || hits.length !== 1 || stripInlineMap.has(hits[0].name)) continue;
      stripInlineMap.set(hits[0].name, stripInlineMap.get(k));
      labelCostume.set(hits[0].name, labelCostume.get(k));
    }

    // 按时装归类 rawItems
    const groups = new Map(); // costume → items[]
    for (const item of rawItems) {
      const costume = labelCostume.get(item.name) || '初始';
      if (!groups.has(costume)) groups.set(costume, []);
      groups.get(costume).push(item);
    }
    // 排序：初始 优先，其余按字母
    const costumeOrder = [...groups.keys()].sort((a, b) =>
      a === '初始' ? -1 : b === '初始' ? 1 : a.localeCompare(b)
    );

    let tabHtml = '<div class="gallery-tab-group items-tab-group">';
    tabHtml += '<div class="gallery-tabs" role="tablist">';
    costumeOrder.forEach((c, i) =>
      tabHtml += `<button class="gallery-tab${i === 0 ? ' active' : ''}" role="tab">${escapeHtml(c)}</button>`
    );
    tabHtml += '</div>';
    costumeOrder.forEach((c, i) => {
      tabHtml += `<div class="gallery-panel${i === 0 ? ' active' : ''}"><div class="item-cards">`;
      for (const item of groups.get(c)) {
        tabHtml += renderItemCard(item, stripInlineMap.get(item.name));
      }
      tabHtml += '</div></div>';
    });
    tabHtml += '</div>';

    return html.slice(0, h2End) + tabHtml + html.slice(sectionEnd);
  }

  // ── 回退路径：原 ul-based 分组（rawItems 不可用时） ───────────────
  const ulStart = html.indexOf('<ul>', h2End);
  if (ulStart === -1) return html;
  const ulEnd   = html.indexOf('</ul>', ulStart) + 5;
  const ulInner = html.slice(ulStart + 4, ulEnd - 5);

  // 提取 <li> 并按时装分组
  const groups = new Map(); // costume → li html[]
  const liRe = /<li>([\s\S]*?)<\/li>/g;
  let m;
  while ((m = liRe.exec(ulInner)) !== null) {
    const liContent = m[1];
    const altM = liContent.match(/item-inline-img[^>]+?alt="([^"]+)"/);
    const label   = altM ? altM[1] : null;
    const costume = label ? (labelCostume.get(label) || '初始') : '初始';
    if (!groups.has(costume)) groups.set(costume, []);
    groups.get(costume).push(m[0]);
  }

  if (groups.size <= 1) return html; // 只有一组，不需要页卡

  // 过滤掉非单品组（如尤提姆用角色名做前缀；其不会出现在单品 ul，但保险起见）
  // 只保留 '初始' 和实际时装名
  const validCostumes = [...groups.keys()];

  // 构建 gallery-tab-group HTML
  let tabHtml = '<div class="gallery-tab-group">';
  tabHtml += '<div class="gallery-tabs" role="tablist">';
  validCostumes.forEach((c, i) =>
    tabHtml += `<button class="gallery-tab${i === 0 ? ' active' : ''}" role="tab">${escapeHtml(c)}</button>`
  );
  tabHtml += '</div>';
  validCostumes.forEach((c, i) => {
    tabHtml += `<div class="gallery-panel${i === 0 ? ' active' : ''}"><ul>`;
    tabHtml += groups.get(c).join('');
    tabHtml += '</ul></div>';
  });
  tabHtml += '</div>';

  return html.slice(0, ulStart) + tabHtml + html.slice(ulEnd);
}

/**
 * 为非角色页面收集剧情图（raw/剧情图/{pageName}/），
 * 返回 stem→url 映射，供 injectStoryImages 使用。
 */
function buildStoryImgMap(file, root) {
  const type = file.meta?.type;
  if (type === 'character' || type === 'npc') return new Map();

  const pageName = file.slug.split('/').pop();
  const srcDir = path.join(RAW_DIR, '剧情图', pageName);
  if (!fs.existsSync(srcDir)) return new Map();

  const imgFiles = fs.readdirSync(srcDir).filter(f => IMG_EXTS.test(f));
  if (!imgFiles.length) return new Map();

  const distDir = path.join(DIST_DIR, 'assets', '剧情图', pageName);
  for (const f of imgFiles) copyImgIfMissing(path.join(srcDir, f), path.join(distDir, f));

  const urlBase = `${root}assets/${encodeUrlPath('剧情图', pageName)}/`;
  const map = new Map();
  for (const f of imgFiles) {
    const stem = f.replace(IMG_EXTS, '');
    map.set(stem, urlBase + encodeURIComponent(f));
  }
  return map;
}

/**
 * 在渲染后的文章 HTML 中注入剧情图：
 *   1. 找到与 storyImgMap 键名匹配的 <h3> 标题，在其后注入 float-left 小图。
 *      匹配规则：h3 纯文本以 stem 开头（忽略副标题、【】标注）。
 *   2. 把 {{storyimg:name}} 或 <p>{{storyimg:name}}</p> 占位符替换为居中大图。
 */
function injectStoryImages(html, storyImgMap) {
  if (!storyImgMap || storyImgMap.size === 0) return html;

  // 1. h3 自动注入 float-left 图（在 </h3> 后插入）
  html = html.replace(/(<h3[^>]*>)([\s\S]*?)(<\/h3>)/g, (match, open, inner, close) => {
    const plain = inner.replace(/<[^>]+>/g, '').trim();
    for (const [stem, url] of storyImgMap) {
      if (plain.startsWith(stem)) {
        const fig = `<figure class="story-img-float">`
          + `<img src="${url}" alt="${escapeHtml(stem)}" loading="lazy" class="lb-trigger" data-src="${url}">`
          + `</figure>`;
        return match + fig;
      }
    }
    return match;
  });

  // 2. {{storyimg:name}} 占位符 → 居中展示图
  const placeholder = (name) => {
    const url = storyImgMap.get(name.trim());
    if (!url) return '';
    return `<figure class="story-img-block">`
      + `<img src="${url}" alt="${escapeHtml(name.trim())}" loading="lazy" class="lb-trigger" data-src="${url}">`
      + `</figure>`;
  };
  html = html.replace(/<p>\{\{storyimg:([^}]+)\}\}<\/p>/g, (_, name) => placeholder(name));
  html = html.replace(/\{\{storyimg:([^}]+)\}\}/g, (_, name) => placeholder(name));

  return html;
}

/* ── 扫描所有 wiki 文件 ── */
function scanWiki(dir, base = '') {
  const entries = [];
  for (const name of fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
    const full = path.join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      entries.push(...scanWiki(full, rel));
    } else if (name.endsWith('.md')) {
      const slug = rel.slice(0, -3); // 去掉 .md
      entries.push({
        rel,
        slug,
        url: slug + '.html',
        dir: base,
        name: name.slice(0, -3),
        full,
      });
    }
  }
  return entries;
}

const files = scanWiki(WIKI_DIR);
const OFC = ofc.loadTitles(ofc.scanOfficial());

// wiki 的 index.md 输出到 contents.html，
// index.html 留给报纸页（根 URL 默认页）
const indexFile = files.find(f => f.slug === 'index');
if (indexFile) indexFile.url = 'contents.html';

const slugSet = new Set(files.map(f => f.slug));

/* ── L2D 预览：角色 ↔ 模型对照在 l2d.json（已逐个核实）；模型与渲染库是解包素材，不进本仓库，
   放 raw/L2D/{lib,models}（可用 L2D_SRC 指向本地导出目录 live2d_web）。没有素材时不生成入口和预览页 ── */
const L2D_SRC = process.env.L2D_SRC || path.join(RAW_DIR, 'L2D');
const L2D = scanL2d();
function scanL2d() {
  const byChar = new Map(), dir = path.join(L2D_SRC, 'models');
  if (!fs.existsSync(dir)) return byChar;
  const list = JSON.parse(fs.readFileSync(path.join(__dirname, 'l2d.json'), 'utf-8'));
  for (const key of fs.readdirSync(dir)) if (!list.some(m => m.key === key)) console.warn(`⚠ L2D：模型 ${key} 未登记在 l2d.json，跳过`);
  for (const m of list) {
    const file = files.find(f => f.slug.startsWith('角色/') && f.name === m.char);
    if (!file || !fs.existsSync(path.join(dir, m.key, 'model3.json'))) { console.warn(`⚠ L2D：${m.char}（${m.key}）缺词条或模型文件，跳过`); continue; }
    const size = ['', 'textures'].flatMap(d => fs.readdirSync(path.join(dir, m.key, d)).map(f => path.join(dir, m.key, d, f)))
      .filter(f => /\.(moc3|png)$/.test(f)).reduce((n, f) => n + fs.statSync(f).size, 0);
    if (!byChar.has(m.char)) byChar.set(m.char, { file, models: [] });
    byChar.get(m.char).models.push({ key: m.key, skin: m.skin, mb: Math.ceil(size / 1048576) });
  }
  return byChar;
}

function buildL2dPages() {
  const assets = path.join(DIST_DIR, 'assets', 'l2d'), pages = path.join(DIST_DIR, 'l2d');
  for (const d of [assets, pages]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 });   // Windows 上目录偶尔被占用
  if (!L2D.size) { console.log('   L2D 预览：未找到模型素材，跳过'); return; }
  fs.cpSync(path.join(L2D_SRC, 'lib'), path.join(assets, 'lib'), { recursive: true });
  ensureDir(pages);
  const box = (kind, title, open) => `<details${open ? ' open' : ''}><summary>${title}</summary><div class="l2d-btns" data-box="${kind}"></div></details>`;
  const btn = (act, text) => `<button type="button" class="l2d-btn" data-act="${act}">${text}</button>`;
  for (const [name, { file, models }] of L2D) {
    for (const m of models) fs.cpSync(path.join(L2D_SRC, 'models', m.key), path.join(assets, m.key), { recursive: true });
    const url = `l2d/${name}.html`, back = `../${file.url}`;
    const body = `<h1>${escapeHtml(name)} · L2D 预览</h1>
<div class="l2d" id="l2d" data-base="../assets/l2d/" data-models="${escapeHtml(JSON.stringify(models))}">
  <div class="l2d-stage"><canvas aria-label="${escapeHtml(name)} L2D 模型"></canvas><div class="l2d-msg" role="status">正在加载……</div></div>
  <div class="l2d-panel">
    <div class="l2d-btns l2d-skins" role="group" aria-label="衣着"></div>
    <div class="l2d-btns">${btn('idle', '待机')}${btn('random', '随机动作')}${btn('noexpr', '重置表情')}${btn('in', '放大')}${btn('out', '缩小')}${btn('fit', '复位')}</div>
    ${box('expr', '表情（可叠加在动作上）', true)}${box('body', '身体动作', true)}${box('face', '表情动作', false)}
  </div>
</div>
<p class="l2d-hint">移动指针：视线跟随 · 点击角色：随机动作 · 鼠标拖动与滚轮：平移、缩放</p>
<noscript><p>L2D 预览需要启用 JavaScript。</p></noscript>
<script src="../l2d.js"></script>`;
    const crumbs = `<div class="breadcrumbs"><a href="../index.html">首页</a><span>/</span><a href="${back}">${escapeHtml(name)}</a><span>/</span>L2D 预览</div>`;
    fs.writeFileSync(path.join(DIST_DIR, url), template
      .replace(/\{\{title\}\}/g, escapeHtml(`${name} · L2D 预览`))
      .replace(/\{\{root\}\}/g, '../')
      .replace(/\{\{bodyclass\}\}/g, 'px-shut px-enter')
      .replace(/\{\{nav\}\}/g, () => buildNav(url))
      .replace(/\{\{breadcrumbs\}\}/g, () => crumbs)
      .replace(/\{\{content\}\}/g, () => body), 'utf-8');
  }
  fs.copyFileSync(path.join(__dirname, 'l2d.js'), path.join(DIST_DIR, 'l2d.js'));
  console.log(`   L2D 预览：${L2D.size} 个角色`);
}

/* ── 构建导航树（支持两级子分组） ── */
function buildNav(currentUrl) {
  // 按目录层级分组：topKey → { files: [], subgroups: { subKey → [files] } }
  const topGroups = {};

  for (const f of files) {
    const parts = f.dir ? f.dir.split('/') : [];
    const top = parts[0] || 'index';
    if (!topGroups[top]) topGroups[top] = { files: [], subgroups: {} };

    if (parts.length <= 1) {
      // 直接位于顶级目录或根目录
      topGroups[top].files.push(f);
    } else {
      // 位于二级子目录
      const sub = parts[1];
      if (!topGroups[top].subgroups[sub]) topGroups[top].subgroups[sub] = [];
      topGroups[top].subgroups[sub].push(f);
    }
  }

  // 定义顶级分组顺序
  const topOrder = ['index', '角色', '世界观', '地点', '组织', '主题', '剧情概要', '轶事'];
  const sortedTopKeys = Object.keys(topGroups).sort((a, b) => {
    const ia = topOrder.indexOf(a);
    const ib = topOrder.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  let html = '';
  for (const top of sortedTopKeys) {
    const { files: topFiles, subgroups } = topGroups[top];
    const isIndex = top === 'index';
    const label = isIndex ? '首页 & 索引' : top;

    // 判断当前页是否在此组（报纸页归入首页组）
    const allGroupFiles = [...topFiles, ...Object.values(subgroups).flat()];
    const isCurrentGroup = allGroupFiles.some(f => f.url === currentUrl)
      || (isIndex && (currentUrl === 'newspaper.html' || currentUrl === 'index.html'));

    html += `<div class="nav-group${isCurrentGroup ? ' current' : ' collapsed'}">`;
    html += `<div class="nav-group-title" onclick="this.parentElement.classList.toggle('collapsed')"><span class="arrow">▾</span>${escapeHtml(label)}</div>`;
    html += '<ul class="nav-list">';

    // 首页分组：加入报纸页链接
    if (isIndex) {
      const npActive = currentUrl === 'newspaper.html' ? ' active' : '';
      html += `<li><a href="${relativeRoot(currentUrl)}newspaper.html" class="${npActive}">今日报纸</a></li>`;
    }

    // 顶级文件（直接在此目录下，无子目录）
    for (const f of topFiles) {
      const active = f.url === currentUrl ? ' active' : '';
      const title = f.meta?.title || f.name;
      html += `<li><a href="${relativeRoot(currentUrl)}${f.url}" class="${active}">${escapeHtml(title)}</a></li>`;
    }

    // 二级子分组
    const sortedSubKeys = Object.keys(subgroups).sort((a, b) => a.localeCompare(b, 'zh-CN'));
    for (const sub of sortedSubKeys) {
      const subFiles = subgroups[sub];
      const subHasCurrent = subFiles.some(f => f.url === currentUrl);

      html += `<li class="nav-subgroup${subHasCurrent ? ' open' : ''}">`;
      html += `<div class="nav-subgroup-title" onclick="this.parentElement.classList.toggle('open')"><span class="subarrow">▶</span>${escapeHtml(sub)}</div>`;
      html += '<ul class="nav-sublist">';
      for (const f of subFiles) {
        const active = f.url === currentUrl ? ' active' : '';
        const title = f.meta?.title || f.name;
        html += `<li><a href="${relativeRoot(currentUrl)}${f.url}" class="${active}">${escapeHtml(title)}</a></li>`;
      }
      html += '</ul></li>';
    }

    html += '</ul></div>';
  }
  // 官方原文分组（目录页 + 各目录锚点）
  if (OFC.length) {
    const r = relativeRoot(currentUrl), cur = currentUrl.startsWith('official/');
    html += `<div class="nav-group${cur ? ' current' : ' collapsed'}"><div class="nav-group-title" onclick="this.parentElement.classList.toggle('collapsed')"><span class="arrow">▾</span>官方</div><ul class="nav-list">`;
    html += `<li><a href="${r}official/index.html" class="${currentUrl === 'official/index.html' ? ' active' : ''}">官方原文目录</a></li>`;
    for (const d of [...new Set(OFC.map(e => e.rel.split('/')[0]))]) html += `<li><a href="${r}official/index.html#${encodeURIComponent(d)}">${escapeHtml(d)}</a></li>`;
    html += '</ul></div>';
  }
  return html;
}

/* ── 面包屑 ── */
function buildBreadcrumbs(slug, root) {
  if (slug === 'index') return '';
  const parts = slug.split('/');
  let html = `<div class="breadcrumbs"><a href="${root}index.html">首页</a>`;
  let acc = '';
  for (let i = 0; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    if (isLast) {
      html += `<span>/</span>${escapeHtml(parts[i])}`;
    } else if (slugSet.has(acc)) {
      html += `<span>/</span><a href="${root}${acc}.html">${escapeHtml(parts[i])}</a>`;
    } else {
      html += `<span>/</span>${escapeHtml(parts[i])}`;
    }
  }
  html += '</div>';
  return html;
}

/* ── Frontmatter 信息条 ── */
function buildMetaBar(meta) {
  if (!meta) return '';
  const tags = [];
  if (meta.type) tags.push(`<span class="label">类型</span>${escapeHtml(meta.type)}`);
  if (meta.aliases && meta.aliases.length) {
    tags.push(`<span class="label">别名</span>${escapeHtml(meta.aliases.join(' / '))}`);
  }
  if (meta.updated) tags.push(`<span class="label">更新</span>${escapeHtml(meta.updated)}`);
  if (!tags.length) return '';
  return `<div class="meta-bar">${tags.map(t => `<span class="meta-tag">${t}</span>`).join('')}</div>`;
}

/* ── 加粗修复 ──
 * marked 遵循 CommonMark 的 emphasis flanking 规则：** 作为定界符时，
 * 紧邻中文/全角标点（如 “”《》（）：）或紧邻已转成 HTML 的 [[链接]] 时，
 * 会因「左/右 flanking」判定失败而无法成对解析，导致 **加粗** 原样残留。
 * 这里在 marked.parse 之前，先把成对的 **…**（同一行内、内容首尾非空白）
 * 直接转成 <strong>…</strong>，绕开 flanking 规则。
 * - 先用占位符保护 fenced code 与 inline code，避免误伤代码里的 **。
 * - 转义写法 \*\* 不含相邻的两个星号，天然不会被双星号正则匹配，因此不受影响。
 */
function fixCjkBold(md) {
  const stash = [];
  const protect = (s) => { stash.push(s); return '\u0000' + (stash.length - 1) + '\u0000'; };
  md = md.replace(/```[\s\S]*?```/g, protect);   // 围栏代码块
  md = md.replace(/`[^`\n]*`/g, protect);        // 行内代码
  md = md.replace(/\*\*(?!\s)([^\n]+?)(?<!\s)\*\*/g, (m, inner) => {
    if (/^\*+$/.test(inner)) return m;           // 形如 **** 之类，保持原样
    return '<strong>' + inner + '</strong>';
  });
  md = md.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[+i]);
  return md;
}

/* ── Wiki Link 转换 ── */
function processWikiLinks(mdText, currentSlug) {
  return mdText.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (match, target, display) => {
    const t = target.trim();
    const d = display ? display.trim() : path.basename(t);
    // 检查页面是否存在（精确匹配或加当前目录前缀）
    let resolved = t;
    if (!slugSet.has(t) && currentSlug.includes('/')) {
      const tryRel = path.dirname(currentSlug).replace(/\\/g, '/') + '/' + t;
      if (slugSet.has(tryRel)) resolved = tryRel;
    }
    const exists = slugSet.has(resolved);
    const href = relativeRoot(currentSlug + '.html') + resolved + '.html';
    const cls = exists ? 'wiki-link' : 'wiki-link missing';
    const style = exists ? '' : ' style="color:var(--text-dim);text-decoration:line-through;"';
    return `<a href="${href}" class="${cls}"${style}>${escapeHtml(d)}</a>`;
  });
}

/* ── 报纸摘要 ── */
const plainText = md => md
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, d) => (d || path.basename(t)).trim())  // 站内链接保留显示文字
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/[*_~`]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

/** 截到 maxLen 以内的最后一个整句；整句太短才硬截加省略号 */
function clipSentence(text, maxLen) {
  if (text.length <= maxLen) return text;
  const head = text.slice(0, maxLen);
  const m = head.match(/^[\s\S]*[。！？](?:[”’）」]*)/);
  return m && m[0].length >= maxLen * 0.6 ? m[0] : head.replace(/[，、；：—\s]+$/, '') + '…';
}

/** 词条 → { quote, text }：quote 为开篇短引文；text 只取成句的正文段落，跳过标题、表格、“姓名/性别”等字段列表 */
function extractSummary(file, maxLen) {
  const blocks = matter(fs.readFileSync(file.full, 'utf-8')).content.replace(/\r/g, '')
    .replace(/^#+ .*$/gm, '\n').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  const isQuote = b => b.startsWith('>'), isList = b => /^([-*+]|\d+\.)\s/.test(b);
  const unquote = b => plainText(b.replace(/^>\s?/gm, ''));
  const quote = blocks.length && isQuote(blocks[0]) && /^[“「]/.test(unquote(blocks[0])) ? unquote(blocks[0]) : '';
  const sentences = bs => bs.map(plainText).filter(s => /[。！？…]/.test(s) && !s.startsWith('参见')).join(' ');
  const text = sentences(blocks.filter(b => !isQuote(b) && !isList(b) && !/^(\||---|```)/.test(b)))
    || blocks.filter(isQuote).map(unquote).filter(s => s !== quote).join(' ')
    || sentences(blocks.filter(isList).join('\n').split('\n').map(s => s.replace(/^\s*([-*+]|\d+\.)\s/, '')))
    || plainText(blocks.join(' ').replace(/[|#>-]/g, ' '));
  return { quote: quote.length <= 70 ? quote : '', text: clipSentence(text, maxLen) };
}

/**
 * 头条版图的尺寸：立绘比例从 0.3 到 1.4 都有，按“面积相近”给宽度，不裁切；
 * 导语字数按图旁能放下的行数估算，图文底边大致齐平。
 */
async function headlineLayout(img) {
  const AREA = 115000, MAX_H = 420, BOX_W = 820;   // BOX_W：桌面端头条框内宽
  let w = 1, h = 1, photo = img.kind === 'poster';
  if (sharp) {
    const s = sharp(img.src);
    ({ width: w, height: h } = await s.metadata());
    photo = (await s.stats()).isOpaque;            // 不透明的海报加相框，透明立绘直接落在纸面上
  }
  const r = w / h, dispW = Math.round(Math.min(Math.sqrt(AREA * r), MAX_H * r));
  const lines = (dispW / r - 95) / 26, perLine = (BOX_W - dispW - 28) / 14.2;
  return { w, h, dispW, photo, textLen: Math.round(Math.min(520, Math.max(150, lines * perLine))) };
}

/**
 * 在所有 org 下查找指定角色名的报纸配图（优先全幅背景插画，避免把透明抠图硬塞进报纸照片框）。
 * 优先级：洞悉_立绘(全幅插画) → 衣着_*_立绘(全幅插画) → 基础(海报) → 初始(立绘回退)
 */
function findCharPortraitUrl(charName) {
  const liDir = path.join(RAW_DIR, '立绘');
  if (!fs.existsSync(liDir)) return null;
  const orgs = fs.readdirSync(liDir).filter(d =>
    fs.statSync(path.join(liDir, d)).isDirectory()
  );
  for (const org of orgs) {
    const srcDir = path.join(liDir, org, charName);
    if (!fs.existsSync(srcDir)) continue;
    const files = fs.readdirSync(srcDir).filter(f => IMG_EXTS.test(f));
    const pick = (fn, kind) => {
      const f = files.find(fn);
      if (!f) return null;
      const destDir = path.join(DIST_DIR, 'assets', '立绘', org, charName);
      copyImgIfMissing(path.join(srcDir, f), path.join(destDir, f));
      const dress = f.match(/^衣着_(.+)_立绘\./);
      return { url: `assets/${encodeUrlPath('立绘', org, charName)}/${encodeURIComponent(f)}`, kind,
        src: path.join(srcDir, f), caption: charName + (dress ? ` · 衣着“${dress[1]}”` : '') };
    };
    const res =
      pick(f => f.replace(IMG_EXTS, '') === `${charName}_洞悉_立绘`, 'splash') ||
      pick(f => /^衣着_.*_立绘$/.test(f.replace(IMG_EXTS, '')), 'splash') ||
      pick(f => f.replace(IMG_EXTS, '') === `${charName}_基础`, 'poster') ||
      pick(f => f.replace(IMG_EXTS, '') === `${charName}_洞悉`, 'splash') ||
      pick(f => f.replace(IMG_EXTS, '') === `${charName}_初始`, 'cutout') ||
      pick(f => f.replace(IMG_EXTS, '') === `${charName}_剧情立绘`, 'cutout');
    if (res) return res;
  }
  return null;
}

/**
 * 获取词条代表图 { url, kind }（相对于 dist 根目录，用于报纸头条版图）。
 */
function getRepresentativeImage(file) {
  const type = file.meta?.type;

  if (type === 'character' || type === 'npc') {
    const parts = file.slug.split('/');
    if (parts[0] !== '角色' || parts.length < 3) return null;
    const charName = parts[2];
    return findCharPortraitUrl(charName);
  }

  // 活动概要：优先用 featured_chars 第一个拥有全幅插画的角色
  if (type === 'event_summary' && Array.isArray(file.meta.featured_chars)) {
    for (const name of file.meta.featured_chars) {
      const img = findCharPortraitUrl(name);
      if (img && img.kind === 'splash') return img;
    }
    for (const name of file.meta.featured_chars) {
      const img = findCharPortraitUrl(name);
      if (img) return img;
    }
  }

  return null;
}

/* ── 首页右侧（经典版宽屏）：今日人物 + 最近更新 ── */
function generateHomeSide(files) {
  const people = files.filter(f => f.meta?.type === 'character').map(f => {
    const img = getRepresentativeImage(f);
    if (img?.kind !== 'splash') return null;
    const q = matter(fs.readFileSync(f.full, 'utf-8')).content.match(/^> *(“[^\n]{4,70}”) *$/m);
    return { t: f.meta.title, o: f.slug.split('/')[1], u: f.url, i: img.url, q: q ? plainText(q[1]) : '' };
  }).filter(Boolean);
  if (!people.length) return '';
  const rank = { story: 0, event_summary: 0, character: 1 };
  const recent = files.filter(f => f.slug !== 'index' && f.meta?.title && f.meta.updated)
    .sort((a, b) => String(b.meta.updated).localeCompare(String(a.meta.updated))
      || (rank[a.meta.type] ?? 2) - (rank[b.meta.type] ?? 2)).slice(0, 6);
  const li = f => `<li><a href="${f.url}"><span>${escapeHtml(f.meta.title)}</span><i>${escapeHtml(f.slug.split('/').slice(-2)[0])}</i></a></li>`;
  return `<aside class="home-side" id="homeSide">
  <a class="hs-fig" tabindex="-1"><img alt="" loading="lazy"></a>
  <div class="hs-cap"><div class="hs-k"></div><a class="hs-name"></a><p class="hs-q"></p></div>
  <div class="hs-new"><div class="hs-k">最近更新</div><ul>${recent.map(li).join('')}</ul></div>
</aside>
<script data-cfasync="false">
(function () {
  var P = ${JSON.stringify(people).replace(/</g, '\\u003c')};
  var d = new Date(), day = Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  var p = P[day * 47 % P.length], el = document.getElementById('homeSide'), $ = function (s) { return el.querySelector(s); };
  $('.hs-fig').href = $('.hs-name').href = p.u;
  $('.hs-fig img').src = p.i; $('.hs-fig img').alt = p.t;
  $('.hs-k').textContent = '今日人物 · ' + p.o;
  $('.hs-name').textContent = p.t;
  $('.hs-q').textContent = p.q;
})();
</script>
`;
}

/* ── 生成报纸首页 ── */
async function generateNewspaperHome(files) {
  const candidates = files.filter(f => f.slug !== 'index' && f.meta?.title);

  // 为所有候选词条预计算代表图
  const imgMap = new Map();
  for (const f of candidates) {
    const img = getRepresentativeImage(f);
    if (img) imgMap.set(f.slug, img);
  }

  // 打乱
  const shuffled = [...candidates].sort(() => 0.5 - Math.random());
  if (shuffled.length < 3) return '';

  const isChar = f => f.meta?.type === 'character' || f.meta?.type === 'npc';
  const chars  = shuffled.filter(isChar);
  const others = shuffled.filter(f => !isChar(f));

  // 头条：优先从拥有「全幅场景插画 (splash)」的词条池里抽取，作为报纸主版画
  const withSplash = shuffled.filter(f => imgMap.get(f.slug)?.kind === 'splash');
  const withImg = shuffled.filter(f => imgMap.has(f.slug));
  const headline = withSplash[0] || withImg[0] || shuffled[0];

  // 6 篇要闻：避免角色一统天下——限制最多 2 个角色，至少 4 个其他类型
  const headlineIsChar = isChar(headline);
  const remainingChars  = chars.filter(f => f.slug !== headline.slug);
  const remainingOthers = others.filter(f => f.slug !== headline.slug);
  const maxCharsInStories = headlineIsChar ? 1 : 2;
  const charPick  = remainingChars.slice(0, Math.min(maxCharsInStories, remainingChars.length));
  const otherPick = remainingOthers.slice(0, Math.max(0, 6 - charPick.length));

  let stories = [...charPick, ...otherPick];
  if (stories.length < 6) {
    const overflow = remainingChars.slice(charPick.length, charPick.length + (6 - stories.length));
    stories = [...stories, ...overflow];
  }
  stories = stories.sort(() => 0.5 - Math.random()).slice(0, 6);

  const dateStr  = '<span id="newspaperDate"></span>';
  const issueNum = Math.floor(Math.random() * 900) + 100;

  // 提取词条所属栏目眉标（用于报纸整齐排版的分栏眉题）
  const kickerOf = (f) => {
    const parts = f.slug.split('/');
    if (parts[0] === '角色' && parts.length >= 3) return `角色 · ${parts[1]}`;
    if (parts[0] === '剧情概要' && parts.length >= 3) return parts[1];
    return parts[0] || '档案';
  };

  // ── 辅助：渲染一张纯粹均衡的报纸要闻栏（不再零星夹杂突兀小抠图） ──
  const card = (f, summaryLen = 155) => {
    return `<article class="np-story">
  <div class="np-story-body">
    <div class="np-story-kicker">${escapeHtml(kickerOf(f))}</div>
    <h3><a href="${f.url}">${escapeHtml(f.meta.title)}</a></h3>
    <p>${escapeHtml(extractSummary(f, summaryLen).text)}</p>
    <a href="${f.url}" class="read-more">阅读全文 →</a>
  </div></article>`;
  };

  let html = `<div class="newspaper">`;

  // ── 报头 ─────────────────────────────────────────────────────────
  html += `<header class="masthead">
  <h1>THE REVERSE: 1999 CHRONICLE</h1>
  <div class="masthead-sub">重返未来：1999 剧情 Wiki</div>
  <div class="masthead-meta">
    <span>第 ${issueNum} 期</span>
    <span>${dateStr}</span>
    <span>售价 1 利齿子儿</span>
  </div>
</header>`;

  // ── 头条（全幅画报版图 + 图注 + 导语）─────────────────────────────
  const hlImg = imgMap.get(headline.slug);
  const hl = hlImg && await headlineLayout(hlImg);
  const hlImgBlock = hlImg
    ? `<figure class="np-hl-img-wrap${hl.photo ? ' is-photo' : ''}" style="--w:${hl.dispW}px"><img class="np-hl-img lb-trigger" src="${hlImg.url}" data-src="${hlImg.url}" width="${hl.w}" height="${hl.h}" alt="${escapeHtml(hlImg.caption)}"><figcaption>图 · ${escapeHtml(hlImg.caption)}</figcaption></figure>`
    : '';
  const lead = extractSummary(headline, hl ? hl.textLen : 360);
  if (hl && lead.quote) lead.text = clipSentence(lead.text, Math.max(120, hl.textLen - 60));   // 引文占去约两行

  html += `<div class="np-headline">
  <div class="np-hl-main">
    ${hlImgBlock}
    <div class="np-hl-text">
      <div class="np-kicker">头条 · ${escapeHtml(kickerOf(headline))}</div>
      <h2><a href="${headline.url}">${escapeHtml(headline.meta.title)}</a></h2>
      ${lead.quote ? `<p class="np-hl-quote">${escapeHtml(lead.quote)}</p>` : ''}
      <p>${escapeHtml(lead.text)}</p>
      <a href="${headline.url}" class="read-more">阅读全文 →</a>
    </div>
  </div>
</div>`;

  // ── 今日要闻（6篇，3列×2行）────────────────────────────────────
  html += `<div class="np-section-rule"><span>今日要闻</span></div>`;
  html += `<div class="np-grid">`;
  for (const s of stories) html += card(s, 150);
  html += `</div>`;

  // ── 底栏（简讯一行）─────────────────────────────────────────────
  html += `<footer class="newspaper-footer">
  <span class="np-brief-inline">今日简讯：本站共收录 <strong>${files.length}</strong> 篇词条，涵盖角色、剧情、世界观等内容，资料均来自游戏原作，仅供创作参考。</span>
  <span class="np-footer-reload"><a href="index.html" onclick="location.reload();return false;">刷新换一批</a></span>
</footer>`;

  // ── 每日模板选择脚本（基于日期，0/1/2 循环）────────────────────
  html += `<script>
(function(){
  var d = new Date();
  var seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  var tmpl = seed % 3;
  var el = document.querySelector('.newspaper');
  if (el) el.dataset.tmpl = tmpl;
})();
</script>`;

  html += `</div>`;
  return html;
}

/* ── 彩蛋「暴雨」数据：读同仓 site/（3D 星图站）的宇宙布局（同一份 wiki 的 3D 星图），
   压成 dist/storm.json 供 storm.js 按需加载；只保留本站有页面的词条。
   需先跑 site 的 sync 生成 universe.json（根 npm run build 已按此顺序）；缺失时不生成，彩蛋静默关闭。 ── */
function buildStorm() {
  const src = process.env.STORM_SRC || path.join(__dirname, '..', 'site', 'src', 'data', 'universe.json');
  const out = path.join(DIST_DIR, 'storm.json');
  if (!fs.existsSync(src)) { fs.rmSync(out, { force: true }); return; }
  const u = JSON.parse(fs.readFileSync(src, 'utf-8'));
  const urlOf = new Map(files.map(f => [f.slug, f.url]));
  const cats = u.cats.map(c => c.id);
  const r1 = n => Math.round(n * 10) / 10;
  const keep = u.entries.filter(e => urlOf.has(e.id) && cats.includes(e.cat));
  const idx = new Map(keep.map((e, i) => [e.id, i]));
  const data = {
    c: u.cats.map(c => [c.id, ...c.center.map(r1)]),
    // [x, y, z, 大小, 分类序号, 标题, 本站 URL, 主线章节序号+1（0=非主线；判据同 1999site isMainChapter）]
    e: keep.map(e => [...e.pos.map(r1), r1(e.size), cats.indexOf(e.cat), e.title || e.name, urlOf.get(e.id),
      e.cat === '剧情概要' && !e.sub && /^\d\d_/.test(e.name) ? parseInt(e.name, 10) + 1 : 0]),
    l: u.edges.filter(([a, c]) => idx.has(a) && idx.has(c)).map(([a, c]) => [idx.get(a), idx.get(c)]),
  };
  fs.writeFileSync(out, JSON.stringify(data), 'utf-8');
  fs.copyFileSync(path.join(__dirname, 'storm.js'), path.join(DIST_DIR, 'storm.js'));
  console.log(`   暴雨彩蛋：${data.e.length} 星 / ${data.l.length} 星轨`);
}

/* ── 构建主流程（async，因图片像素化用了 sharp） ── */
async function buildAll() {
  const searchDocs = [];
  const loreDocs = [];
  const resolveOfc = ofc.makeResolver(OFC);
  let ofcPages = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.full, 'utf-8');
    const parsed = matter(raw);
    file.meta = parsed.data;

    // Wiki Link → HTML 链接
    let mdBody = processWikiLinks(parsed.content, file.slug);
    // 加粗修复：绕开 marked 在中文/全角标点边界的 flanking 失败
    mdBody = fixCjkBold(mdBody);

    // 组装页面
    const root = relativeRoot(file.url);

    let contentHtml = marked.parse(mdBody);

    // 给 heading 添加 anchor id（基于纯文本内容）
    contentHtml = contentHtml.replace(/<h([1-6])>(.+?)<\/h\1>/g, (match, level, inner) => {
      const plain = inner.replace(/<[^>]+>/g, '');
      const id = plain.toLowerCase().replace(/[^\w一-龥]+/g, '-').replace(/^-|-$/g, '');
      const safeId = id || 'heading-' + Math.random().toString(36).slice(2, 7);
      return `<h${level} id="${safeId}">${inner}</h${level}>`;
    });

    // 行内单品 / 尤提姆图片注入
    const inlineMap = buildInlineImgMap(file, root);
    contentHtml = injectInlineImages(contentHtml, inlineMap);
    // 单品段落：优先用 raw/角色/{name}.md 的原文注入；否则按时装分组现有 ul
    let rawItemsForChar = null;
    if (file.meta?.type === 'character' || file.meta?.type === 'npc') {
      const parts = file.slug.split('/');
      const charName = parts[parts.length - 1];
      rawItemsForChar = loadRawItems(charName);
    }
    contentHtml = injectItemsTabs(contentHtml, inlineMap, rawItemsForChar);

    const title = parsed.data.title || (file.slug === 'index' ? '首页' : file.name);
    const navHtml = buildNav(file.url);
    const breadcrumbs = buildBreadcrumbs(file.slug, root);
    const metaBar = buildMetaBar(parsed.data);
    const galleryData  = buildCharGallery(file, root);
    const storyImgMap  = buildStoryImgMap(file, root);

    // 剧情图行内注入（h3 自动 float-left + {{storyimg:}} 占位符）
    contentHtml = injectStoryImages(contentHtml, storyImgMap);

    // 角色立绘双栏档案编排（置于 H1 与开篇引语之后，与「基础信息」并排）
    contentHtml = injectCharDossier(contentHtml, galleryData);

    // 官方原文对照：按 sources / raw_files 找原文（剧情概要为主，角色页的角色剧情等也适用），注入抽屉并把正文里的原文代号变成链接
    let ofcHtml = '';
    if (file.slug !== 'index') {
      const ents = resolveOfc(parsed.data, file.slug);
      if (ents.length) { ofcHtml = ofc.drawerHtml(ents, root); contentHtml = ofc.linkCodes(contentHtml, ents, root, file.slug.startsWith('剧情概要/')); ofcPages++; }
    }

    let page = template
      .replace(/\{\{title\}\}/g, escapeHtml(title))
      .replace(/\{\{root\}\}/g, root)
      .replace(/\{\{bodyclass\}\}/g, 'px-shut px-enter')
      .replace(/\{\{nav\}\}/g, navHtml)
      .replace(/\{\{breadcrumbs\}\}/g, breadcrumbs)
      .replace(/\{\{content\}\}/g, metaBar + ofcHtml + contentHtml);

    // 写入
    const outPath = path.join(DIST_DIR, file.url);
    ensureDir(path.dirname(outPath));
    fs.writeFileSync(outPath, page, 'utf-8');

    // 收集搜索数据
    const plainText = contentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    searchDocs.push({
      title,
      url: file.url,
      text: plainText.slice(0, 3000), // 限制长度
    });

    // QQ bot 剧情库导出：保留全文与元数据（供 lore.json 使用）
    if (file.slug !== 'index') {
      const meta = parsed.data || {};
      loreDocs.push({
        title,
        url: file.url,
        category: file.slug.includes('/') ? file.slug.split('/')[0] : '其他',
        aliases: Array.isArray(meta.aliases) ? meta.aliases.map(String) : [],
        tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
        updated: meta.updated ? String(meta.updated) : '',
        text: markdownForLore(parsed.content),
      });
    }
  }

  /* ── 生成报纸首页（独立页面） ── */
  const newspaperHtml = await generateNewspaperHome(files);
  const newspaperPage = template
    .replace(/\{\{title\}\}/g, '今日报纸')
    .replace(/\{\{root\}\}/g, '')
    .replace(/\{\{bodyclass\}\}/g, 'px-shut px-enter')
    .replace(/\{\{nav\}\}/g, buildNav('newspaper.html'))
    .replace(/\{\{breadcrumbs\}\}/g, '')
    .replace(/\{\{content\}\}/g, newspaperHtml);
  fs.writeFileSync(path.join(DIST_DIR, 'newspaper.html'), newspaperPage, 'utf-8');

  /* ── 封面首页：站点名 + 圆环菜单/D20 骰子；今日报纸只在掷骰后出现 ── */
  const coverHtml = `<div class="cover-hero">
  <div class="cover-kicker">THE REVERSE: 1999 CHRONICLE</div>
  <h1 class="cover-title">1999剧情Wiki</h1>
  <p class="cover-hint"><a href="newspaper.html">掷出 D20 · 阅读今日报纸 →</a></p>
</div>`;
  const coverPage = template
    .replace(/\{\{title\}\}/g, '首页')
    .replace(/\{\{root\}\}/g, '')
    .replace(/\{\{bodyclass\}\}/g, 'px-home')
    .replace(/\{\{nav\}\}/g, buildNav('index.html'))
    .replace(/\{\{breadcrumbs\}\}/g, '')
    .replace(/\{\{content\}\}/g, coverHtml)
    .replace('<div id="pxOrb"', () => generateHomeSide(files) + '<div id="pxOrb"');
  fs.writeFileSync(path.join(DIST_DIR, 'index.html'), coverPage, 'utf-8');

  /* ── 官方原文页（/official/，Cloudflare Access 保护；不进搜索索引） ── */
  ofc.buildOfficial(OFC, (body, title, url) => {
    const page = template
      .replace(/\{\{title\}\}/g, escapeHtml(title))
      .replace(/\{\{root\}\}/g, relativeRoot(url))
      .replace(/\{\{bodyclass\}\}/g, 'px-shut px-enter ofc-doc')
      .replace(/\{\{nav\}\}/g, buildNav(url))
      .replace(/\{\{breadcrumbs\}\}/g, '')
      .replace(/\{\{content\}\}/g, body);
    const out = path.join(DIST_DIR, url);
    ensureDir(path.dirname(out));
    fs.writeFileSync(out, page, 'utf-8');
  }, DIST_DIR);
  if (OFC.length) console.log(`   官方原文：${OFC.length} 篇，${ofcPages} 个剧情页可对照`);
  else console.log('   官方原文：未找到 raw 剧情文本，跳过');

  /* ── 写入搜索索引 & 复制静态资源 ── */
  fs.writeFileSync(path.join(DIST_DIR, 'search.json'), JSON.stringify(searchDocs), 'utf-8');
  const latestUpdated = loreDocs.map(d => d.updated).filter(Boolean).sort().pop() || '';
  fs.writeFileSync(
    path.join(DIST_DIR, 'lore.json'),
    JSON.stringify({
      site: 'https://1999.fivood.com',
      version: latestUpdated,
      updatedAt: latestUpdated,
      generatedAt: new Date().toISOString(),
      docs: loreDocs,
    }),
    'utf-8'
  );
  fs.copyFileSync(CSS_PATH, path.join(DIST_DIR, 'style.css'));
  fs.copyFileSync(PIXEL_CSS_PATH, path.join(DIST_DIR, 'pixel.css'));
  fs.copyFileSync(path.join(__dirname, 'orb.css'), path.join(DIST_DIR, 'orb.css'));
  if (fs.existsSync(path.join(__dirname, 'die3d.js'))) {
    fs.copyFileSync(path.join(__dirname, 'die3d.js'), path.join(DIST_DIR, 'die3d.js'));
  }
  if (fs.existsSync(path.join(__dirname, 'babel.js'))) {
    fs.copyFileSync(path.join(__dirname, 'babel.js'), path.join(DIST_DIR, 'babel.js'));
  }
  const vendorSrcDir = path.join(__dirname, 'vendor');
  if (fs.existsSync(vendorSrcDir)) {
    const vendorDistDir = path.join(DIST_DIR, 'vendor');
    ensureDir(vendorDistDir);
    for (const f of fs.readdirSync(vendorSrcDir)) {
      if (/\.js$/i.test(f)) fs.copyFileSync(path.join(vendorSrcDir, f), path.join(vendorDistDir, f));
    }
  }
  const uiSrcDir = path.join(__dirname, 'ui');
  if (fs.existsSync(uiSrcDir)) {
    const uiDistDir = path.join(DIST_DIR, 'ui');
    ensureDir(uiDistDir);
    for (const f of fs.readdirSync(uiSrcDir)) {
      if (/\.(png|webp|jpg|svg)$/i.test(f)) fs.copyFileSync(path.join(uiSrcDir, f), path.join(uiDistDir, f));
    }
  }
  await flushImgJobs();
  buildStorm();
  buildL2dPages();

  console.log(`✅ 构建完成：${files.length} 个页面 → ${DIST_DIR}`);
  console.log(`   搜索索引：${searchDocs.length} 条；剧情导出：${loreDocs.length} 篇`);
}

buildAll().catch(err => { console.error('❌ 构建出错：', err); process.exit(1); });
