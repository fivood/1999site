/* ══════════════════════════════════════════════════════════════
   双主题真实 3D D20 骰子渲染器（Canvas HiDPI）
   - 浅色信笺版 (classic)：手绘棉纸剪纸模型（die-paper.png + die-nums.png）
     4 子三角形 3D 透视细分贴图 + 纸艺折痕亮边 + 柔和投射阴影
   - 深色暗夜版 (pixel/dark)：黑曜石鎏金晶石 / 金属游戏道具模型
     Blinn-Phong 高光扫光 + 暖金/冷蓝双色菲涅尔边光 + 镌刻鎏金数字 + 呼吸光晕
   ══════════════════════════════════════════════════════════════ */
(function () {
  const FACE_SIZE = 256;
  const UV0 = [128, 12];   /* 顶角 apex */
  const UV1 = [12, 213];   /* 左下 BL */
  const UV2 = [244, 213];  /* 右下 BR */

  /* die-paper.png (512x512) 内实测绘制三角框顶点 */
  const SRC_APEX = [255, 42];
  const SRC_BL   = [33, 422];
  const SRC_BR   = [478, 422];

  const CAM = 7.2;
  const LIGHT = norm([-0.48, 0.62, 0.88]);
  const RIM_LIGHT = norm([0.68, -0.52, 0.40]);
  const VIEW_DIR = [0, 0, 1];
  const HALF_VEC = norm([LIGHT[0] + VIEW_DIR[0], LIGHT[1] + VIEW_DIR[1], LIGHT[2] + VIEW_DIR[2]]);

  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }
  function norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  function qMul(a, b) {
    return [
      a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
      a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
      a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
    ];
  }
  function qRot(q, v) {
    const p = qMul(qMul(q, [0, v[0], v[1], v[2]]), [q[0], -q[1], -q[2], -q[3]]);
    return [p[1], p[2], p[3]];
  }

  /* 将源三角形 (su0,sv0)-(su1,sv1)-(su2,sv2) 仿射映射到目标三角形 (dx0,dy0)-(dx1,dy1)-(dx2,dy2) */
  function drawTexturedTri(ctx, img, dx0, dy0, dx1, dy1, dx2, dy2, su0, sv0, su1, sv1, su2, sv2) {
    const denom = (su0 - su2) * (sv1 - sv2) - (su1 - su2) * (sv0 - sv2);
    if (Math.abs(denom) < 1e-6) return;

    const cx = (dx0 + dx1 + dx2) / 3;
    const cy = (dy0 + dy1 + dy2) / 3;
    const exp = (x, y) => {
      const vx = x - cx, vy = y - cy;
      const len = Math.hypot(vx, vy) || 1;
      return [x + (vx / len) * 0.55, y + (vy / len) * 0.55];
    };
    const p0 = exp(dx0, dy0), p1 = exp(dx1, dy1), p2 = exp(dx2, dy2);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.closePath();
    ctx.clip();

    const a = ((dx0 - dx2) * (sv1 - sv2) - (dx1 - dx2) * (sv0 - sv2)) / denom;
    const b = ((dy0 - dy2) * (sv1 - sv2) - (dy1 - dy2) * (sv0 - sv2)) / denom;
    const c = ((dx1 - dx2) * (su0 - su2) - (dx0 - dx2) * (su1 - su2)) / denom;
    const d = ((dy1 - dy2) * (su0 - su2) - (dy0 - dy2) * (su1 - su2)) / denom;
    const e = dx2 - a * su2 - c * sv2;
    const f = dy2 - b * su2 - d * sv2;

    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  /* 浅色信笺版：预烘焙手绘棉纸 + 手绘数字面 */
  function bakeFaceCanvas(paperImg, numsAtlas, num, goldAtlas) {
    const cv = document.createElement('canvas');
    cv.width = FACE_SIZE;
    cv.height = FACE_SIZE;
    const ctx = cv.getContext('2d');

    drawTexturedTri(
      ctx, paperImg,
      UV0[0], UV0[1], UV1[0], UV1[1], UV2[0], UV2[1],
      SRC_APEX[0], SRC_APEX[1], SRC_BL[0], SRC_BL[1], SRC_BR[0], SRC_BR[1]
    );

    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#efe5d1';
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
    ctx.restore();

    if (num >= 1 && num <= 20 && numsAtlas) {
      const col = (num - 1) % 5;
      const row = Math.floor((num - 1) / 5);
      const cell = 160;
      const src = goldAtlas || numsAtlas;
      const drawSize = num >= 10 ? 94 : 90;
      const cx = 128, cy = 148;
      ctx.save();
      if (goldAtlas) {
        ctx.shadowColor = 'rgba(204, 146, 42, 0.55)';
        ctx.shadowBlur = 8;
      }
      ctx.drawImage(
        src,
        col * cell, row * cell, cell, cell,
        cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize
      );
      ctx.restore();
    }
    return cv;
  }

  function makeGoldAtlas(numsImg) {
    const cv = document.createElement('canvas');
    cv.width = numsImg.width;
    cv.height = numsImg.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(numsImg, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    const grad = ctx.createLinearGradient(0, 0, 0, cv.height);
    grad.addColorStop(0, '#d49a34');
    grad.addColorStop(0.5, '#a86b18');
    grad.addColorStop(1, '#c98e2b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cv.width, cv.height);
    return cv;
  }

  window.createPaperDie3D = function (canvas, rootUrl, onReady) {
    const ctx = canvas.getContext('2d');
    let paperImg = null;
    let numsImg = null;
    let goldAtlas = null;
    let bakedFaces = null;
    let bakedGold = null;
    let bakedBlank = null;
    let loaded = false;
    let loading = false;

    function ensureLoaded() {
      if (loaded || loading) return;
      loading = true;
      let count = 0;
      const done = () => {
        if (++count < 2) return;
        goldAtlas = makeGoldAtlas(numsImg);
        bakedFaces = new Array(21);
        bakedGold = new Array(21);
        bakedBlank = bakeFaceCanvas(paperImg, null, 0, null);
        for (let n = 1; n <= 20; n++) {
          bakedFaces[n] = bakeFaceCanvas(paperImg, numsImg, n, null);
          bakedGold[n] = bakeFaceCanvas(paperImg, numsImg, n, goldAtlas);
        }
        loaded = true;
        if (onReady) onReady();
      };
      paperImg = new Image();
      paperImg.onload = done;
      paperImg.src = rootUrl + 'ui/die-paper.png';

      numsImg = new Image();
      numsImg.onload = done;
      numsImg.src = rootUrl + 'ui/die-nums.png';
    }

    const orderedCache = new WeakMap();
    function getOrderedVerts(f, V) {
      let ord = orderedCache.get(f);
      if (ord) return ord;
      const i0 = f.v[0], i1 = f.v[1], i2 = f.v[2];
      const right = cross(f.u, f.n);
      const side1 = dot(sub(V[i1], f.c), right);
      ord = side1 < 0 ? [i0, i1, i2] : [i0, i2, i1];
      orderedCache.set(f, ord);
      return ord;
    }

    /* ── 深色暗夜版：黑曜石鎏金晶石 3D 渲染 ── */
    function renderObsidian(q, F, V, isGold, isShut, cssW, cssH, R, proj, vis, topFace, normScale, cx, cy) {
      /* 1) 背后琥珀金神秘学光晕 */
      const auraR = Math.min(cssW, cssH) * (isGold ? 0.56 : 0.48);
      const aura = ctx.createRadialGradient(cx, cy, auraR * 0.12, cx, cy, auraR);
      if (isGold) {
        aura.addColorStop(0, 'rgba(245, 206, 122, 0.36)');
        aura.addColorStop(0.55, 'rgba(216, 165, 76, 0.14)');
        aura.addColorStop(1, 'rgba(216, 165, 76, 0)');
      } else {
        aura.addColorStop(0, isShut ? 'rgba(226, 190, 118, 0.16)' : 'rgba(226, 190, 118, 0.20)');
        aura.addColorStop(0.6, 'rgba(92, 122, 168, 0.08)');
        aura.addColorStop(1, 'rgba(11, 13, 18, 0)');
      }
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      /* 2) 逐面绘制黑曜石金属切面 + 高光扫光 + 内切金饰 + 透视鎏金数字 */
      for (let m = 0; m < vis.length; m++) {
        const { f, n, c } = vis[m];
        const ord = getOrderedVerts(f, V);
        const p0 = proj(R[ord[0]]), p1 = proj(R[ord[1]]), p2 = proj(R[ord[2]]);
        const isWin = isGold && f === topFace;

        const lKey = Math.max(0, dot(n, LIGHT));
        const lRim = Math.max(0, dot(n, RIM_LIGHT));
        const spec = Math.pow(Math.max(0, dot(n, HALF_VEC)), 22);
        const fresnel = Math.pow(1 - Math.max(0, n[2]), 2.2);

        /* 黑曜石渐变面底色（由高光与漫反射驱动的金属切面渐变） */
        const g = ctx.createLinearGradient(p0[0], p0[1], (p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5);
        if (isWin) {
          g.addColorStop(0, '#3a2d1b');
          g.addColorStop(0.5, '#251d14');
          g.addColorStop(1, '#19140e');
        } else {
          const rHi = Math.round(24 + lKey * 34 + spec * 72 + lRim * 14);
          const gHi = Math.round(29 + lKey * 36 + spec * 62 + lRim * 18);
          const bHi = Math.round(41 + lKey * 42 + spec * 44 + lRim * 32);
          const rLo = Math.round(11 + lKey * 16);
          const gLo = Math.round(14 + lKey * 18);
          const bLo = Math.round(21 + lKey * 24);
          g.addColorStop(0, `rgb(${Math.min(255, rHi)},${Math.min(255, gHi)},${Math.min(255, bHi)})`);
          g.addColorStop(1, `rgb(${rLo},${gLo},${bLo})`);
        }

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();

        /* 菲涅尔金色/冷银边光 */
        if (fresnel > 0.12 && !isWin) {
          ctx.fillStyle = `rgba(186, 160, 114, ${(fresnel * 0.14).toFixed(3)})`;
          ctx.fill();
        }
        /* 金属镜面扫光 */
        if (spec > 0.08) {
          ctx.fillStyle = `rgba(255, 236, 188, ${(spec * 0.34).toFixed(3)})`;
          ctx.fill();
        }

        /* 内凹细金三角纹饰（展开态可见，强化游戏神器感） */
        if (!isShut) {
          const fcx = (p0[0] + p1[0] + p2[0]) / 3;
          const fcy = (p0[1] + p1[1] + p2[1]) / 3;
          const ins = (p, t) => [fcx + (p[0] - fcx) * t, fcy + (p[1] - fcy) * t];
          const q0 = ins(p0, 0.84), q1 = ins(p1, 0.84), q2 = ins(p2, 0.84);
          ctx.beginPath();
          ctx.moveTo(q0[0], q0[1]);
          ctx.lineTo(q1[0], q1[1]);
          ctx.lineTo(q2[0], q2[1]);
          ctx.closePath();
          ctx.strokeStyle = isWin
            ? 'rgba(248, 218, 146, 0.55)'
            : `rgba(226, 190, 118, ${(0.08 + lKey * 0.18).toFixed(2)})`;
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
        ctx.restore();

        /* 鎏金外棱边 */
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
        const edgeAlpha = isWin ? 0.96 : (0.34 + lKey * 0.48 + spec * 0.25);
        ctx.strokeStyle = isWin
          ? `rgba(252, 224, 152, ${edgeAlpha.toFixed(2)})`
          : `rgba(226, 190, 118, ${Math.min(0.95, edgeAlpha).toFixed(2)})`;
        ctx.lineWidth = isShut ? 1.05 : (isWin ? 1.8 : 1.25);
        ctx.lineJoin = 'round';
        if (isWin) {
          ctx.shadowColor = 'rgba(245, 206, 122, 0.65)';
          ctx.shadowBlur = 8;
        }
        ctx.stroke();
        ctx.restore();

        /* 3D 透视镌刻鎏金数字 */
        if (!isShut && n[2] > 0.22) {
          const u = qRot(q, f.u);
          const w = cross(u, n);
          const k = CAM / (CAM - c[2]);
          const S = normScale * k * (0.64 / 24);
          const tx = cx + normScale * k * c[0];
          const ty = cy - normScale * k * c[1];
          const alpha = Math.min(1, (n[2] - 0.22) * 2.4);

          ctx.save();
          ctx.transform(S * w[0], -S * w[1], -S * u[0], S * u[1], tx, ty);
          ctx.font = '700 24px "Cinzel", "EB Garamond", Georgia, serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          if (isWin) {
            ctx.shadowColor = 'rgba(255, 214, 118, 0.9)';
            ctx.shadowBlur = 10;
            ctx.fillStyle = '#fff0c2';
          } else if (f === topFace) {
            ctx.shadowColor = 'rgba(226, 190, 118, 0.45)';
            ctx.shadowBlur = 5;
            ctx.fillStyle = `rgba(246, 224, 168, ${alpha.toFixed(2)})`;
          } else {
            ctx.fillStyle = `rgba(214, 182, 120, ${(alpha * 0.84).toFixed(2)})`;
          }
          ctx.fillText(String(f.num), 0, 0);
          if (f.num === 6 || f.num === 9) {
            ctx.strokeStyle = ctx.fillStyle;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(-6, 11);
            ctx.lineTo(6, 11);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    function render(q, F, V, isGold, isShut, theme) {
      const isDark = theme !== 'classic';
      if (!isDark) ensureLoaded();

      const cssW = canvas.clientWidth || 160;
      const cssH = canvas.clientHeight || 160;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.max(2, Math.round(cssW * dpr));
      const ph = Math.max(2, Math.round(cssH * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const cx = cssW * 0.5;
      const cy = cssH * 0.5;
      const radiusScale = Math.min(cssW, cssH) * 0.445;

      const R = new Array(V.length);
      for (let i = 0; i < V.length; i++) R[i] = qRot(q, V[i]);
      const normScale = radiusScale / 1.902113;
      const proj = (v3) => {
        const k = CAM / (CAM - v3[2]);
        return [cx + normScale * k * v3[0], cy - normScale * k * v3[1]];
      };

      const vis = [];
      let topFace = null, topZ = -2;
      for (let m = 0; m < F.length; m++) {
        const f = F[m];
        const n = qRot(q, f.n);
        const c = qRot(q, f.c);
        if (dot(n, [-c[0], -c[1], CAM - c[2]]) <= 0) continue;
        if (n[2] > topZ) { topZ = n[2]; topFace = f; }
        vis.push({ f, n, c });
      }
      vis.sort((a, b) => a.c[2] - b.c[2]);

      if (isDark) {
        renderObsidian(q, F, V, isGold, isShut, cssW, cssH, R, proj, vis, topFace, normScale, cx, cy);
        ctx.restore();
        return;
      }

      /* ── 浅色信笺版：手绘棉纸剪纸 3D 渲染 ── */
      ctx.save();
      ctx.shadowColor = isGold ? 'rgba(184, 134, 42, 0.36)' : 'rgba(56, 36, 16, 0.24)';
      ctx.shadowBlur = isShut ? 6 : 16;
      ctx.shadowOffsetX = isShut ? 2 : 5;
      ctx.shadowOffsetY = isShut ? 3 : 8;
      ctx.fillStyle = '#e7dcc6';
      ctx.beginPath();
      for (let m = 0; m < vis.length; m++) {
        const ord = getOrderedVerts(vis[m].f, V);
        const p0 = proj(R[ord[0]]), p1 = proj(R[ord[1]]), p2 = proj(R[ord[2]]);
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();

      for (let m = 0; m < vis.length; m++) {
        const { f, n } = vis[m];
        const ord = getOrderedVerts(f, V);
        const v0 = R[ord[0]], v1 = R[ord[1]], v2 = R[ord[2]];
        const m01 = [(v0[0] + v1[0]) * 0.5, (v0[1] + v1[1]) * 0.5, (v0[2] + v1[2]) * 0.5];
        const m12 = [(v1[0] + v2[0]) * 0.5, (v1[1] + v2[1]) * 0.5, (v1[2] + v2[2]) * 0.5];
        const m20 = [(v2[0] + v0[0]) * 0.5, (v2[1] + v0[1]) * 0.5, (v2[2] + v0[2]) * 0.5];

        const p0 = proj(v0), p1 = proj(v1), p2 = proj(v2);
        const pm01 = proj(m01), pm12 = proj(m12), pm20 = proj(m20);

        const isWin = isGold && f === topFace;
        const lKey = Math.max(0, dot(n, LIGHT));
        const lRim = Math.max(0, dot(n, RIM_LIGHT));

        if (loaded) {
          const tex = isShut ? bakedBlank : (isWin ? bakedGold[f.num] : bakedFaces[f.num]);
          const u01 = [(UV0[0] + UV1[0]) * 0.5, (UV0[1] + UV1[1]) * 0.5];
          const u12 = [(UV1[0] + UV2[0]) * 0.5, (UV1[1] + UV2[1]) * 0.5];
          const u20 = [(UV2[0] + UV0[0]) * 0.5, (UV2[1] + UV0[1]) * 0.5];

          drawTexturedTri(ctx, tex, p0[0], p0[1], pm01[0], pm01[1], pm20[0], pm20[1], UV0[0], UV0[1], u01[0], u01[1], u20[0], u20[1]);
          drawTexturedTri(ctx, tex, pm01[0], pm01[1], p1[0], p1[1], pm12[0], pm12[1], u01[0], u01[1], UV1[0], UV1[1], u12[0], u12[1]);
          drawTexturedTri(ctx, tex, pm20[0], pm20[1], pm12[0], pm12[1], p2[0], p2[1], u20[0], u20[1], u12[0], u12[1], UV2[0], UV2[1]);
          drawTexturedTri(ctx, tex, pm01[0], pm01[1], pm12[0], pm12[1], pm20[0], pm20[1], u01[0], u01[1], u12[0], u12[1], u20[0], u20[1]);
        } else {
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.lineTo(p2[0], p2[1]);
          ctx.closePath();
          ctx.fillStyle = '#f2e9d6';
          ctx.fill();
        }

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();

        if (isWin) {
          ctx.fillStyle = 'rgba(255, 232, 168, 0.22)';
          ctx.fill();
        } else if (lKey > 0.72) {
          const hi = (lKey - 0.72) / 0.28;
          ctx.fillStyle = `rgba(255, 252, 242, ${(hi * 0.22).toFixed(3)})`;
          ctx.fill();
        } else {
          const sh = Math.pow(1 - lKey / 0.72, 1.15);
          ctx.fillStyle = `rgba(62, 40, 20, ${(sh * 0.38).toFixed(3)})`;
          ctx.fill();
          if (lRim > 0.25) {
            ctx.fillStyle = `rgba(92, 74, 124, ${(lRim * 0.08).toFixed(3)})`;
            ctx.fill();
          }
        }

        if (!isShut && lKey > 0.35) {
          ctx.clip();
          ctx.strokeStyle = `rgba(255, 250, 238, ${(0.25 + lKey * 0.45).toFixed(2)})`;
          ctx.lineWidth = 2.0;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
        ctx.strokeStyle = isWin
          ? 'rgba(186, 134, 42, 0.85)'
          : `rgba(88, 63, 40, ${(0.34 + (1 - lKey) * 0.32).toFixed(2)})`;
        ctx.lineWidth = isShut ? 0.9 : (isWin ? 1.5 : 1.05);
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    return { render, ensureLoaded };
  };
})();
