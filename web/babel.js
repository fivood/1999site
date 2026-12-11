/* ══════════════════════════════════════════════════════════════
   巴别图书馆 · THE LIBRARY OF BABEL (Three.js 真实 3D 场景)
   - 低饱和黑灰单色建筑与黑-灰皮革书卷 + 亮灰-白书脊轮廓（emissiveMap）
   - 空中漂浮 16 种经典炼金术矢量符号（自定义 Shader 点精灵图集）
   - 彩蛋联动：抽到/进入「塞梅尔维斯」或「瓦伦缇娜」词条时，背景中央书卷轮廓
     转为血红，穹井亮起血月与深绯月光氛围
   ══════════════════════════════════════════════════════════════ */

let THREE = null;

/* 判断文本是否命中塞梅尔维斯 / 瓦伦缇娜 */
function isBloodMoonTarget(str) {
  if (!str) return false;
  return /塞梅尔维斯|瓦伦缇娜|semmelweis|valentina/i.test(str);
}

/* ── 程序化低饱和材质生成 ── */
function makeWoodTexture(baseHex, grainHex) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.05 + Math.random() * 0.10;
    ctx.fillRect(Math.random() * 256, 0, 1 + Math.random() * 3, 256);
  }
  ctx.globalAlpha = 0.09;
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = '#050506';
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStoneTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#1b1b1d';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = 20 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v},${v + 1})`;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 4, 2 + Math.random() * 3);
  }
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = '#0d0d0f';
  ctx.lineWidth = 1.5;
  for (let r = 0; r < 8; r++) {
    const y = r * 32;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    const off = (r % 2) * 32;
    for (let c = 0; c < 4; c++) {
      const x = (c * 64 + off) % 256;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 书脊主贴图（低饱和黑灰皮纹，乘以实例黑白灰色） */
function makeBookBaseTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#d8dadf';
  ctx.fillRect(0, 0, 64, 128);
  const g = ctx.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.42)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.06)');
  g.addColorStop(0.78, 'rgba(0,0,0,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0.46)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 书卷发光轮廓贴图（emissiveMap）：四边细锐亮灰-白轮廓线 + 书脊横棱，血月时整体染成血红 */
function makeBookOutlineEmissiveMap() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 128, 256);

  /* 四周锐利轮廓线 */
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, 123, 251);

  /* 内侧极细微装帧线与书脊压棱 */
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 108, 236);
  const bands = [36, 48, 208, 220];
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  for (const y of bands) ctx.fillRect(10, y, 108, 2.5);

  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  return tex;
}

/* 柔和灯光光晕贴图（白底径向渐变，由 SpriteMaterial.color 动态染成冷月灰白或血月绯红） */
function makeLampHaloTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(0.24, 'rgba(255, 255, 255, 0.42)');
  g.addColorStop(0.58, 'rgba(255, 255, 255, 0.10)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

/* ── 4x4 矢量炼金术符号图集（纯 Canvas 几何绘制，绝不依赖系统字库、绝无方块字） ──
   16 个经典炼金术符号：火、水、气、土、太阳、新月、水银、金星、火星、硫磺、
   盐、哲人石、以太、升华、坩埚、星芒 */
function makeAlchemyAtlas() {
  const CELL = 128;
  const cv = document.createElement('canvas');
  cv.width = CELL * 4;
  cv.height = CELL * 4;
  const ctx = cv.getContext('2d');

  const drawSym = (idx, fn) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    ctx.save();
    ctx.translate(col * CELL + CELL / 2, row * CELL + CELL / 2);
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(255, 255, 255, 0.55)';
    ctx.shadowBlur = 7;
    fn(ctx);
    ctx.restore();
  };

  const triUp = (c, r) => {
    c.beginPath();
    c.moveTo(0, -r);
    c.lineTo(r * 0.88, r * 0.72);
    c.lineTo(-r * 0.88, r * 0.72);
    c.closePath();
    c.stroke();
  };
  const triDown = (c, r) => {
    c.beginPath();
    c.moveTo(0, r);
    c.lineTo(r * 0.88, -r * 0.72);
    c.lineTo(-r * 0.88, -r * 0.72);
    c.closePath();
    c.stroke();
  };
  const circ = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); };
  const line = (c, x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };

  /* 0: 火 Fire */
  drawSym(0, (c) => triUp(c, 38));
  /* 1: 水 Water */
  drawSym(1, (c) => triDown(c, 38));
  /* 2: 气 Air */
  drawSym(2, (c) => { triUp(c, 38); line(c, -28, -4, 28, -4); });
  /* 3: 土 Earth */
  drawSym(3, (c) => { triDown(c, 38); line(c, -28, 4, 28, 4); });
  /* 4: 太阳 / 金 Sun */
  drawSym(4, (c) => { circ(c, 0, 0, 34); c.beginPath(); c.arc(0, 0, 5.5, 0, Math.PI * 2); c.fill(); });
  /* 5: 月亮 / 银 Moon */
  drawSym(5, (c) => {
    c.beginPath();
    c.arc(6, 0, 32, Math.PI * 0.32, Math.PI * 1.68, false);
    c.arc(-8, 0, 26, Math.PI * 1.60, Math.PI * 0.40, true);
    c.stroke();
  });
  /* 6: 盐 Salt */
  drawSym(6, (c) => { circ(c, 0, 0, 33); line(c, -33, 0, 33, 0); });
  /* 7: 硫磺 Sulfur */
  drawSym(7, (c) => { triUp(c, 24); line(c, 0, 17, 0, 44); line(c, -16, 31, 16, 31); });
  /* 8: 水银 Mercury */
  drawSym(8, (c) => {
    circ(c, 0, -2, 18);
    c.beginPath(); c.arc(0, -28, 14, Math.PI * 0.15, Math.PI * 0.85, false); c.stroke();
    line(c, 0, 16, 0, 44); line(c, -14, 30, 14, 30);
  });
  /* 9: 金星 / 铜 Venus */
  drawSym(9, (c) => { circ(c, 0, -12, 20); line(c, 0, 8, 0, 40); line(c, -15, 25, 15, 25); });
  /* 10: 火星 / 铁 Mars */
  drawSym(10, (c) => { circ(c, -8, 10, 20); line(c, 6, -4, 30, -28); line(c, 14, -28, 30, -28); line(c, 30, -28, 30, -12); });
  /* 11: 哲人石 Philosopher's Stone */
  drawSym(11, (c) => { circ(c, 0, 0, 36); triUp(c, 32); circ(c, 0, 6, 13); });
  /* 12: 锑 Antimony */
  drawSym(12, (c) => { circ(c, 0, 12, 22); line(c, 0, -10, 0, -40); line(c, -14, -26, 14, -26); });
  /* 13: 蒸馏 / 升华 Sublimation */
  drawSym(13, (c) => {
    c.beginPath(); c.arc(0, 4, 24, Math.PI, 0, false); c.stroke();
    line(c, -24, 4, -24, 30); line(c, 24, 4, 24, 30);
    circ(c, -24, 34, 4); circ(c, 24, 34, 4);
  });
  /* 14: 融合 / 六芒星 Quintessence */
  drawSym(14, (c) => { triUp(c, 32); triDown(c, 32); });
  /* 15: 四角炼金星芒 */
  drawSym(15, (c) => {
    c.beginPath();
    c.moveTo(0, -36); c.quadraticCurveTo(4, -4, 36, 0);
    c.quadraticCurveTo(4, 4, 0, 36);
    c.quadraticCurveTo(-4, 4, -36, 0);
    c.quadraticCurveTo(-4, -4, 0, -36);
    c.stroke();
  });

  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/* 从页面 .nav-tree DOM 解析全部词条（按大类分层） */
