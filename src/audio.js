/* 音效：全部用 WebAudio 现场合成，不依赖任何音频文件 */
;(function (root) {
  'use strict';

  var AC = root.AudioContext || root.webkitAudioContext;
  var ac = null, master = null, noise = null, enabled = false;
  var last = {};

  function init() {
    if (ac) return true;
    if (!AC) return false;
    try {
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0;
      var comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      master.connect(comp);
      comp.connect(ac.destination);

      var len = Math.floor(ac.sampleRate * 1.5);
      noise = ac.createBuffer(1, len, ac.sampleRate);
      var d = noise.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) {
      ac = null;
      return false;
    }
    return true;
  }

  function setOn(v) {
    enabled = !!v && init();
    if (!enabled) { if (master) master.gain.value = 0; return false; }
    resume();
    master.gain.value = 0.9;
    return true;
  }

  /* iOS 被来电/切后台打断后状态是 interrupted，只判断 suspended 会一直恢复不了 */
  function resume() {
    if (!enabled || !ac || !ac.resume || ac.state === 'running') return;
    try {
      var p = ac.resume();
      if (p && p.catch) p.catch(function () { });
    } catch (e) { }
  }

  function env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function nz(t, dur) {
    var src = ac.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.05);
    return src;
  }

  function limit(name, gap) {
    var t = ac.currentTime;
    if (last[name] && t - last[name] < gap) return false;
    last[name] = t;
    return true;
  }

  /* 升空：呼啸，或带尖啸 */
  function launch() {
    if (!enabled || !limit('launch', 0.09)) return;
    var t = ac.currentTime;
    if (Math.random() < 0.35) { whistle(t); return; }
    var src = nz(t, 0.7);
    var bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(1700, t + 0.55);
    var g = ac.createGain();
    env(g, t, 0.055, 0.12, 0.62);
    src.connect(bp); bp.connect(g); g.connect(master);
  }

  function whistle(t) {
    if (t === undefined) t = ac.currentTime;
    var dur = 0.5 + Math.random() * 0.3;
    var o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(650 + Math.random() * 250, t);
    o.frequency.exponentialRampToValueAtTime(2100 + Math.random() * 700, t + dur);
    var g = ac.createGain();
    env(g, t, 0.05, 0.05, dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /* 常规炸开：低频冲击 + 噪声 */
  function burst(size) {
    if (!enabled || !limit('burst', 0.04)) return;
    var t = ac.currentTime, k = size || 1;

    var o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150 * (1.1 - 0.2 * Math.random()), t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    var og = ac.createGain();
    env(og, t, 0.46 * k, 0.012, 0.55);
    o.connect(og); og.connect(master);
    o.start(t); o.stop(t + 0.6);

    var src = nz(t, 0.6);
    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5200, t);
    lp.frequency.exponentialRampToValueAtTime(480, t + 0.5);
    var ng = ac.createGain();
    env(ng, t, 0.34 * k, 0.008, 0.55);
    src.connect(lp); lp.connect(ng); ng.connect(master);
  }

  /* 大礼花：更低更长的闷响 */
  function boom() {
    if (!enabled || !limit('boom', 0.07)) return;
    var t = ac.currentTime;

    var o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(105 + Math.random() * 20, t);
    o.frequency.exponentialRampToValueAtTime(26, t + 0.75);
    var og = ac.createGain();
    env(og, t, 0.62, 0.015, 0.95);
    o.connect(og); og.connect(master);
    o.start(t); o.stop(t + 1);

    var src = nz(t, 0.95);
    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(240, t + 0.85);
    var ng = ac.createGain();
    env(ng, t, 0.42, 0.01, 0.9);
    src.connect(lp); lp.connect(ng); ng.connect(master);
  }

  /* 小炮：几声短促的脆响 */
  function pop() {
    if (!enabled || !limit('pop', 0.06)) return;
    var t = ac.currentTime, i, d;
    for (i = 0; i < 3; i++) {
      d = t + i * (0.03 + Math.random() * 0.05);
      var src = nz(d, 0.13);
      var bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 1500;
      bp.Q.value = 1.2;
      var g = ac.createGain();
      env(g, d, 0.22, 0.004, 0.11);
      src.connect(bp); bp.connect(g); g.connect(master);
    }
  }

  /* 垂柳 / 锦冠：长尾的嘶嘶声 */
  function sizzle() {
    if (!enabled || !limit('sizzle', 0.12)) return;
    var t = ac.currentTime, dur = 1.1 + Math.random() * 0.4;
    var src = nz(t, dur);
    var hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3600;
    var g = ac.createGain();
    env(g, t, 0.085, 0.06, dur);
    src.connect(hp); hp.connect(g); g.connect(master);
  }

  /* 闪烁 / 文字：一串高音叮当 */
  function sparkle(n) {
    if (!enabled || !limit('sparkle', 0.15)) return;
    var t = ac.currentTime, i, d;
    for (i = 0; i < (n || 8); i++) {
      d = t + Math.random() * 0.9;
      var o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = 2200 + Math.random() * 4200;
      var g = ac.createGain();
      env(g, d, 0.034, 0.003, 0.09);
      o.connect(g); g.connect(master);
      o.start(d); o.stop(d + 0.12);
    }
  }

  /* 流星 / 棕榈：下坠的哨音 */
  function fall() {
    if (!enabled || !limit('fall', 0.15)) return;
    var t = ac.currentTime, dur = 0.9 + Math.random() * 0.4;
    var o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(2300 + Math.random() * 500, t);
    o.frequency.exponentialRampToValueAtTime(560, t + dur);
    var g = ac.createGain();
    env(g, t, 0.04, 0.04, dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function crackle(n) {
    if (!enabled || !limit('crackle', 0.12)) return;
    var t = ac.currentTime, i, d;
    for (i = 0; i < (n || 6); i++) {
      d = t + 0.05 + Math.random() * 0.5;
      var src = nz(d, 0.08);
      var hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400 + Math.random() * 3000;
      var g = ac.createGain();
      env(g, d, 0.1 + Math.random() * 0.1, 0.004, 0.05);
      src.connect(hp); hp.connect(g); g.connect(master);
    }
  }

  function chime() {
    if (!enabled || !limit('chime', 0.2)) return;
    var t = ac.currentTime, parts = [1, 2.01, 2.99, 4.2], amps = [0.28, 0.15, 0.09, 0.045], i;
    for (i = 0; i < parts.length; i++) {
      var o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = 392 * parts[i];
      var g = ac.createGain();
      env(g, t, amps[i], 0.02, 2.6 / (1 + i * 0.5));
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + 3);
    }
  }

  function play(name) {
    if (!enabled) return;
    if (name === 'boom') boom();
    else if (name === 'pop') pop();
    else if (name === 'sizzle') sizzle();
    else if (name === 'sparkle') sparkle(8);
    else if (name === 'fall') fall();
    else if (name === 'whistle') whistle();
    else burst(1);
  }

  /* 播一个静音片段：部分老内核要真正"播放"过一次才认为音频已解锁 */
  function prime() {
    if (!enabled || !ac) return;
    try {
      var src = ac.createBufferSource();
      src.buffer = ac.createBuffer(1, 1, 22050);
      src.connect(ac.destination);
      src.start(0);
    } catch (e) { }
  }

  root.SND = {
    setOn: setOn,
    isOn: function () { return enabled; },
    isRunning: function () { return !!(enabled && ac && ac.state === 'running'); },
    prime: prime,
    resume: resume,
    play: play,
    launch: launch,
    burst: burst,
    crackle: crackle,
    chime: chime
  };
})(typeof window !== 'undefined' ? window : this);
