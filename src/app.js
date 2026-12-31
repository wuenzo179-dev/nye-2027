/* 页面逻辑：倒计时、零点大秀、交互燃放、祝福卡片 */
;(function (root) {
  'use strict';

  var doc = document;
  var $ = function (id) { return doc.getElementById(id); };
  var TARGET = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();   // 2027-01-01 00:00 本地时间
  var WORDS = ['2027', '新年快乐', '好运', '进步', '金榜', '蒙的全对', '超常发挥', '上岸'];

  var fxCanvas = $('fx');
  var state = {
    type: 'random',
    auto: true,
    autoTimer: 0,
    showTimers: [],
    blessed: false,
    cardOpen: false,
    seed: 0,
    bless: null,
    to: '',
    wordIdx: 0,
    lastSec: -1,
    fpsWarm: 0,
    sound: true,
    cdN: 0,
    seen: []
  };

  /* ---------- 工具 ---------- */
  function rnd() { return Math.random(); }
  function rand(a, b) { return a + (b - a) * Math.random(); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad6(n) { n = String(n); while (n.length < 6) n = '0' + n; return n; }

  /* 匹配码就是祝福的种子（6 位）：同一个码永远解出同一条祝福 */
  function normSeed(v) {
    v = Math.abs(Math.floor(Number(v) || 0)) % 1000000;
    return v || 1;
  }

  /* 两个人的匹配度：只由两个匹配码决定，且与先后顺序无关 */
  function matchPct(a, b) {
    var s = a < b ? a + '-' + b : b + '-' + a;
    var h = 2166136261, i;
    for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 62 + ((h >>> 0) % 38);
  }

  function matchVerdict(p) {
    if (p >= 95) return '天生一对，默契拉满';
    if (p >= 88) return '同频共振，合拍得很';
    if (p >= 78) return '相处舒服，关系稳定';
    if (p >= 70) return '有点默契，偶尔对不上电波';
    return '各有各的频道，但也不冲突';
  }

  /* 一段 0.5 秒的静音 WAV（8kHz 单声道），用来撑开微信的音频会话 */
  function silentWav() {
    var n = 4000, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), i, s = '', bytes;
    function w(o, str) { for (var j = 0; j < str.length; j++) v.setUint8(o + j, str.charCodeAt(j)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    bytes = new Uint8Array(buf);
    for (i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return 'data:audio/wav;base64,' + root.btoa(s);
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function store(k, v) {
    try {
      if (v === undefined) { var s = root.localStorage.getItem(k); return s ? JSON.parse(s) : null; }
      root.localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { }
    return null;
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.remove('show'); }, 2000);
  }

  function copyText(text, okMsg) {
    /* 先在点击手势里同步试 execCommand：微信 iOS 上异步回调里再复制通常会失败 */
    var ta = doc.createElement('textarea'), ok = false;
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;padding:0;border:0;opacity:0';
    doc.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    try { ok = doc.execCommand('copy'); } catch (e) { }
    doc.body.removeChild(ta);
    if (ok) { toast(okMsg); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); },
        function () { toast('复制失败，请长按文字手动复制'); });
    } else toast('复制失败，请长按文字手动复制');
  }

  /* ---------- 烟花种类选择 ---------- */
  function buildTypes() {
    var box = $('types'), i;
    for (i = 0; i < FX.TYPES.length; i++) {
      (function (t) {
        var b = doc.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', t.id === state.type ? 'true' : 'false');
        if (t.id === state.type) b.className = 'on';
        b.textContent = t.name;
        b.addEventListener('click', function () {
          state.type = t.id;
          var all = box.querySelectorAll('button');
          for (var j = 0; j < all.length; j++) {
            all[j].setAttribute('aria-selected', 'false');
            all[j].className = '';
          }
          b.setAttribute('aria-selected', 'true');
          b.className = 'on';
          $('cur-name').textContent = t.name;
          fire(t.id, FX.size().w * rand(0.25, 0.75), FX.size().h * rand(0.16, 0.34));
        });
        box.appendChild(b);
      })(FX.TYPES[i]);
    }
  }

  function fire(type, x, y) {
    if (type === 'rack') FX.rack({ n: 5 });
    else if (type === 'meteor') FX.burstAt(x, y, 'meteor');
    else if (type === 'text') FX.text(WORDS[state.wordIdx++ % WORDS.length], x, y, { size: Math.min(FX.size().w * 0.17, 110), n: 360 });
    else FX.launch(type, x, y);
  }

  /* ---------- 交互燃放 ---------- */
  function bindPointer() {
    var hold = 0;
    function down(x, y) {
      if (y > FX.horizon() * 0.97) y = FX.horizon() * 0.6;
      fire(state.type, x, y);
      clearInterval(hold);
      hold = setInterval(function () {
        if (state.cardOpen || doc.hidden || state.type === 'text') return;
        fire(state.type, FX.size().w * rand(0.12, 0.88), FX.size().h * rand(0.1, 0.42));
      }, 170);
    }
    function up() { clearInterval(hold); hold = 0; }
    state.stopHold = up;

    if (root.PointerEvent) {
      fxCanvas.addEventListener('pointerdown', function (e) { if (!e.button) down(e.clientX, e.clientY); });
      fxCanvas.addEventListener('pointerup', up);
      fxCanvas.addEventListener('pointercancel', up);
      fxCanvas.addEventListener('pointerleave', up);
    } else {
      /* 老安卓微信内核不派发 pointer 事件，退回 touch / mouse */
      fxCanvas.addEventListener('touchstart', function (e) {
        var t = e.changedTouches[0];
        if (e.cancelable) e.preventDefault();
        if (t) down(t.clientX, t.clientY);
      }, { passive: false });
      fxCanvas.addEventListener('touchend', up);
      fxCanvas.addEventListener('touchcancel', up);
      fxCanvas.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
      fxCanvas.addEventListener('mousedown', function (e) { if (!e.button) down(e.clientX, e.clientY); });
      root.addEventListener('mouseup', up);
    }
    fxCanvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /* ---------- 自动燃放 ---------- */
  function autoOnce() {
    var s = FX.size(), past = Date.now() >= TARGET;
    var t = pick(FX.MAIN);
    if (rnd() < 0.16) FX.launch('willow', s.w * rand(0.2, 0.8), s.h * rand(0.14, 0.3));
    else FX.launch(t, s.w * rand(0.14, 0.86), s.h * rand(0.1, 0.42));
    if (rnd() < 0.12) FX.burstAt(s.w * rand(0.1, 0.9), s.h * rand(0.06, 0.3), 'meteor');
    if (past && rnd() < 0.3) FX.burstAt(s.w * rand(0.2, 0.8), s.h * rand(0.12, 0.34), pick(['heart', 'smiley', 'star', 'saturn']));
  }

  function autoLoop() {
    clearTimeout(state.autoTimer);
    if (!state.auto || state.cardOpen || doc.hidden || Date.now() < (state.showUntil || 0)) return;
    autoOnce();
    var past = Date.now() >= TARGET;
    state.autoTimer = setTimeout(autoLoop, past ? rand(700, 1500) : rand(1400, 2600));
  }

  function setAuto(v) {
    state.auto = v;
    var b = $('btn-auto');
    b.setAttribute('aria-pressed', v ? 'true' : 'false');
    b.textContent = '自动燃放 · ' + (v ? '开' : '关');
    autoLoop();
  }

  /* ---------- 零点大秀 ---------- */
  function at(ms, fn) { state.showTimers.push(setTimeout(fn, ms)); }

  function clearShow() {
    for (var i = 0; i < state.showTimers.length; i++) clearTimeout(state.showTimers[i]);
    state.showTimers = [];
  }

  function flash() {
    var f = $('flash');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  }

  function span(n, fn, y0, y1) {
    var s = FX.size(), hz = FX.horizon(), i;
    if (y0 === undefined) y0 = 0.12;
    if (y1 === undefined) y1 = 0.44;
    for (i = 0; i < n; i++) fn(s.w * (0.1 + 0.8 * ((i + 0.5) / n)) + rand(-12, 12), hz * rand(y0, y1));
  }

  function sides(n, fn, y0, y1) {
    var s = FX.size(), hz = FX.horizon(), i;
    if (y0 === undefined) y0 = 0.22;
    if (y1 === undefined) y1 = 0.56;
    for (i = 0; i < n; i++) fn(s.w * (i % 2 === 0 ? rand(0.08, 0.3) : rand(0.7, 0.92)), hz * rand(y0, y1));
  }

  function grandShow(auto) {
    clearShow();
    clearTimeout(state.autoTimer);
    state.showUntil = Date.now() + 19000;
    state.pendingShow = false;
    /* 重新开秀时把上一轮没播完的三行字收掉，避免定时器被清后卡在半途 */
    var ep = $('epi'), eps = ep.getElementsByTagName('p'), k;
    ep.classList.remove('out');
    for (k = 0; k < eps.length; k++) eps[k].classList.remove('on');
    var s = FX.size(), hz = FX.horizon(), cx = s.w * 0.5;
    flash();
    SND.chime();

    at(0, function () { FX.rack({ n: 9, type: 'peony', big: true }); });
    at(420, function () { FX.rack({ n: 7, type: 'chrys' }); });
    at(950, function () { FX.text('2027', cx, hz * 0.4, { size: Math.min(s.w * 0.3, 190), n: 640, life: 3.8 }); });
    at(2600, function () { sides(4, function (x, y) { FX.burstAt(x, y, 'willow', { big: true }); }, 0.62, 0.8); });
    at(3600, function () {
      span(3, function (x, y) { FX.burstAt(x, y, 'heart'); }, 0.5, 0.68);
      span(2, function (x, y) { FX.burstAt(x, y, 'smiley'); }, 0.5, 0.68);
    });
    at(4500, function () { FX.rack({ n: 9, type: 'ring' }); });
    at(5200, function () { FX.text('新年快乐', cx, hz * 0.4, { size: Math.min(s.w * 0.21, 136), n: 700, life: 3.8 }); });
    at(6800, function () { sides(6, function (x, y) { FX.burstAt(x, y, 'palm', { big: true }); }, 0.72, 0.88); });
    at(9200, function () { span(10, function (x, y) { FX.burstAt(x, y, 'meteor'); }, 0.08, 0.3); });
    at(8800, function () { span(5, function (x, y) { FX.burstAt(x, y, 'brocade', { big: true }); }, 0.2, 0.5); });
    at(9800, function () {
      span(4, function (x, y) { FX.burstAt(x, y, 'spiral'); }, 0.2, 0.5);
      span(4, function (x, y) { FX.burstAt(x, y, 'saturn'); }, 0.3, 0.6);
    });
    at(10800, function () {
      span(6, function (x, y) { FX.burstAt(x, y, 'crossette'); }, 0.2, 0.55);
      span(4, function (x, y) { FX.burstAt(x, y, 'star'); }, 0.3, 0.6);
    });
    at(11800, function () {
      span(4, function (x, y) { FX.burstAt(x, y, 'butterfly'); }, 0.25, 0.55);
      span(4, function (x, y) { FX.burstAt(x, y, 'strobe'); }, 0.3, 0.6);
    });
    at(12800, function () { FX.rack({ n: 11, type: 'peony', big: true }); });
    at(14000, function () {
      FX.text('2027', cx, hz * 0.4, { size: Math.min(s.w * 0.3, 190), n: 640, life: 3.6 });
      sides(6, function (x, y) { FX.burstAt(x, y, 'willow', { big: true }); }, 0.62, 0.82);
    });
    at(15400, function () { FX.rack({ n: 9, type: 'chrys' }); });
    at(16600, function () { span(8, function (x, y) { FX.burstAt(x, y, 'crackle'); }, 0.2, 0.6); FX.rack({ n: 7, type: 'palm' }); });
    at(18500, function () {
      state.showUntil = 0;   /* 先清掉"大秀中"标记，否则 autoLoop 会被拦住，自动燃放就再也回不来了 */
      autoLoop();
      if (auto) showEpilogue();
    });
  }

  /* 零点烟花放完后，三行字先后浮现，停顿一会儿再消失 */
  function showEpilogue() {
    var box = $('epi'), ps = box.getElementsByTagName('p'), i, gap = 1900;
    box.classList.remove('out');
    for (i = 0; i < ps.length; i++) ps[i].classList.remove('on');
    for (i = 0; i < ps.length; i++) {
      (function (p, t) { at(t, function () { p.classList.add('on'); }); })(ps[i], 400 + i * gap);
    }
    at(400 + ps.length * gap + 1600, function () { box.classList.add('out'); });
    at(400 + ps.length * gap + 1600 + 1400, function () {
      for (var j = 0; j < ps.length; j++) ps[j].classList.remove('on');
      box.classList.remove('out');
    });
  }

  /* ---------- 倒计时 ---------- */
  function tick() {
    var now = Date.now(), diff = TARGET - now;
    if (diff <= 0) {
      if (!state.blessed) {
        state.blessed = true;
        $('top').classList.add('ny');
        $('ny-box').hidden = false;
        /* 卡片开着时先不播，等用户关掉卡片再从头播，免得大秀被弹层挡住 */
        if (state.cardOpen) state.pendingShow = true;
        else grandShow(true);
      }
      return;
    }
    var sec = Math.floor(diff / 1000);
    if (sec === state.lastSec) return;
    state.lastSec = sec;
    var d = Math.floor(sec / 86400), h = Math.floor(sec / 3600) % 24, m = Math.floor(sec / 60) % 60, s = sec % 60;
    $('cd-d').textContent = pad2(d);
    $('cd-h').textContent = pad2(h);
    $('cd-m').textContent = pad2(m);
    $('cd-s').textContent = pad2(s);
    var cd = $('cd');
    /* 归零的单位去掉，剩下的放大居中 */
    var sd = d > 0, sh = sd || h > 0, sm = sh || m > 0;
    $('cd-u-d').hidden = !sd; $('cd-sep-1').hidden = !sd;
    $('cd-u-h').hidden = !sh; $('cd-sep-2').hidden = !sh;
    $('cd-u-m').hidden = !sm; $('cd-sep-3').hidden = !sm;
    var n = sd ? 4 : sh ? 3 : sm ? 2 : 1;
    if (n !== state.cdN) { state.cdN = n; cd.className = 'n' + n; }
    cd.classList.remove('tick');
    void cd.offsetWidth;
    cd.classList.add('tick');
    if (sec <= 10) {
      var w = FX.size().w, hz = FX.horizon();
      FX.burstAt(w * rand(0.2, 0.8), hz * rand(0.18, 0.4), sec % 2 ? 'peony' : 'ring');
      if (sec <= 3) flash();
    }
  }

  /* ---------- 祝福 ---------- */
  var LUCKY_FW = [
    { id: 'peony', name: '牡丹' }, { id: 'chrys', name: '菊花' }, { id: 'willow', name: '垂柳' },
    { id: 'ring', name: '光环' }, { id: 'saturn', name: '双环' }, { id: 'heart', name: '爱心' },
    { id: 'smiley', name: '笑脸' }, { id: 'star', name: '星形' }, { id: 'spiral', name: '螺旋' },
    { id: 'crossette', name: '千轮' }, { id: 'strobe', name: '闪烁' }, { id: 'palm', name: '棕榈' },
    { id: 'brocade', name: '锦冠' }, { id: 'butterfly', name: '蝴蝶' }, { id: 'crackle', name: '噼啪' },
    { id: 'meteor', name: '流星' }
  ];

  function trimEnd(s) { return String(s).replace(/[，,。.！!？?；;、\s]+$/, ''); }

  /* 固定 seed 时结果只由 seed 决定：不能掺入本机去重列表，否则专属链接会失效 */
  function genBless(seed) {
    var B = root.BLESSINGS;
    if (!B) return null;
    seed = normSeed(seed);
    var code = pad6(seed);
    var R = mulberry32(seed), text, mode, a, b, o;
    mode = R();
    if (mode < 0.52) {
      a = B.openers[(R() * B.openers.length) | 0];
      b = B.wishes[(R() * B.wishes.length) | 0];
      text = trimEnd(a.s) + '，' + trimEnd(b.s) + '。';
    } else if (mode < 0.77) {
      o = B.solo[(R() * B.solo.length) | 0];
      text = o.s;
    } else {
      o = B.puns[(R() * B.puns.length) | 0];
      text = o.s;
    }

    var fw = LUCKY_FW[(R() * LUCKY_FW.length) | 0];
    return {
      seed: seed,
      code: code,
      text: text,
      title: B.titles[(R() * B.titles.length) | 0],
      yi: B.yi[(R() * B.yi.length) | 0],
      ji: B.ji[(R() * B.ji.length) | 0],
      fw: fw,
      color: B.lucky.colors[(R() * B.lucky.colors.length) | 0],
      item: B.lucky.items[(R() * B.lucky.items.length) | 0],
      sub: B.lucky.subjects[(R() * B.lucky.subjects.length) | 0],
      num: 1 + Math.floor(R() * 99),
      luck: 60 + Math.floor(R() * 40),
      no: '2027' + code
    };
  }

  /* 新抽一条：换种子直到不与本机最近抽过的重复 */
  function genFresh() {
    var b = null, tries = 0;
    do {
      b = genBless(newSeed());
      tries++;
    } while (b && state.seen.indexOf(b.text) >= 0 && tries < 12);
    if (b) {
      state.seen.push(b.text);
      if (state.seen.length > 60) state.seen.shift();
    }
    return b;
  }

  function renderCard(b, swap) {
    var w = $('b-text');
    w.textContent = b.text;
    if (swap) {
      w.classList.remove('swap');
      void w.offsetWidth;
      w.classList.add('swap');
    }
    $('b-title').textContent = b.title;
    $('b-yi').textContent = b.yi;
    $('b-ji').textContent = b.ji;
    $('b-fw').textContent = b.fw.name;
    $('b-color').textContent = b.color;
    $('b-item').textContent = b.item;
    $('b-sub').textContent = b.sub;
    $('b-num').textContent = b.num;
    $('b-luck').textContent = b.luck + '%';
    $('b-code').textContent = b.code;
    if (doc.activeElement !== $('b-to')) $('b-to').textContent = state.to || '屏幕前的你';
    $('b-tip').textContent = '';
    $('m-res').hidden = true;
    $('m-code').value = '';
  }

  function celebrate(b) {
    var s = FX.size(), hz = FX.horizon();
    if (b.fw.id === 'meteor') FX.burstAt(s.w * rand(0.2, 0.8), hz * rand(0.12, 0.3), 'meteor');
    else FX.burstAt(s.w * rand(0.3, 0.7), hz * rand(0.14, 0.26), b.fw.id, { big: true });
    FX.burstAt(s.w * rand(0.15, 0.3), hz * rand(0.2, 0.36), 'peony');
    FX.burstAt(s.w * rand(0.7, 0.85), hz * rand(0.2, 0.36), 'peony');
  }

  function openOverlay(el) {
    clearTimeout(el._t);
    el.style.pointerEvents = '';
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('show');
  }

  function closeOverlay(el) {
    el.classList.remove('show');
    el.style.pointerEvents = 'none';
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; el.style.pointerEvents = ''; }, 520);
  }

  function newSeed() { return Math.floor(Math.random() * 900000) + 100000; }

  function syncURL() {
    try {
      var u = new URL(root.location.href);
      if (state.to) u.searchParams.set('to', state.to); else u.searchParams.delete('to');
      if (state.bless) u.searchParams.set('seed', state.bless.seed); else u.searchParams.delete('seed');
      root.history.replaceState(null, '', u.toString());
    } catch (e) { }
  }

  function openCard(first) {
    var b = state.seed ? genBless(state.seed) : genFresh();
    if (!b) { toast('祝福加载中，请稍后再试'); return; }
    state.seed = 0;
    state.bless = b;
    state.cardOpen = true;
    clearTimeout(state.autoTimer);
    if (state.stopHold) state.stopHold();
    renderCard(b, !first);
    openOverlay($('card'));
    celebrate(b);
    SND.chime();
    syncURL();
  }

  function closeCard() {
    state.cardOpen = false;
    closeOverlay($('card'));
    autoLoop();
    /* 卡片淡出约 0.5 秒，等它收完再开秀，免得开场被挡住 */
    if (state.pendingShow) {
      setTimeout(function () { if (!state.cardOpen) grandShow(true); }, 520);
    }
  }

  /* 匹配：输入别人的 6 位匹配码，解出 TA 的祝福并算匹配度 */
  function doMatch() {
    var me = state.bless;
    if (!me) return;
    var raw = ($('m-code').value || '').replace(/\D/g, '');
    if (raw.length > 6) raw = raw.slice(-6);
    if (raw.length !== 6 || raw === '000000') { toast('请输入 6 位匹配码'); return; }
    var other = genBless(parseInt(raw, 10));
    if (!other) { toast('祝福加载中，请稍后再试'); return; }
    if (other.code === me.code) { toast('这是你自己的匹配码，换一个试试'); return; }
    var p = matchPct(me.code, other.code);
    $('m-pct').textContent = p;
    $('m-ver').textContent = matchVerdict(p);
    $('m-mine').textContent = me.text;
    $('m-theirs').textContent = other.text;
    $('m-res').hidden = false;
    try { $('m-res').scrollIntoView({ block: 'nearest' }); } catch (e) { }
    SND.chime();
  }

  /* ---------- 祝福卡图片 ---------- */
  function wrapText(g, text, maxW) {
    var lines = [], line = '', i, ch;
    for (i = 0; i < text.length; i++) {
      ch = text.charAt(i);
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      if (g.measureText(line + ch).width > maxW && line && !/[，。！？、；：,.!?;:）”」]/.test(ch)) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    if (line) lines.push(line);
    return lines;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function drawSpark(g, x, y, r, rgbStr, n, seed) {
    var R = mulberry32(seed), i, a, d, rad, al;
    for (i = 0; i < n; i++) {
      a = R() * Math.PI * 2;
      d = r * (0.35 + R() * 0.65);
      rad = (1.6 + R() * 2.4) * (1 - d / r * 0.4);
      al = 0.25 + R() * 0.6;
      g.fillStyle = 'rgba(255,255,255,' + al.toFixed(2) + ')';
      g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.92, rad * 0.55, 0, 6.2832); g.fill();
      g.strokeStyle = 'rgba(' + rgbStr + ',' + (al * 0.6).toFixed(2) + ')';
      g.globalAlpha = al * 0.55;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * d * 0.55, y + Math.sin(a) * d * 0.5);
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.92);
      g.stroke();
      g.globalAlpha = 1;
    }
    var gr = g.createRadialGradient(x, y, 0, x, y, r * 0.7);
    gr.addColorStop(0, 'rgba(255,255,255,.5)');
    gr.addColorStop(0.4, 'rgba(' + rgbStr + ',1)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.35;
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }

  function drawCardImage(b) {
    var Wc = 1080, Hc = 1440, c = doc.createElement('canvas'), g, i, x, y, lg, F;
    c.width = Wc; c.height = Hc;
    g = c.getContext('2d');
    F = '"PingFang SC","HarmonyOS Sans SC","MiSans","Microsoft YaHei","Noto Sans SC",sans-serif';

    lg = g.createLinearGradient(0, 0, 0, Hc);
    lg.addColorStop(0, '#04051a');
    lg.addColorStop(0.5, '#0c0e2c');
    lg.addColorStop(0.82, '#1b1440');
    lg.addColorStop(1, '#2a1a4a');
    g.fillStyle = lg;
    g.fillRect(0, 0, Wc, Hc);

    var RS = mulberry32(b.seed + 7);
    for (i = 0; i < 150; i++) {
      x = RS() * Wc; y = RS() * Hc * 0.6;
      g.fillStyle = 'rgba(220,228,255,' + (0.15 + RS() * 0.55).toFixed(2) + ')';
      var sz = RS() > 0.93 ? 3 : RS() > 0.75 ? 2 : 1.4;
      g.fillRect(x, y, sz, sz);
    }

    drawSpark(g, 190, 210, 150, '255,120,110', 70, b.seed + 1);
    drawSpark(g, 890, 250, 175, '255,200,110', 84, b.seed + 2);
    drawSpark(g, 540, 120, 110, '140,170,255', 50, b.seed + 3);

    g.fillStyle = '#06071c';
    var bl = [[40, 300, 70], [300, 200, 86], [500, 120, 100], [620, 260, 64], [880, 150, 80]];
    var RW = mulberry32(b.seed + 11), wx, wy;
    for (i = 0; i < bl.length; i++) {
      g.fillStyle = '#06071c';
      g.fillRect(bl[i][0], Hc - bl[i][2], bl[i][1], bl[i][2]);
      for (wy = Hc - bl[i][2] + 14; wy < Hc - 20; wy += 22) {
        for (wx = bl[i][0] + 12; wx < bl[i][0] + bl[i][1] - 18; wx += 22) {
          g.fillStyle = RW() < 0.45 ? 'rgba(255,206,124,' + (0.42 + RW() * 0.4).toFixed(2) + ')' : 'rgba(74,88,146,.24)';
          g.fillRect(wx, wy, 10, 12);
        }
      }
    }
    g.fillStyle = '#05061a';
    g.fillRect(0, Hc - 6, Wc, 6);
    lg = g.createLinearGradient(0, Hc - 150, 0, Hc);
    lg.addColorStop(0, 'rgba(8,9,26,0)');
    lg.addColorStop(1, 'rgba(8,9,26,.9)');
    g.fillStyle = lg;
    g.fillRect(0, Hc - 150, Wc, 150);

    var bx = 84, by = 300, bw = 912, bh = 1040;
    roundRect(g, bx, by, bw, bh, 44);
    g.fillStyle = 'rgba(13,15,40,.9)';
    g.fill();
    var glow = g.createLinearGradient(0, by, 0, by + 300);
    glow.addColorStop(0, 'rgba(255,205,130,.2)');
    glow.addColorStop(1, 'rgba(255,205,130,0)');
    g.save();
    roundRect(g, bx, by, bw, bh, 44);
    g.clip();
    g.fillStyle = glow;
    g.fillRect(bx, by, bw, 300);
    g.restore();
    roundRect(g, bx, by, bw, bh, 44);
    g.strokeStyle = 'rgba(255,217,138,.55)';
    g.lineWidth = 3;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';

    g.font = '700 34px ' + F;
    var tw = g.measureText(b.title).width + 64;
    roundRect(g, Wc / 2 - tw / 2, by + 54, tw, 62, 12);
    g.strokeStyle = '#e8493d';
    g.lineWidth = 4;
    g.stroke();
    g.fillStyle = '#ff6f61';
    g.fillText(b.title, Wc / 2, by + 87);

    g.fillStyle = 'rgba(244,239,230,.62)';
    g.font = '400 30px ' + F;
    g.fillText('致 ' + (state.to || '屏幕前的你'), Wc / 2, by + 176);

    g.fillStyle = '#fff8ea';
    g.font = '500 46px ' + F;
    var lines = wrapText(g, b.text, bw - 150);
    if (lines.length > 4) { g.font = '500 40px ' + F; lines = wrapText(g, b.text, bw - 130); }
    if (lines.length > 5) { g.font = '500 34px ' + F; lines = wrapText(g, b.text, bw - 130); }
    var lh = lines.length > 4 ? 68 : 80;
    var ty = by + 415 - (lines.length - 1) * lh / 2;
    for (i = 0; i < lines.length; i++) g.fillText(lines[i], Wc / 2, ty + i * lh);

    var ry = by + 640;
    var cw = (bw - 150) / 2;
    [['宜', b.yi, '#7df5b2'], ['忌', b.ji, '#ff8f8f']].forEach(function (it, idx) {
      var x0 = bx + 75 + idx * cw;
      roundRect(g, x0, ry, cw - 20, 104, 20);
      g.fillStyle = 'rgba(255,255,255,.05)';
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.12)';
      g.lineWidth = 2;
      g.stroke();
      g.font = '400 26px ' + F;
      g.fillStyle = it[2];
      g.textAlign = 'left';
      g.fillText(it[0], x0 + 28, ry + 54);
      g.font = '500 34px ' + F;
      g.fillStyle = '#fff3dd';
      g.textAlign = 'center';
      g.fillText(it[1], x0 + (cw - 20) / 2 + 22, ry + 54);
    });

    var ly = ry + 128, lw = (bw - 150) / 2;
    var rows = [['幸运烟花', b.fw.name], ['幸运色', b.color], ['幸运物', b.item],
      ['幸运学科', b.sub], ['幸运数字', String(b.num)], ['好运值', b.luck + '%']];
    for (i = 0; i < rows.length; i++) {
      var lx = bx + 75 + (i % 2) * lw, lyy = ly + ((i / 2) | 0) * 68;
      roundRect(g, lx, lyy, lw - 20, 58, 14);
      g.fillStyle = 'rgba(255,217,138,.07)';
      g.fill();
      g.textAlign = 'left';
      g.font = '400 26px ' + F;
      g.fillStyle = 'rgba(244,239,230,.62)';
      g.fillText(rows[i][0], lx + 22, lyy + 30);
      g.textAlign = 'right';
      g.font = '600 30px ' + F;
      g.fillStyle = '#ffe2a6';
      g.fillText(rows[i][1], lx + lw - 42, lyy + 30);
    }

    g.textAlign = 'center';
    g.font = '400 24px ' + F;
    g.fillStyle = 'rgba(244,239,230,.4)';
    g.fillText('2027 跨年烟花 · 匹配码 ' + b.code, Wc / 2, by + bh - 40);

    return c.toDataURL('image/png');
  }

  function openShot() {
    if (state.shotBusy || !$('shot').hidden) return;
    var b = state.bless;
    if (!b) return;
    var url;
    state.shotBusy = true;
    try { url = drawCardImage(b); } catch (e) { toast('生成图片失败，请换个浏览器试试'); state.shotBusy = false; return; }
    state.shotBusy = false;
    var img = $('shot-img');
    img.src = url;
    $('shot-dl').href = url;
    openOverlay($('shot'));
  }

  /* ---------- 启动 ---------- */
  function syncSoundBtn() {
    var b = $('btn-sound');
    b.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    /* 音频还没真正启用时别写"开"，否则按钮在骗人 */
    b.textContent = '声音 · ' + (state.sound ? (SND.isOn() ? '开' : '待启用') : '关');
  }

  function bindUI() {
    $('btn-bless').addEventListener('click', function () {
      clearTimeout(state.bootTimer);
      if (!state.cardOpen) openCard(true);
    });
    $('card-close').addEventListener('click', closeCard);
    $('card').addEventListener('click', function (e) { if (e.target === this) closeCard(); });
    $('shot-close').addEventListener('click', function () { closeOverlay($('shot')); });
    $('shot').addEventListener('click', function (e) { if (e.target === this) closeOverlay($('shot')); });

    $('b-again').addEventListener('click', function () {
      var b = genFresh();
      if (!b) { toast('祝福加载中，请稍后再试'); return; }
      state.bless = b;
      renderCard(b, true);
      celebrate(b);
      SND.chime();
      syncURL();
    });

    $('b-save').addEventListener('click', openShot);

    $('b-copy').addEventListener('click', function () {
      var b = state.bless;
      if (!b) return;
      copyText(b.code, '匹配码已复制，发给同学吧');
      $('b-tip').textContent = '把匹配码发到群里，同学输入后就能看到你们的匹配度和彼此的祝福';
    });

    $('m-go').addEventListener('click', doMatch);
    $('m-code').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doMatch(); }
    });

    var to = $('b-to');
    function syncTo() {
      var v = to.textContent.replace(/\s+/g, ' ').trim().slice(0, 10);
      state.to = v === '屏幕前的你' ? '' : v;
      if (to.textContent !== v) to.textContent = v || '屏幕前的你';
      syncURL();
    }
    to.addEventListener('blur', syncTo);
    to.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); to.blur(); }
    });
    /* 不在 input 里截断：会打断中文输入法组词并让光标跳位，长度由失焦时的 syncTo 兜底 */

    $('btn-show').addEventListener('click', function () {
      grandShow(false);
      toast('零点烟花 · 开始');
    });

    $('btn-sound').addEventListener('click', function () {
      state.sound = !state.sound;
      var ok = SND.setOn(state.sound);
      if (state.sound && !ok) state.sound = false;   /* 设备不支持音频时别显示成"开" */
      syncSoundBtn();
      if (state.sound) {
        if (state.startLoop) state.startLoop();
        SND.chime();
        toast('声音已开启');
      } else if (state.stopLoop) state.stopLoop();
    });

    $('btn-auto').addEventListener('click', function () { setAuto(!state.auto); });

    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('shot').hidden) closeOverlay($('shot'));
        else if (!$('card').hidden) closeCard();
      }
    });
  }

  function bindFX() {
    var lastSnd = 0;
    FX.on('launch', function () {
      var t = Date.now();
      if (t - lastSnd > 90) { lastSnd = t; SND.launch(); }
    });
    FX.on('burst', function (type, x, y, o) {
      var big = !!(o && o.big);
      if (type === 'meteor') { SND.play('fall'); return; }
      if (type === 'text') { SND.play('sparkle'); SND.play('boom'); return; }
      if (type === 'willow' || type === 'brocade') { SND.burst(big ? 1.2 : 0.9); SND.play('sizzle'); return; }
      if (type === 'strobe') { SND.burst(0.8); SND.play('sparkle'); return; }
      if (type === 'crackle') { SND.play('pop'); SND.crackle(6); return; }
      if (type === 'crossette') { SND.burst(0.9); setTimeout(function () { SND.play('pop'); }, 480); return; }
      if (type === 'palm') { SND.burst(1); SND.play('fall'); return; }
      if (big) SND.play('boom'); else SND.burst(1);
    });
    FX.on('fps', function (fps) {
      if (state.fpsWarm < 3) { state.fpsWarm++; return; }
      var q = FX.getQuality();
      if (fps < 42 && q > 0.5) FX.setQuality(q - 0.15);
      else if (fps > 56 && q < 1) FX.setQuality(q + 0.05);
    });
  }

  function readURL() {
    try {
      var u = new URL(root.location.href);
      var s = parseInt(u.searchParams.get('seed') || '', 10);
      if (s > 0) state.seed = s;
      var to = (u.searchParams.get('to') || '').trim().slice(0, 10);
      if (to) state.to = to;
    } catch (e) { }
  }

  function boot() {
    var seen = store('nye2027_seen');
    if (Object.prototype.toString.call(seen) === '[object Array]') {
      state.seen = seen.filter(function (x) { return typeof x === 'string'; }).slice(-60);
    }
    if (/MicroMessenger/i.test(navigator.userAgent)) $('shot-dl').style.display = 'none';
    readURL();
    FX.init();
    FX.start();
    buildTypes();
    bindUI();
    bindPointer();
    bindFX();
    tick();
    setInterval(tick, 250);
    autoLoop();
    syncSoundBtn();

    /* 声音默认开启。解锁音频有三条路，都试：
       1) 微信 JSBridge 的 getNetworkType —— 微信把它当用户手势，页面加载就能解锁；
       2) 持续循环播放一个静音 <audio> —— iOS 微信"点过屏幕也没声音"时靠它把音频会话撑开；
       3) 监听所有手势事件并每次重试 —— 普通浏览器和安卓走这条。 */
    var silent = null;
    try {
      silent = new Audio();
      silent.loop = true;
      silent.addEventListener('error', function () { silent = null; }, false);
      silent.src = silentWav();
    } catch (e) { silent = null; }

    function startLoop() {
      if (!silent || !state.sound || !silent.paused) return;
      try {
        var p = silent.play();
        if (p && p.catch) p.catch(function () { });
      } catch (e) { }
    }

    function stopLoop() {
      if (!silent) return;
      try { silent.pause(); } catch (e) { }
    }
    state.stopLoop = stopLoop;
    state.startLoop = startLoop;

    function tryOn() {
      if (!SND.isOn()) {
        if (!SND.setOn(true)) { state.sound = false; syncSoundBtn(); return false; }
        if (SND.prime) SND.prime();
        return true;
      }
      if (!SND.isRunning()) {
        SND.resume();
        if (SND.prime) SND.prime();
      }
      return true;
    }

    function unlock() {
      if (!state.sound) return;
      if (!tryOn()) return;
      startLoop();
      syncSoundBtn();
      if (SND.isRunning()) state.soundHinted = false;
      /* 解锁是异步的：稍等一下还没跑起来，就提示用户再点一次，而不是让按钮骗人 */
      clearTimeout(state.hintTimer);
      state.hintTimer = setTimeout(function () {
        if (state.sound && SND.isOn() && !SND.isRunning() && !state.soundHinted) {
          state.soundHinted = true;
          toast('再点一下屏幕，声音就会响');
        }
      }, 1200);
    }
    var unlockEvents = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'keydown'];
    for (var ui = 0; ui < unlockEvents.length; ui++) {
      doc.addEventListener(unlockEvents[ui], unlock, true);
    }

    function wxUnlock() {
      if (!state.sound) return;
      /* 必须在事件同步栈里先起静音循环：桥接回调是异步的，那时再 play() 会被自动播放策略拒绝 */
      tryOn();
      startLoop();
      syncSoundBtn();
      try {
        WeixinJSBridge.invoke('getNetworkType', {}, function () {
          if (!state.sound) return;
          if (tryOn()) { startLoop(); syncSoundBtn(); }
        });
      } catch (e) { }
    }
    doc.addEventListener('WeixinJSBridgeReady', wxUnlock, false);
    if (typeof WeixinJSBridge !== 'undefined') wxUnlock();
    root.addEventListener('load', function () {
      if (typeof WeixinJSBridge !== 'undefined') wxUnlock();
    });

    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden) {
        FX.stop();
        clearTimeout(state.autoTimer);
        if (state.stopHold) state.stopHold();
        stopLoop();
      }
      else {
        FX.start(); autoLoop();
        if (SND.resume) SND.resume();
        if (state.sound) { startLoop(); syncSoundBtn(); }
      }
    });
    root.addEventListener('blur', function () { if (state.stopHold) state.stopHold(); });
    root.addEventListener('pagehide', function () { store('nye2027_seen', state.seen); });
    root.addEventListener('beforeunload', function () { store('nye2027_seen', state.seen); });

    if (state.seed && root.BLESSINGS) {
      state.bootTimer = setTimeout(function () { if (!state.cardOpen) openCard(true); }, 700);
    }
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : this);