function parseWikiCatalogue() {
  const nav = document.querySelector('.nav-tree');
  if (!nav) return [];
  const strip = (s) => (s || '').replace(/[▾▶]/g, '').trim();
  const groups = [];
  nav.querySelectorAll(':scope > .nav-group').forEach((g) => {
    const title = strip(g.querySelector('.nav-group-title')?.textContent);
    if (!title || title === '首页 & 索引') return;
    const entries = [];
    const subs = [];
    g.querySelectorAll(':scope > .nav-list > li').forEach((li) => {
      if (li.classList.contains('nav-subgroup')) {
        const subName = strip(li.querySelector('.nav-subgroup-title')?.textContent);
        const subLinks = [];
        li.querySelectorAll('.nav-sublist a').forEach((a) => {
          const item = { title: a.textContent.trim(), href: a.getAttribute('href'), group: title, sub: subName };
          entries.push(item);
          subLinks.push(item);
        });
        if (subLinks.length) subs.push({ name: subName, links: subLinks });
      } else {
        const a = li.querySelector('a');
        if (!a) return;
        const t = a.textContent.trim();
        if (t === '今日报纸') return;
        entries.push({ title: t, href: a.getAttribute('href'), group: title, sub: '' });
      }
    });
    if (entries.length) groups.push({ title, entries, subs });
  });
  return groups;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];

