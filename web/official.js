/**
 * 官方原文：把 raw/ 下的剧情与对白文本渲染成 /official/ 下的对照页，
 * 并为剧情概要页解析出对应的原文列表（供“原文对照”抽屉使用）。
 *
 * 原文文本不入本仓库（.gitignore），线上构建时从私有仓库 fivood/1999site-raw 拉取；
 * 拉不到时 scanOfficial() 返回空，站点照常构建，只是没有原文页。
 * /official/* 由 Cloudflare Access 保护；原文不进 search.json。
 */
const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');
const { marked } = require('marked');

const RAW_DIR = path.join(__dirname, '..', 'raw');
// 私有仓库同步的就是这些目录（web/raw-sync.js 共用此表）
const TEXT_DIRS = ['主线故事', '活动剧情', '角色剧情', '轶事', '小径', '黄昏的音序', '无声综合征',
  '山麓的回音', '第三扇门', '雨前漫游指南', 'H5活动', '沙盘解构', '签到记录'];

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const codeOf = stem => stem.split(/\s/)[0];          // “ASD-01 一场恶梦” → ASD-01
const numTail = s => { const m = String(s).match(/^(.*?)(\d+)$/); return m ? [m[1], +m[2]] : null; };

function walk(dir, rel, out) {
  for (const name of fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }))) {
    const full = path.join(dir, name), r = rel ? `${rel}/${name}` : name;
    if (fs.statSync(full).isDirectory()) walk(full, r, out);
    else if (name.endsWith('.md')) out.push(r);
  }
}

/** 扫描原文；返回 [{rel, dir, stem, code, title, url, full}] */
function scanOfficial() {
  const list = [];
  for (const d of TEXT_DIRS) {
    const full = path.join(RAW_DIR, d);
    if (!fs.existsSync(full)) continue;
    const rels = [];
    walk(full, d, rels);
    for (const rel of rels) {
      const stem = path.basename(rel, '.md');
      list.push({ rel, dir: path.dirname(rel), stem, code: codeOf(stem),
        url: `official/${rel.slice(0, -3)}.html`, full: path.join(RAW_DIR, rel) });
    }
  }
  return list;
}

