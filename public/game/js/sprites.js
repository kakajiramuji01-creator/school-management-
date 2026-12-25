/* ============================================================
   APEX RUSH — procedural sprite factory
   Everything you see is generated at runtime: roadside scenery,
   the horizon backdrop and the cars themselves. Nothing is
   downloaded, so the game works fully offline.
   ============================================================ */
(function (root) {
  'use strict';

  // ── palettes per theme ───────────────────────────────────────
  var PALETTES = {
    sunset: {
      key: 'sunset',
      sky: ['#0a1236', '#2c2058', '#7d3b64', '#d96b4a', '#ffc076', '#ffe0a8'],
      sun: { color: '#fff6d8', glow: 'rgba(255,176,110,0.55)', x: 0.7, y: 0.62, r: 46 },
      haze: 'rgba(255,150,96,0.85)',
      fog: '#e08e69',
      fogNear: 'rgba(224,142,105,0.55)',
      ground: ['#3d4a2c', '#47552f'],
      groundDark: '#2b3520',
      road: ['#3a3a43', '#33333c'],
      rumble: ['#c23c28', '#f2e8d6'],
      lane: '#f0e7d0',
      shoulder: '#6b543c',
      mountains: ['#2a2143', '#3d2c4e', '#63425a'],
      tree: { dark: '#1e2a1b', mid: '#2c3d23', light: '#8d7038', trunk: '#3a2a20' },
      accent: '#ff8a3d',
      accent2: '#ffd08a',
      neon: '#ff5a3c',
      night: 0,
      weather: 'clear',
      city: false,
    },
    dusk: {
      key: 'dusk',
      sky: ['#070a1e', '#1d0d3e', '#4d1454', '#8f2160', '#e0557a', '#ffb08a'],
      sun: { color: '#ffe3c0', glow: 'rgba(255,90,150,0.45)', x: 0.28, y: 0.66, r: 34 },
      haze: 'rgba(220,90,130,0.6)',
      fog: '#5c2350',
      fogNear: 'rgba(92,35,80,0.55)',
      ground: ['#1c2130', '#232a3a'],
      groundDark: '#141824',
      road: ['#2b2c37', '#262732'],
      rumble: ['#a12856', '#efe6e9'],
      lane: '#e9e2d3',
      shoulder: '#3a3040',
      mountains: ['#120a26', '#20123c', '#432659'],
      tree: { dark: '#0d1420', mid: '#16202f', light: '#6a4079', trunk: '#241b2b' },
      accent: '#ff3d94',
      accent2: '#7af6ff',
      neon: '#ff2e88',
      night: 0.6,
      weather: 'clear',
      city: true,
    },
    night: {
      key: 'night',
      sky: ['#01030a', '#040a18', '#081527', '#0d2540', '#154063'],
      sun: { color: '#e9f2ff', glow: 'rgba(140,180,255,0.28)', x: 0.24, y: 0.4, r: 22 },
      haze: 'rgba(60,110,150,0.5)',
      fog: '#132a3e',
      fogNear: 'rgba(19,42,62,0.6)',
      ground: ['#0f1620', '#131b26'],
      groundDark: '#0a0f16',
      road: ['#23252e', '#1f2129'],
      rumble: ['#a72a3b', '#e6e2d6'],
      lane: '#efe2c0',
      shoulder: '#26303a',
      mountains: ['#04090f', '#08121c', '#102334'],
      tree: { dark: '#070c12', mid: '#0c141d', light: '#2b4a5e', trunk: '#1a2028' },
      accent: '#ffcf6b',
      accent2: '#5be2ff',
      neon: '#37d9ff',
      night: 1,
      weather: 'clear',
      city: true,
    },
    storm: {
      key: 'storm',
      sky: ['#020408', '#05090e', '#0a141b', '#101f27', '#1a313b'],
      sun: null,
      haze: 'rgba(90,112,124,0.36)',
      fog: '#26333a',
      fogNear: 'rgba(38,51,58,0.62)',
      ground: ['#0e1417', '#11181c'],
      groundDark: '#080c0e',
      road: ['#1a1f26', '#171b22'],
      rumble: ['#7a303a', '#b4bcbc'],
      lane: '#c9c7b6',
      shoulder: '#1f272b',
      mountains: ['#060b0e', '#0b1216', '#132025'],
      tree: { dark: '#090f11', mid: '#0e181b', light: '#33514f', trunk: '#182023' },
      accent: '#8fd8ff',
      accent2: '#cef7ff',
      neon: '#54c8e8',
      night: 1,
      weather: 'rain',
      city: true,
    },
  };

  // ── tiny canvas helpers ──────────────────────────────────────
  function mk(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(w));
    c.height = Math.max(2, Math.round(h));
    return c;
  }

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function linear(ctx, x0, y0, x1, y1, stops) {
    var g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }

  function radial(ctx, x, y, r0, r1, stops) {
    var g = ctx.createRadialGradient(x, y, r0, x, y, r1);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }

  function parseColor(c) {
    if (typeof c !== 'string') return [255, 255, 255];
    if (c.charAt(0) === '#') {
      var h = c.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    var m = c.match(/rgba?\(([^)]+)\)/);
    if (m) {
      var parts = m[1].split(',').map(Number);
      return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
    }
    return [255, 255, 255];
  }

  function rgba(hex, a) {
    var p = parseColor(hex);
    return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + a + ')';
  }

  /** multiply a colour's brightness (keeps the hue intact) */
  function dim(hex, factor) {
    var p = parseColor(hex);
    var k = Math.max(0, Math.min(1, 1 - factor));
    return 'rgb(' + Math.round(p[0] * k) + ',' + Math.round(p[1] * k) + ',' + Math.round(p[2] * k) + ')';
  }

  function shade(hex, amt) {
    var p = parseColor(hex);
    var r = Math.max(0, Math.min(255, p[0] + amt));
    var g = Math.max(0, Math.min(255, p[1] + amt));
    var b = Math.max(0, Math.min(255, p[2] + amt));
    return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
  }

  function speckle(ctx, x, y, w, h, n, color, alpha, rnd) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (var i = 0; i < n; i++) {
      var px = x + rnd() * w;
      var py = y + rnd() * h;
      var s = 0.6 + rnd() * 2.2;
      ctx.fillRect(px, py, s, s);
    }
    ctx.restore();
  }

  function glow(ctx, x, y, r, inner, outer) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, x, y, 0, r, [
      [0, inner],
      [0.35, inner.replace(/rgba?\(([^)]+)\)/, 'rgba($1)')],
      [1, outer],
    ]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ─────────────────────────────────────────────────────────────
  // Roadside scenery
  // ─────────────────────────────────────────────────────────────

  function makeTree(pal, style, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 320;
    var H = 480;
    if (style === 'wide') {
      W = 400;
      H = 420;
    }
    if (style === 'tall') {
      W = 300;
      H = 560;
    }
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    var cx = W / 2;
    var baseY = H * 0.99;

    // soft contact shadow on the verge
    ctx.save();
    ctx.translate(cx, baseY - H * 0.005);
    ctx.scale(1, 0.16);
    ctx.fillStyle = radial(ctx, 0, 0, 0, W * 0.42, [
      [0, 'rgba(0,0,0,0.42)'],
      [0.6, 'rgba(0,0,0,0.18)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.beginPath();
    ctx.arc(0, 0, W * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // trunk
    var trunkW = W * (style === 'wide' ? 0.075 : 0.055);
    var trunkTop = H * (style === 'wide' ? 0.5 : 0.42);
    ctx.fillStyle = linear(ctx, cx - trunkW, 0, cx + trunkW, 0, [
      [0, shade(pal.tree.trunk, -14)],
      [0.45, pal.tree.trunk],
      [0.7, shade(pal.tree.trunk, 24)],
      [1, shade(pal.tree.trunk, -24)],
    ]);
    ctx.beginPath();
    ctx.moveTo(cx - trunkW, baseY);
    ctx.quadraticCurveTo(cx - trunkW * 0.8, (baseY + trunkTop) / 2, cx - trunkW * 0.45, trunkTop);
    ctx.lineTo(cx + trunkW * 0.45, trunkTop);
    ctx.quadraticCurveTo(cx + trunkW * 0.8, (baseY + trunkTop) / 2, cx + trunkW, baseY);
    ctx.closePath();
    ctx.fill();

    // shaded underside of the canopy
    ctx.fillStyle = rgba(pal.tree.dark, 0.9);
    ctx.beginPath();
    ctx.ellipse(cx, trunkTop + H * 0.01, W * 0.36, H * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // canopy blobs
    var blobs = style === 'tall' ? 20 : 26;
    var lightSide = rnd() > 0.5 ? 1 : -1;
    for (var i = 0; i < blobs; i++) {
      var t = i / blobs;
      var bx = cx + (rnd() - 0.5) * W * (0.78 - t * 0.3);
      var by = trunkTop - H * 0.02 + (rnd() - 0.5) * H * 0.34 - t * H * 0.06;
      var br = W * (0.1 + rnd() * 0.12) * (1 - t * 0.2);
      var lx = bx + lightSide * br * 0.45;
      var ly = by - br * 0.5;
      ctx.fillStyle = radial(ctx, lx, ly, br * 0.1, br * 1.25, [
        [0, rgba(pal.tree.light, 0.95)],
        [0.4, rgba(pal.tree.mid, 0.98)],
        [1, rgba(pal.tree.dark, 1)],
      ]);
      ctx.beginPath();
      ctx.ellipse(bx, by, br, br * 0.92, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // leaf speckles for texture
    speckle(ctx, W * 0.1, H * 0.06, W * 0.8, H * 0.55, 130, pal.tree.light, 0.16, rnd);

    // fine leaf clusters for silhouette detail
    for (var lc = 0; lc < 60; lc++) {
      var lx2 = cx + (rnd() - 0.5) * W * 0.72;
      var ly2 = trunkTop - H * 0.02 + (rnd() - 0.5) * H * 0.36;
      var lr = W * (0.015 + rnd() * 0.03);
      ctx.fillStyle = rgba(rnd() > 0.55 ? pal.tree.light : pal.tree.dark, 0.35 + rnd() * 0.3);
      ctx.beginPath();
      ctx.ellipse(lx2, ly2, lr, lr * 0.7, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // warm rim light catching the sun-facing edge of the crown
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = radial(ctx, cx + lightSide * W * 0.26, trunkTop - H * 0.16, 0, W * 0.34, [
      [0, rgba(pal.tree.light, 0.55)],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.beginPath();
    ctx.arc(cx + lightSide * W * 0.26, trunkTop - H * 0.16, W * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    return { canvas: c, worldW: style === 'wide' ? 900 : 760, worldH: style === 'tall' ? 2500 : 2100 };
  }

  function makePalm(pal, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 340;
    var H = 560;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    var baseX = W * 0.32 + rnd() * W * 0.1;
    var topX = W * (0.55 + rnd() * 0.16);
    var topY = H * 0.2;

    // curved trunk
    ctx.strokeStyle = linear(ctx, baseX, 0, topX, 0, [
      [0, shade(pal.tree.trunk, -18)],
      [0.5, shade(pal.tree.trunk, 10)],
      [1, shade(pal.tree.trunk, -22)],
    ]);
    ctx.lineCap = 'round';
    ctx.lineWidth = W * 0.09;
    ctx.beginPath();
    ctx.moveTo(baseX, H);
    ctx.quadraticCurveTo(baseX + (topX - baseX) * 0.15, H * 0.55, topX, topY);
    ctx.stroke();
    // rings
    ctx.strokeStyle = rgba('#000000', 0.28);
    ctx.lineWidth = 1.6;
    for (var r = 0; r < 14; r++) {
      var t = r / 14;
      var px = baseX + (topX - baseX) * Math.pow(t, 1.5);
      var py = H - (H - topY) * t;
      ctx.beginPath();
      ctx.moveTo(px - W * 0.035, py);
      ctx.lineTo(px + W * 0.035, py);
      ctx.stroke();
    }

    // fronds
    var fronds = 9;
    for (var i = 0; i < fronds; i++) {
      var ang = -Math.PI * 0.95 + (i / (fronds - 1)) * Math.PI * 1.9;
      var len = W * (0.42 + rnd() * 0.24);
      var droop = -Math.abs(Math.cos(ang)) * H * 0.06 + H * 0.16;
      var ex = topX + Math.cos(ang) * len;
      var ey = topY + Math.sin(ang) * len * 0.5 + droop;
      var mx = (topX + ex) / 2 + Math.cos(ang) * len * 0.12;
      var my = (topY + ey) / 2 - len * 0.14;
      ctx.fillStyle = linear(ctx, topX, topY, ex, ey, [
        [0, rgba(pal.tree.mid, 1)],
        [0.55, rgba(pal.tree.mid, 0.95)],
        [1, rgba(pal.tree.dark, 0.9)],
      ]);
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(mx, my - len * 0.1, ex, ey);
      ctx.quadraticCurveTo(mx, my + len * 0.12, topX, topY + len * 0.05);
      ctx.closePath();
      ctx.fill();
      // spine highlight
      ctx.strokeStyle = rgba(pal.tree.light, 0.25);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();
    }
    // coconuts
    ctx.fillStyle = rgba(pal.tree.trunk, 0.95);
    for (var k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(topX + (k - 1) * W * 0.035, topY + H * 0.035, W * 0.022, 0, Math.PI * 2);
      ctx.fill();
    }
    return { canvas: c, worldW: 900, worldH: 2900 };
  }

  function makeBush(pal, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 240;
    var H = 150;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    for (var i = 0; i < 7; i++) {
      var bx = W * (0.18 + rnd() * 0.64);
      var by = H * (0.62 + rnd() * 0.22);
      var br = W * (0.12 + rnd() * 0.1);
      ctx.fillStyle = radial(ctx, bx - br * 0.3, by - br * 0.6, br * 0.1, br * 1.3, [
        [0, rgba(pal.tree.light, 0.55)],
        [0.45, rgba(pal.tree.mid, 0.95)],
        [1, rgba(pal.tree.dark, 1)],
      ]);
      ctx.beginPath();
      ctx.ellipse(bx, by, br, br * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return { canvas: c, worldW: 620, worldH: 360 };
  }

  function makeRock(pal, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 220;
    var H = 150;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    var base = shade(pal.ground[1], 12);
    ctx.fillStyle = linear(ctx, 0, 0, 0, H, [
      [0, shade(base, 42)],
      [0.45, base],
      [1, shade(base, -44)],
    ]);
    ctx.beginPath();
    ctx.moveTo(W * 0.06, H * 0.96);
    ctx.lineTo(W * 0.18, H * 0.5);
    ctx.lineTo(W * 0.38, H * 0.16);
    ctx.lineTo(W * 0.62, H * 0.1);
    ctx.lineTo(W * 0.84, H * 0.44);
    ctx.lineTo(W * 0.96, H * 0.95);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = shade(base, 70);
    ctx.lineWidth = 1.6;
    for (var i = 0; i < 5; i++) {
      ctx.beginPath();
      var sx = W * (0.2 + rnd() * 0.6);
      var sy = H * (0.2 + rnd() * 0.5);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rnd() - 0.5) * 30, sy + rnd() * 26);
      ctx.stroke();
    }
    ctx.restore();
    return { canvas: c, worldW: 560, worldH: 360 };
  }

  function makeBarrier(pal) {
    var W = 260;
    var H = 110;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    // posts
    ctx.fillStyle = '#2b2f36';
    ctx.fillRect(W * 0.16, H * 0.3, W * 0.06, H * 0.7);
    ctx.fillRect(W * 0.78, H * 0.3, W * 0.06, H * 0.7);
    // rails
    for (var i = 0; i < 2; i++) {
      var y = H * (0.34 + i * 0.25);
      ctx.fillStyle = linear(ctx, 0, y, 0, y + H * 0.14, [
        [0, '#aab3bd'],
        [0.3, '#77818c'],
        [0.62, '#454d57'],
        [1, '#1e2329'],
      ]);
      rr(ctx, W * 0.05, y, W * 0.9, H * 0.14, H * 0.045);
      ctx.fill();
      ctx.fillStyle = rgba('#ffffff', 0.16);
      ctx.fillRect(W * 0.05, y + H * 0.022, W * 0.9, H * 0.016);
      ctx.fillStyle = rgba('#000000', 0.25);
      ctx.fillRect(W * 0.05, y + H * 0.11, W * 0.9, H * 0.012);
    }
    return { canvas: c, worldW: 1000, worldH: 420 };
  }

  function makeLight(pal) {
    var W = 200;
    var H = 520;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    var night = pal.night;
    // pole
    ctx.fillStyle = linear(ctx, W * 0.42, 0, W * 0.56, 0, [
      [0, '#141920'],
      [0.4, '#3b444f'],
      [0.62, '#242b34'],
      [1, '#0d1116'],
    ]);
    ctx.fillRect(W * 0.44, H * 0.18, W * 0.1, H * 0.82);
    // arm
    ctx.strokeStyle = '#2a313a';
    ctx.lineWidth = W * 0.075;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.22);
    ctx.quadraticCurveTo(W * 0.5, H * 0.11, W * 0.22, H * 0.12);
    ctx.stroke();
    // lamp head
    ctx.fillStyle = '#1a2028';
    rr(ctx, W * 0.06, H * 0.105, W * 0.28, H * 0.05, H * 0.02);
    ctx.fill();
    if (night > 0.2) {
      // hot lamp + halo
      ctx.fillStyle = 'rgba(255,235,190,0.95)';
      rr(ctx, W * 0.09, H * 0.12, W * 0.22, H * 0.022, H * 0.012);
      ctx.fill();
      glow(ctx, W * 0.2, H * 0.135, W * 0.5, 'rgba(255,206,140,0.55)', 'rgba(255,170,90,0)');
      glow(ctx, W * 0.2, H * 0.135, W * 0.24, 'rgba(255,240,210,0.9)', 'rgba(255,200,120,0)');
    }
    return { canvas: c, worldW: 420, worldH: 1700 };
  }

  function makePost(pal, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 90;
    var H = 300;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    // post body
    ctx.fillStyle = linear(ctx, W * 0.42, 0, W * 0.6, 0, [
      [0, '#c9d2da'],
      [0.45, '#eef2f6'],
      [1, '#8b949e'],
    ]);
    rr(ctx, W * 0.42, H * 0.2, W * 0.16, H * 0.8, W * 0.04);
    ctx.fill();
    // reflector head
    ctx.fillStyle = 'rgba(255,90,40,0.95)';
    rr(ctx, W * 0.34, H * 0.14, W * 0.32, H * 0.12, W * 0.05);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var lit = 0.4 + (pal.night || 0) * 0.6;
    ctx.fillStyle = radial(ctx, W * 0.5, H * 0.2, 0, W * 0.6, [
      [0, 'rgba(255,150,90,' + (0.5 * lit) + ')'],
      [1, 'rgba(255,80,40,0)'],
    ]);
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.2, W * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // base dirt
    ctx.fillStyle = 'rgba(30,26,20,0.5)';
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.99, W * 0.28, H * 0.02, 0, 0, Math.PI * 2);
    ctx.fill();
    return { canvas: c, worldW: 190, worldH: 620 };
  }

  function makeTuft(pal, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 160;
    var H = 90;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    for (var i = 0; i < 26; i++) {
      var x = W * (0.12 + rnd() * 0.76);
      var h = H * (0.3 + rnd() * 0.7);
      var bend = (rnd() - 0.5) * W * 0.16;
      ctx.strokeStyle = rgba(rnd() > 0.6 ? pal.tree.light : pal.tree.mid, 0.55 + rnd() * 0.35);
      ctx.lineWidth = 1.2 + rnd() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.quadraticCurveTo(x + bend * 0.4, H - h * 0.6, x + bend, H - h);
      ctx.stroke();
    }
    return { canvas: c, worldW: 420, worldH: 240 };
  }

  function makeSign(pal) {
    var W = 150;
    var H = 210;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#2c3239';
    ctx.fillRect(W * 0.46, H * 0.5, W * 0.08, H * 0.5);
    ctx.save();
    ctx.translate(W * 0.5, H * 0.35);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = linear(ctx, -W * 0.3, -W * 0.3, W * 0.3, W * 0.3, [
      [0, '#ffe480'],
      [1, '#e8a419'],
    ]);
    rr(ctx, -W * 0.3, -W * 0.3, W * 0.6, W * 0.6, 8);
    ctx.fill();
    ctx.strokeStyle = '#3b2a08';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#241a06';
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', W * 0.5, H * 0.35);
    return { canvas: c, worldW: 340, worldH: 760 };
  }

  function makeBillboard(pal, variant, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 420;
    var H = 340;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    // legs
    ctx.fillStyle = '#1b2027';
    ctx.fillRect(W * 0.3, H * 0.6, W * 0.05, H * 0.4);
    ctx.fillRect(W * 0.66, H * 0.6, W * 0.05, H * 0.4);
    // frame
    var panelY = H * 0.06;
    var panelH = H * 0.58;
    ctx.fillStyle = '#0d1218';
    rr(ctx, W * 0.04, panelY - 8, W * 0.92, panelH + 16, 10);
    ctx.fill();
    var colors = [
      ['#ff5a1a', '#ffcf3d'],
      ['#00d9ff', '#0b62ff'],
      ['#ff2e88', '#8a2bff'],
    ][variant % 3];
    ctx.fillStyle = linear(ctx, W * 0.08, panelY, W * 0.92, panelY + panelH, [
      [0, '#0b1016'],
      [0.5, '#131a23'],
      [1, '#080b10'],
    ]);
    rr(ctx, W * 0.08, panelY, W * 0.84, panelH, 6);
    ctx.fill();
    // neon accent bar
    ctx.fillStyle = colors[0];
    rr(ctx, W * 0.08, panelY + panelH - 16, W * 0.84, 10, 3);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = colors[0];
    ctx.filter = 'blur(9px)';
    rr(ctx, W * 0.08, panelY + panelH - 20, W * 0.84, 18, 6);
    ctx.fill();
    ctx.restore();
    // copy
    var words = [
      ['APEX', 'RUSH'],
      ['NITRO', 'ZONE'],
      ['STAGE', '07'],
    ][variant % 3];
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 62px "Arial Black", system-ui, sans-serif';
    ctx.fillText(words[0], W * 0.5, panelY + panelH * 0.42);
    ctx.fillStyle = colors[1];
    ctx.font = 'bold 52px "Arial Black", system-ui, sans-serif';
    ctx.fillText(words[1], W * 0.5, panelY + panelH * 0.72);
    ctx.strokeStyle = rgba('#ffffff', 0.12);
    ctx.lineWidth = 2;
    rr(ctx, W * 0.12, panelY + 10, W * 0.76, panelH - 30, 4);
    ctx.stroke();
    return { canvas: c, worldW: 2000, worldH: 1620 };
  }

  function makeBuilding(pal, variant, seed) {
    var rnd = root.RacerLogic.makeRng(seed);
    var W = 300;
    var H = 620;
    if (variant === 2) {
      W = 260;
      H = 760;
    }
    if (variant === 3) {
      W = 340;
      H = 460;
    }
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    var lit = pal.night > 0.3;
    var bodyTop = shade(pal.mountains[1], 6);
    var bodyBot = shade(pal.mountains[0], 10);
    ctx.fillStyle = linear(ctx, 0, 0, 0, H, [
      [0, shade(bodyTop, 16)],
      [0.25, bodyTop],
      [1, bodyBot],
    ]);
    ctx.fillRect(W * 0.06, H * 0.08, W * 0.88, H * 0.92);

    // side shading (fake 3D)
    ctx.fillStyle = rgba('#000000', 0.35);
    ctx.fillRect(W * 0.74, H * 0.08, W * 0.2, H * 0.92);

    // windows grid
    var cols = 5;
    var rows = Math.round(H / 46);
    var wW = W * 0.11;
    var wH = H / rows * 0.44;
    for (var r = 1; r < rows; r++) {
      for (var col = 0; col < cols; col++) {
        var x = W * 0.12 + col * (W * 0.15);
        var y = H * 0.1 + r * (H / rows) * 0.94;
        var on = lit && rnd() < 0.42;
        var warm = rnd() < 0.78;
        ctx.fillStyle = on
          ? warm
            ? 'rgba(255,205,130,' + (0.55 + rnd() * 0.4) + ')'
            : 'rgba(150,225,255,' + (0.45 + rnd() * 0.4) + ')'
          : rgba('#000000', 0.32);
        ctx.fillRect(x, y, wW, wH);
      }
    }

    // roof details
    ctx.fillStyle = shade(bodyTop, -20);
    ctx.fillRect(W * 0.06, H * 0.07, W * 0.88, H * 0.02);
    ctx.fillStyle = '#151b22';
    ctx.fillRect(W * 0.4, 0, W * 0.02, H * 0.08);
    if (rnd() > 0.5) {
      ctx.fillStyle = 'rgba(255,60,60,0.9)';
      ctx.beginPath();
      ctx.arc(W * 0.41, H * 0.005, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // neon vertical strip on some buildings
    if (lit && rnd() > 0.55) {
      var neon = rnd() > 0.5 ? pal.neon : pal.accent2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = neon;
      ctx.globalAlpha = 0.75;
      ctx.fillRect(W * 0.08, H * 0.12, W * 0.02, H * 0.7);
      ctx.filter = 'blur(7px)';
      ctx.fillRect(W * 0.07, H * 0.12, W * 0.04, H * 0.7);
      ctx.restore();
    }

    return {
      canvas: c,
      worldW: variant === 3 ? 5200 : variant === 2 ? 3600 : 4400,
      worldH: variant === 3 ? 3400 : variant === 2 ? 7600 : 5200,
    };
  }

  // ─────────────────────────────────────────────────────────────
  // Photoreal car sprites
  // AI-generated studio renders, chroma-keyed to alpha and shipped as
  // compressed WebP (≈390 KB for the whole fleet). They are tinted and
  // lit per theme on an offscreen canvas, so paint choice, day/night and
  // brake-light glow all stay dynamic.
  // ─────────────────────────────────────────────────────────────
  var PHOTOS = {
    hero: 'assets/car-hero.webp',
    sedan: 'assets/car-sedan.webp',
    suv: 'assets/car-suv.webp',
    truck: 'assets/car-truck.webp',
    hatch: 'assets/car-hatch.webp',
    sport: 'assets/car-sport-blue.webp',
  };

  var TRAFFIC_FLEET = [
    { key: 'sedan', type: 'sedan', worldW: 880 },
    { key: 'suv', type: 'suv', worldW: 960 },
    { key: 'hatch', type: 'hatch', worldW: 820 },
    { key: 'sport', type: 'sport', worldW: 890 },
    { key: 'truck', type: 'truck', worldW: 1060 },
  ];

  var photoImages = {};
  var photosReady = false;
  var photoRequest = null;
  var heroCache = {};
  var heroLights = null;

  var lampCache = {};
  var lampBoxCache = {};

  /**
   * Isolated tail-lamp pixels of a car render, so repainting the body never
   * repaints the light clusters — a red car stays red when you choose cyan.
   */
  function lampLayer(key) {
    if (lampCache[key] !== undefined) return lampCache[key];
    var img = photo(key);
    if (!img) {
      lampCache[key] = null;
      return null;
    }
    var w = img.naturalWidth;
    var h = img.naturalHeight;
    var flat = flatCanvas(img);
    var data;
    try {
      data = flat.getContext('2d').getImageData(0, 0, w, h).data;
    } catch (e) {
      lampCache[key] = null;
      return null;
    }
    var mask = mk(w, h);
    var mctx = mask.getContext('2d');
    var mimg = mctx.createImageData(w, h);
    var px = mimg.data;
    for (var i = 0; i < data.length; i += 4) {
      var r = data[i];
      var g = data[i + 1];
      var b = data[i + 2];
      if (data[i + 3] > 180 && r > 115 && r - g > 52 && r - b > 52) {
        px[i] = 255;
        px[i + 1] = 255;
        px[i + 2] = 255;
        px[i + 3] = 255;
      }
    }
    mctx.putImageData(mimg, 0, 0);

    var lamps = mk(w, h);
    var lctx = lamps.getContext('2d');
    lctx.drawImage(img, 0, 0, w, h);
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(mask, 0, 0);
    lampCache[key] = lamps;
    return lamps;
  }

  /** tail-lamp boxes (0..1 of width/height) for a given car photo */
  function lampBoxes(key) {
    if (lampBoxCache[key] !== undefined) return lampBoxCache[key];
    var img = photo(key);
    lampBoxCache[key] = img ? detectLights(flatCanvas(img)) : null;
    return lampBoxCache[key];
  }

  /** flat copy of a photo so getImageData can read its pixels */
  function flatCanvas(img) {
    var c = mk(img.naturalWidth, img.naturalHeight);
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  }

  function loadPhotos(done) {
    if (photosReady) {
      if (done) done(true);
      return;
    }
    if (photoRequest) {
      if (done) photoRequest.push(done);
      return;
    }
    photoRequest = done ? [done] : [];
    var keys = Object.keys(PHOTOS);
    var pending = keys.length;
    var finish = function () {
      if (--pending > 0) return;
      var ok = 0;
      for (var i = 0; i < keys.length; i++) {
        var im = photoImages[keys[i]];
        if (im && im.naturalWidth) ok++;
      }
      photosReady = ok === keys.length;
      cache = {};
      heroCache = {};
      var cbs = photoRequest || [];
      photoRequest = null;
      for (var c = 0; c < cbs.length; c++) cbs[c](photosReady);
    };
    for (var k = 0; k < keys.length; k++) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = finish;
      img.onerror = finish;
      img.src = PHOTOS[keys[k]];
      photoImages[keys[k]] = img;
    }
  }

  function photo(key) {
    var img = photoImages[key];
    return img && img.naturalWidth ? img : null;
  }

  /**
   * Bakes lighting into a car sprite: optional paint tint, optional night
   * grade, plus a clear-coat highlight pass. The original alpha cut-out is
   * restored at the end so nothing bleeds outside the silhouette.
   */
  function gradeCar(src, opts) {
    var w = src.naturalWidth || src.width;
    var h = src.naturalHeight || src.height;
    var c = mk(w, h);
    var ctx = c.getContext('2d');
    ctx.drawImage(src, 0, 0, w, h);

    if (opts.tint) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 1;
      ctx.fillStyle = opts.tint;
      ctx.fillRect(0, 0, w, h);
      // clear-coat sparkle so the paint keeps its wet look
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.16;
      ctx.drawImage(src, 0, 0, w, h);
    }

    var night = opts.night || 0;
    if (night > 0.05) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.2 + night * 0.62;
      ctx.fillStyle = night > 0.8 ? '#25344a' : '#392b47';
      ctx.fillRect(0, 0, w, h);
      // cool rim reflection picks the car out of the dark
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.07 * night;
      ctx.drawImage(src, 0, 0, w, h);
    }

    ctx.globalCompositeOperation = 'destination-in';
    ctx.globalAlpha = 1;
    ctx.drawImage(src, 0, 0, w, h);

    // lenses keep their own red regardless of body paint
    if (opts.lamps !== false) {
      var lamps = lampLayer(opts.key);
      if (lamps) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.9;
        ctx.drawImage(lamps, 0, 0, w, h);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    return c;
  }

  /** finds the red tail-light clusters so brake glow lands on the lenses */
  function detectLights(canvas) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    var data;
    try {
      data = ctx.getImageData(0, 0, w, h).data;
    } catch (e) {
      return [];
    }
    var boxes = [
      { minX: 1e9, minY: 1e9, maxX: -1, maxY: -1, n: 0 },
      { minX: 1e9, minY: 1e9, maxX: -1, maxY: -1, n: 0 },
    ];
    var mid = w / 2;
    for (var y = Math.floor(h * 0.32); y < h; y += 2) {
      for (var x = 0; x < w; x += 2) {
        var i = (y * w + x) * 4;
        if (data[i + 3] < 200) continue;
        var r = data[i];
        var g = data[i + 1];
        var b = data[i + 2];
        // saturated lamp red only — paint tint must never register
        if (r > 130 && r - g > 70 && r - b > 70) {
          var box = boxes[x < mid ? 0 : 1];
          box.n++;
          if (x < box.minX) box.minX = x;
          if (x > box.maxX) box.maxX = x;
          if (y < box.minY) box.minY = y;
          if (y > box.maxY) box.maxY = y;
        }
      }
    }
    var out = [];
    for (var k = 0; k < boxes.length; k++) {
      var bx = boxes[k];
      if (bx.n < 20) continue;
      out.push({
        x: bx.minX / w,
        y: bx.minY / h,
        w: (bx.maxX - bx.minX) / w,
        h: (bx.maxY - bx.minY) / h,
      });
    }
    return out;
  }

  /**
   * Hero (player) car for a theme + paint. Cached, because grading is
   * only done when the paint, theme or quality changes.
   */
  function heroFor(themeKey, paint) {
    var pal = PALETTES[themeKey] || PALETTES.sunset;
    var tint = paint && (paint.tint || paint.body);
    var cacheKey = themeKey + '|' + (tint || 'white') + '|' + (pal.night > 0.05 ? 'n' : 'd');
    if (heroCache[cacheKey]) return heroCache[cacheKey];

    var img = photo('hero');
    var canvas;
    if (img) {
      if (!heroLights) heroLights = lampBoxes('hero');
      canvas = gradeCar(img, { tint: tint, night: pal.night || 0, key: 'hero' });
    } else {
      // procedural fallback (e.g. assets blocked)
      canvas = mk(620, 420);
      drawCarRear(canvas.getContext('2d'), 620, 420, pal, {
        color: paint || CAR_COLORS[0],
        type: 'sport',
        night: 0,
        isolated: false,
      });
    }
    var entry = {
      canvas: canvas,
      w: canvas.width,
      h: canvas.height,
      lights: heroLights || [],
    };
    heroCache[cacheKey] = entry;
    return entry;
  }

  // ─────────────────────────────────────────────────────────────
  // Cars (drawn from behind — the view you get in a chase cam)
  // ─────────────────────────────────────────────────────────────
  var CAR_COLORS = [
    { body: '#c8ccd4', dark: '#4a4f58', glass: '#1b2733', name: 'Silver' },
    { body: '#20242c', dark: '#0b0d11', glass: '#141c26', name: 'Graphite' },
    { body: '#c02a34', dark: '#5c1118', glass: '#1a222c', name: 'Crimson' },
    { body: '#1f4f9c', dark: '#0b2148', glass: '#16202c', name: 'Cobalt' },
    { body: '#e8e9ec', dark: '#7d848f', glass: '#1c2632', name: 'Pearl' },
    { body: '#d9a62b', dark: '#6c4c07', glass: '#1b222b', name: 'Taxi' },
    { body: '#2f7f5f', dark: '#123a2a', glass: '#17222a', name: 'Forest' },
    { body: '#ff6a1a', dark: '#7a2a04', glass: '#1b222c', name: 'Flame' },
  ];

  /**
   * Draws a detailed car rear view (the view you get in a chase cam).
   * `type` changes proportions: sport | sedan | suv | van
   * Lighting comes from the theme palette so cars sit inside the scene.
   */
  function drawCarRear(ctx, W, H, pal, opt) {
    var type = opt.type || 'sedan';
    var col = opt.color;
    var night = opt.night || 0;
    var brake = !!opt.brake;
    var sport = type === 'sport';
    var big = type === 'suv' || type === 'van';

    var cx = W / 2;
    var bodyW = W * (big ? 0.92 : 0.885);
    var bodyL = cx - bodyW / 2;
    var bodyR = cx + bodyW / 2;
    var roofY = H * (big ? 0.115 : sport ? 0.235 : 0.185);
    var bottomY = H * (big ? 0.885 : 0.885);
    var shoulderY = H * (big ? 0.5 : sport ? 0.475 : 0.455);
    var paintTop = shade(col.body, 32);
    var paintMid = col.body;
    var paintLow = shade(col.body, -34);
    var paintShadow = col.dark;

    // ── contact shadow ──
    ctx.save();
    ctx.translate(cx, bottomY + H * 0.045);
    ctx.scale(1, 0.15);
    ctx.fillStyle = radial(ctx, 0, 0, 0, bodyW * 0.68, [
      [0, 'rgba(0,0,0,0.62)'],
      [0.55, 'rgba(0,0,0,0.34)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.beginPath();
    ctx.arc(0, 0, bodyW * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ── tyres + wheel arches ──
    var tyreW = bodyW * (sport ? 0.155 : big ? 0.14 : 0.135);
    var tyreH = H * (big ? 0.135 : 0.115);
    var tyreY = bottomY - tyreH * 0.5;
    [-1, 1].forEach(function (s) {
      var tx = cx + s * (bodyW * 0.5 - tyreW * 0.42) - tyreW / 2;
      // arch shadow
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.beginPath();
      ctx.ellipse(tx + tyreW / 2, tyreY - tyreH * 0.12, tyreW * 0.86, tyreH * 0.95, 0, Math.PI, 0);
      ctx.fill();
      // tyre
      ctx.fillStyle = linear(ctx, 0, tyreY, 0, tyreY + tyreH, [
        [0, '#15171b'],
        [0.45, '#202429'],
        [1, '#08090b'],
      ]);
      rr(ctx, tx, tyreY, tyreW, tyreH * 1.15, tyreW * 0.22);
      ctx.fill();
      // tread hint
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      for (var t = 0; t < 3; t++) {
        ctx.fillRect(tx + tyreW * (0.2 + t * 0.25), tyreY + tyreH * 0.18, tyreW * 0.06, tyreH * 0.8);
      }
      // sidewall sheen
      ctx.fillStyle = 'rgba(150,165,185,0.13)';
      ctx.beginPath();
      ctx.ellipse(tx + tyreW * 0.5, tyreY + tyreH * 0.42, tyreW * 0.3, tyreH * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // ── body shell ──
    function bodyPath() {
      ctx.beginPath();
      ctx.moveTo(bodyL + W * 0.012, bottomY);
      // left haunch
      ctx.bezierCurveTo(bodyL - W * 0.012, bottomY - H * 0.1, bodyL + W * 0.002, shoulderY - H * 0.02, bodyL + W * 0.04, shoulderY - H * 0.055);
      // left shoulder → roof
      ctx.bezierCurveTo(bodyL + W * 0.058, roofY + H * 0.1, bodyL + W * 0.12, roofY, bodyL + W * 0.235, roofY);
      // roof
      ctx.bezierCurveTo(cx - W * 0.075, roofY - H * 0.014, cx + W * 0.075, roofY - H * 0.014, bodyR - W * 0.235, roofY);
      // right shoulder → haunch
      ctx.bezierCurveTo(bodyR - W * 0.12, roofY, bodyR - W * 0.058, roofY + H * 0.1, bodyR - W * 0.04, shoulderY - H * 0.055);
      ctx.bezierCurveTo(bodyR - W * 0.002, shoulderY - H * 0.02, bodyR + W * 0.012, bottomY - H * 0.1, bodyR - W * 0.012, bottomY);
      // bottom edge
      ctx.bezierCurveTo(cx + bodyW * 0.24, bottomY + H * 0.028, cx - bodyW * 0.24, bottomY + H * 0.028, bodyL + W * 0.012, bottomY);
      ctx.closePath();
    }

    ctx.fillStyle = linear(ctx, 0, roofY, 0, bottomY, [
      [0, shade(paintMid, 18)],
      [0.14, paintTop],
      [0.42, paintMid],
      [0.72, paintLow],
      [1, paintShadow],
    ]);
    bodyPath();
    ctx.fill();

    // keep painting inside the shell
    ctx.save();
    bodyPath();
    ctx.clip();

    // side curvature shading
    ctx.fillStyle = linear(ctx, bodyL, 0, cx - bodyW * 0.1, 0, [
      [0, 'rgba(0,0,0,0.55)'],
      [0.5, 'rgba(0,0,0,0.12)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.fillRect(bodyL, roofY - H * 0.02, bodyW * 0.5, H);
    ctx.fillStyle = linear(ctx, cx + bodyW * 0.1, 0, bodyR, 0, [
      [0, 'rgba(0,0,0,0)'],
      [0.5, 'rgba(0,0,0,0.14)'],
      [1, 'rgba(0,0,0,0.58)'],
    ]);
    ctx.fillRect(cx, roofY - H * 0.02, bodyW * 0.5, H);

    // lower body shading (ground shadow gradient)
    ctx.fillStyle = linear(ctx, 0, bottomY - H * 0.2, 0, bottomY, [
      [0, 'rgba(0,0,0,0)'],
      [1, 'rgba(0,0,0,0.5)'],
    ]);
    ctx.fillRect(bodyL, bottomY - H * 0.2, bodyW, H * 0.2);

    // broad paint reflection across the deck (sky light)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = linear(ctx, bodyL, shoulderY, bodyR, shoulderY + H * 0.16, [
      [0, 'rgba(180,200,255,0)'],
      [0.35, 'rgba(220,235,255,0.85)'],
      [0.62, 'rgba(255,240,220,0.6)'],
      [1, 'rgba(255,220,200,0)'],
    ]);
    ctx.beginPath();
    ctx.moveTo(bodyL + bodyW * 0.02, shoulderY + H * 0.02);
    ctx.quadraticCurveTo(cx, shoulderY - H * 0.02, bodyR - bodyW * 0.02, shoulderY + H * 0.02);
    ctx.lineTo(bodyR - bodyW * 0.03, shoulderY + H * 0.13);
    ctx.quadraticCurveTo(cx, shoulderY + H * 0.1, bodyL + bodyW * 0.03, shoulderY + H * 0.13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // diagonal specular streak (showroom style)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.09;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(bodyL + bodyW * 0.16, roofY);
    ctx.lineTo(bodyL + bodyW * 0.4, roofY);
    ctx.lineTo(bodyL + bodyW * 0.02, bottomY);
    ctx.lineTo(bodyL - bodyW * 0.1, bottomY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // top rim light along roof and shoulders
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(pal.accent2 || '#ffffff', night > 0.5 ? 0.32 : 0.24);
    ctx.lineWidth = Math.max(1.4, W * 0.0035);
    bodyPath();
    ctx.stroke();
    ctx.restore();

    // ── rear glass ──
    var glassW = bodyW * (big ? 0.62 : sport ? 0.53 : 0.56);
    var glassTop = roofY + H * (big ? 0.055 : 0.05);
    var glassH = H * (big ? 0.185 : sport ? 0.235 : 0.21);
    function glassPath() {
      ctx.beginPath();
      ctx.moveTo(cx - glassW / 2, glassTop + glassH * 0.12);
      ctx.quadraticCurveTo(cx - glassW * 0.52, glassTop, cx - glassW * 0.3, glassTop);
      ctx.lineTo(cx + glassW * 0.3, glassTop);
      ctx.quadraticCurveTo(cx + glassW * 0.52, glassTop, cx + glassW / 2, glassTop + glassH * 0.12);
      ctx.lineTo(cx + glassW * 0.44, glassTop + glassH);
      ctx.quadraticCurveTo(cx, glassTop + glassH * 1.14, cx - glassW * 0.44, glassTop + glassH);
      ctx.closePath();
    }
    ctx.fillStyle = linear(ctx, 0, glassTop, 0, glassTop + glassH, [
      [0, shade(col.glass, -6)],
      [0.55, col.glass],
      [1, shade(col.glass, -22)],
    ]);
    glassPath();
    ctx.fill();

    // reflected horizon inside the glass
    ctx.save();
    glassPath();
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = linear(ctx, 0, glassTop + glassH * 0.55, 0, glassTop + glassH, [
      [0, 'rgba(0,0,0,0)'],
      [0.5, rgba(night > 0.5 ? '#3c5f9a' : '#c98a63', 0.5)],
      [1, rgba(night > 0.5 ? '#16243c' : '#5a3a2c', 0.55)],
    ]);
    ctx.fillRect(cx - glassW / 2, glassTop + glassH * 0.5, glassW, glassH * 0.6);
    // headrests
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#05070a';
    [-1, 1].forEach(function (s) {
      rr(ctx, cx + s * glassW * 0.2 - glassW * 0.1, glassTop + glassH * 0.68, glassW * 0.2, glassH * 0.32, glassW * 0.03);
      ctx.fill();
    });
    // glare streaks
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx + glassW * 0.02, glassTop);
    ctx.lineTo(cx + glassW * 0.18, glassTop);
    ctx.lineTo(cx - glassW * 0.12, glassTop + glassH);
    ctx.lineTo(cx - glassW * 0.28, glassTop + glassH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // glass trim
    ctx.strokeStyle = rgba('#0a0d12', 0.85);
    ctx.lineWidth = Math.max(1.2, W * 0.003);
    glassPath();
    ctx.stroke();

    // ── trunk seam + spoiler ──
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = Math.max(1, W * 0.0022);
    ctx.beginPath();
    ctx.moveTo(bodyL + bodyW * 0.09, shoulderY + H * 0.055);
    ctx.quadraticCurveTo(cx, shoulderY + H * 0.075, bodyR - bodyW * 0.09, shoulderY + H * 0.055);
    ctx.stroke();

    ctx.restore(); // end clipped paint region

    // ── rear wing (drawn after the clip so it can sit above the roof) ──
    if (sport) {
      var spW = bodyW * 0.78;
      var spY = roofY - H * 0.062;
      var spH = H * 0.042;
      ctx.fillStyle = 'rgba(8,10,14,0.9)';
      ctx.fillRect(cx - spW * 0.33, spY + spH * 0.85, bodyW * 0.022, H * 0.075);
      ctx.fillRect(cx + spW * 0.31, spY + spH * 0.85, bodyW * 0.022, H * 0.075);
      ctx.fillStyle = linear(ctx, 0, spY, 0, spY + spH, [
        [0, shade(col.body, 55)],
        [0.3, paintTop],
        [0.75, paintLow],
        [1, '#08090c'],
      ]);
      rr(ctx, cx - spW / 2, spY, spW, spH, spH * 0.3);
      ctx.fill();
      ctx.fillStyle = 'rgba(10,12,16,0.92)';
      rr(ctx, cx - spW / 2 - W * 0.008, spY - spH * 0.18, W * 0.016, spH * 1.3, 2);
      ctx.fill();
      rr(ctx, cx + spW / 2 - W * 0.008, spY - spH * 0.18, W * 0.016, spH * 1.3, 2);
      ctx.fill();
    }

    // ── tail light clusters ──
    var lightY = shoulderY + H * (sport ? 0.075 : 0.1);
    var lightH = H * (sport ? 0.075 : 0.085);
    var lensOuter = bodyW * 0.5 - bodyW * 0.07;
    [-1, 1].forEach(function (s) {
      var inner = cx + s * bodyW * 0.12;
      var outer = cx + s * lensOuter;
      // housing
      ctx.fillStyle = 'rgba(6,8,11,0.92)';
      ctx.beginPath();
      ctx.moveTo(outer, lightY - H * 0.012);
      ctx.lineTo(inner, lightY - H * 0.004);
      ctx.lineTo(inner, lightY + lightH + H * 0.004);
      ctx.lineTo(outer, lightY + lightH + H * 0.012);
      ctx.quadraticCurveTo(outer + s * H * 0.014, lightY + lightH * 0.5, outer, lightY - H * 0.012);
      ctx.closePath();
      ctx.fill();

      // lens
      var lensGrad = linear(ctx, outer, lightY, inner, lightY + lightH, [
        [0, brake ? '#ff4a2a' : '#a3121f'],
        [0.4, brake ? '#ff8a60' : '#e0212f'],
        [0.75, brake ? '#ffd0b0' : '#ff5a52'],
        [1, brake ? '#ff9070' : '#8d1020'],
      ]);
      ctx.fillStyle = lensGrad;
      ctx.beginPath();
      ctx.moveTo(outer - s * H * 0.006, lightY);
      ctx.lineTo(inner + s * H * 0.004, lightY + H * 0.008);
      ctx.lineTo(inner + s * H * 0.004, lightY + lightH - H * 0.008);
      ctx.lineTo(outer - s * H * 0.006, lightY + lightH);
      ctx.quadraticCurveTo(outer - s * H * 0.014, lightY + lightH * 0.5, outer - s * H * 0.006, lightY);
      ctx.closePath();
      ctx.fill();

      // LED signature strip
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = brake ? 'rgba(255,220,200,0.95)' : 'rgba(255,120,110,0.8)';
      rr(ctx, Math.min(inner, outer), lightY + lightH * 0.16, Math.abs(outer - inner) * 0.92, lightH * 0.18, lightH * 0.09);
      ctx.fill();
      // bloom
      ctx.fillStyle = radial(ctx, (inner + outer) / 2, lightY + lightH / 2, 0, Math.abs(outer - inner) * (brake ? 0.9 : 0.66), [
        [0, brake ? 'rgba(255,70,40,0.6)' : 'rgba(255,30,40,0.34)'],
        [1, 'rgba(255,0,0,0)'],
      ]);
      ctx.beginPath();
      ctx.arc((inner + outer) / 2, lightY + lightH / 2, Math.abs(outer - inner) * (brake ? 0.9 : 0.66), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // connecting light bar + reverse lights
    ctx.fillStyle = brake ? 'rgba(255,80,60,0.85)' : 'rgba(120,20,26,0.75)';
    rr(ctx, cx - bodyW * 0.13, lightY + lightH * 0.42, bodyW * 0.26, lightH * 0.14, lightH * 0.07);
    ctx.fill();
    ctx.fillStyle = 'rgba(235,240,245,0.5)';
    [-1, 1].forEach(function (s) {
      rr(ctx, cx + s * bodyW * 0.09 - bodyW * 0.012, lightY + lightH * 0.62, bodyW * 0.024, lightH * 0.2, lightH * 0.06);
      ctx.fill();
    });

    // ── rear bumper / diffuser ──
    var bumpY = bottomY - H * 0.135;
    var bumpH = H * 0.15;
    ctx.fillStyle = linear(ctx, 0, bumpY, 0, bumpY + bumpH, [
      [0, shade(col.dark, 14)],
      [0.35, shade(col.dark, -6)],
      [1, '#06070a'],
    ]);
    rr(ctx, bodyL + bodyW * 0.05, bumpY, bodyW * 0.9, bumpH, H * 0.03);
    ctx.fill();

    // diffuser fins
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    for (var f = -2; f <= 2; f++) {
      ctx.fillRect(cx + f * bodyW * 0.082 - bodyW * 0.008, bumpY + bumpH * 0.42, bodyW * 0.016, bumpH * 0.5);
    }
    // mesh hint
    ctx.fillStyle = 'rgba(120,130,145,0.09)';
    ctx.fillRect(cx - bodyW * 0.16, bumpY + bumpH * 0.48, bodyW * 0.32, bumpH * 0.34);

    // exhaust tips
    ctx.fillStyle = linear(ctx, 0, bumpY, 0, bumpY + bumpH, [
      [0, '#b9c2cd'],
      [0.45, '#565f6a'],
      [1, '#14171c'],
    ]);
    [-1, 1].forEach(function (s) {
      var ex = cx + s * bodyW * 0.17 - bodyW * 0.035;
      rr(ctx, ex, bumpY + bumpH * 0.5, bodyW * 0.07, bumpH * 0.34, bumpH * 0.17);
      ctx.fill();
      ctx.fillStyle = '#08090c';
      ctx.beginPath();
      ctx.ellipse(ex + bodyW * 0.035, bumpY + bumpH * 0.67, bodyW * 0.026, bumpH * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = linear(ctx, 0, bumpY, 0, bumpY + bumpH, [
        [0, '#b9c2cd'],
        [0.45, '#565f6a'],
        [1, '#14171c'],
      ]);
    });

    // ── plate + badge ──
    var plateW = bodyW * 0.2;
    var plateH = H * 0.062;
    var plateY = bumpY + bumpH * 0.06;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    rr(ctx, cx - plateW / 2 - 2, plateY - 2, plateW + 4, plateH + 4, plateH * 0.2);
    ctx.fill();
    ctx.fillStyle = linear(ctx, 0, plateY, 0, plateY + plateH, [
      [0, '#f2f6fa'],
      [1, '#a9b3bf'],
    ]);
    rr(ctx, cx - plateW / 2, plateY, plateW, plateH, plateH * 0.16);
    ctx.fill();
    ctx.fillStyle = 'rgba(18,22,28,0.8)';
    var glyphs = [0.34, 0.2, 0.16, 0.22, 0.2];
    var gx = cx - plateW * 0.36;
    for (var g = 0; g < glyphs.length; g++) {
      ctx.fillRect(gx, plateY + plateH * 0.3, plateW * 0.06, plateH * 0.4);
      gx += plateW * 0.15;
    }

    ctx.fillStyle = 'rgba(255,255,255,0.17)';
    ctx.font = 'bold ' + Math.round(H * 0.026) + 'px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('APEX', cx, shoulderY + H * 0.022);

    // roof antenna / shark fin
    if (sport || type === 'sedan') {
      ctx.fillStyle = 'rgba(10,12,16,0.9)';
      ctx.beginPath();
      ctx.moveTo(cx + bodyW * 0.06, roofY - H * 0.005);
      ctx.quadraticCurveTo(cx + bodyW * 0.09, roofY - H * 0.05, cx + bodyW * 0.115, roofY - H * 0.005);
      ctx.closePath();
      ctx.fill();
    }

    // roof rails for the tall vehicles
    if (big) {
      ctx.fillStyle = 'rgba(150,162,178,0.55)';
      rr(ctx, bodyL + bodyW * 0.12, roofY - H * 0.024, bodyW * 0.2, H * 0.018, H * 0.009);
      ctx.fill();
      rr(ctx, bodyR - bodyW * 0.32, roofY - H * 0.024, bodyW * 0.2, H * 0.018, H * 0.009);
      ctx.fill();
    }

    // ── night lighting: cars sit in the scene, not on top of it ──
    if (night > 0.2 && opt.isolated !== false) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.18 + night * 0.42;
      ctx.fillStyle = night > 0.8 ? '#26374f' : '#3a3050';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();

      // cool rim light along the shoulders (street lamps / moon)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.1 + night * 0.16;
      ctx.strokeStyle = pal.accent2 || '#8fd8ff';
      ctx.lineWidth = Math.max(1.6, W * 0.004);
      bodyPath();
      ctx.stroke();
      // warm bounce from the tail lights onto the bumper
      ctx.globalAlpha = 0.1 + night * 0.12;
      ctx.fillStyle = radial(ctx, cx, lightY + lightH * 0.5, 0, bodyW * 0.5, [
        [0, 'rgba(255,60,40,0.5)'],
        [1, 'rgba(255,0,0,0)'],
      ]);
      ctx.fillRect(cx - bodyW * 0.5, lightY - lightH, bodyW, lightH * 3);
      ctx.restore();
    }

    // dirt / road grime on the lower bumper
    var rnd = root.RacerLogic.makeRng(Math.round(W * 7 + H));
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#2a2418';
    for (var d = 0; d < 40; d++) {
      var dx = bodyL + bodyW * (0.06 + rnd() * 0.88);
      var dy = bumpY + bumpH * (0.2 + rnd() * 0.7);
      ctx.fillRect(dx, dy, 1.6 + rnd() * 3, 1 + rnd() * 2);
    }
    ctx.restore();
  }

  function drawTruckRear(ctx, W, H, pal, opt) {
    var col = opt.color;
    var cx = W / 2;
    var boxTop = H * 0.06;
    var boxBottom = H * 0.74;
    var boxW = W * 0.86;
    var boxX = cx - boxW / 2;

    // shadow
    ctx.fillStyle = radial(ctx, cx, H * 0.94, 0, boxW * 0.6, [
      [0, 'rgba(0,0,0,0.5)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.save();
    ctx.translate(cx, H * 0.94);
    ctx.scale(1, 0.18);
    ctx.beginPath();
    ctx.arc(0, 0, boxW * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // wheels
    ctx.fillStyle = '#0b0d10';
    [-1, 1].forEach(function (s) {
      rr(ctx, cx + s * boxW * 0.42 - W * 0.055, H * 0.72, W * 0.11, H * 0.24, W * 0.025);
      ctx.fill();
    });

    // container
    ctx.fillStyle = linear(ctx, boxX, 0, boxX + boxW, 0, [
      [0, shade(col.body, -34)],
      [0.25, shade(col.body, 6)],
      [0.6, col.body],
      [1, shade(col.body, -30)],
    ]);
    rr(ctx, boxX, boxTop, boxW, boxBottom - boxTop, W * 0.012);
    ctx.fill();

    // corrugation
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(1, W * 0.004);
    for (var i = 1; i < 16; i++) {
      var x = boxX + (boxW / 16) * i;
      ctx.beginPath();
      ctx.moveTo(x, boxTop + W * 0.01);
      ctx.lineTo(x, boxBottom - W * 0.01);
      ctx.stroke();
    }

    // door seams + hinges
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = Math.max(1.4, W * 0.006);
    ctx.beginPath();
    ctx.moveTo(cx, boxTop + W * 0.015);
    ctx.lineTo(cx, boxBottom - W * 0.015);
    ctx.stroke();
    ctx.fillStyle = 'rgba(30,34,40,0.85)';
    [-1, 1].forEach(function (s) {
      for (var h = 0; h < 3; h++) {
        ctx.fillRect(cx + s * boxW * 0.3, boxTop + (boxBottom - boxTop) * (0.14 + h * 0.28), W * 0.02, H * 0.035);
      }
    });

    // rear doors light panel + branding
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(boxX + W * 0.02, boxTop + W * 0.02, boxW - W * 0.04, H * 0.06);
    ctx.fillStyle = rgba('#ffffff', 0.6);
    ctx.font = 'bold ' + Math.round(W * 0.06) + 'px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('APEX CARGO', cx, boxTop + (boxBottom - boxTop) * 0.24);

    // bumper
    ctx.fillStyle = linear(ctx, 0, H * 0.76, 0, H * 0.9, [
      [0, '#2a2f36'],
      [1, '#101318'],
    ]);
    rr(ctx, boxX + W * 0.02, H * 0.75, boxW - W * 0.04, H * 0.1, W * 0.012);
    ctx.fill();
    // underrun bar
    ctx.fillStyle = '#3a4149';
    ctx.fillRect(boxX + W * 0.03, H * 0.85, boxW - W * 0.06, H * 0.05);

    // lights cluster
    [-1, 1].forEach(function (s) {
      var lx = cx + s * boxW * 0.38 - W * 0.035;
      ctx.fillStyle = 'rgba(8,9,12,0.9)';
      rr(ctx, lx - W * 0.006, H * 0.77, W * 0.082, H * 0.075, W * 0.008);
      ctx.fill();
      ctx.fillStyle = linear(ctx, lx, 0, lx + W * 0.07, 0, [
        [0, '#ff4a34'],
        [0.6, '#ff7a52'],
        [1, '#801019'],
      ]);
      rr(ctx, lx, H * 0.776, W * 0.07, H * 0.032, W * 0.006);
      ctx.fill();
      ctx.fillStyle = linear(ctx, lx, 0, lx + W * 0.07, 0, [
        [0, '#ffb44a'],
        [1, '#7a4a08'],
      ]);
      rr(ctx, lx, H * 0.814, W * 0.07, H * 0.024, W * 0.005);
      ctx.fill();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = radial(ctx, lx + W * 0.035, H * 0.79, 0, W * 0.1, [
        [0, 'rgba(255,60,40,0.4)'],
        [1, 'rgba(255,0,0,0)'],
      ]);
      ctx.beginPath();
      ctx.arc(lx + W * 0.035, H * 0.79, W * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // night shading
    if ((pal.night || 0) > 0.2 && opt.isolated !== false) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.18 + pal.night * 0.42;
      ctx.fillStyle = pal.night > 0.8 ? '#26374f' : '#3a3050';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // marker lights on the roof
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var m = 0; m < 5; m++) {
      var mx = boxX + boxW * (0.12 + m * 0.19);
      ctx.fillStyle = 'rgba(255,190,90,0.85)';
      ctx.beginPath();
      ctx.arc(mx, boxTop + W * 0.012, W * 0.012, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function makeCarSprite(pal, spec) {
    var type = spec.type;
    var isTruck = type === 'truck';
    var W = isTruck ? 560 : 620;
    var H = isTruck ? 520 : type === 'suv' || type === 'van' ? 470 : 420;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    if (isTruck) {
      drawTruckRear(ctx, W, H, pal, { color: spec.color, isolated: true });
    } else {
      drawCarRear(ctx, W, H, pal, { color: spec.color, type: type, night: pal.night, isolated: true });
    }
    var aspect = H / W;
    var worldW = isTruck ? 1250 : type === 'suv' ? 900 : 820;
    return { canvas: c, worldW: worldW, worldH: worldW * aspect };
  }

  // ─────────────────────────────────────────────────────────────
  // Horizon backdrop: sky, sun, clouds, ridges, skyline
  // ─────────────────────────────────────────────────────────────
  function buildBackdrop(pal) {
    var W = 2048;
    var H = 720;
    var c = mk(W, H);
    var ctx = c.getContext('2d');
    var rnd = root.RacerLogic.makeRng(pal.key.length * 7919 + 31);

    // sky
    var skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    for (var i = 0; i < pal.sky.length; i++) {
      skyGrad.addColorStop(i / (pal.sky.length - 1), pal.sky[i]);
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // stars for night themes
    if (pal.night > 0.7) {
      for (var s = 0; s < 260; s++) {
        var sx = rnd() * W;
        var sy = rnd() * H * 0.55;
        var sa = rnd() * 0.75 + 0.1;
        ctx.fillStyle = 'rgba(220,235,255,' + sa + ')';
        ctx.fillRect(sx, sy, rnd() > 0.9 ? 2 : 1.2, rnd() > 0.9 ? 2 : 1.2);
      }
      // a faint galaxy band
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = radial(ctx, W * 0.62, H * 0.2, 0, W * 0.4, [
        [0, 'rgba(90,140,255,0.12)'],
        [1, 'rgba(90,140,255,0)'],
      ]);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // sun / moon
    if (pal.sun) {
      var sunX = W * pal.sun.x;
      var sunY = H * pal.sun.y;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = radial(ctx, sunX, sunY, 0, pal.sun.r * 9, [
        [0, pal.sun.glow],
        [0.35, pal.sun.glow.replace(/[\d.]+\)$/, '0.18)')],
        [1, 'rgba(0,0,0,0)'],
      ]);
      ctx.fillRect(sunX - pal.sun.r * 9, sunY - pal.sun.r * 9, pal.sun.r * 18, pal.sun.r * 18);
      ctx.restore();
      ctx.fillStyle = radial(ctx, sunX, sunY - pal.sun.r * 0.2, 0, pal.sun.r * 1.1, [
        [0, '#ffffff'],
        [0.5, pal.sun.color],
        [1, rgba(pal.sun.color, 0.4)],
      ]);
      ctx.beginPath();
      ctx.arc(sunX, sunY, pal.sun.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // clouds (wrapped so the backdrop tiles seamlessly)
    var cloudCount = pal.key === 'storm' ? 16 : 9;
    for (var cl = 0; cl < cloudCount; cl++) {
      var cxp = rnd() * W;
      var cyp = H * (0.12 + rnd() * 0.36);
      var cw = W * (0.06 + rnd() * 0.13);
      var chh = cw * (0.18 + rnd() * 0.14);
      var alpha = pal.key === 'storm' ? 0.42 : 0.2;
      var cloudCol = pal.key === 'sunset' || pal.key === 'dusk' ? '#3a2440' : '#0a1420';
      for (var dup = -1; dup <= 1; dup++) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = linear(ctx, 0, cyp - chh, 0, cyp + chh, [
          [0, rgba('#ffffff', 0.5)],
          [1, cloudCol],
        ]);
        ctx.beginPath();
        ctx.ellipse(cxp + dup * W, cyp, cw, chh, 0, 0, Math.PI * 2);
        ctx.ellipse(cxp + dup * W + cw * 0.6, cyp - chh * 0.4, cw * 0.7, chh * 0.9, 0, 0, Math.PI * 2);
        ctx.ellipse(cxp + dup * W - cw * 0.55, cyp + chh * 0.2, cw * 0.55, chh * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // mountain ridges (three layers, wrapped)
    function ridge(col, baseY, amp, freq, step) {
      ctx.fillStyle = col;
      ctx.beginPath();
      var x, y;
      for (x = 0; x <= W + step; x += step) {
        var t = x / W;
        y =
          baseY -
          Math.sin(t * Math.PI * 2 * freq + amp) * amp * 0.55 -
          Math.sin(t * Math.PI * 2 * freq * 3 + amp * 1.7) * amp * 0.16 -
          Math.sin(t * Math.PI * 2 * freq * 7 + amp * 2.3) * amp * 0.07;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineTo(W + step, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
    }
    ridge(pal.mountains[0], H * 0.66, H * 0.12, 2, 24);
    ridge(pal.mountains[1], H * 0.75, H * 0.085, 3, 18);
    ridge(pal.mountains[2], H * 0.83, H * 0.05, 5, 14);

    // city skyline silhouette
    if (pal.city) {
      var skyline = [];
      var x0 = 0;
      while (x0 < W + 140) {
        var bw = 30 + rnd() * 90;
        var bh = H * (0.06 + rnd() * 0.28);
        skyline.push({ x: x0, w: bw, h: bh });
        x0 += bw * (0.7 + rnd() * 0.5);
      }
      // mirror whatever crosses the right edge back onto the left for a seamless tile
      skyline = skyline.concat(
        skyline
          .filter(function (b) {
            return b.x + b.w > W;
          })
          .map(function (b) {
            return { x: b.x - W, w: b.w, h: b.h };
          })
      );
      for (var b = 0; b < skyline.length; b++) {
        var bd = skyline[b];
        var by = H * 0.87 - bd.h;
        ctx.fillStyle = linear(ctx, 0, by, 0, H * 0.87, [
          [0, shade(pal.mountains[2], -6)],
          [1, shade(pal.mountains[1], -10)],
        ]);
        ctx.fillRect(bd.x, by, bd.w, bd.h + H * 0.13);
        // windows
        var cols = Math.max(2, Math.floor(bd.w / 16));
        var rows = Math.max(3, Math.floor(bd.h / 20));
        for (var wy = 0; wy < rows; wy++) {
          for (var wx = 0; wx < cols; wx++) {
            if (rnd() > (pal.night > 0.6 ? 0.42 : 0.8)) {
              ctx.fillStyle =
                rnd() > 0.25
                  ? 'rgba(255,208,140,' + (0.35 + rnd() * 0.5) + ')'
                  : 'rgba(140,220,255,' + (0.3 + rnd() * 0.45) + ')';
              ctx.fillRect(bd.x + 6 + wx * (bd.w / cols), by + 10 + wy * (bd.h / rows), Math.max(2, bd.w / cols * 0.4), Math.max(2, bd.h / rows * 0.35));
            }
          }
        }
      }
      // neon haze over skyline
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = radial(ctx, W * 0.5, H * 0.82, 0, W * 0.55, [
        [0, rgba(pal.neon, 0.18)],
        [1, 'rgba(0,0,0,0)'],
      ]);
      ctx.fillRect(0, H * 0.5, W, H * 0.5);
      ctx.restore();
    }

    // haze band that melts into the road fog
    ctx.fillStyle = linear(ctx, 0, H * 0.72, 0, H, [
      [0, 'rgba(0,0,0,0)'],
      [0.55, rgba(pal.fog, 0.55)],
      [1, pal.fog],
    ]);
    ctx.fillRect(0, H * 0.7, W, H * 0.3);

    return { canvas: c, w: W, h: H };
  }

  // ─────────────────────────────────────────────────────────────
  // Public build: generates every sprite for one theme
  // ─────────────────────────────────────────────────────────────
  var cache = {};

  function buildSprites(themeKey, carColorList) {
    if (cache[themeKey]) {
      if (carColorList && !cache[themeKey].cars) cache[themeKey].cars = buildCars(cache[themeKey].pal, carColorList);
      return cache[themeKey];
    }
    var pal = PALETTES[themeKey] || PALETTES.sunset;
    var sprites = {};

    var t1 = makeTree(pal, 'normal', 11);
    var t2 = makeTree(pal, 'wide', 22);
    var t3 = makeTree(pal, 'tall', 33);
    var bush = makeBush(pal, 44);
    var rock = makeRock(pal, 55);
    var palm1 = makePalm(pal, 66);
    var palm2 = makePalm(pal, 77);

    sprites.tree1 = { img: t1.canvas, worldW: t1.worldW, worldH: t1.worldH };
    sprites.tree2 = { img: t2.canvas, worldW: t2.worldW, worldH: t2.worldH };
    sprites.tree3 = { img: t3.canvas, worldW: t3.worldW, worldH: t3.worldH };
    sprites.bush = { img: bush.canvas, worldW: bush.worldW, worldH: bush.worldH };
    sprites.rock = { img: rock.canvas, worldW: rock.worldW, worldH: rock.worldH };
    sprites.palm1 = { img: palm1.canvas, worldW: palm1.worldW, worldH: palm1.worldH };
    sprites.palm2 = { img: palm2.canvas, worldW: palm2.worldW, worldH: palm2.worldH };

    var barrier = makeBarrier(pal);
    sprites.barrier = { img: barrier.canvas, worldW: barrier.worldW, worldH: barrier.worldH };
    var light = makeLight(pal);
    sprites.light = { img: light.canvas, worldW: light.worldW, worldH: light.worldH };
    var sign = makeSign(pal);
    sprites.sign = { img: sign.canvas, worldW: sign.worldW, worldH: sign.worldH };
    var post = makePost(pal, 88);
    sprites.post = { img: post.canvas, worldW: post.worldW, worldH: post.worldH };
    var tuft1 = makeTuft(pal, 91);
    sprites.tuft1 = { img: tuft1.canvas, worldW: tuft1.worldW, worldH: tuft1.worldH };
    var tuft2 = makeTuft(pal, 92);
    sprites.tuft2 = { img: tuft2.canvas, worldW: tuft2.worldW, worldH: tuft2.worldH };

    for (var b = 1; b <= 3; b++) {
      var bb = makeBillboard(pal, b - 1, 100 + b);
      sprites['billboard' + b] = { img: bb.canvas, worldW: bb.worldW, worldH: bb.worldH };
    }
    for (var g = 1; g <= 3; g++) {
      var bg = makeBuilding(pal, g, 200 + g);
      sprites['building' + g] = { img: bg.canvas, worldW: bg.worldW, worldH: bg.worldH };
    }

    var entry = {
      pal: pal,
      sprites: sprites,
      backdrop: buildBackdrop(pal),
      cars: null,
    };
    cache[themeKey] = entry;
    if (carColorList) entry.cars = buildCars(pal, carColorList);
    return entry;
  }

  function buildCars(pal, colorList) {
    var cars = [];
    var night = pal.night || 0;
    var i;

    // photographic fleet first — same studio lighting for every body
    for (i = 0; i < TRAFFIC_FLEET.length; i++) {
      var def = TRAFFIC_FLEET[i];
      var img = photo(def.key);
      if (!img) continue;
      var graded = gradeCar(img, { tint: null, night: night, key: def.key });
      cars.push({
        key: def.key,
        type: def.type,
        color: colorList ? colorList[i % colorList.length] : CAR_COLORS[0],
        sprite: {
          canvas: graded,
          worldW: def.worldW,
          worldH: def.worldW * (graded.height / graded.width),
          lights: lampBoxes(def.key) || [],
        },
      });
    }

    // procedural fallback so the road is never empty if assets fail
    if (!cars.length) {
      var types = ['sedan', 'sport', 'suv', 'sedan', 'sport', 'truck', 'sedan', 'suv'];
      for (i = 0; i < types.length; i++) {
        var col = colorList ? colorList[i % colorList.length] : CAR_COLORS[i % CAR_COLORS.length];
        cars.push({
          key: 'car' + i,
          type: types[i],
          color: col,
          sprite: makeCarSprite(pal, { type: types[i], color: col }),
        });
      }
    }
    return cars;
  }

  root.RacerSprites = {
    PALETTES: PALETTES,
    CAR_COLORS: CAR_COLORS,
    loadPhotos: loadPhotos,
    photosReady: function () {
      return photosReady;
    },
    heroFor: heroFor,
    resetCars: function () {
      for (var k in cache) cache[k].cars = null;
      heroCache = {};
    },
    detectLights: detectLights,
    buildSprites: buildSprites,
    drawCarRear: drawCarRear,
    drawTruckRear: drawTruckRear,
    shade: shade,
    dim: dim,
    rgba: rgba,
    rr: rr,
    linear: linear,
    radial: radial,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
