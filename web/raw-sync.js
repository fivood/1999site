#!/usr/bin/env node
/**
 * 把 raw/ 下的剧情与对白文本（.md）同步到私有仓库 fivood/1999site-raw 的本地克隆。
 * 用法：node web/raw-sync.js <克隆目录>   然后在克隆目录里 git add/commit/push。
 * 只复制、覆盖，不删除目标里多出的文件。目录表与 web/official.js 共用。
 */
const fs = require('fs');
const path = require('path');
const { TEXT_DIRS } = require('./official');

const target = process.argv[2];
if (!target || !fs.existsSync(path.join(target, '.git'))) {
  console.error('用法：node web/raw-sync.js <1999site-raw 的本地克隆目录>');
  process.exit(1);
}
const RAW = path.join(__dirname, '..', 'raw');
let copied = 0, same = 0;
function sync(rel) {
  const src = path.join(RAW, rel);
  for (const name of fs.readdirSync(src)) {
    const r = path.join(rel, name), s = path.join(RAW, r), d = path.join(target, r);
    if (fs.statSync(s).isDirectory()) { sync(r); continue; }
    if (!name.endsWith('.md')) continue;
    const buf = fs.readFileSync(s);
    if (fs.existsSync(d) && buf.equals(fs.readFileSync(d))) { same++; continue; }
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.writeFileSync(d, buf);
    copied++;
  }
}
for (const d of TEXT_DIRS) if (fs.existsSync(path.join(RAW, d))) sync(d);
console.log(`同步完成：更新 ${copied} 个，未变 ${same} 个 → ${target}`);