/** 剧情概要页 → 原文条目（按 sources / raw_files 解析；主线章节按编号兜底） */
function makeResolver(list) {
  const byCode = new Map(), byPath = new Map(), byDir = new Map();
  for (const e of list) {
    (byCode.get(e.code) || byCode.set(e.code, []).get(e.code)).push(e);
    byPath.set(e.rel.slice(0, -3), e);
    for (let d = e.dir; d && d !== '.'; d = path.dirname(d)) (byDir.get(d) || byDir.set(d, []).get(d)).push(e);
  }
  const range = (prefix, lo, hi, dir) => list.filter(e => {
    if (dir && !e.rel.startsWith(dir + '/')) return false;
    const t = numTail(e.code);
    return t && t[0] === prefix && t[1] >= lo && t[1] <= hi;
  });
  const one = tok => {
    tok = tok.trim().replace(/^raw\//, '');
    const m = tok.match(/^(.+?)\s*(?:~|\.\.)\s*(.+)$/);
    if (m) {
      const left = m[1], dir = left.includes('/') ? path.dirname(left) : '';
      const a = numTail(codeOf(path.basename(left))), b = numTail(m[2].trim());
      if (a && b && (b[0] === '' || b[0] === a[0] || b[0].endsWith(a[0]))) {
        const hit = range(a[0], a[1], b[1], dir);
        if (hit.length) return hit;
      }
      return byDir.get(dir) || [];
    }
    return byDir.get(tok) || (byPath.has(tok) ? [byPath.get(tok)] : null) || byCode.get(tok) || [];
  };
  return function resolve(meta, slug) {
    let toks = [].concat(meta.raw_files || [], meta.sources || []).map(String);
    const out = [];
    const cnt = p => toks.filter(t => numTail(t)?.[0] === p).length;
    // 同前缀恰好只有相邻两项（如 "15TH-01","15TH-21"）视为区间；三项以上是逐篇列举
    for (let i = 0; i < toks.length; i++) {
      const a = numTail(toks[i]), b = numTail(toks[i + 1] || '');
      if (a && b && a[0] && a[0] === b[0] && cnt(a[0]) === 2 && byCode.has(toks[i]) && b[1] > a[1]) {
        out.push(...range(a[0], a[1], b[1])); i++; continue;
      }
      out.push(...one(toks[i]));
    }
    const ch = slug.match(/^剧情概要\/(\d\d)_/);
    if (ch) {
      const n = +ch[1], ord = n === 0 ? '序章' : n === 1 ? '1ST' : n === 2 ? '2ND' : n === 3 ? '3RD' : `${n}TH`;
      for (const p of [ord, `${n}SP`]) out.push(...list.filter(e => e.dir.startsWith('主线故事') && numTail(e.code)?.[0] === p + '-'));
    }
    const base = slug.split('/').pop();
    if (!out.length && byDir.has(base)) out.push(...byDir.get(base));   // 词条名与原文目录同名（沙盘解构等）
    return [...new Map(out.map(e => [e.rel, e])).values()];
  };
}

/** 原文对照抽屉（注入剧情概要页）；正文里出现的原文代号顺便变成链接 */
function drawerHtml(entries, root) {
  const groups = new Map();
  for (const e of entries) (groups.get(e.dir) || groups.set(e.dir, []).get(e.dir)).push(e);
  let list = '';
  for (const [dir, es] of groups) {
    list += `<div class="ofc-group">${esc(dir)}</div>`;
    for (const e of es) list += `<button type="button" class="ofc-item" data-ofc="${root}${encodeURI(e.url)}">${esc(e.title || e.stem)}</button>`;
  }
  return `<div class="ofc-bar"><button type="button" class="ofc-open" data-ofc="${root}${encodeURI(entries[0].url)}">原文对照 · ${entries.length} 篇</button></div>`
    + `<aside class="ofc-drawer" id="ofcDrawer" hidden><div class="ofc-head"><span>官方原文</span>`
    + `<button type="button" class="ofc-list-toggle" aria-label="篇目">☰</button><button type="button" class="ofc-close" aria-label="关闭">✕</button></div>`
    + `<div class="ofc-body"><nav class="ofc-list">${list}</nav><iframe class="ofc-frame" title="官方原文"></iframe></div></aside>`;
}

function linkCodes(html, entries, root, sections = false) {
  const map = new Map(entries.map(e => [e.code, e]));
  const codes = [...map.keys()].filter(c => /\d/.test(c)).sort((a, b) => b.length - a.length);
  if (!codes.length) return html;
  const a = (e, text) => `<a class="ofc-link" href="${root}${encodeURI(e.url)}" data-ofc="${root}${encodeURI(e.url)}">${text}</a>`;
  const re = new RegExp(`(?<![\\w-])(${codes.map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w.-]*\\d)`, 'g');
  // 剧情概要页正文多写“第 N 节”“间章·第 N 节”：按本页最常见的编号前缀（及 SP 前缀）对到原文
  const cnt = new Map();
  for (const e of entries) { const t = numTail(e.code); if (t && t[0]) cnt.set(t[0], (cnt.get(t[0]) || 0) + 1); }
  const pre = [...cnt.keys()].sort((x, y) => cnt.get(y) - cnt.get(x));
  const main = pre.find(p => !/SP-$/.test(p)), sp = pre.find(p => /SP-$/.test(p));
  const nth = (p, n) => p && entries.find(e => { const t = numTail(e.code); return t && t[0] === p && t[1] === n; });
  let inA = 0;
  return html.split(/(<[^>]+>)/).map(part => {
    if (part.startsWith('<')) { if (/^<a[\s>]/i.test(part)) inA++; else if (/^<\/a>/i.test(part)) inA--; return part; }
    if (inA) return part;
    part = part.replace(re, c => a(map.get(c), c));
    if (sections) part = part.replace(/(?<!章)(间章·)?第\s*(\d+)\s*节/g, (m, isSp, n) => { const e = nth(isSp ? sp : main, +n); return e ? a(e, m) : m; });
    return part;
  }).join('');
}

/** 渲染全部原文页 + /official/ 分类索引；render(content, title, url) 由 build.js 套模板 */
function buildOfficial(list, render, distDir) {
  if (!list.length) return;
  const byDir = new Map();
  for (const e of list) (byDir.get(e.dir) || byDir.set(e.dir, []).get(e.dir)).push(e);
  for (const [, es] of byDir) es.forEach((e, i) => {
    const txt = fs.readFileSync(e.full, 'utf-8');
    let parsed;
    try { parsed = matter(txt); }
    catch { parsed = { data: {}, content: txt.replace(/^---[\s\S]*?\n---\s*\n/, '') }; }  // 个别抓取文件 front matter 不规范
    const m = parsed.data, prev = es[i - 1], next = es[i + 1];
    const src = [m.source_url && `<a href="${esc(m.source_url)}" rel="noopener" target="_blank">灰机 wiki</a>`,
      m.source && esc(m.source), m.extracted_at && `录入 ${esc(m.extracted_at)}`].filter(Boolean).join(' · ');
    const nav = `<nav class="ofc-pager">${prev ? `<a href="${encodeURI(path.basename(prev.url))}">← ${esc(prev.title || prev.stem)}</a>` : '<span></span>'}`
      + `<a href="${encodeURI(path.relative(path.dirname(e.url), 'official/index.html').replace(/\\/g, '/'))}">官方原文目录</a>`
      + `${next ? `<a href="${encodeURI(path.basename(next.url))}">${esc(next.title || next.stem)} →</a>` : '<span></span>'}</nav>`;
    const body = `<div class="ofc-page"><p class="ofc-meta">官方原文 · ${esc(e.dir)}${src ? ' · ' + src : ''}</p>`
      + marked.parse(parsed.content) + nav + '</div>';
    render(body, e.title || e.stem, e.url);
  });
  let idx = '<h1>官方原文</h1><p class="ofc-meta">游戏内剧情与对白原文，供与剧情概要对照。按目录排列。</p>';
  for (const [dir, es] of byDir) {
    idx += `<h2 id="${esc(dir)}">${esc(dir)}</h2><ul class="ofc-index">`
      + es.map(e => `<li><a href="${encodeURI(e.url.slice('official/'.length))}">${esc(e.title || e.stem)}</a></li>`).join('') + '</ul>';
  }
  render(idx, '官方原文', 'official/index.html');
}

/** 给条目补标题（front matter title，否则文件名）；scan 后调用一次 */
function loadTitles(list) {
  for (const e of list) {
    const head = fs.readFileSync(e.full, 'utf-8').slice(0, 600);
    const t = head.match(/^title:\s*"?(.+?)"?\s*$/m), sc = head.match(/^scene:\s*"?(.+?)"?\s*$/m);
    const name = t && t[1] !== e.stem ? t[1] : sc ? sc[1] : '';
    e.title = name ? `${e.code} ${name.replace(e.code, '').trim()}`.trim() : e.stem;
  }
  return list;
}

module.exports = { TEXT_DIRS, scanOfficial, loadTitles, makeResolver, drawerHtml, linkCodes, buildOfficial };
