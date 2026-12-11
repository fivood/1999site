/* ══════════════════════════════════════════════════════════════
   巴别图书馆 · THE LIBRARY OF BABEL (Three.js 真实 3D 场景)
   灵感：豪尔赫·路易斯·博尔赫斯《巴别图书馆》
   - 无限纵向六边形石木回廊、中心深井螺旋阶梯、拱门通向相邻六角室
   - 3,000+ 本真实 3D 皮革装帧书卷（InstancedMesh），映射 Wiki 全部词条
   - 首页支持 360° 环视、滚轮升降楼层、悬停抽出书卷并点击直达词条
   - 词条阅读页作为低干扰深邃立体书库背景，随正文滚动沿螺旋井缓降
   - 切换回「信笺版」时自动暂停渲染循环，零 GPU 占用
   ══════════════════════════════════════════════════════════════ */

let THREE = null;

/* ── 程序化材质生成（无外部纹理请求，加载瞬时完成） ── */
function makeWoodTexture(baseHex, grainHex) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.04 + Math.random() * 0.09;
    const x = Math.random() * 256;
    const w = 1 + Math.random() * 3;
    ctx.fillRect(x, 0, w, 256);
  }
  ctx.globalAlpha = 0.08;
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = '#090604';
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
  ctx.fillStyle = '#25201c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = 22 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v + 4},${v},${v - 3})`;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 4, 2 + Math.random() * 3);
  }
  ctx.globalAlpha = 0.25;
  ctx.strokeStyle = '#120f0d';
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

