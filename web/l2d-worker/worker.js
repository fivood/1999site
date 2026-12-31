/**
 * l2d.fivood.com：从 R2 取 L2D 模型与渲染库，只回应本站页面发起的请求（防盗链）。
 * 只挡别站引用和直接打开链接；伪造请求头仍可下载，要真正限制得上 Cloudflare Access。
 * 部署：cd web/l2d-worker && wrangler deploy
 */
const ORIGINS = ['https://1999.fivood.com', 'https://1999site.pages.dev'];

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin');   // 预览页的脚本、贴图、数据都以 CORS 方式请求，必带 Origin
    if (!ORIGINS.includes(origin)) return new Response('Forbidden', { status: 403, headers: { Vary: 'Origin' } });
    const headers = new Headers({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin' });
    if (req.method !== 'GET') return new Response(null, { status: 405, headers });
    const obj = await env.BUCKET.get(new URL(req.url).pathname.slice(1), { onlyIf: req.headers });
    if (!obj) return new Response('Not Found', { status: 404, headers });
    obj.writeHttpMetadata(headers);
    headers.set('ETag', obj.httpEtag);
    headers.set('Cache-Control', 'public, max-age=604800');
    if (!obj.body) return new Response(null, { status: 304, headers });
    return new Response(obj.body, { headers, encodeBody: headers.has('Content-Encoding') ? 'manual' : 'automatic' });
  },
};
