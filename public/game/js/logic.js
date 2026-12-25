/* ============================================================
   APEX RUSH — pure game logic
   No DOM, no canvas: level tuning, track generation and scoring.
   Loadable as a classic script (window.RacerLogic) and testable
   from Node with `vm`.
   ============================================================ */
(function (root) {
  'use strict';

  var SEG_LENGTH = 200; // world units per track segment
  var RUMBLE_LENGTH = 3; // segments per rumble-strip band
  var ROAD_WIDTH = 2200; // half-width of the road in world units
  var LANES = 3;

  // ── small math helpers ────────────────────────────────────────
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function easeIn(a, b, p) {
    return a + (b - a) * p * p;
  }
  function easeOut(a, b, p) {
    return a + (b - a) * (1 - Math.pow(1 - p, 2));
  }
  function easeInOut(a, b, p) {
    return a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);
  }
  function sign(v) {
    return v < 0 ? -1 : v > 0 ? 1 : 0;
  }
  function percentRemaining(n, total) {
    return ((n % total) / total) | 0;
  }
  function formatNum(n) {
    n = Math.round(n);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  // Deterministic RNG (mulberry32) so a level always builds the same road.
  function makeRng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ── themes: palette names are resolved by the renderer ────────
  var THEMES = [
    {
      key: 'sunset',
      name: 'SUNSET STRIP',
      weather: 'clear',
      night: 0,
      city: 0.15,
      lights: 0.25,
    },
    {
      key: 'dusk',
      name: 'NEON DUSK',
      weather: 'clear',
      night: 0.55,
      city: 0.75,
      lights: 0.8,
    },
    {
      key: 'night',
      name: 'MIDNIGHT CITY',
      weather: 'clear',
      night: 0.95,
      city: 0.95,
      lights: 1,
    },
    {
      key: 'storm',
      name: 'STORM RUN',
      weather: 'rain',
      night: 1,
      city: 0.55,
      lights: 0.9,
    },
  ];

  var ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI'];

  /**
   * Difficulty curve. Every level gets faster, busier, tighter and
   * visually harsher; the theme rotates day → night → storm.
   */
  function levelConfig(level) {
    var n = Math.max(1, Math.floor(level));
    var idx = n - 1;
    var theme = THEMES[idx % THEMES.length];
    var cycle = Math.floor(idx / THEMES.length);
    var soft = Math.min(idx, 14);
    return {
      level: n,
      themeIndex: idx % THEMES.length,
      theme: theme,
      name: theme.name + (ROMAN[cycle] || ''),
      maxSpeed: 11200 + soft * 330,
      target: 320000 + idx * 78000,
      traffic: 10 + Math.round(soft * 2.2),
      trafficSpeed: 0.33 + Math.min(soft, 12) * 0.026,
      curveScale: 1 + Math.min(idx, 12) * 0.075,
      roadWidthMul: Math.max(0.76, 1 - idx * 0.019),
      nitroPower: 1.26 + Math.min(idx, 8) * 0.006,
      drag: 1 + Math.min(idx, 10) * 0.03,
      seed: 9173 + n * 7717,
    };
  }

  // ── display mapping ──────────────────────────────────────────
  var SPEED_UNITS_PER_KMH = 44; // world units/sec per km/h shown
  var KM_PER_UNIT = 1 / 300000;

  function speedKmh(speed) {
    return speed / SPEED_UNITS_PER_KMH;
  }
  function kmOf(position) {
    return position * KM_PER_UNIT;
  }

  // ── scoring ──────────────────────────────────────────────────
  function comboMultiplier(combo) {
    return clamp(1 + Math.floor(combo / 3), 1, 8);
  }
  function overtakePoints(mult) {
    return 60 * mult;
  }
  function nearMissPoints(mult) {
    return 130 * mult;
  }
  function distancePoints(deltaSeconds, speed) {
    return (speed * deltaSeconds) / 1000;
  }
  function levelBonus(level, health, mult) {
    return Math.round(800 * level + clamp(health, 0, 100) * 12 + mult * 220);
  }

  // ── track generation ─────────────────────────────────────────
  /**
   * Builds a deterministic pseudo-3D track: a list of segments with
   * curves, hills, roadside sprites and light poles.
   */
  function buildTrack(cfg) {
    var rand = makeRng(cfg.seed);
    var curveScale = cfg.curveScale;
    var segments = [];

    function lastY() {
      return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
    }

    function addSegment(curve, y) {
      var n = segments.length;
      segments.push({
        index: n,
        p1: { world: { y: lastY(), z: n * SEG_LENGTH }, camera: {}, screen: {} },
        p2: { world: { y: y, z: (n + 1) * SEG_LENGTH }, camera: {}, screen: {} },
        curve: curve,
        sprites: [],
        lights: [],
      });
    }

    function addRoad(enter, hold, leave, curve, y) {
      var startY = lastY();
      var endY = startY + y * SEG_LENGTH;
      var total = enter + hold + leave;
      var i;
      for (i = 0; i < enter; i++) {
        addSegment(easeIn(0, curve, i / enter), easeInOut(startY, endY, i / total));
      }
      for (i = 0; i < hold; i++) {
        addSegment(curve, easeInOut(startY, endY, (enter + i) / total));
      }
      for (i = 0; i < leave; i++) {
        addSegment(easeInOut(curve, 0, i / leave), easeInOut(startY, endY, (enter + hold + i) / total));
      }
    }

    function addStraight(num) {
      num = num || 40;
      addRoad(num, num, num, 0, 0);
    }

    function addCurve(num, curve, height) {
      num = num || 40;
      var c = curve * curveScale;
      addRoad(num, num, num, c, height || 0);
      decorateCurve(c);
    }

    function addHill(num, height) {
      num = num || 40;
      addRoad(num, num, num, 0, height);
    }

    function addSCurves() {
      var dir = rand() > 0.5 ? 1 : -1;
      var h = (rand() * 24 - 12) | 0;
      addRoad(30, 30, 30, 2.1 * dir * curveScale, h);
      addRoad(28, 28, 28, -1.6 * dir * curveScale, -h * 0.7);
      addRoad(26, 26, 26, 3.2 * dir * curveScale, h * 1.2);
      addRoad(22, 22, 22, -2.4 * dir * curveScale, -h * 0.4);
    }

    // put guard rails on the outside of a bend
    function decorateCurve(curve) {
      if (Math.abs(curve) < 1.6) return;
      var side = curve > 0 ? -1 : 1;
      for (var i = segments.length - 60; i < segments.length - 4; i += 3) {
        if (i > 0 && segments[i]) {
          segments[i].sprites.push({ name: 'barrier', offset: side * 1.42, scale: 1 });
        }
      }
    }

    // ── compose the lap, then pad it past the level target ──
    addStraight(40);
    addCurve(36, 2.2);
    addStraight(30);
    addHill(34, 14);
    addSCurves();
    addStraight(28);
    addCurve(44, -3.1, 8);
    addHill(30, -12);
    addSCurves();
    addCurve(30, 4.2);
    addStraight(24);

    while (segments.length < Math.ceil((cfg.target + 210000) / SEG_LENGTH)) {
      var pick = rand();
      if (pick < 0.2) addStraight(30 + ((rand() * 30) | 0));
      else if (pick < 0.48) addCurve(30 + ((rand() * 26) | 0), (rand() * 4 + 1.6) * (rand() > 0.5 ? 1 : -1));
      else if (pick < 0.66) addHill(24 + ((rand() * 20) | 0), rand() * 34 - 17);
      else if (pick < 0.86) addSCurves();
      else addCurve(26, (rand() * 5.4 + 2.2) * (rand() > 0.5 ? 1 : -1), rand() * 22 - 11);
    }
    addStraight(50);

    decorate(segments, cfg, rand);
    return { segments: segments, length: segments.length * SEG_LENGTH, cfg: cfg };
  }

  // scatter scenery, poles and billboards across the finished track
  function decorate(segments, cfg, rand) {
    var theme = cfg.theme || THEMES[cfg.themeIndex] || THEMES[0];
    var night = theme.night || 0;
    var city = theme.city || 0;
    var lightEvery = Math.round(lerp(34, 10, night));
    var treeNames = ['tree1', 'tree2', 'tree3', 'bush'];
    var i;

    for (i = 6; i < segments.length - 4; i++) {
      var seg = segments[i];

      // street lights, alternating sides, only near lit roads
      if (lightEvery > 0 && i % lightEvery === 0 && night > 0.15) {
        var side = i % (lightEvery * 2) === 0 ? -1 : 1;
        seg.sprites.push({ name: 'light', offset: side * 1.28, scale: 1 });
        seg.lights.push({ side: side, strength: 0.55 + night * 0.45 });
      }

      // buildings for the city themes
      if (city > 0.4 && i % 7 === 0 && rand() < city * 0.9) {
        var bSide = rand() > 0.5 ? 1 : -1;
        var bName = 'building' + (1 + ((rand() * 3) | 0));
        seg.sprites.push({
          name: bName,
          offset: bSide * (2.1 + rand() * 1.9),
          scale: 0.85 + rand() * 0.7,
        });
      }

      // foliage / rocks — density drops inside dense city blocks
      if (i % 3 === 0 && rand() < 0.72 - city * 0.35) {
        var tSide = rand() > 0.5 ? 1 : -1;
        var tName = treeNames[(rand() * treeNames.length) | 0];
        seg.sprites.push({
          name: tName,
          offset: tSide * (1.25 + rand() * 2.6),
          scale: 0.7 + rand() * 0.9,
        });
      }
      if (i % 23 === 0) {
        seg.sprites.push({
          name: 'rock',
          offset: (rand() > 0.5 ? 1 : -1) * (1.3 + rand() * 1.6),
          scale: 0.5 + rand() * 0.7,
        });
      }

      // billboards and neon boards
      if (i % 97 === 0) {
        seg.sprites.push({
          name: 'billboard' + (1 + ((rand() * 3) | 0)),
          offset: (rand() > 0.5 ? 1 : -1) * (1.9 + rand() * 1.1),
          scale: 1,
        });
      }

      // distance / hazard signs
      if (i % 61 === 0) {
        seg.sprites.push({ name: 'sign', offset: 1.22, scale: 0.9 });
      }

      // reflector posts march along both verges — they sell the speed
      if (i % 9 === 0) {
        seg.sprites.push({ name: 'post', offset: -1.07, scale: 1 });
        seg.sprites.push({ name: 'post', offset: 1.07, scale: 1 });
      }

      // grass tufts hugging the shoulder
      if (i % 4 === 0) {
        seg.sprites.push({
          name: rand() > 0.5 ? 'tuft1' : 'tuft2',
          offset: (rand() > 0.5 ? -1 : 1) * (1.1 + rand() * 0.9),
          scale: 0.8 + rand() * 0.6,
        });
      }
    }

    // palm-lined sunset sections
    if (theme.key === 'sunset') {
      for (i = 20; i < segments.length - 4; i += 16) {
        segments[i].sprites.push({
          name: 'palm' + (rand() > 0.5 ? '1' : '2'),
          offset: (rand() > 0.5 ? 1 : -1) * (1.45 + rand() * 0.9),
          scale: 0.85 + rand() * 0.4,
        });
      }
    }
  }

  var api = {
    SEG_LENGTH: SEG_LENGTH,
    RUMBLE_LENGTH: RUMBLE_LENGTH,
    ROAD_WIDTH: ROAD_WIDTH,
    LANES: LANES,
    THEMES: THEMES,
    clamp: clamp,
    lerp: lerp,
    easeIn: easeIn,
    easeOut: easeOut,
    easeInOut: easeInOut,
    sign: sign,
    percentRemaining: percentRemaining,
    formatNum: formatNum,
    makeRng: makeRng,
    levelConfig: levelConfig,
    speedKmh: speedKmh,
    kmOf: kmOf,
    comboMultiplier: comboMultiplier,
    overtakePoints: overtakePoints,
    nearMissPoints: nearMissPoints,
    distancePoints: distancePoints,
    levelBonus: levelBonus,
    buildTrack: buildTrack,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RacerLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
