/* ============================================================
   APEX RUSH — WebAudio engine + effects (no audio files)
   ============================================================ */
(function (root) {
  'use strict';

  var ctx = null;
  var master = null;
  var engine = null;
  var enabled = true;
  var started = false;
  var noiseBuffer = null;

  function makeNoise(seconds) {
    var len = Math.floor(ctx.sampleRate * seconds);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function init() {
    if (ctx) return true;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
    } catch (e) {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = enabled ? 0.85 : 0;
    master.connect(ctx.destination);
    noiseBuffer = makeNoise(2);
    buildEngine();
    return true;
  }

  function buildEngine() {
    var osc1 = ctx.createOscillator();
    var osc2 = ctx.createOscillator();
    var osc3 = ctx.createOscillator();
    var filter = ctx.createBiquadFilter();
    var gain = ctx.createGain();
    var wind = ctx.createBufferSource();
    var windFilter = ctx.createBiquadFilter();
    var windGain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc3.type = 'triangle';
    osc1.frequency.value = 52;
    osc2.frequency.value = 26;
    osc3.frequency.value = 104;

    filter.type = 'lowpass';
    filter.frequency.value = 700;
    filter.Q.value = 5.5;

    gain.gain.value = 0;

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(gain);
    gain.connect(master);

    wind.buffer = noiseBuffer;
    wind.loop = true;
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.7;
    windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);

    osc1.start();
    osc2.start();
    osc3.start();
    wind.start();

    engine = {
      osc1: osc1,
      osc2: osc2,
      osc3: osc3,
      filter: filter,
      gain: gain,
      wind: wind,
      windFilter: windFilter,
      windGain: windGain,
    };
  }

  /** speedPercent 0..1.4, throttle 0..1, nitro bool */
  function updateEngine(speedPercent, nitro) {
    if (!engine || !ctx) return;
    var t = ctx.currentTime;
    var p = Math.max(0, Math.min(1.6, speedPercent));
    // fake gear changes: pitch saw-tooths up through 6 gears
    var gearSpan = 1 / 6;
    var gear = Math.min(5, Math.floor(p / gearSpan));
    var within = (p - gear * gearSpan) / gearSpan;
    var base = 46 + gear * 9 + within * 46 + p * 16;
    var freq = base * (nitro ? 1.16 : 1);

    engine.osc1.frequency.setTargetAtTime(freq, t, 0.055);
    engine.osc2.frequency.setTargetAtTime(freq * 0.5, t, 0.055);
    engine.osc3.frequency.setTargetAtTime(freq * 2.02, t, 0.055);
    engine.filter.frequency.setTargetAtTime(480 + p * 2200 + (nitro ? 700 : 0), t, 0.09);
    engine.gain.gain.setTargetAtTime(0.045 + p * 0.075 + (nitro ? 0.03 : 0), t, 0.12);
    engine.windGain.gain.setTargetAtTime(0.008 + p * p * 0.075, t, 0.15);
    engine.windFilter.frequency.setTargetAtTime(500 + p * 1800, t, 0.15);
    started = true;
  }

  function engineOff() {
    if (!engine || !ctx) return;
    var t = ctx.currentTime;
    engine.gain.gain.setTargetAtTime(0, t, 0.12);
    engine.windGain.gain.setTargetAtTime(0, t, 0.15);
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ctx || !enabled) return;
    var t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noise(dur, filterType, freq, vol, sweepTo, delay) {
    if (!ctx || !enabled) return;
    var t = ctx.currentTime + (delay || 0);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    var f = ctx.createBiquadFilter();
    f.type = filterType || 'bandpass';
    f.frequency.setValueAtTime(freq || 900, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = 1.1;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  var api = {
    init: init,
    resume: function () {
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    isReady: function () {
      return !!ctx;
    },
    setEnabled: function (on) {
      enabled = !!on;
      if (master && ctx) master.gain.setTargetAtTime(enabled ? 0.85 : 0, ctx.currentTime, 0.05);
    },
    isEnabled: function () {
      return enabled;
    },
    updateEngine: updateEngine,
    engineOff: engineOff,
    beep: function (freq, dur, vol) {
      tone(freq, dur, 'square', vol || 0.16);
    },
    nitro: function () {
      noise(0.5, 'bandpass', 500, 0.22, 2600);
      tone(220, 0.42, 'sawtooth', 0.07, 520);
    },
    crash: function (intensity) {
      var k = Math.max(0.45, Math.min(1.3, intensity || 1));
      noise(0.32 * k, 'lowpass', 2400, 0.36 * k, 160);
      tone(96, 0.28, 'sine', 0.3 * k, 38);
      tone(180, 0.18, 'square', 0.07 * k, 60);
    },
    overtake: function () {
      noise(0.3, 'bandpass', 1400, 0.1, 460);
    },
    nearMiss: function () {
      noise(0.26, 'highpass', 1800, 0.13, 400);
      tone(900, 0.1, 'sine', 0.05, 1400);
    },
    scrape: function () {
      noise(0.22, 'bandpass', 3000, 0.14, 1200);
    },
    countdown: function (last) {
      tone(last ? 880 : 520, last ? 0.5 : 0.16, 'square', 0.15);
    },
    levelUp: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) tone(notes[i], 0.3, 'triangle', 0.14, null, i * 0.1);
    },
    gameOver: function () {
      var notes = [392, 329.63, 261.63, 196];
      for (var i = 0; i < notes.length; i++) tone(notes[i], 0.42, 'sawtooth', 0.1, null, i * 0.16);
    },
    ui: function () {
      tone(660, 0.06, 'square', 0.07);
    },
  };

  root.RacerAudio = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
