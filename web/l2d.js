/* L2D 预览页（/l2d/<角色>.html）：渲染库与模型只在这里按需加载。
   渲染逻辑移植自 E:\game-cn\re1999\live2d_web\index.html；数据由 build.js 的 buildL2dPages 注入 #l2d */
(function () {
  const root = document.getElementById('l2d');
  if (!root) return;
  const BASE = root.dataset.base, MODELS = JSON.parse(root.dataset.models);
  const $ = s => root.querySelector(s);
  const stage = $('.l2d-stage'), msg = $('.l2d-msg');
  let app = null, model = null, hidden = new Set(), fitScale = 1, seq = 0;

  /* 拼音动作名 → 中文；这里没有的先用导出时给的译名，再没有就保留拼音 */
  const CN = Object.fromEntries((`idle默认 balei芭蕾 zhandou战斗 hudun护盾 chaoxiao嘲笑 gaoao高傲 haixiu害羞 biyanxiao闭眼笑 moai摸头 yuyue愉悦 ganga尴尬 shengqi生气 nanguo难过 kaixin开心 chijing惊讶 jingya惊讶 biyan闭眼 pingjing平静 yansu严肃 daxiao大笑 xingfen兴奋 chensi沉思 chaofeng嘲讽 renzhen认真 sashuang飒爽 sisuo瑟缩 buxie不屑 yanwu烟雾 duijing对镜 woquan握拳 pifeng披风 baoxiong抱胸
    weixiao微笑 yihuo疑惑 deyi得意 haoqi好奇 liaofa撩发 shenshou伸手 liulei流泪 jinzhang紧张 zixin自信 zhaoji着急 shiwang失望 wuzui捂嘴 jiaxiao假笑 bushuang不爽 jingkong惊恐 yangtou仰头 fangsong放松 shiluo失落 hejiu喝酒 huangzhang慌张 waitou歪头 huanghu恍惚 guancha观察 beishou背手 baishou摆手 lengjing冷静 huainian怀念 lengmo冷漠 fadai发呆 changge唱歌 naotou挠头 naobozi挠脖子 qidao祈祷 buyue不悦 xingli行礼 tongku痛苦 chenmo沉默 xuruo虚弱 mangran茫然 kuxiao苦笑 lengxiao冷笑 huaixiao坏笑 chiyi迟疑 haqian哈欠 dahaqian打哈欠 wenhou问候 moxiaba摸下巴 sajiao撒娇 taitou抬头 ditou低头 yiwai意外 zhenjing震惊 wuyu无语 kongju恐惧 jushou举手 wunai无奈 guzhang鼓掌 anfu安抚 shangxin伤心 jilu记录 zhayan眨眼 taozui陶醉 yanjiang演讲 sinian思念 xiyue喜悦 zhize指责 qianxun谦逊 yincha饮茶`
    ).split(/\s+/).map(x => x.match(/^([a-z]+)(.+)$/).slice(1)));
  const cn = k => { const m = k.match(/^([a-z]+)(\d*)$/); return m && CN[m[1]] && CN[m[1]] + (m[2] && ' ' + m[2]); };
  function labels(items) {
    const seen = {};
    return items.map(it => {
      const stem = it.name.replace(/^[bte]_/, ''), key = stem.replace(/_bizui$/, '');
      let t = cn(key) || (it.label && !/^[bte]_/.test(it.label) ? it.label : key);
      if (key !== stem) t += '（闭嘴）';
      seen[t] = (seen[t] || 0) + 1;
      return seen[t] > 1 ? `${t} ${seen[t]}` : t;
    });
  }

  function say(text, retry) {
    msg.hidden = !text;
    msg.textContent = text || '';
    if (!retry) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'l2d-btn'; b.textContent = '重试'; b.onclick = retry;
    msg.append(document.createElement('br'), b);
  }
  const script = src => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('渲染库加载失败：' + src)); };
    document.head.appendChild(s);
  });
  const json = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };

  async function boot() {
    if (!window.Live2DCubismCore) await script(BASE + 'lib/live2dcubismcore.min.js');
    if (!window.PIXI) await script(BASE + 'lib/pixi.min.js');
    if (!PIXI.live2d) await script(BASE + 'lib/cubism4.min.js');
    if (app) return;
    if (!PIXI.utils.isWebGLSupported()) throw new Error('当前浏览器未启用 WebGL，无法显示 L2D。');
    PIXI.live2d.config.sound = false;
    PIXI.live2d.config.preserveExpressionOnMotion = true;
    app = new PIXI.Application({ view: $('canvas'), resizeTo: stage, backgroundAlpha: 0, antialias: true,
      autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2) });
    new ResizeObserver(() => { app.resize(); fit(); }).observe(stage);
  }

  /* 按实际可见网格的屏幕包围盒缩放居中（画布尺寸含大量留白，不能直接用） */
  function fitOnce() {
    app.render();
    const im = model.internalModel, cm = im.coreModel, dm = im.drawingMatrix;
    const vw = stage.clientWidth, vh = stage.clientHeight;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0, n = im.getDrawableIDs().length; i < n; i++) {
      if (hidden.has(i) || cm.getDrawableOpacity(i) < 0.05) continue;
      const v = cm.getDrawableVertices(i);
      for (let k = 0; k + 1 < v.length; k += 2) {
        const x = ((dm.a * v[k] - dm.c * v[k + 1] + dm.tx) * 0.5 + 0.5) * vw;
        const y = (0.5 - (dm.b * v[k] - dm.d * v[k + 1] + dm.ty) * 0.5) * vh;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
    if (!(x1 - x0 > 1 && y1 - y0 > 1)) return;
    const r = Math.min(vw * 0.92 / (x1 - x0), vh * 0.94 / (y1 - y0));
    fitScale = model.scale.x * r;
    model.position.set(vw / 2 + (model.x - (x0 + x1) / 2) * r, vh / 2 + (model.y - (y0 + y1) / 2) * r);
    model.scale.set(fitScale);
  }
  function fit() { if (model && stage.clientWidth) { fitOnce(); fitOnce(); } }
  function zoom(f, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
    if (!model) return;
    const s = Math.min(Math.max(model.scale.x * f, fitScale * 0.4), fitScale * 8), r = s / model.scale.x;
    model.position.set(cx - (cx - model.x) * r, cy - (cy - model.y) * r);
    model.scale.set(s);
  }

  const press = (box, btn) => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === btn));
  const clearMotion = () => ['body', 'face'].forEach(k => press($(`[data-box=${k}]`), null));
  function buttons(kind, items, onclick) {
    const box = $(`[data-box=${kind}]`), names = labels(items);
    box.replaceChildren(...items.map((it, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'l2d-btn'; b.textContent = names[i]; b.title = it.name;
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => onclick(it, i, b, box);
      return b;
    }));
    box.closest('details').hidden = !items.length;
  }
  function play(group, i, btn) {
    if (!model) return;
    clearMotion();
    if (btn) press(btn.parentNode, btn);
    model.motion(group, i, 3);   // 3 = FORCE，连点可随时打断；播完自动回待机
  }
  function idle() {
    if (!model) return;
    const mm = model.internalModel.motionManager;
    mm.stopAllMotions(); mm.startRandomMotion('Idle', 1); clearMotion();
  }

  async function show(idx) {
    const my = ++seq, m = MODELS[idx], dir = `${BASE}${m.key}/`;
    press($('.l2d-skins'), $('.l2d-skins').children[idx]);
    say(`正在加载“${m.skin}”（约 ${m.mb} MB）……`);
    if (model) { model.destroy({ children: true, texture: true, baseTexture: true }); model = null; }
    ['expr', 'body', 'face'].forEach(k => $(`[data-box=${k}]`).replaceChildren());
    try {
      await boot();
      const { model3, files, meta, hide } = await json(dir + 'data.json');
      /* 动作与表情都打包在 data.json 里，播放到时再转成 blob 地址交给播放器 */
      const settings = new PIXI.live2d.Cubism4ModelSettings({ ...model3, url: dir + 'model3.json' });
      const resolve = settings.resolveURL.bind(settings), blobs = {};
      settings.resolveURL = f => files[f] ? (blobs[f] ||= URL.createObjectURL(new Blob([JSON.stringify(files[f])]))) : resolve(f);
      const next = await PIXI.live2d.Live2DModel.from(settings, { autoInteract: false, motionPreload: 'NONE' });
      next.once('destroy', () => Object.values(blobs).forEach(u => URL.revokeObjectURL(u)));
      if (my !== seq) { next.destroy({ children: true, texture: true, baseTexture: true }); return; }
      const im = next.internalModel, mm = im.motionManager;

      /* 骨骼追踪用的辅助网格（bone*）不是美术部件，每帧绘制前置为透明 */
      hidden = new Set(hide || []);
      const opacity = im.coreModel._model.drawables.opacities, draw = im.draw.bind(im);
      im.draw = gl => { hidden.forEach(i => { opacity[i] = 0; }); draw(gl); };

      const load = mm.loadMotion.bind(mm);
      mm.loadMotion = (g, i) => load(g, i).then(mo => { if (mo && g === 'Idle') mo.setIsLoop(true); return mo; });
      await mm.loadMotion('Idle', 0);
      if (my !== seq) { next.destroy({ children: true, texture: true, baseTexture: true }); return; }

      model = next;
      model.anchor.set(0.5, 0.5);
      model.scale.set(Math.min(stage.clientWidth / im.width, stage.clientHeight / im.height) * 0.7);
      model.position.set(stage.clientWidth / 2, stage.clientHeight / 2);
      app.stage.addChild(model);
      mm.startRandomMotion('Idle', 1);
      fit();

      buttons('expr', meta.exprNames.map(name => ({ name })), (it, i, b, box) => { model.expression(it.name); press(box, b); });
      buttons('body', meta.bodyItems, (it, i, b) => play('Body', i, b));
      buttons('face', meta.faceItems, (it, i, b) => play('FaceMotion', i, b));
      say('');
    } catch (e) {
      /* PIXI 会缓存加载失败的贴图，不清掉的话重试永远失败 */
      if (window.PIXI) for (const k of Object.keys(PIXI.utils.TextureCache)) if (k.startsWith(dir)) PIXI.utils.TextureCache[k].destroy(true);
      if (my !== seq) return;
      console.warn('L2D 加载失败', e);
      say(/WebGL/.test(e.message) ? e.message : `“${m.skin}”加载失败，可能是网络中断或模型文件缺失。`, () => show(idx));
    }
  }

  /* 控件 */
  const act = {
    idle,
    random() { const n = $('[data-box=body]').children; if (n.length) n[Math.floor(Math.random() * n.length)].click(); },
    noexpr() {
      const em = model && model.internalModel.motionManager.expressionManager;
      if (!em) return;
      em.currentExpression = null; em.reserveExpressionIndex = -1; em.stopAllExpressions();
      press($('[data-box=expr]'), null);
    },
    in: () => zoom(1.25), out: () => zoom(0.8), fit,
  };
  root.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act[b.dataset.act](); });
  $('.l2d-skins').replaceChildren(...MODELS.map((m, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'l2d-btn'; b.textContent = m.skin; b.onclick = () => { history.replaceState(null, '', '?skin=' + encodeURIComponent(m.skin)); show(i); };
    return b;
  }));

  /* 指针：移动 = 视线跟随，鼠标拖动 = 平移，点击 = 随机动作，滚轮 = 缩放。
     触屏竖向滑动留给页面滚动（CSS touch-action），缩放用按钮 */
  const view = $('canvas');
  let down = null;
  const at = e => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  view.addEventListener('pointerdown', e => {
    if (e.button || !model) return;
    down = { x: e.clientX, y: e.clientY, mx: model.x, my: model.y, moved: false };
    if (e.pointerType === 'mouse') view.setPointerCapture(e.pointerId);
  });
  view.addEventListener('pointermove', e => {
    if (!model) return;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
    if (down && down.moved && e.pointerType === 'mouse') model.position.set(down.mx + e.clientX - down.x, down.my + e.clientY - down.y);
    else model.focus(...at(e));
  });
  view.addEventListener('pointerup', () => { if (down && !down.moved) act.random(); down = null; });
  view.addEventListener('pointercancel', () => { down = null; });
  view.addEventListener('dblclick', fit);
  view.addEventListener('wheel', e => { if (model) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0012), ...at(e)); } }, { passive: false });

  show(Math.max(0, MODELS.findIndex(m => m.skin === new URLSearchParams(location.search).get('skin'))));
})();
