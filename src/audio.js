/* 音效：全部用 WebAudio 现场合成，不依赖任何音频文件 */
;(function (root) {
  'use strict';

  var AC = root.AudioContext || root.webkitAudioContext;
  var ac = null, master = null, noise = null, enabled = false, lastBurst = 0;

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

  function launch() {
    if (!enabled) return;
    var t = ac.currentTime;
    var src = ac.createBufferSource();
    src.buffer = noise;
    var bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(1700, t + 0.55);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.055, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5, 0.7);
  }

  function burst(size) {
    if (!enabled) return;
    var t = ac.currentTime;
    if (t - lastBurst < 0.04) return;
    lastBurst = t;
    var k = size || 1;

    var o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150 * (1.1 - 0.2 * Math.random()), t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    var og = ac.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.46 * k, t + 0.012);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(og); og.connect(master);
    o.start(t); o.stop(t + 0.6);

    var src = ac.createBufferSource();
    src.buffer = noise;
    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5200, t);
    lp.frequency.exponentialRampToValueAtTime(480, t + 0.5);
    var ng = ac.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.34 * k, t + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    src.connect(lp); lp.connect(ng); ng.connect(master);
    src.start(t, Math.random() * 0.6, 0.6);
  }

  function crackle(n) {
    if (!enabled) return;
    var t = ac.currentTime, i, d;
    for (i = 0; i < (n || 6); i++) {
      d = t + 0.05 + Math.random() * 0.5;
      var src = ac.createBufferSource();
      src.buffer = noise;
      var hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400 + Math.random() * 3000;
      var g = ac.createGain();
      g.gain.setValueAtTime(0.0001, d);
      g.gain.exponentialRampToValueAtTime(0.1 + Math.random() * 0.1, d + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, d + 0.05);
      src.connect(hp); hp.connect(g); g.connect(master);
      src.start(d, Math.random(), 0.08);
    }
  }

  function chime() {
    if (!enabled) return;
    var t = ac.currentTime, parts = [1, 2.01, 2.99, 4.2], amps = [0.28, 0.15, 0.09, 0.045], i;
    for (i = 0; i < parts.length; i++) {
      var o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = 392 * parts[i];
      var g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amps[i], t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6 / (1 + i * 0.5));
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + 3);
    }
  }

  root.SND = {
    setOn: setOn,
    isOn: function () { return enabled; },
    resume: resume,
    launch: launch,
    burst: burst,
    crackle: crackle,
    chime: chime
  };
})(typeof window !== 'undefined' ? window : this);