/* ── 初始化巴别图书馆 3D 引擎 ── */
export async function initBabelLibrary({ mount, rootUrl, isHome, onOpenStorm }) {
  if (!THREE) {
    THREE = await import((rootUrl || './') + 'vendor/three.module.min.js');
  }

  const catalogue = parseWikiCatalogue();
  const floorCount = Math.max(catalogue.length, 7);

  /* 检测当前页是否为塞梅尔维斯或瓦伦缇娜（含今日报纸头条恰好抽到二人的情形） */
  const pageIsBlood = (() => {
    if (isBloodMoonTarget(document.title) || isBloodMoonTarget(decodeURIComponent(location.pathname))) return true;
    const npHl = document.querySelector('.np-hl-text h2');
    if (npHl && isBloodMoonTarget(npHl.textContent)) return true;
    return false;
  })();
  document.body.classList.toggle('babel-blood', pageIsBlood);

  /* ── 场景与渲染器（低饱和炭黑单色基底） ── */
  const normalFogColor = new THREE.Color(0x09090b);
  const bloodFogColor  = new THREE.Color(0x130608);

  const scene = new THREE.Scene();
  scene.background = normalFogColor.clone();
  scene.fog = new THREE.FogExp2(0x09090b, 0.032);

  const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.15, 85);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  mount.innerHTML = '';
  mount.appendChild(renderer.domElement);

  /* ── 建筑常量 ── */
  const R_OUT = 7.4;
  const R_IN = 3.15;
  const FLOOR_H = 5.4;
  const NUM_FLOORS = 11;
  const FLOOR_MIN = -2;
  const WALL_LEN = R_OUT;
  const APOTHEM = R_OUT * Math.sqrt(3) / 2;
  const IN_APOTHEM = R_IN * Math.sqrt(3) / 2;

  /* ── 共享低饱和建筑材质 ── */
  const woodTex = makeWoodTexture('#1d1c1c', '#0b0b0c');
  const darkWoodTex = makeWoodTexture('#141416', '#080809');
  const stoneTex = makeStoneTexture();
  const bookBaseTex = makeBookBaseTexture();
  const bookOutlineMap = makeBookOutlineEmissiveMap();
  const haloTex = makeLampHaloTexture();

  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.90, metalness: 0.08 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.08 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.86, metalness: 0.06 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.48, metalness: 0.78 });
  const pewterMat = new THREE.MeshStandardMaterial({ color: 0x8e8c88, roughness: 0.38, metalness: 0.76 });
  const lampGlassMat = new THREE.MeshBasicMaterial({ color: 0xdad6ce });

  /* 书卷双材质：外侧书卷保持冷灰白轮廓，中央主视野书卷在血月触发时轮廓转为血红 */
  const normalOutlineCol = new THREE.Color(0xd2d6de);
  const bloodOutlineCol  = new THREE.Color(0xd91c28);
  const bloodSubtleCol   = new THREE.Color(0x9a565c);

  const bookOuterMat = new THREE.MeshStandardMaterial({
    map: bookBaseTex,
    emissiveMap: bookOutlineMap,
    emissive: normalOutlineCol.clone(),
    emissiveIntensity: 0.42,
    roughness: 0.76,
    metalness: 0.08,
  });
  const bookCenterMat = new THREE.MeshStandardMaterial({
    map: bookBaseTex,
    emissiveMap: bookOutlineMap,
    emissive: normalOutlineCol.clone(),
    emissiveIntensity: 0.46,
    roughness: 0.76,
    metalness: 0.08,
  });

  /* ── 低饱和月光照明系统（血月触发时平滑过渡为深绯血月光） ── */
  const normalHemiSky = new THREE.Color(0xb6b8be);
  const normalHemiGnd = new THREE.Color(0x111114);
  const bloodHemiSky  = new THREE.Color(0xa62632);
  const bloodHemiGnd  = new THREE.Color(0x18070a);

  const hemiLight = new THREE.HemisphereLight(0xb6b8be, 0x111114, 0.58);
  scene.add(hemiLight);

  const normalLight0 = new THREE.Color(0xd8d5cf);
  const normalLight1 = new THREE.Color(0xb8bac2);
  const bloodLight0  = new THREE.Color(0xd42232);
  const bloodLight1  = new THREE.Color(0x8e1522);

  const floorLights = [
    new THREE.PointLight(0xd8d5cf, 22, 20, 1.5),
    new THREE.PointLight(0xb8bac2, 16, 18, 1.6),
    new THREE.PointLight(0xb8bac2, 16, 18, 1.6),
    new THREE.PointLight(0xd0cec8, 12, 16, 1.5),
  ];
  floorLights.forEach((l) => scene.add(l));

  /* ── 血月天体与红晕（仅在血月模式渐显于穹井深处） ── */
  const bloodMoonGroup = new THREE.Group();
  const moonSphereMat = new THREE.MeshBasicMaterial({ color: 0xb81826, transparent: true, opacity: 0, fog: false });
  const moonSphere = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 20), moonSphereMat);
  const moonHaloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xd41c2c,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const moonHalo = new THREE.Sprite(moonHaloMat);
  moonHalo.scale.set(9.5, 9.5, 1);
  bloodMoonGroup.add(moonSphere, moonHalo);
  scene.add(bloodMoonGroup);

  /* ── 1) 六边形石板回廊 ── */
  const hexShape = new THREE.Shape();
  for (let s = 0; s < 6; s++) {
    const a = (s * Math.PI) / 3;
    const x = Math.cos(a) * (R_OUT + 0.45);
    const y = Math.sin(a) * (R_OUT + 0.45);
    if (s === 0) hexShape.moveTo(x, y); else hexShape.lineTo(x, y);
  }
  hexShape.closePath();
  const shaftHole = new THREE.Path();
  for (let s = 0; s < 6; s++) {
    const a = (s * Math.PI) / 3;
    const x = Math.cos(a) * R_IN;
    const y = Math.sin(a) * R_IN;
    if (s === 0) shaftHole.moveTo(x, y); else shaftHole.lineTo(x, y);
  }
  shaftHole.closePath();
  hexShape.holes.push(shaftHole);

  const slabGeo = new THREE.ExtrudeGeometry(hexShape, { depth: 0.32, bevelEnabled: false });
  slabGeo.rotateX(-Math.PI / 2);
  const slabInst = new THREE.InstancedMesh(slabGeo, stoneMat, NUM_FLOORS);

  const dummy = new THREE.Object3D();
  for (let f = 0; f < NUM_FLOORS; f++) {
    dummy.position.set(0, (FLOOR_MIN + f) * FLOOR_H, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slabInst.setMatrixAt(f, dummy.matrix);
  }
  scene.add(slabInst);

  /* ── 2) 6 根通天棱柱 + 6 根内井铁柱 ── */
  const totalH = NUM_FLOORS * FLOOR_H;
  const colCenterY = (FLOOR_MIN + NUM_FLOORS / 2) * FLOOR_H;
  const outerCols = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.36, totalH, 8), stoneMat, 6);
  const innerCols = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.12, totalH, 6), ironMat, 6);
  for (let s = 0; s < 6; s++) {
    const a = (s * Math.PI) / 3;
    dummy.position.set(Math.cos(a) * (R_OUT - 0.12), colCenterY, Math.sin(a) * (R_OUT - 0.12));
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    outerCols.setMatrixAt(s, dummy.matrix);

    dummy.position.set(Math.cos(a) * (R_IN + 0.08), colCenterY, Math.sin(a) * (R_IN + 0.08));
    dummy.updateMatrix();
    innerCols.setMatrixAt(s, dummy.matrix);
  }
  scene.add(outerCols, innerCols);

  /* ── 3) 深井铁艺护栏与锡银扶手 ── */
  const railSideLen = R_IN;
  const handrails = new THREE.InstancedMesh(new THREE.BoxGeometry(railSideLen + 0.08, 0.07, 0.09), pewterMat, NUM_FLOORS * 6);
  const balusters = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.024, 0.024, 1.0, 5), ironMat, NUM_FLOORS * 6 * 7);
  let rIdx = 0, bIdx = 0;
  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = (FLOOR_MIN + f) * FLOOR_H + 0.32;
    for (let s = 0; s < 6; s++) {
      const aMid = (s + 0.5) * Math.PI / 3;
      const nx = Math.cos(aMid), nz = Math.sin(aMid);
      dummy.position.set(nx * (IN_APOTHEM + 0.06), fy + 1.02, nz * (IN_APOTHEM + 0.06));
      dummy.rotation.set(0, -aMid + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      handrails.setMatrixAt(rIdx++, dummy.matrix);

      const tx = -nz, tz = nx;
      for (let k = -3; k <= 3; k++) {
        const off = k * (railSideLen / 7.5);
        dummy.position.set(nx * (IN_APOTHEM + 0.06) + tx * off, fy + 0.52, nz * (IN_APOTHEM + 0.06) + tz * off);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        balusters.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
  }
  scene.add(handrails, balusters);

  /* ── 4) 四壁书架与黑-灰单色书卷（分「中央主视野书架」与「侧翼书架」两个 InstancedMesh） ── */
  const SHELF_SIDES = [0, 1, 3, 4];
  const ARCH_SIDES = [2, 5];
  const SHELVES_PER_WALL = 5;
  const BOOKS_PER_SHELF = 15;

  const backPanels = new THREE.InstancedMesh(new THREE.BoxGeometry(WALL_LEN - 0.55, FLOOR_H - 0.36, 0.22), darkWoodMat, NUM_FLOORS * 4);
  const shelfBoards = new THREE.InstancedMesh(new THREE.BoxGeometry(WALL_LEN - 0.65, 0.08, 0.56), woodMat, NUM_FLOORS * 4 * (SHELVES_PER_WALL + 1));
  const stiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, FLOOR_H - 0.36, 0.58), woodMat, NUM_FLOORS * 4 * 4);

  const maxBooks = NUM_FLOORS * SHELF_SIDES.length * SHELVES_PER_WALL * BOOKS_PER_SHELF;
  const bookGeo = new THREE.BoxGeometry(1, 1, 1);
  const booksCenterInst = new THREE.InstancedMesh(bookGeo, bookCenterMat, maxBooks);
  const booksOuterInst  = new THREE.InstancedMesh(bookGeo, bookOuterMat, maxBooks);
  booksCenterInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  booksOuterInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  /* 纯黑到炭灰、铅灰、石板灰的单色色阶 */
  const MONO_PALETTE = [
    0x101012, 0x161619, 0x1d1d21, 0x242428, 0x2c2c31,
    0x35353b, 0x3f3f46, 0x4a4a52, 0x18181b, 0x28282d,
  ];
  const colorTmp = new THREE.Color();

  const centerMeta = [];
  const outerMeta = [];
  let bpIdx = 0, sbIdx = 0, stIdx = 0, cIdx = 0, oIdx = 0;

  let seed = 19991231;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  /* 让塞梅尔维斯与瓦伦缇娜排在角色层主视野书架前列，便于在首页抽选 */
  const charCat = catalogue.find((c) => c.title === '角色');
  let specialPair = [];
  if (charCat) {
    specialPair = charCat.entries.filter((e) => isBloodMoonTarget(e.title));
  }

  for (let f = 0; f < NUM_FLOORS; f++) {
    const floorLogical = FLOOR_MIN + f;
    const fy = floorLogical * FLOOR_H + 0.32;
    const catIdx = ((floorLogical % floorCount) + floorCount) % floorCount;
    const cat = catalogue[catIdx] || { title: '馆藏卷册', entries: [] };
    let entryCursor = 0;

    for (const side of SHELF_SIDES) {
      const aMid = (side + 0.5) * Math.PI / 3;
      const nx = Math.cos(aMid), nz = Math.sin(aMid);
      const tx = -nz, tz = nx;
      const rotY = -aMid + Math.PI / 2;

      /* 背对初始相机（nz < 0，即 side 3 与 side 4）构成背景中央主书墙 */
      const isCenterWall = (side === 3 || side === 4);

      dummy.position.set(nx * (APOTHEM - 0.14), fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM - 0.14));
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      backPanels.setMatrixAt(bpIdx++, dummy.matrix);

      for (const frac of [-0.46, -0.155, 0.155, 0.46]) {
        const off = frac * (WALL_LEN - 0.65);
        dummy.position.set(nx * (APOTHEM - 0.42) + tx * off, fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM - 0.42) + tz * off);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stiles.setMatrixAt(stIdx++, dummy.matrix);
      }

      const shelfStartY = 0.42;
      const shelfGap = (FLOOR_H - 1.1) / SHELVES_PER_WALL;
      for (let sh = 0; sh <= SHELVES_PER_WALL; sh++) {
        const sy = fy + shelfStartY + sh * shelfGap;
        dummy.position.set(nx * (APOTHEM - 0.42), sy, nz * (APOTHEM - 0.42));
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        shelfBoards.setMatrixAt(sbIdx++, dummy.matrix);

        if (sh === SHELVES_PER_WALL) continue;

        const spanW = WALL_LEN - 1.12;
        for (let b = 0; b < BOOKS_PER_SHELF; b++) {
          const u = (b + 0.5) / BOOKS_PER_SHELF - 0.5;
          if (Math.abs(Math.abs(u) - 0.165) < 0.025) continue;
          const off = u * spanW;

          const bw = 0.14 + rand() * 0.11;
          const bh = 0.46 + rand() * 0.24;
          const bd = 0.36 + rand() * 0.12;
          const tiltZ = (rand() - 0.5) * 0.05;

          const basePos = new THREE.Vector3(
            nx * (APOTHEM - 0.46) + tx * off,
            sy + 0.04 + bh / 2,
            nz * (APOTHEM - 0.46) + tz * off
          );
          const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, tiltZ));
          const scale = new THREE.Vector3(bw, bh, bd);

          dummy.position.copy(basePos);
          dummy.quaternion.copy(quat);
          dummy.scale.copy(scale);
          dummy.updateMatrix();

          const hex = MONO_PALETTE[Math.floor(rand() * MONO_PALETTE.length)];
          colorTmp.setHex(hex);
          colorTmp.offsetHSL(0, 0, (rand() - 0.5) * 0.04);

          let entry = cat.entries.length ? cat.entries[(entryCursor++) % cat.entries.length] : null;
          /* 角色层中央格醒目位置放入塞梅尔维斯与瓦伦缇娜 */
          if (floorLogical === 0 && isCenterWall && sh === 2 && specialPair.length) {
            if (b === 6 && specialPair[0]) entry = specialPair[0];
            else if (b === 7 && specialPair[1]) entry = specialPair[1];
          }

          /* 中央区域书卷（背景正中位置）归入 booksCenterInst，血月时轮廓转血红 */
          const inCenterFocal = isCenterWall && Math.abs(u) < 0.34;
          const metaObj = {
            mesh: inCenterFocal ? booksCenterInst : booksOuterInst,
            id: inCenterFocal ? cIdx : oIdx,
            entry,
            floorIdx: floorLogical,
            basePos,
            quat,
            scale,
            inwardDir: new THREE.Vector3(-nx, 0, -nz),
            baseColor: colorTmp.clone(),
            pull: 0,
          };

          if (inCenterFocal) {
            booksCenterInst.setMatrixAt(cIdx, dummy.matrix);
            booksCenterInst.setColorAt(cIdx, colorTmp);
            centerMeta.push(metaObj);
            cIdx++;
          } else {
            booksOuterInst.setMatrixAt(oIdx, dummy.matrix);
            booksOuterInst.setColorAt(oIdx, colorTmp);
            outerMeta.push(metaObj);
            oIdx++;
          }
        }
      }
    }
  }
  booksCenterInst.count = cIdx;
  booksOuterInst.count = oIdx;
  booksCenterInst.instanceMatrix.needsUpdate = true;
  booksOuterInst.instanceMatrix.needsUpdate = true;
  if (booksCenterInst.instanceColor) booksCenterInst.instanceColor.needsUpdate = true;
  if (booksOuterInst.instanceColor) booksOuterInst.instanceColor.needsUpdate = true;
  scene.add(backPanels, shelfBoards, stiles, booksCenterInst, booksOuterInst);

  /* ── 5) 拱门与相邻六角室纵深 ── */
  const archTops = new THREE.InstancedMesh(new THREE.BoxGeometry(WALL_LEN - 0.6, 0.95, 0.55), stoneMat, NUM_FLOORS * 2);
  const archPiers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, FLOOR_H - 0.36, 0.55), stoneMat, NUM_FLOORS * 4);
  const sideBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(5.6, FLOOR_H - 0.36, 0.3), darkWoodMat, NUM_FLOORS * 2);
  let atIdx = 0, apIdx = 0, sbkIdx = 0;
  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = (FLOOR_MIN + f) * FLOOR_H + 0.32;
    for (const side of ARCH_SIDES) {
      const aMid = (side + 0.5) * Math.PI / 3;
      const nx = Math.cos(aMid), nz = Math.sin(aMid);
      const tx = -nz, tz = nx;
      const rotY = -aMid + Math.PI / 2;

      dummy.position.set(nx * (APOTHEM - 0.24), fy + FLOOR_H - 0.85, nz * (APOTHEM - 0.24));
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      archTops.setMatrixAt(atIdx++, dummy.matrix);

      for (const sgn of [-1, 1]) {
        const off = sgn * (WALL_LEN * 0.38);
        dummy.position.set(nx * (APOTHEM - 0.24) + tx * off, fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM - 0.24) + tz * off);
        dummy.updateMatrix();
        archPiers.setMatrixAt(apIdx++, dummy.matrix);
      }

      dummy.position.set(nx * (APOTHEM + 5.6), fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM + 5.6));
      dummy.updateMatrix();
      sideBacks.setMatrixAt(sbkIdx++, dummy.matrix);
    }
  }
  scene.add(archTops, archPiers, sideBacks);

  /* ── 6) 贯通深井的无限螺旋阶梯 ── */
  const STEPS_PER_FLOOR = 18;
  const totalSteps = NUM_FLOORS * STEPS_PER_FLOOR;
  const spiralCore = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, totalH, 10), ironMat);
  spiralCore.position.y = colCenterY;
  scene.add(spiralCore);

  const treads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.55, 0.08, 0.42), woodMat, totalSteps);
  const railPts = [];
  for (let i = 0; i < totalSteps; i++) {
    const y = FLOOR_MIN * FLOOR_H + (i / STEPS_PER_FLOOR) * FLOOR_H;
    const ang = i * (Math.PI * 2 / STEPS_PER_FLOOR);
    const rx = Math.cos(ang), rz = Math.sin(ang);
    dummy.position.set(rx * 0.92, y, rz * 0.92);
    dummy.rotation.set(0, -ang, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    treads.setMatrixAt(i, dummy.matrix);
    railPts.push(new THREE.Vector3(rx * 1.62, y + 0.96, rz * 1.62));
  }
  scene.add(treads);

  const spiralRail = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), totalSteps * 2, 0.032, 6, false),
    pewterMat
  );
  scene.add(spiralRail);

  /* ── 7) 穹井球形吊灯（低饱和冷月白，血月时渐染暗红） ── */
  const lampCount = NUM_FLOORS * 3;
  const lampOrbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 12, 10), lampGlassMat, lampCount);
  const lampChains = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.012, 1.35, 4), ironMat, lampCount);
  const normalHaloCol = new THREE.Color(0xcfd0d4);
  const bloodHaloCol  = new THREE.Color(0xc92232);
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: normalHaloCol.clone(),
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  let lIdx = 0;
  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = (FLOOR_MIN + f) * FLOOR_H;
    for (let k = 0; k < 3; k++) {
      const ang = (k * 2 * Math.PI) / 3 + Math.PI / 6;
      const lx = Math.cos(ang) * 2.68;
      const lz = Math.sin(ang) * 2.68;
      const ly = fy + FLOOR_H - 1.35;

      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampOrbs.setMatrixAt(lIdx, dummy.matrix);

      dummy.position.set(lx, ly + 0.72, lz);
      dummy.updateMatrix();
      lampChains.setMatrixAt(lIdx, dummy.matrix);
      lIdx++;

      if (f >= 1 && f <= NUM_FLOORS - 2) {
        const sp = new THREE.Sprite(haloMat);
        sp.position.set(lx, ly, lz);
        sp.scale.set(1.9, 1.9, 1);
        scene.add(sp);
      }
    }
  }
  scene.add(lampOrbs, lampChains);

  /* ── 8) 漂浮的 16 种矢量炼金术符号粒子（替代白色方块） ── */
  const SYM_N = 240;
  const symPos = new Float32Array(SYM_N * 3);
  const symIdx = new Float32Array(SYM_N);
  const symPhase = new Float32Array(SYM_N);
  const symSize = new Float32Array(SYM_N);

  for (let i = 0; i < SYM_N; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 0.8 + Math.random() * 5.0;
    symPos[i * 3] = Math.cos(a) * rad;
    symPos[i * 3 + 1] = FLOOR_MIN * FLOOR_H + Math.random() * totalH;
    symPos[i * 3 + 2] = Math.sin(a) * rad;
    symIdx[i] = Math.floor(Math.random() * 16);
    symPhase[i] = Math.random() * Math.PI * 2;
    symSize[i] = 16 + Math.random() * 18;
  }

  const alchemyGeo = new THREE.BufferGeometry();
  alchemyGeo.setAttribute('position', new THREE.BufferAttribute(symPos, 3));
  alchemyGeo.setAttribute('aSym', new THREE.BufferAttribute(symIdx, 1));
  alchemyGeo.setAttribute('aPhase', new THREE.BufferAttribute(symPhase, 1));
  alchemyGeo.setAttribute('aSize', new THREE.BufferAttribute(symSize, 1));

  const alchemyAtlas = makeAlchemyAtlas();
  const normalSymCol = new THREE.Color(0xd2d4da);
  const bloodSymCol  = new THREE.Color(0xe07882);

  const alchemyMat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: alchemyAtlas },
      uTime: { value: 0 },
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColor: { value: normalSymCol.clone() },
    },
    vertexShader: `
      attribute float aSym;
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uDpr;
      varying float vSym;
      varying float vAlpha;
      void main() {
        vSym = aSym;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPos.z);
        gl_PointSize = clamp((aSize * 8.5 * uDpr) / dist, 10.0, 44.0);
        float pulse = 0.42 + 0.36 * sin(uTime * 1.1 + aPhase);
        float fogFade = clamp(1.0 - (dist - 4.0) / 22.0, 0.0, 1.0);
        vAlpha = pulse * fogFade;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlas;
      uniform vec3 uColor;
      varying float vSym;
      varying float vAlpha;
      void main() {
        float col = mod(floor(vSym + 0.5), 4.0);
        float row = floor(floor(vSym + 0.5) / 4.0);
        /* gl_PointCoord.y=0 在上方，翻转适配 Canvas 纹理坐标 */
        vec2 uv = vec2((col + gl_PointCoord.x) * 0.25, 1.0 - (row + gl_PointCoord.y) * 0.25);
        vec4 tex = texture2D(uAtlas, uv);
        float a = tex.a * vAlpha;
        if (a < 0.03) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const alchemyPoints = new THREE.Points(alchemyGeo, alchemyMat);
  scene.add(alchemyPoints);

  /* ── 9) 首页悬浮银灰二十面仪（随机抽卷 / 今日报纸 / 20 点暴雨） ── */
  let oracleGroup = null;
  let oracleMesh = null;
  let oracleWireMat = null;
  if (isHome) {
    oracleGroup = new THREE.Group();
    const icoGeo = new THREE.IcosahedronGeometry(0.42, 0);
    const icoMat = new THREE.MeshStandardMaterial({
      color: 0x141417,
      roughness: 0.30,
      metalness: 0.72,
      emissive: 0x1a1a1e,
      emissiveIntensity: 0.35,
    });
    oracleMesh = new THREE.Mesh(icoGeo, icoMat);
    oracleWireMat = new THREE.LineBasicMaterial({ color: 0xd4d6dc, transparent: true, opacity: 0.85 });
    oracleMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(icoGeo), oracleWireMat));
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.012, 8, 48), pewterMat);
    ring1.rotation.x = Math.PI * 0.38;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.009, 8, 48), pewterMat);
    ring2.rotation.y = Math.PI * 0.3;
    ring2.rotation.x = -Math.PI * 0.25;
    oracleGroup.add(oracleMesh, ring1, ring2);
    oracleGroup.userData = { ring1, ring2 };
    scene.add(oracleGroup);
  }

  /* ── 相机状态与交互控制 ── */
  let targetFloor = 0;
  let curY = 2.15;
  let targetY = 2.15;
  let yaw = Math.PI + 0.18;
  let targetYaw = Math.PI + 0.18;
  let pitch = 0.08;
  let targetPitch = 0.08;
  let camOrbit = 0.0;
  let targetOrbit = 0.0;
  let pointerNdc = new THREE.Vector2(-9, -9);
  let hoveredBook = null;
  let hoveredOracle = false;
  let dragging = false;
  let dragMoved = false;
  let lastX = 0, lastY = 0;
  let activeFloorIdx = 0;

  /* 血月状态平滑插值（0 = 低饱和单色巴别，1 = 血月猩红） */
  let bloodMix = pageIsBlood ? 1 : 0;

  let uiOverlay = null;
  let spineCard = null;
  let floorButtons = [];
  let shelfDrawer = null;
  let openCatIdx = -1;

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function setFloor(idx, openDrawer = false) {
    targetFloor = Math.max(0, Math.min(floorCount - 1, idx));
    activeFloorIdx = targetFloor;
    targetY = targetFloor * FLOOR_H + 2.15;
    floorButtons.forEach((b, i) => b.classList.toggle('act', i === targetFloor));
    if (openDrawer) toggleCatalogueDrawer(targetFloor);
  }

  function toggleCatalogueDrawer(catIdx) {
    if (!shelfDrawer) return;
    if (openCatIdx === catIdx && !shelfDrawer.hidden) {
      shelfDrawer.hidden = true;
      openCatIdx = -1;
      return;
    }
    const cat = catalogue[catIdx];
    if (!cat) return;
    openCatIdx = catIdx;
    let html = `<div class="bb-drawer-head">`
      + `<span>${ROMAN[catIdx] || (catIdx + 1)} · ${esc(cat.title)}</span>`
      + `<button type="button" class="bb-drawer-close" aria-label="收起名录">✕</button>`
      + `</div><div class="bb-drawer-body">`;
    if (cat.subs.length) {
      for (const s of cat.subs) {
        html += `<div class="bb-sub-title">${esc(s.name)}<em>${s.links.length}</em></div><div class="bb-links">`;
        for (const l of s.links) html += `<a href="${esc(l.href)}">${esc(l.title)}</a>`;
        html += `</div>`;
      }
      const direct = cat.entries.filter((e) => !e.sub);
      if (direct.length) {
        html += `<div class="bb-sub-title">其他卷册<em>${direct.length}</em></div><div class="bb-links">`;
        for (const l of direct) html += `<a href="${esc(l.href)}">${esc(l.title)}</a>`;
        html += `</div>`;
      }
    } else {
      html += `<div class="bb-links">`;
      for (const l of cat.entries) html += `<a href="${esc(l.href)}">${esc(l.title)}</a>`;
      html += `</div>`;
    }
    html += `</div>`;
    shelfDrawer.innerHTML = html;
    shelfDrawer.hidden = false;
    shelfDrawer.querySelector('.bb-drawer-close')?.addEventListener('click', () => {
      shelfDrawer.hidden = true;
      openCatIdx = -1;
    });
  }

  if (isHome) {
    uiOverlay = document.createElement('div');
    uiOverlay.className = 'bb-ui';

    let navHtml = '<nav class="bb-floors" aria-label="巴别回廊楼层">';
    navHtml += '<div class="bb-eyebrow">LA BIBLIOTECA DE BABEL</div>';
    catalogue.forEach((cat, i) => {
      navHtml += `<button type="button" class="bb-floor-btn${i === 0 ? ' act' : ''}" data-fl="${i}">`
        + `<i>${ROMAN[i] || (i + 1)}</i><span>${esc(cat.title)}</span><em>${cat.entries.length}</em></button>`;
    });
    navHtml += `<button type="button" class="bb-floor-btn bb-paper-btn" data-paper><i>✦</i><span>今日报纸 · 随机抽卷</span></button>`;
    navHtml += '</nav>';

    uiOverlay.innerHTML = navHtml
      + '<div class="bb-drawer" hidden></div>'
      + '<div class="bb-spine-card" hidden></div>'
      + '<div class="bb-hint">拖动环视六角回廊 · 滚轮升降楼层 · 点选书架任意卷册</div>';
    mount.appendChild(uiOverlay);

    floorButtons = [...uiOverlay.querySelectorAll('.bb-floor-btn[data-fl]')];
    shelfDrawer = uiOverlay.querySelector('.bb-drawer');
    spineCard = uiOverlay.querySelector('.bb-spine-card');

    floorButtons.forEach((btn) => {
      btn.addEventListener('click', () => setFloor(Number(btn.dataset.fl), true));
    });
    uiOverlay.querySelector('[data-paper]')?.addEventListener('click', () => triggerOracleRoll());

    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', (e) => {
      dragging = true;
      dragMoved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      cv.classList.add('grab');
    });
    window.addEventListener('pointermove', (e) => {
      const rect = cv.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.hypot(dx, dy) > 4) dragMoved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      targetYaw -= dx * 0.0052;
      targetPitch = Math.max(-0.92, Math.min(0.92, targetPitch - dy * 0.0042));
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
      cv.classList.remove('grab');
    });
    cv.addEventListener('click', () => {
      if (dragMoved) return;
      if (hoveredOracle) { triggerOracleRoll(); return; }
      if (hoveredBook && hoveredBook.entry?.href) {
        location.href = hoveredBook.entry.href;
      }
    });
    cv.addEventListener('wheel', (e) => {
      if (shelfDrawer && !shelfDrawer.hidden && e.target.closest?.('.bb-drawer')) return;
      e.preventDefault();
      targetY = Math.max(-0.8 * FLOOR_H + 2.1, Math.min((floorCount - 0.2) * FLOOR_H + 2.1, targetY - e.deltaY * 0.0065));
      targetOrbit += e.deltaY * 0.0005;
      targetYaw += e.deltaY * 0.0005;
      const nearest = Math.max(0, Math.min(floorCount - 1, Math.round((targetY - 2.1) / FLOOR_H)));
      if (nearest !== activeFloorIdx) {
        activeFloorIdx = nearest;
        floorButtons.forEach((b, i) => b.classList.toggle('act', i === nearest));
      }
    }, { passive: false });
  }

  function triggerOracleRoll() {
    const roll = 1 + ((Math.random() * 20) | 0);
    if (roll === 20 && typeof onOpenStorm === 'function') {
      onOpenStorm(() => { location.href = rootUrl + 'newspaper.html'; });
    } else {
      location.href = rootUrl + 'newspaper.html';
    }
  }

  /* ── 射线拾取（同时检测中央与侧翼书卷，抽中塞梅尔维斯/瓦伦缇娜实时触发血月） ── */
  const raycaster = new THREE.Raycaster();
  const pulledSet = new Set();
  const hoverMonoCol = new THREE.Color(0x9ca0aa);
  const hoverBloodCol = new THREE.Color(0xb82430);
  const tmpPos = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  function updatePicking() {
    if (!isHome || dragging || (shelfDrawer && !shelfDrawer.hidden)) {
      hoveredBook = null;
      hoveredOracle = false;
      if (spineCard) spineCard.hidden = true;
      renderer.domElement.style.cursor = dragging ? 'grabbing' : 'grab';
      return;
    }

    raycaster.setFromCamera(pointerNdc, camera);
    hoveredOracle = false;
    if (oracleMesh) {
      const oHits = raycaster.intersectObject(oracleMesh, false);
      if (oHits.length) {
        hoveredOracle = true;
        hoveredBook = null;
        renderer.domElement.style.cursor = 'pointer';
        if (spineCard) {
          spineCard.classList.remove('blood');
          spineCard.innerHTML = `<div class="bb-sc-cat">中央光井 · 二十面仪</div><div class="bb-sc-title">今日报纸 · 随机抽卷</div>`;
          spineCard.hidden = false;
        }
        return;
      }
    }

    const hits = raycaster.intersectObjects([booksCenterInst, booksOuterInst], false);
    if (hits.length && hits[0].distance < 16.5) {
      const hit = hits[0];
      const meta = (hit.object === booksCenterInst ? centerMeta : outerMeta)[hit.instanceId];
      if (meta && meta.entry) {
        if (hoveredBook !== meta) {
          hoveredBook = meta;
          pulledSet.add(meta);
        }
        const isBloodBook = isBloodMoonTarget(meta.entry.title);
        renderer.domElement.style.cursor = 'pointer';
        if (spineCard) {
          spineCard.classList.toggle('blood', isBloodBook);
          const catLabel = meta.entry.sub ? `${meta.entry.group} / ${meta.entry.sub}` : meta.entry.group;
          spineCard.innerHTML = `<div class="bb-sc-cat">${esc(catLabel)}</div>`
            + `<div class="bb-sc-title">${esc(meta.entry.title)}</div>`;
          spineCard.hidden = false;
        }
        return;
      }
    }

    hoveredBook = null;
    if (spineCard) {
      spineCard.classList.remove('blood');
      spineCard.hidden = true;
    }
    renderer.domElement.style.cursor = 'grab';
  }

  /* ── 动画主循环 ── */
  let rafId = null;
  let running = false;
  let clock = 0;
  const lampNormalCol = new THREE.Color(0xdad6ce);
  const lampBloodCol  = new THREE.Color(0xd62838);

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    alchemyMat.uniforms.uDpr.value = Math.min(window.devicePixelRatio || 1, 2);
  }
  window.addEventListener('resize', onResize);

  function tick() {
    if (!running) return;
    rafId = requestAnimationFrame(tick);
    clock += 0.016;

    /* 目标血月度：页面本身为塞梅尔维斯/瓦伦缇娜，或首页正悬停二者书卷 */
    const hoverIsBlood = Boolean(hoveredBook && hoveredBook.entry && isBloodMoonTarget(hoveredBook.entry.title));
    const targetBlood = (pageIsBlood || hoverIsBlood) ? 1 : 0;
    bloodMix += (targetBlood - bloodMix) * 0.07;

    if (isHome) {
      curY += (targetY - curY) * 0.08;
      yaw += (targetYaw - yaw) * 0.10;
      pitch += (targetPitch - pitch) * 0.10;
      camOrbit += (targetOrbit - camOrbit) * 0.08;
      const camR = 4.65;
      camera.position.set(Math.sin(camOrbit) * camR, curY, Math.cos(camOrbit) * camR);
      camera.lookAt(
        camera.position.x + Math.sin(yaw) * Math.cos(pitch) * 8,
        camera.position.y + Math.sin(pitch) * 8,
        camera.position.z + Math.cos(yaw) * Math.cos(pitch) * 8
      );

      if (oracleGroup) {
        const oy = curY + 0.12 + Math.sin(clock * 1.3) * 0.08;
        oracleGroup.position.set(2.15, oy, -1.35);
        oracleMesh.rotation.y = clock * 0.42;
        oracleMesh.rotation.x = clock * 0.25;
        oracleGroup.userData.ring1.rotation.z = clock * 0.28;
        oracleGroup.userData.ring2.rotation.y = -clock * 0.22;
        if (oracleWireMat) {
          oracleWireMat.color.copy(normalOutlineCol).lerp(bloodOutlineCol, bloodMix);
        }
      }

      updatePicking();

      if (pulledSet.size > 0) {
        let dirtyC = false, dirtyO = false;
        pulledSet.forEach((m) => {
          const targetPull = m === hoveredBook ? 1 : 0;
          m.pull += (targetPull - m.pull) * 0.18;
          if (Math.abs(m.pull - targetPull) < 0.01) {
            m.pull = targetPull;
            if (targetPull === 0) pulledSet.delete(m);
          }
          tmpPos.copy(m.basePos).addScaledVector(m.inwardDir, m.pull * 0.34);
          tmpMat.compose(tmpPos, m.quat, m.scale);
          m.mesh.setMatrixAt(m.id, tmpMat);
          const hiCol = (m.entry && isBloodMoonTarget(m.entry.title)) ? hoverBloodCol : hoverMonoCol;
          colorTmp.copy(m.baseColor).lerp(hiCol, m.pull * 0.6);
          m.mesh.setColorAt(m.id, colorTmp);
          if (m.mesh === booksCenterInst) dirtyC = true; else dirtyO = true;
        });
        if (dirtyC) {
          booksCenterInst.instanceMatrix.needsUpdate = true;
          if (booksCenterInst.instanceColor) booksCenterInst.instanceColor.needsUpdate = true;
        }
        if (dirtyO) {
          booksOuterInst.instanceMatrix.needsUpdate = true;
          if (booksOuterInst.instanceColor) booksOuterInst.instanceColor.needsUpdate = true;
        }
      }
    } else {
      /* 词条阅读页背景：望向中央六角书墙与血月（如触发），随滚动缓缓升降 */
      const scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const scrollRatio = Math.min(1, window.scrollY / scrollMax);
      targetY = 2.2 + scrollRatio * (FLOOR_H * 3.0);
      curY += (targetY - curY) * 0.06;
      const orb = (pageIsBlood ? 0.0 : scrollRatio * 0.65) + Math.sin(clock * 0.10) * 0.10;
      camera.position.set(Math.sin(orb) * 4.5, curY, Math.cos(orb) * 4.5);
      camera.lookAt(-Math.sin(orb) * 4.0, curY + 0.55, -Math.cos(orb) * 4.0);
    }

    /* ── 血月与低饱和单色动态插值 ── */
    scene.background.copy(normalFogColor).lerp(bloodFogColor, bloodMix);
    scene.fog.color.copy(scene.background);

    /* 背景中央书卷轮廓：亮灰-白 → 血红；外侧保持冷灰白（微泛暗红反光） */
    bookCenterMat.emissive.copy(normalOutlineCol).lerp(bloodOutlineCol, bloodMix);
    bookCenterMat.emissiveIntensity = 0.46 + bloodMix * 0.92;
    bookOuterMat.emissive.copy(normalOutlineCol).lerp(bloodSubtleCol, bloodMix * 0.45);
    bookOuterMat.emissiveIntensity = 0.42 + bloodMix * 0.10;

    /* 光照与球灯色温插值（低饱和月灰 ⇄ 血月深绯） */
    hemiLight.color.copy(normalHemiSky).lerp(bloodHemiSky, bloodMix);
    hemiLight.groundColor.copy(normalHemiGnd).lerp(bloodHemiGnd, bloodMix);
    hemiLight.intensity = 0.58 + bloodMix * 0.18;

    const flicker = 1 + Math.sin(clock * 2.8) * 0.035 + Math.sin(clock * 6.9) * 0.015;
    const baseFlY = Math.round((curY - 2.15) / FLOOR_H) * FLOOR_H + 3.4;
    floorLights[0].position.set(0, baseFlY, 0);
    floorLights[0].color.copy(normalLight0).lerp(bloodLight0, bloodMix);
    floorLights[0].intensity = (24 + bloodMix * 10) * flicker;

    floorLights[1].position.set(1.8, baseFlY + FLOOR_H, -1.8);
    floorLights[1].color.copy(normalLight1).lerp(bloodLight1, bloodMix);
    floorLights[1].intensity = 18 + bloodMix * 8;

    floorLights[2].position.set(-1.8, baseFlY - FLOOR_H, -1.2);
    floorLights[2].color.copy(normalLight1).lerp(bloodLight1, bloodMix);
    floorLights[2].intensity = 18 + bloodMix * 6;

    floorLights[3].position.set(0, baseFlY + FLOOR_H * 2, -2.5);
    floorLights[3].color.copy(normalLight0).lerp(bloodLight0, bloodMix);
    floorLights[3].intensity = 14 + bloodMix * 12;

    lampGlassMat.color.copy(lampNormalCol).lerp(lampBloodCol, bloodMix * 0.85);
    haloMat.color.copy(normalHaloCol).lerp(bloodHaloCol, bloodMix);
    haloMat.opacity = 0.42 + bloodMix * 0.28;

    /* 血月悬于穹井上方远景 */
    bloodMoonGroup.position.set(0.4, curY + 5.2, -9.5);
    moonSphereMat.opacity = bloodMix * 0.90;
    moonHaloMat.opacity = bloodMix * 0.62;
    bloodMoonGroup.visible = bloodMix > 0.01;

    /* 炼金术符号上升与色温同步 */
    alchemyMat.uniforms.uTime.value = clock;
    alchemyMat.uniforms.uColor.value.copy(normalSymCol).lerp(bloodSymCol, bloodMix * 0.75);
    const posAttr = alchemyGeo.getAttribute('position');
    for (let i = 0; i < SYM_N; i++) {
      let y = posAttr.getY(i) + 0.0042;
      if (y > FLOOR_MIN * FLOOR_H + totalH) y -= totalH;
      posAttr.setY(i, y);
    }
    posAttr.needsUpdate = true;

    renderer.render(scene, camera);
  }

  function start() {
    if (running) return;
    running = true;
    mount.style.display = 'block';
    onResize();
    tick();
  }
  function stop() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    mount.style.display = 'none';
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    } else if (!document.hidden && running && !rafId) {
      tick();
    }
  });

  start();
  return { start, stop };
}