/* 书脊纹理：带横向压花金线与皮革微粒（乘以实例颜色保留不同皮色） */
function makeBookSpineTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#e8e2d8';
  ctx.fillRect(0, 0, 64, 128);
  /* 轻微皮革明暗渐变 */
  const g = ctx.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.32)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.8, 'rgba(0,0,0,0.04)');
  g.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  /* 书脊装帧烫金横棱 */
  const bands = [16, 22, 42, 86, 106, 112];
  for (const y of bands) {
    ctx.fillStyle = 'rgba(232, 198, 126, 0.55)';
    ctx.fillRect(4, y, 56, 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(4, y + 2, 56, 1.5);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 暖琥珀球灯柔和光晕 Sprite */
function makeLampHaloTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 226, 166, 0.95)');
  g.addColorStop(0.22, 'rgba(255, 178, 86, 0.50)');
  g.addColorStop(0.55, 'rgba(214, 122, 46, 0.14)');
  g.addColorStop(1, 'rgba(180, 90, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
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

  /* ── 场景与渲染器 ── */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0908);
  scene.fog = new THREE.FogExp2(0x0b0908, 0.032);

  const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.15, 85);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  mount.innerHTML = '';
  mount.appendChild(renderer.domElement);

  /* ── 建筑常量 ── */
  const R_OUT = 7.4;           /* 六边形外墙半径 */
  const R_IN = 3.15;           /* 中央深井护栏半径 */
  const FLOOR_H = 5.4;         /* 单层挑高 */
  const NUM_FLOORS = 11;       /* 渲染 11 层 (-2 .. +8)，上下隐入迷雾 */
  const FLOOR_MIN = -2;
  const WALL_LEN = R_OUT;      /* 正六边形单边长 = 外接圆半径 */
  const APOTHEM = R_OUT * Math.sqrt(3) / 2; /* 中心到墙面垂直距离 ≈ 6.41 */
  const IN_APOTHEM = R_IN * Math.sqrt(3) / 2;

  /* ── 共享材质 ── */
  const woodTex = makeWoodTexture('#2b1a12', '#120905');
  const darkWoodTex = makeWoodTexture('#1e120c', '#0b0603');
  const stoneTex = makeStoneTexture();
  const spineTex = makeBookSpineTexture();
  const haloTex = makeLampHaloTexture();

  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.88, metalness: 0.06 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72, metalness: 0.08 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.82, metalness: 0.05 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.48, metalness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb88f4c, roughness: 0.34, metalness: 0.82 });
  const lampGlassMat = new THREE.MeshBasicMaterial({ color: 0xffd58a });
  const bookMat = new THREE.MeshStandardMaterial({ map: spineTex, roughness: 0.66, metalness: 0.12 });

  /* ── 灯光系统：暖烛光三层跟随 + 柔和环境漫射 ── */
  const hemiLight = new THREE.HemisphereLight(0xd9b37c, 0x140e0a, 0.55);
  scene.add(hemiLight);

  const floorLights = [
    new THREE.PointLight(0xffb45c, 22, 19, 1.5),
    new THREE.PointLight(0xff9e42, 16, 17, 1.6),
    new THREE.PointLight(0xff9e42, 16, 17, 1.6),
    new THREE.PointLight(0xffc978, 12, 14, 1.5),
  ];
  floorLights.forEach((l) => scene.add(l));

  /* ── 1) 六边形地面环形走廊（单层 Shape 拉伸，InstancedMesh 复用 11 层） ── */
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
    const fy = (FLOOR_MIN + f) * FLOOR_H;
    dummy.position.set(0, fy, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slabInst.setMatrixAt(f, dummy.matrix);
  }
  scene.add(slabInst);

  /* ── 2) 6 根通天石木棱柱 + 6 根内井雕柱 ── */
  const totalH = NUM_FLOORS * FLOOR_H;
  const colCenterY = (FLOOR_MIN + NUM_FLOORS / 2) * FLOOR_H;
  const outerColGeo = new THREE.CylinderGeometry(0.32, 0.36, totalH, 8);
  const innerColGeo = new THREE.CylinderGeometry(0.11, 0.12, totalH, 6);
  const outerCols = new THREE.InstancedMesh(outerColGeo, stoneMat, 6);
  const innerCols = new THREE.InstancedMesh(innerColGeo, ironMat, 6);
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

  /* ── 3) 中央深井锻铁护栏 + 铜扶手 ── */
  const railSideLen = R_IN;
  const handrailGeo = new THREE.BoxGeometry(railSideLen + 0.08, 0.07, 0.09);
  const balusterGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.0, 5);
  const handrails = new THREE.InstancedMesh(handrailGeo, brassMat, NUM_FLOORS * 6);
  const balusters = new THREE.InstancedMesh(balusterGeo, ironMat, NUM_FLOORS * 6 * 7);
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

  /* ── 4) 博尔赫斯四壁通天书架 + 两面拱门通向相邻六角室 ── */
  const SHELF_SIDES = [0, 1, 3, 4];   /* 四面实墙排满书架 */
  const ARCH_SIDES = [2, 5];          /* 两面拱门通往相邻六边形回廊 */
  const SHELVES_PER_WALL = 5;
  const BOOKS_PER_SHELF = 15;

  const backPanelGeo = new THREE.BoxGeometry(WALL_LEN - 0.55, FLOOR_H - 0.36, 0.22);
  const shelfBoardGeo = new THREE.BoxGeometry(WALL_LEN - 0.65, 0.08, 0.56);
  const stileGeo = new THREE.BoxGeometry(0.11, FLOOR_H - 0.36, 0.58);

  const backPanels = new THREE.InstancedMesh(backPanelGeo, darkWoodMat, NUM_FLOORS * 4);
  const shelfBoards = new THREE.InstancedMesh(shelfBoardGeo, woodMat, NUM_FLOORS * 4 * (SHELVES_PER_WALL + 1));
  const stiles = new THREE.InstancedMesh(stileGeo, woodMat, NUM_FLOORS * 4 * 4);

  /* 书卷 InstancedMesh：每本书单独存原始变换与对应词条，支持悬停抽出 */
  const maxBooks = NUM_FLOORS * SHELF_SIDES.length * SHELVES_PER_WALL * BOOKS_PER_SHELF;
  const bookGeo = new THREE.BoxGeometry(1, 1, 1);
  const booksInst = new THREE.InstancedMesh(bookGeo, bookMat, maxBooks);
  booksInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  /* 复古皮革书脊色板（暗酒红、古柏棕、墨松绿、深夜靛、焦茶、羊皮骨白、乌木灰） */
  const SPINE_PALETTE = [
    0x5a2321, 0x472c1d, 0x22382d, 0x233046, 0x674b2b,
    0x3a2420, 0x725d44, 0x2d2826, 0x522e35, 0x3b3523,
  ];
  const colorTmp = new THREE.Color();

  const bookMeta = [];      /* instanceId -> { entry, floorIdx, basePos, quat, scale, inwardDir, baseColor } */
  let bpIdx = 0, sbIdx = 0, stIdx = 0, bkIdx = 0;

  /* 确定性伪随机，保证每次打开图书馆书脊排列一致 */
  let seed = 19991231;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let f = 0; f < NUM_FLOORS; f++) {
    const floorLogical = FLOOR_MIN + f;
    const fy = floorLogical * FLOOR_H + 0.32;
    /* 将每层映射到真实 Wiki 分类（上下越界层循环复用，保证每层书架都有真实词条） */
    const catIdx = ((floorLogical % floorCount) + floorCount) % floorCount;
    const cat = catalogue[catIdx] || { title: '馆藏卷册', entries: [] };
    let entryCursor = 0;

    for (const side of SHELF_SIDES) {
      const aMid = (side + 0.5) * Math.PI / 3;
      const nx = Math.cos(aMid), nz = Math.sin(aMid); /* 向外法线 */
      const tx = -nz, tz = nx;                         /* 沿墙切线 */
      const rotY = -aMid + Math.PI / 2;

      /* 背板 */
      dummy.position.set(nx * (APOTHEM - 0.14), fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM - 0.14));
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      backPanels.setMatrixAt(bpIdx++, dummy.matrix);

      /* 竖隔板（4 根把书架分为 3 个经典书格） */
      for (const frac of [-0.46, -0.155, 0.155, 0.46]) {
        const off = frac * (WALL_LEN - 0.65);
        dummy.position.set(nx * (APOTHEM - 0.42) + tx * off, fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM - 0.42) + tz * off);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stiles.setMatrixAt(stIdx++, dummy.matrix);
      }

      /* 水平层板 + 摆满 3D 皮革书卷 */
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

        /* 本格放书 */
        const spanW = WALL_LEN - 1.12;
        for (let b = 0; b < BOOKS_PER_SHELF; b++) {
          if (bkIdx >= maxBooks) break;
          const u = (b + 0.5) / BOOKS_PER_SHELF - 0.5;
          const off = u * spanW;
          /* 避开竖隔板位置 */
          if (Math.abs(Math.abs(u) - 0.165) < 0.025) continue;

          const bw = 0.14 + rand() * 0.11;
          const bh = 0.46 + rand() * 0.24;
          const bd = 0.36 + rand() * 0.12;
          const tiltZ = (rand() - 0.5) * 0.06;

          const bx = nx * (APOTHEM - 0.46) + tx * off;
          const by = sy + 0.04 + bh / 2;
          const bz = nz * (APOTHEM - 0.46) + tz * off;

          const basePos = new THREE.Vector3(bx, by, bz);
          const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, tiltZ));
          const scale = new THREE.Vector3(bw, bh, bd);

          dummy.position.copy(basePos);
          dummy.quaternion.copy(quat);
          dummy.scale.copy(scale);
          dummy.updateMatrix();
          booksInst.setMatrixAt(bkIdx, dummy.matrix);

          const hex = SPINE_PALETTE[Math.floor(rand() * SPINE_PALETTE.length)];
          colorTmp.setHex(hex);
          /* 微调明暗增加自然旧书层次 */
          colorTmp.offsetHSL(0, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.05);
          booksInst.setColorAt(bkIdx, colorTmp);

          const entry = cat.entries.length
            ? cat.entries[(entryCursor++) % cat.entries.length]
            : null;

          bookMeta.push({
            id: bkIdx,
            entry,
            floorIdx: floorLogical,
            catIdx,
            basePos,
            quat,
            scale,
            inwardDir: new THREE.Vector3(-nx, 0, -nz),
            baseColor: colorTmp.clone(),
            pull: 0,
          });
          bkIdx++;
        }
      }
    }
  }
  booksInst.count = bkIdx;
  booksInst.instanceMatrix.needsUpdate = true;
  if (booksInst.instanceColor) booksInst.instanceColor.needsUpdate = true;
  scene.add(backPanels, shelfBoards, stiles, booksInst);

  /* ── 5) 拱门与相邻六角室纵深剪影 + 博尔赫斯之镜 ── */
  const archTopGeo = new THREE.BoxGeometry(WALL_LEN - 0.6, 0.95, 0.55);
  const archPierGeo = new THREE.BoxGeometry(0.85, FLOOR_H - 0.36, 0.55);
  const archTops = new THREE.InstancedMesh(archTopGeo, stoneMat, NUM_FLOORS * 2);
  const archPiers = new THREE.InstancedMesh(archPierGeo, stoneMat, NUM_FLOORS * 4);
  const sideBackGeo = new THREE.BoxGeometry(5.6, FLOOR_H - 0.36, 0.3);
  const sideBacks = new THREE.InstancedMesh(sideBackGeo, darkWoodMat, NUM_FLOORS * 2);

  let atIdx = 0, apIdx = 0, sbkIdx = 0;
  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = (FLOOR_MIN + f) * FLOOR_H + 0.32;
    for (const side of ARCH_SIDES) {
      const aMid = (side + 0.5) * Math.PI / 3;
      const nx = Math.cos(aMid), nz = Math.sin(aMid);
      const tx = -nz, tz = nx;
      const rotY = -aMid + Math.PI / 2;

      /* 拱门过梁 */
      dummy.position.set(nx * (APOTHEM - 0.24), fy + FLOOR_H - 0.85, nz * (APOTHEM - 0.24));
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      archTops.setMatrixAt(atIdx++, dummy.matrix);

      /* 左右门墩 */
      for (const sgn of [-1, 1]) {
        const off = sgn * (WALL_LEN * 0.38);
        dummy.position.set(nx * (APOTHEM - 0.24) + tx * off, fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM - 0.24) + tz * off);
        dummy.rotation.set(0, rotY, 0);
        dummy.updateMatrix();
        archPiers.setMatrixAt(apIdx++, dummy.matrix);
      }

      /* 相邻六角室远端书墙（营造 Piranesi 无穷回廊景深） */
      dummy.position.set(nx * (APOTHEM + 5.6), fy + (FLOOR_H - 0.36) / 2, nz * (APOTHEM + 5.6));
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      sideBacks.setMatrixAt(sbkIdx++, dummy.matrix);
    }
  }
  scene.add(archTops, archPiers, sideBacks);

  /* ── 6) 贯通深井的无限螺旋阶梯（Spiral Staircase） ── */
  const STEPS_PER_FLOOR = 18;
  const totalSteps = NUM_FLOORS * STEPS_PER_FLOOR;
  const spiralCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, totalH, 10),
    ironMat
  );
  spiralCore.position.y = colCenterY;
  scene.add(spiralCore);

  const treadGeo = new THREE.BoxGeometry(1.55, 0.08, 0.42);
  const treads = new THREE.InstancedMesh(treadGeo, woodMat, totalSteps);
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

  const spiralCurve = new THREE.CatmullRomCurve3(railPts);
  const spiralRail = new THREE.Mesh(
    new THREE.TubeGeometry(spiralCurve, totalSteps * 2, 0.032, 6, false),
    brassMat
  );
  scene.add(spiralRail);

  /* ── 7) 博尔赫斯暖琥珀球形吊灯（"名为灯的球形果实"） ── */
  const lampOrbGeo = new THREE.SphereGeometry(0.18, 12, 10);
  const chainGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.05, 4);
  const lampCount = NUM_FLOORS * 3;
  const lampOrbs = new THREE.InstancedMesh(lampOrbGeo, lampGlassMat, lampCount);
  const lampChains = new THREE.InstancedMesh(chainGeo, ironMat, lampCount);
  const haloMat = new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.72, depthWrite: false });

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

      dummy.position.set(lx, ly + 0.58, lz);
      dummy.updateMatrix();
      lampChains.setMatrixAt(lIdx, dummy.matrix);
      lIdx++;

      /* 仅对中间可见的 7 层挂柔和光晕 Sprite */
      if (f >= 1 && f <= NUM_FLOORS - 2) {
        const sp = new THREE.Sprite(haloMat);
        sp.position.set(lx, ly, lz);
        sp.scale.set(2.3, 2.3, 1);
        scene.add(sp);
      }
    }
  }
  scene.add(lampOrbs, lampChains);

  /* ── 8) 漂浮在深井光束里的微尘颗粒 ── */
  const DUST_N = 420;
  const dustPos = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.random() * 5.8;
    dustPos[i * 3] = Math.cos(a) * rad;
    dustPos[i * 3 + 1] = FLOOR_MIN * FLOOR_H + Math.random() * totalH;
    dustPos[i * 3 + 2] = Math.sin(a) * rad;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xe8c78a,
    size: 0.06,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  /* ── 9) 首页中央悬浮黄铜黑曜石二十面体（随机抽卷 / 今日报纸 / 20点暴雨彩蛋入口） ── */
  let oracleGroup = null;
  let oracleMesh = null;
  if (isHome) {
    oracleGroup = new THREE.Group();
    const icoGeo = new THREE.IcosahedronGeometry(0.42, 0);
    const icoMat = new THREE.MeshStandardMaterial({
      color: 0x1a1512,
      roughness: 0.28,
      metalness: 0.72,
      emissive: 0x3b240c,
      emissiveIntensity: 0.35,
    });
    oracleMesh = new THREE.Mesh(icoGeo, icoMat);
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(icoGeo),
      new THREE.LineBasicMaterial({ color: 0xdcb46c, transparent: true, opacity: 0.85 })
    );
    oracleMesh.add(wire);
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.012, 8, 48),
      brassMat
    );
    ring1.rotation.x = Math.PI * 0.38;
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.009, 8, 48),
      brassMat
    );
    ring2.rotation.y = Math.PI * 0.3;
    ring2.rotation.x = -Math.PI * 0.25;
    oracleGroup.add(oracleMesh, ring1, ring2);
    oracleGroup.userData = { ring1, ring2 };
    scene.add(oracleGroup);
  }

  /* ── 相机状态与交互控制：立于六角回廊栏杆侧，纵览中央螺旋深井、多层悬灯与三面通天书墙 ── */
  let targetFloor = 0;            /* 当前目标楼层（0 = 角色层） */
  let curY = 2.15;                /* 当前相机高度 */
  let targetY = 2.15;
  let yaw = Math.PI + 0.18;       /* 朝向对岸深井与多层书墙，首帧即展现无限六角穹井 */
  let targetYaw = Math.PI + 0.18;
  let pitch = 0.08;               /* 微微仰视多层回廊 */
  let targetPitch = 0.08;
  let camOrbit = 0.0;             /* 沿回廊缓慢游走角度 */
  let targetOrbit = 0.0;
  let pointerNdc = new THREE.Vector2(-9, -9);
  let hoveredBook = null;
  let hoveredOracle = false;
  let dragging = false;
  let dragMoved = false;
  let lastX = 0, lastY = 0;
  let activeFloorIdx = 0;

  /* ── 首页极简建筑目录与书脊悬浮铭牌（零圆角、零荧光盒） ── */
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

    /* 拖动环视与滚轮上下回廊 */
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
      targetOrbit += e.deltaY * 0.0005; /* 沿六角回廊螺旋盘旋 */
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

  /* ── 射线拾取（首页 3D 书卷抽出交互） ── */
  const raycaster = new THREE.Raycaster();
  const pulledSet = new Set();
  const hoverColor = new THREE.Color(0xdcb46c);
  const tmpPos = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  function updatePicking() {
    if (!isHome || dragging || (shelfDrawer && !shelfDrawer.hidden)) {
      if (hoveredBook) { hoveredBook = null; }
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
          spineCard.innerHTML = `<div class="bb-sc-cat">中央光井 · 二十面仪</div><div class="bb-sc-title">今日报纸 · 随机抽卷</div>`;
          spineCard.hidden = false;
        }
        return;
      }
    }

    const hits = raycaster.intersectObject(booksInst, false);
    if (hits.length && hits[0].distance < 16.5) {
      const id = hits[0].instanceId;
      const meta = bookMeta[id];
      if (meta && meta.entry) {
        if (hoveredBook !== meta) {
          hoveredBook = meta;
          pulledSet.add(meta);
        }
        renderer.domElement.style.cursor = 'pointer';
        if (spineCard) {
          const catLabel = meta.entry.sub ? `${meta.entry.group} / ${meta.entry.sub}` : meta.entry.group;
          spineCard.innerHTML = `<div class="bb-sc-cat">${esc(catLabel)}</div>`
            + `<div class="bb-sc-title">${esc(meta.entry.title)}</div>`;
          spineCard.hidden = false;
        }
        return;
      }
    }

    hoveredBook = null;
    if (spineCard) spineCard.hidden = true;
    renderer.domElement.style.cursor = 'grab';
  }

  /* ── 动画主循环（仅在暗色巴别模式运行，切到信笺版自动休眠） ── */
  let rafId = null;
  let running = false;
  let clock = 0;

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  function tick() {
    if (!running) return;
    rafId = requestAnimationFrame(tick);
    clock += 0.016;

    if (isHome) {
      curY += (targetY - curY) * 0.08;
      yaw += (targetYaw - yaw) * 0.10;
      pitch += (targetPitch - pitch) * 0.10;
      camOrbit += (targetOrbit - camOrbit) * 0.08;
      /* 相机立于走廊外侧（r=4.65），穿过中央六角护栏与螺旋阶梯望向多层对岸书墙与悬灯 */
      const camR = 4.65;
      camera.position.set(Math.sin(camOrbit) * camR, curY, Math.cos(camOrbit) * camR);
      const lookX = camera.position.x + Math.sin(yaw) * Math.cos(pitch) * 8;
      const lookY = camera.position.y + Math.sin(pitch) * 8;
      const lookZ = camera.position.z + Math.cos(yaw) * Math.cos(pitch) * 8;
      camera.lookAt(lookX, lookY, lookZ);

      /* 悬浮黄铜黑曜石仪位于螺旋阶梯外侧光井空域，避免与中央梯柱穿插 */
      if (oracleGroup) {
        const oy = curY + 0.12 + Math.sin(clock * 1.3) * 0.08;
        oracleGroup.position.set(2.15, oy, -1.35);
        oracleMesh.rotation.y = clock * 0.42;
        oracleMesh.rotation.x = clock * 0.25;
        oracleGroup.userData.ring1.rotation.z = clock * 0.28;
        oracleGroup.userData.ring2.rotation.y = -clock * 0.22;
      }

      updatePicking();

      /* 更新抽出动画中的书卷矩阵 */
      if (pulledSet.size > 0) {
        let dirty = false;
        pulledSet.forEach((m) => {
          const targetPull = m === hoveredBook ? 1 : 0;
          m.pull += (targetPull - m.pull) * 0.18;
          if (Math.abs(m.pull - targetPull) < 0.01) {
            m.pull = targetPull;
            if (targetPull === 0) pulledSet.delete(m);
          }
          tmpPos.copy(m.basePos).addScaledVector(m.inwardDir, m.pull * 0.34);
          tmpMat.compose(tmpPos, m.quat, m.scale);
          booksInst.setMatrixAt(m.id, tmpMat);
          colorTmp.copy(m.baseColor).lerp(hoverColor, m.pull * 0.55);
          booksInst.setColorAt(m.id, colorTmp);
          dirty = true;
        });
        if (dirty) {
          booksInst.instanceMatrix.needsUpdate = true;
          if (booksInst.instanceColor) booksInst.instanceColor.needsUpdate = true;
        }
      }
    } else {
      /* 词条阅读页背景：站在六角回廊一侧望向深井与多层书墙，随阅读缓缓升降 */
      const scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const scrollRatio = Math.min(1, window.scrollY / scrollMax);
      targetY = 2.2 + scrollRatio * (FLOOR_H * 3.0);
      curY += (targetY - curY) * 0.06;
      const orb = scrollRatio * 0.85 + Math.sin(clock * 0.10) * 0.12;
      camera.position.set(Math.sin(orb) * 4.5, curY, Math.cos(orb) * 4.5);
      camera.lookAt(
        -Math.sin(orb) * 4.0,
        curY + 0.7,
        -Math.cos(orb) * 4.0
      );
    }

    /* 4 盏真实暖烛光跟随当前楼层及上下两层，突出多层六边形纵深 */
    const flicker = 1 + Math.sin(clock * 3.1) * 0.04 + Math.sin(clock * 7.3) * 0.02;
    const baseFlY = Math.round((curY - 2.15) / FLOOR_H) * FLOOR_H + 3.4;
    floorLights[0].position.set(0, baseFlY, 0);
    floorLights[0].intensity = 28 * flicker;
    floorLights[1].position.set(1.8, baseFlY + FLOOR_H, -1.8);
    floorLights[1].intensity = 22;
    floorLights[2].position.set(-1.8, baseFlY - FLOOR_H, -1.2);
    floorLights[2].intensity = 22;
    floorLights[3].position.set(0, baseFlY + FLOOR_H * 2, 0);
    floorLights[3].intensity = 15;

    /* 微尘缓慢上升 */
    const posAttr = dustGeo.getAttribute('position');
    for (let i = 0; i < DUST_N; i++) {
      let y = posAttr.getY(i) + 0.0045;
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
