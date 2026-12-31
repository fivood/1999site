#!/usr/bin/env node
/**
 * 把 export_live2d_web.py 导出的模型压成网页用的包，供上传 R2。
 * 用法：node web/l2d-pack.js <导出目录，含 models/ 与 lib/> <输出目录>
 * 只处理 l2d.json 里登记的模型，并把每套的下载体积（MB）写回 l2d.json。输出：
 *   <key>/data.json.gz   model3 + 动作 + 表情 + 按钮元数据 + 需隐藏的网格
 *   <key>/model.moc3.gz  <key>/texture_N.webp   lib/*.js.gz
 *   upload-*.json        wrangler r2 bulk put 的清单，按响应头分三份（*.gz 的键名去掉 .gz，上传时带 content-encoding: gzip）
 * 上传：wrangler r2 bulk put <桶> --remote --filename upload-json.json --ct application/json --ce gzip
 *       … upload-js.json --ct text/javascript --ce gzip ； upload-moc.json --ct application/octet-stream --ce gzip ； upload-webp.json --ct image/webp
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), sharp = require('sharp');
const [src, out] = process.argv.slice(2);
if (!src || !out || !fs.existsSync(path.join(src, 'models'))) { console.error('用法：node web/l2d-pack.js <导出目录> <输出目录>'); process.exit(1); }
const LIST = path.join(__dirname, 'l2d.json');
const list = JSON.parse(fs.readFileSync(LIST, 'utf-8'));
const up = { json: [], js: [], moc: [], webp: [] };
const json = f => JSON.parse(fs.readFileSync(f, 'utf-8'));
function put(kind, key, buf, gz) {
  const file = path.join(out, key + (gz ? '.gz' : ''));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const data = gz ? zlib.gzipSync(buf, { level: 9 }) : buf;
  fs.writeFileSync(file, data);
  up[kind].push({ key, file: path.resolve(file) });
  return data.length;
}

async function pack(m) {
  const dir = path.join(src, 'models', m.key), model3 = json(path.join(dir, 'model3.json')), ref = model3.FileReferences;
  let size = 0;
  ref.Textures = await Promise.all(ref.Textures.map(async (t, i) => {
    // exact：保留全透明像素的颜色，否则部件边缘采样时会出杂色
    const buf = await sharp(path.join(dir, t)).webp({ quality: 90, alphaQuality: 100, exact: true, smartSubsample: true }).toBuffer();
    size += put('webp', `${m.key}/texture_${i}.webp`, buf);
    return `texture_${i}.webp`;
  }));
  size += put('moc', `${m.key}/model.moc3`, fs.readFileSync(path.join(dir, ref.Moc)), true);
  const files = {};
  for (const { File } of [...ref.Expressions, ...Object.values(ref.Motions).flat()]) files[File] = json(path.join(dir, File));
  size += put('json', `${m.key}/data.json`, JSON.stringify({ model3, files, meta: json(path.join(dir, 'motions_meta.json')),
    hide: json(path.join(dir, 'viewer_config.json')).hideDrawableIndices }), true);
  m.mb = Math.max(1, Math.round(size / 1048576));
  return size;
}

(async () => {
  for (const f of fs.readdirSync(path.join(src, 'lib'))) put('js', `lib/${f}`, fs.readFileSync(path.join(src, 'lib', f)), true);
  const todo = list.filter(m => fs.existsSync(path.join(src, 'models', m.key, 'model3.json')));
  let total = 0, next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < todo.length) { const n = await pack(todo[next++]); total += n; } }));
  for (const [k, v] of Object.entries(up)) fs.writeFileSync(path.join(out, `upload-${k}.json`), JSON.stringify(v));
  fs.writeFileSync(LIST, '[\n' + list.map(m => '  ' + JSON.stringify(m)).join(',\n') + '\n]\n');
  console.log(`打包 ${todo.length}/${list.length} 套，共 ${(total / 1048576).toFixed(0)} MB，${Object.values(up).flat().length} 个文件`);
})();
