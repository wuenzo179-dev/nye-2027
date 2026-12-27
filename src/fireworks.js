/* 烟花引擎：粒子池、16 种礼花、夜空与校园剪影、水面倒影、文字粒子 */
;(function (root) {
  'use strict';

  var TAU = Math.PI * 2;
  var FONT = '"PingFang SC","HarmonyOS Sans SC","MiSans","Microsoft YaHei","Noto Sans SC",sans-serif';
  var W = 0, H = 0, DPR = 1, horizon = 0, waterH = 0, srcH = 0, VSCALE = 1;
  var sky, fx, water, sctx, ctx, wctx;

  var P = [], pool = [], shells = [], glows = [];
  var MAXP = 3400;
  var quality = 1, fadeBase = 0.17;
  var running = false, raf = 0, lastT = 0, clock = 0;
  var fpsT = 0, fpsN = 0;
  var hooks = { launch: null, burst: null, fps: null };

  var COLORS = ['#ff4d5e', '#ff9f43', '#ffe27a', '#8dff9f', '#4de2ff', '#6aa8ff', '#b98cff', '#ff7ad9', '#fff6e6'];
  var MAIN = ['peony', 'chrys', 'willow', 'ring', 'saturn', 'heart', 'smiley', 'star', 'spiral', 'crossette', 'strobe', 'palm', 'brocade', 'butterfly', 'crackle'];

  var TYPES = [
    { id: 'random', name: '随机' },
    { id: 'peony', name: '牡丹' },
    { id: 'chrys', name: '菊花' },
    { id: 'willow', name: '垂柳' },
    { id: 'ring', name: '光环' },
    { id: 'saturn', name: '双环' },
    { id: 'heart', name: '爱心' },
    { id: 'smiley', name: '笑脸' },
    { id: 'star', name: '星形' },
    { id: 'spiral', name: '螺旋' },
    { id: 'crossette', name: '千轮' },
    { id: 'strobe', name: '闪烁' },
    { id: 'palm', name: '棕榈' },
    { id: 'brocade', name: '锦冠' },
    { id: 'butterfly', name: '蝴蝶' },
    { id: 'crackle', name: '噼啪' },
    { id: 'meteor', name: '流星' },
    { id: 'text', name: '字' },
    { id: 'rack', name: '排炮' }
  ];

  /* ---------- 小工具 ---------- */
  function rnd() { return Math.random(); }
  function rand(a, b) { return a + (b - a) * Math.random(); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function V(v) { return v * VSCALE; }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  var PAL = [], PALI = {};
  function pal(c) {
    var i = PALI[c];
    if (i === undefined) { i = PAL.length; PAL.push(c); PALI[c] = i; }
    return i;
  }
  function rgbaOf(hex) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',';
  }

  var SPR = {};
  function sprite(col) {
    var s = SPR[col];
    if (s) return s;
    s = document.createElement('canvas');
    s.width = s.height = 32;
    var g = s.getContext('2d');
    var gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.28, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
    SPR[col] = s;
    return s;
  }

  /* ---------- 粒子 ---------- */
  function add(x, y, vx, vy, life, size, col, o) {
    if (P.length >= MAXP) return null;
    var p = pool.length ? pool.pop() : {};
    p.x = x; p.y = y; p.px = x; p.py = y;
    p.vx = vx; p.vy = vy;
    p.life = life; p.max = life;
    p.size = size; p.ci = pal(col); p.c2 = null;
    p.grav = 60; p.drag = 1.4; p.kind = 0;
    p.tw = 0; p.ph = 0; p.delay = 0;
    p.spk = 0; p.spn = 4; p.sprd = 0;
    p.tx = 0; p.ty = 0; p.spr = 0; p.glow = 0;
    if (o) {
      for (var k in o) p[k] = o[k];
      if (o.c2) p.c2 = pal(o.c2);
    }
    P.push(p);
    return p;
  }

  function kill(i) {
    var p = P[i];
    P[i] = P[P.length - 1];
    P.pop();
    pool.push(p);
  }

  function split(p) {
    var n = p.spn, sp = p.spk, i, a, v;
    var col = p.c2 !== null ? PAL[p.c2] : PAL[p.ci];
    for (i = 0; i < n; i++) {
      a = p.sprd ? rnd() * TAU : (i / n) * TAU + 0.42;
      v = p.sprd ? sp * (0.45 + rnd() * 0.8) : sp;
      add(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, rand(0.35, 0.75), Math.max(1.1, p.size * 0.8), col,
        { grav: 70, drag: 1.3, kind: p.sprd ? 0 : 1, tw: p.sprd ? 24 : 0, ph: rnd() * 6 });
    }
  }

  /* ---------- 礼花造型 ---------- */
  function sphere(x, y, c1, c2, n, v, o) {
    var i, u, th, s, sp;
    for (i = 0; i < n; i++) {
      u = rnd() * 2 - 1; th = rnd() * TAU; s = Math.sqrt(1 - u * u);
      sp = v * (0.68 + rnd() * 0.32);
      add(x, y, s * Math.cos(th) * sp, s * Math.sin(th) * sp, rand(1.05, 1.55), rand(1.2, 2), rnd() < 0.22 ? c2 : c1, o);
    }
  }

  var BURST = {
    peony: function (x, y, c1, c2, o) {
      sphere(x, y, c1, c2, Math.round((o.n || 92) * quality), V(195), { grav: 70, drag: 1.5 });
    },
    chrys: function (x, y, c1, c2, o) {
      sphere(x, y, c1, c2, Math.round((o.n || 88) * quality), V(185), { grav: 62, drag: 1.35, kind: 1 });
    },
    willow: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 66) * quality), v = V(118), i, u, th, s, sp;
      for (i = 0; i < n; i++) {
        u = rnd() * 2 - 1; th = rnd() * TAU; s = Math.sqrt(1 - u * u);
        sp = v * (0.45 + rnd() * 0.55);
        add(x, y, s * Math.cos(th) * sp, s * Math.sin(th) * sp, rand(1.9, 2.7), rand(1.1, 1.6),
          rnd() < 0.3 ? c2 : c1, { grav: 155, drag: 0.95, kind: 1, tw: 7, ph: rnd() * 6 });
      }
    },
    ring: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 58) * quality), v = V(172), sq = o.sq || 1, rot = rand(0, Math.PI), i, a, vx, vy;
      for (i = 0; i < n; i++) {
        a = i / n * TAU;
        vx = Math.cos(a) * v; vy = Math.sin(a) * v * sq;
        add(x, y, vx * Math.cos(rot) - vy * Math.sin(rot), vx * Math.sin(rot) + vy * Math.cos(rot),
          rand(1.15, 1.45), 1.8, c1, { grav: 50, drag: 1.6 });
      }
    },
    saturn: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 64) * quality), v = V(178), rot = rand(-0.7, 0.7), sq = rand(0.28, 0.45), i, a, vx, vy;
      for (i = 0; i < n; i++) {
        a = i / n * TAU;
        vx = Math.cos(a) * v; vy = Math.sin(a) * v * sq;
        add(x, y, vx * Math.cos(rot) - vy * Math.sin(rot), vx * Math.sin(rot) + vy * Math.cos(rot),
          rand(1.2, 1.5), 1.8, c1, { grav: 50, drag: 1.6 });
      }
      sphere(x, y, c2, c2, Math.round(34 * quality), V(88), { grav: 55, drag: 1.5 });
    },
    heart: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 86) * quality), v = V(148), i, t, hx, hy, m;
      for (i = 0; i < n; i++) {
        t = i / n * TAU;
        hx = 16 * Math.pow(Math.sin(t), 3);
        hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) - 6;
        m = Math.sqrt(hx * hx + hy * hy) || 1;
        add(x, y, hx / m * v, hy / m * v, rand(1.35, 1.7), 1.9, i % 4 === 0 ? c2 : c1, { grav: 38, drag: 1.4 });
      }
    },
    smiley: function (x, y, c1, c2, o) {
      var v = V(152), i, a, n = Math.round((o.n || 46) * quality);
      for (i = 0; i < n; i++) {
        a = i / n * TAU;
        add(x, y, Math.cos(a) * v, Math.sin(a) * v, rand(1.4, 1.6), 1.9, c1, { grav: 30, drag: 1.5 });
      }
      for (i = 0; i < 9; i++) {
        add(x - v * 0.36, y - v * 0.3, -v * 0.36 + rand(-9, 9), -v * 0.3 + rand(-9, 9), rand(1.4, 1.6), 2.3, c2, { grav: 30, drag: 1.5, glow: 1 });
        add(x + v * 0.36, y - v * 0.3, v * 0.36 + rand(-9, 9), -v * 0.3 + rand(-9, 9), rand(1.4, 1.6), 2.3, c2, { grav: 30, drag: 1.5, glow: 1 });
      }
      for (i = 0; i <= 16; i++) {
        a = Math.PI * 0.17 + (i / 16) * Math.PI * 0.66;
        add(x, y, Math.cos(a) * v * 0.62, Math.sin(a) * v * 0.62, rand(1.4, 1.6), 1.9, c1, { grav: 30, drag: 1.5 });
      }
    },
    star: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 100) * quality), v = V(184), pts = [], i, j, a, r, e, f, p1, p2;
      for (j = 0; j < 10; j++) {
        a = j / 10 * TAU - Math.PI / 2;
        r = (j % 2 === 0) ? v : v * 0.42;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      for (i = 0; i < n; i++) {
        e = i / n * 10; j = Math.floor(e); f = e - j;
        p1 = pts[j]; p2 = pts[(j + 1) % 10];
        add(x, y, p1[0] + (p2[0] - p1[0]) * f, p1[1] + (p2[1] - p1[1]) * f,
          rand(1.3, 1.6), 1.9, j % 2 ? c2 : c1, { grav: 40, drag: 1.4 });
      }
    },
    spiral: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 120) * quality), turns = 3, i, a, sp;
      for (i = 0; i < n; i++) {
        a = i / n * TAU * turns;
        sp = V(56) + (i / n) * V(168);
        add(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rand(1.2, 1.6), 1.7, i % 2 ? c1 : c2, { grav: 50, drag: 1.5 });
      }
    },
    crossette: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 14) * quality), v = V(215), i, u, th, s, sp;
      for (i = 0; i < n; i++) {
        u = rnd() * 2 - 1; th = rnd() * TAU; s = Math.sqrt(1 - u * u);
        sp = v * (0.7 + rnd() * 0.3);
        add(x, y, s * Math.cos(th) * sp, s * Math.sin(th) * sp, rand(0.42, 0.6), 2.6, c1,
          { grav: 40, drag: 0.55, kind: 1, glow: 1, spk: V(125), spn: 4, c2: c2 });
      }
    },
    strobe: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 76) * quality), v = V(170), i, u, th, s, sp;
      for (i = 0; i < n; i++) {
        u = rnd() * 2 - 1; th = rnd() * TAU; s = Math.sqrt(1 - u * u);
        sp = v * (0.68 + rnd() * 0.32);
        add(x, y, s * Math.cos(th) * sp, s * Math.sin(th) * sp, rand(1.7, 2.4), rand(1.2, 1.9),
          rnd() < 0.3 ? c1 : c2, { grav: 55, drag: 1.35, tw: rand(18, 30), ph: rnd() * 6 });
      }
    },
    palm: function (x, y, c1, c2, o) {
      var n = o.n || 9, v = V(236), i, a, sp;
      for (i = 0; i < n; i++) {
        a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2.3;
        sp = v * (0.85 + rnd() * 0.3);
        add(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rand(0.85, 1.05), 3, c1,
          { grav: 130, drag: 0.75, kind: 1, glow: 1, spk: V(105), spn: 7, sprd: 1, c2: c2 });
      }
    },
    brocade: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 132) * quality), v = V(168), i, u, th, s, sp;
      for (i = 0; i < n; i++) {
        u = rnd() * 2 - 1; th = rnd() * TAU; s = Math.sqrt(1 - u * u);
        sp = v * (0.6 + rnd() * 0.4);
        add(x, y, s * Math.cos(th) * sp, s * Math.sin(th) * sp, rand(1.9, 2.7), rand(1.2, 1.7),
          rnd() < 0.35 ? c2 : c1, { grav: 92, drag: 1.05, kind: 1, tw: 16, ph: rnd() * 6 });
      }
    },
    butterfly: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 112) * quality), v = V(62), i, t, r;
      for (i = 0; i < n; i++) {
        t = i / n * TAU;
        r = Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) + Math.pow(Math.sin(t / 12), 5);
        add(x, y, Math.cos(t) * r * v, -Math.sin(t) * r * v, rand(1.3, 1.7), 1.8, i % 3 === 0 ? c2 : c1, { grav: 40, drag: 1.4 });
      }
    },
    crackle: function (x, y, c1, c2, o) {
      var n = Math.round((o.n || 58) * quality), v = V(160), i, u, th, s, sp;
      for (i = 0; i < n; i++) {
        u = rnd() * 2 - 1; th = rnd() * TAU; s = Math.sqrt(1 - u * u);
        sp = v * (0.55 + rnd() * 0.45);
        add(x, y, s * Math.cos(th) * sp, s * Math.sin(th) * sp, rand(0.75, 1.1), 1.8, c1,
          { grav: 60, drag: 1.4, spk: V(70), spn: 3, sprd: 1, c2: '#ffffff' });
      }
    },
    meteor: function (x, y, c1, c2, o) {
      var a = o.ang !== undefined ? o.ang : (rnd() < 0.5 ? rand(0.12, 0.42) : Math.PI - rand(0.12, 0.42));
      var sp = V(560), i;
      for (i = 0; i < 3; i++) {
        add(x, y, Math.cos(a) * sp * (1 + i * 0.07), Math.sin(a) * sp * (1 + i * 0.07),
          rand(0.8, 1.15), 2.4 - i * 0.4, i ? c2 : c1, { grav: 34, drag: 0.3, kind: 1, tw: 18, ph: rnd() * 6, glow: i === 0 ? 1 : 0 });
      }
    }
  };

  /* ---------- 文字粒子 ---------- */
  function sampleText(str, fs, weight, maxPts) {
    var c = document.createElement('canvas');
    c.width = Math.ceil(fs * (str.length * 1.02 + 0.4));
    c.height = Math.ceil(fs * 1.5);
    var g = c.getContext('2d');
    g.font = (weight || 700) + ' ' + fs + 'px ' + FONT;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText(str, c.width / 2, c.height / 2);
    var d = g.getImageData(0, 0, c.width, c.height).data;
    var pts = [], st, x, y;
    for (st = 2; st < 14; st++) {
      pts = [];
      for (y = 0; y < c.height; y += st) {
        for (x = 0; x < c.width; x += st) {
          if (d[(y * c.width + x) * 4 + 3] > 130) pts.push(x - c.width / 2, y - c.height / 2);
        }
      }
      if (pts.length / 2 <= maxPts) break;
    }
    return { pts: pts, st: st };
  }

  function textBurst(str, cx, cy, o) {
    o = o || {};
    var fs = o.size || Math.min(W * 0.2, 132);
    var max = Math.round((o.n || 480) * quality);
    var sm = sampleText(str, fs, o.weight, max);
    var pts = sm.pts;
    var n = pts.length / 2;
    if (!n) return;
    var size = clamp(sm.st * 0.68, 1.8, 3.3);
    var col = o.color || '#ffe7b0', col2 = o.color2 || '#ffffff';
    var life = o.life || 3.6, k, idx, a, sp, tx, ty;
    for (k = 0; k < n; k++) {
      idx = k * 2;
      tx = cx + pts[idx]; ty = cy + pts[idx + 1];
      a = rnd() * TAU; sp = rand(40, 190) * VSCALE;
      add(cx + rand(-18, 18), cy + rand(-18, 18), Math.cos(a) * sp, Math.sin(a) * sp,
        life * rand(0.94, 1.06), size * rand(0.9, 1.15), k % 6 === 0 ? col2 : col,
        { spr: 26, tx: tx, ty: ty, tw: 8, ph: rnd() * 6, delay: rand(0, 0.28) });
    }
    glows.push({ x: cx, y: cy, r: V(120), t: 0, dur: 0.42, rgba: rgbaOf(col) });
    if (hooks.burst) hooks.burst('text', cx, cy, o);
  }

  /* ---------- 发射与爆炸 ---------- */
  function burstAt(x, y, type, o) {
    o = o || {};
    if (!type || type === 'random') type = pick(MAIN);
    if (type === 'text') { textBurst(o.text || '2027', x, y, o); return; }
    if (type === 'rack') { rack(o); return; }
    var f = BURST[type] || BURST.peony;
    var gold = (type === 'willow' || type === 'brocade');
    var c1 = o.color || (gold ? '#ffd98a' : pick(COLORS));
    var c2 = o.color2 || (gold ? '#fff3d0' : pick(COLORS));
    if (c2 === c1) c2 = pick(COLORS);
    f(x, y, c1, c2, o);
    if (type !== 'meteor') {
      glows.push({ x: x, y: y, r: V(66) * (o.big ? 1.25 : 1), t: 0, dur: 0.3, rgba: rgbaOf(c1) });
    }
    if (hooks.burst) hooks.burst(type, x, y, o);
  }

  function launch(type, tx, ty, o) {
    o = o || {};
    var sx = o.sx !== undefined ? o.sx : tx + rand(-W * 0.07, W * 0.07);
    var sy = o.sy !== undefined ? o.sy : H + 8;
    tx = clamp(tx, 12, W - 12);
    ty = clamp(ty, H * 0.07, horizon * 0.94);
    var dist = Math.sqrt((tx - sx) * (tx - sx) + (ty - sy) * (ty - sy));
    var dur = o.dur || clamp(dist / (H * 1.15), 0.65, 1.55);
    shells.push({ x: sx, y: sy, sx: sx, sy: sy, tx: tx, ty: ty, t: 0, dur: dur, type: type || 'random', o: o, sp: 0 });
    if (hooks.launch) hooks.launch(type || 'random', tx, ty, o);
  }

  function rack(o) {
    o = o || {};
    var n = o.n || 7, i, f;
    for (i = 0; i < n; i++) {
      f = (i + 0.5) / n;
      launch(o.type || 'peony', W * (0.08 + 0.84 * f), H * rand(0.13, 0.3), {
        sx: W * (0.08 + 0.84 * f), color: o.color, color2: o.color2, big: o.big,
        dur: 0.85 + i * 0.035
      });
    }
  }

  /* ---------- 每帧 ---------- */
  function step(dt, fadeK) {
    var i, n, p, a, t, k, d, r, g, s, boost, sp2;

    for (i = shells.length - 1; i >= 0; i--) {
      s = shells[i];
      s.t += dt;
      k = s.t / s.dur;
      if (k >= 1) { shells.splice(i, 1); burstAt(s.tx, s.ty, s.type, s.o); continue; }
      var e = 1 - (1 - k) * (1 - k);
      var nx = s.sx + (s.tx - s.sx) * e, ny = s.sy + (s.ty - s.sy) * e;
      s.sp -= dt;
      if (s.sp <= 0) {
        s.sp = 0.009 / quality;
        add(nx, ny, rand(-14, 14), rand(6, 44), rand(0.2, 0.44), 1.3, '#ffdca8', { grav: 46, drag: 1 });
      }
      s.x = nx; s.y = ny;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#fff1d2';
      ctx.fillRect(nx - 1, ny - 1, 2, 2);
      ctx.globalAlpha = 0.42;
      r = 6 * VSCALE;
      ctx.drawImage(sprite('#ffcf8a'), nx - r, ny - r, r * 2, r * 2);
    }

    n = P.length;
    var ci = -1;
    ctx.lineCap = 'round';
    for (i = n - 1; i >= 0; i--) {
      p = P[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.px = p.x; p.py = p.y;
      boost = 1;
      if (p.spr > 0) {
        d = 1 - 9 * dt;
        p.vx = (p.vx + (p.tx - p.x) * p.spr * dt) * d;
        p.vy = (p.vy + (p.ty - p.y) * p.spr * dt) * d;
        sp2 = p.vx * p.vx + p.vy * p.vy;
        boost = fadeK * (1.8 + 2.2 * (sp2 > 40000 ? 1 : sp2 / 40000));
      } else {
        p.vy += p.grav * dt;
        d = 1 - p.drag * dt;
        if (d < 0) d = 0;
        p.vx *= d; p.vy *= d;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) { if (p.spk) split(p); kill(i); continue; }
      if (p.x < -80 || p.x > W + 80 || p.y > H + 80) { kill(i); continue; }
      t = p.life / p.max;
      a = t < 0.3 ? t / 0.3 : 1;
      if (p.tw) a *= 0.28 + 0.72 * Math.abs(Math.sin(p.life * p.tw + p.ph));
      a *= boost;
      if (a < 0.02) continue;
      if (p.ci !== ci) { ctx.fillStyle = PAL[p.ci]; ctx.strokeStyle = PAL[p.ci]; ci = p.ci; }
      ctx.globalAlpha = a;
      if (p.kind === 1) {
        ctx.lineWidth = p.size;
        ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); ctx.stroke();
      } else {
        r = p.size;
        ctx.fillRect(p.x - r * 0.5, p.y - r * 0.5, r, r);
      }
      if (p.glow) {
        ctx.globalAlpha = a * 0.5;
        r = p.size * 3.4;
        ctx.drawImage(sprite(PAL[p.ci]), p.x - r, p.y - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;

    for (i = glows.length - 1; i >= 0; i--) {
      g = glows[i];
      g.t += dt;
      k = g.t / g.dur;
      if (k >= 1) { glows.splice(i, 1); continue; }
      a = (1 - k) * 0.26;
      r = g.r * (0.45 + 0.55 * k);
      var gr = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, r);
      gr.addColorStop(0, 'rgba(255,255,255,' + (a * 0.9).toFixed(3) + ')');
      gr.addColorStop(0.18, g.rgba + (a * 0.7).toFixed(3) + ')');
      gr.addColorStop(1, g.rgba + '0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = gr;
      ctx.fillRect(g.x - r, g.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  function renderWater(now) {
    wctx.clearRect(0, 0, W, waterH);
    var bands = 20, bh = waterH / bands, sh = srcH / bands, i, sy, dx;
    for (i = 0; i < bands; i++) {
      sy = horizon - (i + 1) * sh;
      dx = Math.sin(now * 0.0015 + i * 0.62) * (1.2 + i * 0.3);
      wctx.globalAlpha = 0.6 - (i / bands) * 0.34;
      wctx.drawImage(fx, 0, sy * DPR, W * DPR, sh * DPR, dx, i * bh, W, bh + 0.8);
    }
    wctx.globalAlpha = 1;
  }

  function frame(now) {
    if (!running) return;
    raf = root.requestAnimationFrame(frame);
    var dt = (now - lastT) / 1000;
    lastT = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.1) dt = 0.1;
    clock += dt;
    fpsT += dt; fpsN++;
    if (fpsT >= 1) {
      if (hooks.fps) hooks.fps(fpsN / fpsT);
      fpsT = 0; fpsN = 0;
    }

    var fade = 1 - Math.pow(1 - fadeBase, dt * 60);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,' + fade.toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    step(dt, fade);
    renderWater(now);
  }

  /* ---------- 背景：夜空 / 银河 / 校园剪影 / 水面 ---------- */
  var STARS = (function () {
    var r = mulberry32(20270101), a = [], i;
    for (i = 0; i < 340; i++) {
      a.push({
        u: r(),
        v: r() * 0.94,
        j: (r() - 0.5) * 0.17,
        band: r() < 0.42,
        s: r() > 0.965 ? 1.7 : r() > 0.8 ? 1.15 : 0.75,
        a: 0.22 + r() * 0.62,
        t: r()
      });
    }
    return a;
  })();

  function drawCampus(c, w, h, s, ox) {
    function X(v) { return ox + v * s; }
    function Y(v) { return h - v * s; }
    var i, r, q, x, y, lit;
    var rw = mulberry32(77);

    c.fillStyle = '#05061a';
    function block(x0, x1, top) { c.fillRect(X(x0), Y(top), (x1 - x0) * s, top * s); }

    block(14, 118, 62);
    block(118, 141, 22);
    block(140, 252, 78);
    block(178, 214, 104);
    c.beginPath(); c.moveTo(X(175), Y(104)); c.lineTo(X(196), Y(126)); c.lineTo(X(217), Y(104)); c.closePath(); c.fill();
    block(262, 330, 44);
    c.beginPath(); c.arc(X(296), Y(44), 31 * s, Math.PI, 0); c.fill();
    block(340, 388, 56);

    c.fillRect(X(257) - 0.9 * s, Y(98), 1.8 * s, 98 * s);
    c.fillStyle = '#b23a30';
    c.fillRect(X(257), Y(98), 15 * s, 9 * s);

    c.fillStyle = '#05061a';
    for (i = 0; i < 5; i++) {
      x = [4, 130, 336, 392, 258][i];
      r = [10, 10, 12, 10, 6][i];
      c.beginPath(); c.arc(X(x), Y(r * 1.2), r * s, 0, TAU); c.fill();
      c.fillRect(X(x) - 1.2 * s, Y(r * 1.2), 2.4 * s, r * 1.2 * s);
    }
    c.fillRect(X(334) - 1 * s, Y(27), 2 * s, 27 * s);
    c.fillRect(X(334), Y(27), 9 * s, 6 * s);
    c.fillRect(X(342) - 1 * s, Y(22), 1.6 * s, 3 * s);

    function win(x0, base, rows, cols, ww, wh, gx, gy, rate) {
      for (r = 0; r < rows; r++) {
        for (q = 0; q < cols; q++) {
          lit = rw() < rate;
          c.fillStyle = lit ? 'rgba(255,206,124,' + (0.5 + rw() * 0.42).toFixed(2) + ')' : 'rgba(74,88,146,.26)';
          x = x0 + q * (ww + gx); y = base + r * (wh + gy);
          c.fillRect(X(x), Y(y + wh), ww * s, wh * s);
        }
      }
    }
    win(22, 8, 4, 7, 8, 7, 5.6, 4, 0.46);
    win(148, 8, 5, 9, 8, 7, 3.4, 4, 0.5);
    win(346, 8, 4, 4, 6, 6, 3, 3.4, 0.42);
    win(270, 8, 2, 5, 8, 8, 3, 4, 0.4);

    c.fillStyle = 'rgba(255,224,160,.9)';
    c.beginPath(); c.arc(X(196), Y(92), 8.5 * s, 0, TAU); c.fill();
    c.strokeStyle = '#05061a';
    c.lineWidth = 1.1 * s;
    c.beginPath(); c.moveTo(X(196), Y(92)); c.lineTo(X(196), Y(97)); c.moveTo(X(196), Y(92)); c.lineTo(X(200), Y(92)); c.stroke();

    var lamps = [126, 256, 332];
    for (i = 0; i < lamps.length; i++) {
      c.fillStyle = '#05061a';
      c.fillRect(X(lamps[i]) - 0.7 * s, Y(21), 1.4 * s, 21 * s);
      var lg = c.createRadialGradient(X(lamps[i]), Y(22), 0, X(lamps[i]), Y(22), 9 * s);
      lg.addColorStop(0, 'rgba(255,214,140,.95)');
      lg.addColorStop(0.35, 'rgba(255,190,110,.35)');
      lg.addColorStop(1, 'rgba(255,180,90,0)');
      c.fillStyle = lg;
      c.fillRect(X(lamps[i]) - 9 * s, Y(31), 18 * s, 18 * s);
    }

    c.fillStyle = '#04051a';
    c.fillRect(0, h - 3 * s, w, 3 * s);
  }

  function drawBg() {
    var c = sctx, i, s, x, y, g, a;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.clearRect(0, 0, W, H);

    g = c.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, '#02030a');
    g.addColorStop(0.42, '#060a20');
    g.addColorStop(0.78, '#121036');
    g.addColorStop(1, '#2c1c4f');
    c.fillStyle = g;
    c.fillRect(0, 0, W, horizon + 1);

    c.save();
    c.translate(W * 0.42, horizon * 0.32);
    c.rotate(-0.46);
    c.scale(1, 0.26);
    g = c.createRadialGradient(0, 0, 0, 0, 0, W * 0.95);
    g.addColorStop(0, 'rgba(130,140,235,.17)');
    g.addColorStop(0.45, 'rgba(96,86,200,.08)');
    g.addColorStop(1, 'rgba(60,60,160,0)');
    c.fillStyle = g;
    c.fillRect(-W, -W, W * 2, W * 2);
    c.restore();

    for (i = 0; i < STARS.length; i++) {
      s = STARS[i];
      x = s.u * W;
      y = s.band
        ? clamp(0.32 - 0.495 * (s.u - 0.42) * (W / horizon) + s.j, 0.02, 0.94) * horizon
        : s.v * horizon;
      a = s.a * (1 - (y / horizon) * 0.55);
      c.fillStyle = 'rgba(' + (205 + s.t * 50 | 0) + ',' + (212 + s.t * 43 | 0) + ',' + (240 + s.t * 15 | 0) + ',' + a.toFixed(2) + ')';
      c.fillRect(x, y, s.s, s.s);
    }

    g = c.createLinearGradient(0, horizon * 0.62, 0, horizon);
    g.addColorStop(0, 'rgba(60,40,110,0)');
    g.addColorStop(1, 'rgba(90,52,120,.3)');
    c.fillStyle = g;
    c.fillRect(0, horizon * 0.62, W, horizon * 0.38);

    c.fillStyle = '#0d0c26';
    c.beginPath();
    c.moveTo(0, horizon);
    for (x = 0; x <= W; x += 6) {
      y = horizon - H * (0.022 + 0.016 * Math.sin(x * 0.011 + 1.3) + 0.011 * Math.sin(x * 0.031 + 0.4) + 0.006 * Math.sin(x * 0.083));
      c.lineTo(x, y);
    }
    c.lineTo(W, horizon);
    c.closePath();
    c.fill();

    var silH = Math.round(H * 0.2);
    var sil = document.createElement('canvas');
    sil.width = Math.round(W * DPR);
    sil.height = Math.round(silH * DPR);
    var sc = sil.getContext('2d');
    sc.setTransform(DPR, 0, 0, DPR, 0, 0);
    var s2 = clamp(W / 390, 1, 1.55);
    drawCampus(sc, W, silH, s2, (W - 390 * s2) / 2);

    c.drawImage(sil, 0, horizon - silH, W, silH);
    c.save();
    c.translate(0, horizon * 1.86);
    c.scale(1, -0.86);
    c.globalAlpha = 0.3;
    c.drawImage(sil, 0, horizon - silH, W, silH);
    c.restore();

    g = c.createLinearGradient(0, horizon, 0, H);
    g.addColorStop(0, '#0d0e28');
    g.addColorStop(0.4, '#070817');
    g.addColorStop(1, '#03040c');
    c.fillStyle = g;
    c.globalAlpha = 0.86;
    c.fillRect(0, horizon, W, waterH);
    c.globalAlpha = 1;

    c.fillStyle = 'rgba(160,170,255,.14)';
    c.fillRect(0, horizon - 0.5, W, 1);
  }

  /* ---------- 尺寸与生命周期 ---------- */
  function resize() {
    var w = Math.max(280, root.innerWidth || document.documentElement.clientWidth);
    var h = Math.max(320, root.innerHeight || document.documentElement.clientHeight);
    var d = Math.min(root.devicePixelRatio || 1, 2);
    var maxPx = 3400000;
    if (w * h * d * d > maxPx) d = Math.sqrt(maxPx / (w * h));
    W = w; H = h; DPR = d;
    horizon = Math.round(H * 0.7);
    waterH = H - horizon;
    srcH = horizon * 0.9;
    VSCALE = clamp(Math.min(W, H) / 400, 0.8, 1.6);

    sky.width = Math.round(W * DPR); sky.height = Math.round(H * DPR);
    fx.width = Math.round(W * DPR); fx.height = Math.round(H * DPR);
    water.width = Math.round(W * DPR); water.height = Math.round(waterH * DPR);
    sky.style.width = W + 'px'; sky.style.height = H + 'px';
    fx.style.width = W + 'px'; fx.style.height = H + 'px';
    water.style.width = W + 'px'; water.style.height = waterH + 'px';

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    wctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawBg();
  }

  function start() {
    if (running) return;
    running = true;
    lastT = root.performance && root.performance.now ? root.performance.now() : Date.now();
    raf = root.requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (raf) root.cancelAnimationFrame(raf);
    raf = 0;
  }

  function init() {
    sky = document.getElementById('bg');
    fx = document.getElementById('fx');
    water = document.getElementById('water');
    sctx = sky.getContext('2d');
    ctx = fx.getContext('2d');
    wctx = water.getContext('2d');
    resize();
    var t = 0;
    function onResize() {
      if (t) root.clearTimeout(t);
      t = root.setTimeout(resize, 120);
    }
    root.addEventListener('resize', onResize);
    root.addEventListener('orientationchange', onResize);
  }

  root.FX = {
    init: init, resize: resize, start: start, stop: stop,
    launch: launch, burstAt: burstAt, rack: rack, text: textBurst,
    setQuality: function (q) { quality = clamp(q, 0.45, 1); },
    getQuality: function () { return quality; },
    setFade: function (f) { fadeBase = clamp(f, 0.08, 0.4); },
    on: function (name, fn) { hooks[name] = fn; },
    count: function () { return P.length; },
    horizon: function () { return horizon; },
    size: function () { return { w: W, h: H, dpr: DPR }; },
    TYPES: TYPES, COLORS: COLORS, MAIN: MAIN
  };
})(typeof window !== 'undefined' ? window : this);
