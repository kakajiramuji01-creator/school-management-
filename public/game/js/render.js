/* ============================================================
   APEX RUSH — renderer
   Pseudo-3D perspective road (segment projection), procedural
   scenery, chase-cam car, particles, weather, post FX and HUD.
   ============================================================ */
(function (root) {
  'use strict';

  var L = root.RacerLogic;
  var S = root.RacerSprites;

  var canvas = null;
  var ctx = null;
  var W = 0;
  var H = 0;
  var dpr = 1;

  var theme = null; // { pal, sprites, backdrop, cars }
  var themeKey = '';
  var colorCache = new Map();
  var skyGrad = null;
  var vignette = null;
  var grainTile = null;
  var grainPattern = null;
  var blurCanvas = null;
  var blurCtx = null;
  var lowQuality = false;

  // camera constants (classic pseudo-3D racer geometry)
  var CAMERA_HEIGHT = 1050;
  var CAMERA_DEPTH = 0.84; // 1 / tan(fov/2) with fov ≈ 100°
  var PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
  var ROAD_WIDTH = L.ROAD_WIDTH;
  var FOG_STEPS = 26;

  // scratch buffers to avoid per-frame allocation
  var drawn = [];
  var drawnCount = 0;
  var carMap = new Map();

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  // ── colours ──────────────────────────────────────────────────
  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /** base colour blended toward fog by t (0..1), memoised per theme */
  function blend(baseHex, t) {
    var step = Math.round(clamp(t, 0, 1) * FOG_STEPS);
    var key = baseHex + '|' + step;
    var hit = colorCache.get(key);
    if (hit) return hit;
    var a = hexToRgb(baseHex);
    var b = hexToRgb(theme.pal.fog);
    var f = step / FOG_STEPS;
    var col = 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * f) + ',' + Math.round(a[1] + (b[1] - a[1]) * f) + ',' + Math.round(a[2] + (b[2] - a[2]) * f) + ')';
    colorCache.set(key, col);
    return col;
  }

  // ── setup ────────────────────────────────────────────────────
  function init(cv) {
    canvas = cv;
    ctx = canvas.getContext('2d', { alpha: false });
    grainTile = makeGrain();
    resize();
  }

  function resize() {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var cw = Math.max(320, Math.round(rect.width || root.innerWidth));
    var ch = Math.max(240, Math.round(rect.height || root.innerHeight));
    dpr = clamp(root.devicePixelRatio || 1, 1, cw * ch > 1400000 ? 1.5 : 2);
    W = cw;
    H = ch;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStatic();
  }

  function buildStatic() {
    if (!theme) return;
    var pal = theme.pal;
    skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
    var stops = pal.sky;
    for (var i = 0; i < stops.length; i++) skyGrad.addColorStop(i / (stops.length - 1), stops[i]);

    vignette = ctx.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.28, W / 2, H * 0.55, Math.max(W, H) * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(0.62, 'rgba(0,0,0,0.18)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.72)');

    grainPattern = ctx.createPattern(grainTile, 'repeat');
    var bw = Math.max(200, Math.round(W * 0.4));
    var bh = Math.max(140, Math.round(H * 0.4));
    blurCanvas = document.createElement('canvas');
    blurCanvas.width = bw;
    blurCanvas.height = bh;
    blurCtx = blurCanvas.getContext('2d');
  }

  function makeGrain() {
    var c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    var cx = c.getContext('2d');
    var img = cx.createImageData(128, 128);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = 120 + Math.random() * 135;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    return c;
  }

  function setTheme(key, extraCars) {
    if (themeKey === key && theme) {
      if (extraCars && theme.cars && theme.cars.length !== extraCars.length) {
        theme.cars = S.buildSprites(key, extraCars).cars;
      }
      return theme;
    }
    themeKey = key;
    colorCache.clear();
    theme = S.buildSprites(key, extraCars || []);
    buildStatic();
    return theme;
  }

  // ── projection ───────────────────────────────────────────────
  function project(p, camX, camY, camZ, depth, width, height, roadWidth) {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = (p.world.y || 0) - camY;
    p.camera.z = (p.world.z || 0) - camZ;
    var scale = depth / (p.camera.z || 0.0001);
    p.screen.scale = scale;
    p.screen.x = width / 2 + (scale * p.camera.x * width) / 2;
    p.screen.y = height / 2 - (scale * p.camera.y * height) / 2;
    p.screen.w = (scale * roadWidth * width) / 2;
  }

  function findSegment(segments, z) {
    var len = segments.length;
    return segments[Math.floor(z / L.SEG_LENGTH) % len];
  }

  // ── main draw ────────────────────────────────────────────────
  function draw(G) {
    if (!ctx || !theme || !G || !G.track || !G.level) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var pal = theme.pal;
    var segments = G.track.segments;
    var trackLength = segments.length * L.SEG_LENGTH;
    var roadWidth = ROAD_WIDTH * G.level.roadWidthMul;
    var position = G.position % trackLength;
    var speedPct = G.speed / G.level.maxSpeed;

    var baseSegment = findSegment(segments, position);
    var basePercent = (position % L.SEG_LENGTH) / L.SEG_LENGTH;
    var playerSegment = findSegment(segments, position + PLAYER_Z);
    var playerPercent = ((position + PLAYER_Z) % L.SEG_LENGTH) / L.SEG_LENGTH;
    var playerY = L.lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);

    var camX = G.playerX * roadWidth;
    var camY = playerY + CAMERA_HEIGHT + G.bob;
    var camZ = position;
    var drawDist = G.drawDistance;

    // shake
    var sx = 0;
    var sy = 0;
    if (G.shake > 0) {
      var amp = G.shake * 1.15;
      sx = (Math.random() - 0.5) * amp * 26;
      sy = (Math.random() - 0.5) * amp * 20;
    }
    var sway = (G.steerSmooth || 0) * W * 0.012;
    ctx.save();
    ctx.translate(sx - sway, sy);

    // sky
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-40, -40, W + 80, H * 0.75 + 40);

    // horizon backdrop (parallax)
    drawBackdrop(G);

    // ── road ──
    var maxy = H;
    var x = 0;
    var dx = -(baseSegment.curve * basePercent);
    var fogDensity = pal.weather === 'rain' ? 1.5 : pal.night > 0.7 ? 1.25 : 1;
    var halfW = W / 2;

    drawnCount = 0;
    for (var n = 0; n < drawDist; n++) {
      var seg = segments[(baseSegment.index + n) % segments.length];
      seg.looped = seg.index < baseSegment.index;
      seg.fog = Math.min(1, Math.pow(n / drawDist, 1.15) * fogDensity);
      seg.clipY = maxy;

      var camZAdj = camZ - (seg.looped ? trackLength : 0);
      project(seg.p1, camX - x, camY, camZAdj, CAMERA_DEPTH, W, H, roadWidth);
      project(seg.p2, camX - x - dx, camY, camZAdj, CAMERA_DEPTH, W, H, roadWidth);

      x += dx;
      dx += seg.curve;

      if (seg.p1.camera.z <= CAMERA_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy) continue;

      renderRoadSegment(seg, n, drawDist);
      maxy = seg.p2.screen.y;

      if (drawnCount < drawn.length) {
        var rec = drawn[drawnCount];
      } else {
        rec = { seg: null };
        drawn.push(rec);
      }
      rec.seg = seg;
      rec.fog = seg.fog;
      rec.clip = seg.clipY;
      drawnCount++;
    }

    // ── scenery + traffic, back to front ──
    carMap.clear();
    for (var c = 0; c < G.cars.length; c++) {
      var car = G.cars[c];
      var idx = Math.floor(car.z / L.SEG_LENGTH) % segments.length;
      var bucket = carMap.get(idx);
      if (!bucket) {
        bucket = [];
        carMap.set(idx, bucket);
      }
      bucket.push(car);
    }

    for (var d = drawnCount - 1; d >= 0; d--) {
      var rec2 = drawn[d];
      var s2 = rec2.seg;
      var i;

      // sprites
      for (i = 0; i < s2.sprites.length; i++) {
        var sp = s2.sprites[i];
        var spr = theme.sprites[sp.name];
        if (!spr) continue;
        var sc = s2.p1.screen.scale;
        var dw = spr.worldW * sc * halfW;
        var dh = spr.worldH * sc * halfW;
        if (dw < 0.7 || dh < 0.7) continue;
        var odx = s2.p1.screen.x + (sc * sp.offset * roadWidth * W) / 2;
        var ody = s2.p1.screen.y - dh;
        drawSpriteClipped(spr.img, odx - dw / 2, ody, dw, dh, rec2.clip, rec2.fog);
      }

      // cars assigned to this segment
      var carsHere = carMap.get(s2.index);
      if (carsHere) {
        for (i = 0; i < carsHere.length; i++) drawTrafficCar(carsHere[i], s2, rec2);
      }

      // street light pools on the tarmac
      if (!lowQuality) {
        for (i = 0; i < s2.lights.length; i++) {
          drawLightPool(s2, s2.lights[i], rec2.fog);
        }
      }
    }

    // atmospheric haze at the horizon, over road and scenery
    if (maxy < H * 0.98) {
      var fogCol = pal.fog;
      var hz = ctx.createLinearGradient(0, maxy - H * 0.02, 0, maxy + H * 0.2);
      var hazePeak = pal.weather === 'rain' ? 0.42 : pal.night > 0.7 ? 0.5 : 0.58;
      hz.addColorStop(0, S.rgba(fogCol, 0.0));
      hz.addColorStop(0.3, S.rgba(fogCol, hazePeak));
      hz.addColorStop(0.7, S.rgba(fogCol, hazePeak * 0.32));
      hz.addColorStop(1, S.rgba(fogCol, 0));
      ctx.fillStyle = hz;
      ctx.fillRect(0, maxy - H * 0.02, W, H * 0.23);
    }

    drawParticles(G);
    drawPlayerCar(G, playerSegment, playerPercent, roadWidth, speedPct);

    if (pal.weather === 'rain') drawRain(G);
    drawSpeedStreaks(G, speedPct);

    ctx.restore(); // shake

    postFX(G, speedPct);
    drawHUD(G, speedPct);
    drawCenterText(G);
  }

  // ── road painting ────────────────────────────────────────────
  function renderRoadSegment(seg, n, drawDist) {
    var pal = theme.pal;
    var p1 = seg.p1.screen;
    var p2 = seg.p2.screen;
    var y1 = p1.y;
    var y2 = p2.y;
    var w1 = p1.w;
    var w2 = p2.w;
    var x1 = p1.x;
    var x2 = p2.x;
    var fog = seg.fog;
    var band = Math.floor(seg.index / L.RUMBLE_LENGTH) % 2;

    // grass
    ctx.fillStyle = blend(band ? pal.ground[0] : pal.ground[1], fog);
    ctx.fillRect(0, y2, W, y1 - y2 + 1.2);

    // gravel shoulder
    poly(x1 - w1 * 1.16, y1, x1 + w1 * 1.16, y1, x2 + w2 * 1.16, y2, x2 - w2 * 1.16, y2);
    ctx.fillStyle = blend(pal.shoulder, fog);
    ctx.fill();

    // rumble strips
    var rumbleCol = blend(pal.rumble[band], fog);
    poly(x1 - w1 * 1.05, y1, x1 - w1 * 0.97, y1, x2 - w2 * 0.97, y2, x2 - w2 * 1.05, y2);
    ctx.fillStyle = rumbleCol;
    ctx.fill();
    poly(x1 + w1 * 0.97, y1, x1 + w1 * 1.05, y1, x2 + w2 * 1.05, y2, x2 + w2 * 0.97, y2);
    ctx.fill();

    // verge texture: patchy grass/dirt so the ground reads as a surface
    if (seg.index % 5 < 2) {
      ctx.fillStyle = 'rgba(0,0,0,0.055)';
      ctx.fillRect(0, y2, W, y1 - y2 + 1.2);
    } else if (seg.index % 11 < 2) {
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(0, y2, W, y1 - y2 + 1.2);
    }

    // tarmac
    poly(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2);
    var roadCol = blend(band ? pal.road[0] : pal.road[1], fog);
    ctx.fillStyle = roadCol;
    ctx.fill();

    // asphalt grain
    if (seg.index % 4 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.02)';
      ctx.fill();
    } else if (seg.index % 7 === 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      ctx.fill();
    }

    // subtle wet sheen on the tarmac
    if (pal.weather === 'rain' && !lowQuality) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.05 + 0.04 * Math.sin(seg.index * 0.7);
      ctx.fillStyle = '#b9dcff';
      poly(x1 - w1 * 0.55, y1, x1 + w1 * 0.15, y1, x2 + w2 * 0.1, y2, x2 - w2 * 0.6, y2);
      ctx.fill();
      ctx.restore();
    }

    // strong edge lines
    ctx.fillStyle = blend('#dfe6ee', fog);
    ctx.globalAlpha = 0.5;
    poly(x1 - w1 * 0.955, y1, x1 - w1 * 0.925, y1, x2 - w2 * 0.925, y2, x2 - w2 * 0.955, y2);
    ctx.fill();
    poly(x1 + w1 * 0.925, y1, x1 + w1 * 0.955, y1, x2 + w2 * 0.955, y2, x2 + w2 * 0.925, y2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // lane dashes (skipped far out on low-end devices)
    var dashOn = Math.floor(seg.index / 4) % 2 === 0 && (!lowQuality || w1 > 26);
    if (dashOn && w1 > 3) {
      var laneCol = blend(pal.lane, fog);
      ctx.fillStyle = laneCol;
      ctx.globalAlpha = 0.88;
      for (var lane = 1; lane < L.LANES; lane++) {
        var t = lane / L.LANES;
        var lw1 = Math.max(0.8, w1 * 0.011);
        var lw2 = Math.max(0.8, w2 * 0.011);
        var lx1 = x1 - w1 + 2 * w1 * t;
        var lx2 = x2 - w2 + 2 * w2 * t;
        poly(lx1 - lw1, y1, lx1 + lw1, y1, lx2 + lw2, y2, lx2 - lw2, y2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function poly(x1, y1, x2, y2, x3, y3, x4, y4) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
  }

  // ── backdrop ─────────────────────────────────────────────────
  function drawBackdrop(G) {
    var bd = theme.backdrop;
    var horizon = H * 0.545 + (G.bob || 0) * 0.4;
    var scale = Math.max(W / bd.w, (H * 0.72) / bd.h);
    var dw = bd.w * scale;
    var dh = bd.h * scale;
    var offset = ((G.backdropOffset * scale) % dw + dw) % dw;
    var y = horizon - dh;
    ctx.drawImage(bd.canvas, -offset, y, dw, dh);
    ctx.drawImage(bd.canvas, -offset + dw, y, dw, dh);
    if (dw - offset < W) ctx.drawImage(bd.canvas, -offset + dw * 2, y, dw, dh);

    // haze that hides the seam between backdrop and road
    var fogGrad = ctx.createLinearGradient(0, H * 0.42, 0, H * 0.68);
    fogGrad.addColorStop(0, 'rgba(0,0,0,0)');
    fogGrad.addColorStop(0.55, theme.pal.fogNear);
    fogGrad.addColorStop(1, theme.pal.fog);
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, H * 0.42, W, H * 0.3);
  }

  // ── sprites / cars ───────────────────────────────────────────
  function drawSpriteClipped(img, dx, dy, dw, dh, clipY, fog) {
    var visible = dh;
    if (clipY > 0 && clipY < H) visible = Math.min(dh, clipY - dy);
    if (visible <= 0.6 || dw <= 0.6) return;
    ctx.save();
    if (fog > 0.6) ctx.globalAlpha = Math.max(0, 1 - (fog - 0.6) * 2.2);
    var srcH = img.height * (visible / dh);
    ctx.drawImage(img, 0, 0, img.width, srcH, dx, dy, dw, visible);
    ctx.restore();
  }

  function drawTrafficCar(car, seg, rec) {
    var sprite = car.sprite && car.sprite.sprite;
    if (!sprite) return;
    var p1 = seg.p1.screen;
    var p2 = seg.p2.screen;
    var pct = ((car.z % L.SEG_LENGTH) + L.SEG_LENGTH) % L.SEG_LENGTH / L.SEG_LENGTH;
    var sc = L.lerp(p1.scale, p2.scale, pct);
    var cx = L.lerp(p1.x, p2.x, pct);
    var cy = L.lerp(p1.y, p2.y, pct);
    var roadWidth = ROAD_WIDTH * car.roadWidthMul;
    var dw = sprite.worldW * sc * (W / 2) * 0.92;
    var dh = sprite.worldH * sc * (W / 2) * 0.92;
    var dx = cx + (sc * car.offset * roadWidth * W) / 2 - dw / 2;
    var dy = cy - dh;

    if (dw < 1.2) return;

    // contact shadow
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(dx + dw / 2, cy - dh * 0.015, dw * 0.52, dh * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawSpriteClipped(sprite.canvas, dx, dy, dw, dh, rec.clip, rec.fog);

    // tail lamps read at night — a car should never look like a flat cut-out
    var nightAmt = theme.pal.night || 0;
    var lights = sprite.lights || [];
    if (nightAmt > 0.25 && lights.length && rec.fog < 0.8) {
      var vis = Math.min(dh, rec.clip > 0 ? rec.clip - dy : dh);
      var hot = nightAmt * (1 - rec.fog) * 0.5;
      if (vis > dh * 0.5) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (var li = 0; li < lights.length; li++) {
          var lb = lights[li];
          var gx = dx + (lb.x + lb.w * 0.5) * dw;
          var gy = dy + (lb.y + lb.h * 0.5) * dh;
          var gr = Math.max(2, dw * 0.13);
          var gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
          gg.addColorStop(0, 'rgba(255,70,45,' + hot + ')');
          gg.addColorStop(0.55, 'rgba(255,20,10,' + hot * 0.35 + ')');
          gg.addColorStop(1, 'rgba(255,0,0,0)');
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.ellipse(gx, gy, gr, gr * 0.7, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  function drawLightPool(seg, light, fog) {
    if (fog > 0.75) return;
    var p1 = seg.p1.screen;
    var w1 = p1.w;
    if (w1 < 3) return;
    var cx = p1.x + light.side * w1 * 0.78;
    var cy = p1.y;
    var r = w1 * (0.9 + light.strength * 0.7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (1 - fog) * 0.42 * light.strength;
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,205,140,0.55)');
    g.addColorStop(0.45, 'rgba(255,180,100,0.18)');
    g.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.25, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ── player car ───────────────────────────────────────────────
  function drawPlayerCar(G, playerSegment, playerPercent, roadWidth, speedPct) {
    var steer = G.steerSmooth;

    // headlight wash on the tarmac after dark
    var nightAmt = theme.pal.night || 0;
    if (nightAmt > 0.3) {
      var lampX = W / 2 + G.playerX * W * 0.16;
      var lampY = H * (G.touchMode && H > W ? 0.62 : 0.68);
      var lampR = Math.min(W, H) * 0.5;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.4 * nightAmt;
      var lg = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, lampR);
      lg.addColorStop(0, 'rgba(255,244,220,0.55)');
      lg.addColorStop(0.4, 'rgba(255,226,180,0.16)');
      lg.addColorStop(1, 'rgba(255,210,150,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(lampX, lampY, lampR * 0.9, lampR * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    var base = Math.min(W * 0.46, H * 0.8);
    if (W > H * 1.4) base = Math.min(W * 0.34, H * 0.62);
    if (W < 560) base = W * 0.62;

    // photoreal hero car, graded for the current paint + lighting
    var hero = S.heroFor(themeKey, G.paint);
    var carW = base;
    var carH = carW * (hero.h / hero.w);

    var centerX = W / 2 + steer * W * 0.045 + (G.crashSpin || 0) * W * 0.1;
    var bob = Math.sin(G.time * 13) * 1.4 * speedPct + Math.random() * 1.6 * speedPct;
    if (G.offRoad) bob += Math.sin(G.time * 42) * 3.4;
    var bottom = G.touchMode && H > W * 1.15 ? H * 0.885 : H * 0.945;

    ctx.save();
    // contact shadow
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(centerX, bottom - carH * 0.02, carW * 0.52, carH * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.translate(centerX, bottom + bob);
    ctx.rotate(steer * 0.028 + (G.crashSpin || 0) * 0.3);

    ctx.drawImage(hero.canvas, -carW / 2, -carH, carW, carH);

    // exhaust afterburner on top of the body
    if (G.boosting) drawNitroFlames(carW, carH, G.time);

    // brake / tail light glow sitting exactly on the lenses
    drawHeroLights(hero, carW, carH, G);

    ctx.restore();

    // tail light spill on the wet tarmac after dark
    if ((theme.pal.night || 0) > 0.3) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (0.07 + (G.braking ? 0.09 : 0)) * theme.pal.night;
      var spill = ctx.createRadialGradient(centerX, bottom - carH * 0.02, 0, centerX, bottom - carH * 0.02, carW * 0.55);
      spill.addColorStop(0, 'rgba(255,50,35,0.7)');
      spill.addColorStop(1, 'rgba(255,0,0,0)');
      ctx.fillStyle = spill;
      ctx.beginPath();
      ctx.ellipse(centerX, bottom - carH * 0.02, carW * 0.55, carH * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // tyre smoke / dust when off road
    if (G.offRoad && Math.random() < 0.6) {
      G.particles.push(spawnParticle(centerX + (Math.random() - 0.5) * carW * 0.8, bottom - 4, (Math.random() - 0.5) * 120, -30 - Math.random() * 60, 34, 'dust'));
    }
  }

  /**
   * Exhaust afterburner — drawn on top of the body so the flame blooms out of
   * the tailpipes instead of hiding behind the bumper.
   */
  function drawNitroFlames(carW, carH, time) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var side = -1; side <= 1; side += 2) {
      var fx = side * carW * 0.163;
      var fy = -carH * 0.378;
      var flick = 0.78 + Math.random() * 0.44;
      var rx = carW * 0.03 * flick;
      var ry = carH * 0.055 * flick;

      // soft afterburner plume puffing out of the tailpipe
      var g = ctx.createRadialGradient(fx, fy, 0, fx, fy, Math.max(rx, ry));
      g.addColorStop(0, 'rgba(235,252,255,0.6)');
      g.addColorStop(0.35, 'rgba(110,205,255,0.32)');
      g.addColorStop(0.7, 'rgba(60,120,255,0.12)');
      g.addColorStop(1, 'rgba(40,80,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(fx, fy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // white-hot core right at the tip
      var cg = ctx.createRadialGradient(fx, fy, 0, fx, fy, rx * 0.9);
      cg.addColorStop(0, 'rgba(255,255,255,' + (0.3 + Math.random() * 0.2) + ')');
      cg.addColorStop(1, 'rgba(190,240,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(fx, fy, rx * 0.9, ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHeroLights(hero, carW, carH, G) {
    var lights = hero.lights || [];
    var night = theme.pal.night || 0;
    if (!lights.length) return;
    var hot = G.braking ? 1 : 0.3 + night * 0.28;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < lights.length; i++) {
      var l = lights[i];
      var lx = -carW / 2 + (l.x + l.w * 0.5) * carW;
      var ly = -carH + (l.y + l.h * 0.5) * carH;
      var rx = Math.max(carW * 0.09, l.w * carW * 0.62);
      var ry = Math.max(carH * 0.02, l.h * carH * 0.8);
      var g = ctx.createRadialGradient(lx, ly, 0, lx, ly, rx);
      g.addColorStop(0, 'rgba(255,60,40,' + 0.34 * hot + ')');
      g.addColorStop(0.5, 'rgba(255,20,20,' + 0.14 * hot + ')');
      g.addColorStop(1, 'rgba(255,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry * 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Exhaust afterburner — drawn on top of the body so the flame blooms out of
   * the tailpipes instead of hiding behind the bumper.
   */
  function spawnParticle(x, y, vx, vy, life, type) {
    return { x: x, y: y, vx: vx, vy: vy, life: life, max: life, type: type, size: 2 + Math.random() * 6 };
  }

  function drawParticles(G) {
    var ps = G.particles;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      var a = Math.max(0, p.life / p.max);
      if (p.type === 'spark') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,' + Math.round(120 + 120 * a) + ',60,' + a + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'dust') {
        ctx.fillStyle = 'rgba(190,175,150,' + (a * 0.32) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (2 - a), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'smoke') {
        ctx.fillStyle = 'rgba(60,60,66,' + (a * 0.4) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (2.6 - a * 1.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawRain(G) {
    var drops = G.rain;
    ctx.save();
    ctx.strokeStyle = 'rgba(190,220,255,0.34)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i];
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.len * 0.16, d.y + d.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawSpeedStreaks(G, speedPct) {
    var intensity = clamp((speedPct - 0.55) / 0.55, 0, 1);
    if (G.boosting) intensity = Math.min(1, intensity + 0.5);
    if (intensity <= 0.02) return;
    var cx = W / 2;
    var cy = H * 0.52;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = G.boosting ? 'rgba(150,235,255,' + (0.2 * intensity) + ')' : 'rgba(255,255,255,' + (0.13 * intensity) + ')';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    var count = Math.round(16 + 26 * intensity);
    var t = G.time;
    for (var i = 0; i < count; i++) {
      var seed = i * 12.9898;
      var ang = (Math.sin(seed) * 0.5 + 0.5) * Math.PI * 2;
      var phase = (t * (2.2 + (i % 5) * 0.5) + Math.sin(seed * 3) * 0.5) % 1;
      var r0 = (0.34 + phase * 0.75) * Math.max(W, H) * 0.7;
      var r1 = r0 + 40 + 120 * intensity;
      ctx.moveTo(cx + Math.cos(ang) * r0 * 1.15, cy + Math.sin(ang) * r0 * 0.72);
      ctx.lineTo(cx + Math.cos(ang) * r1 * 1.15, cy + Math.sin(ang) * r1 * 0.72);
    }
    ctx.stroke();
    ctx.restore();
  }

  function postFX(G, speedPct) {
    // cinematic motion smear during boost / top speed
    var smear = clamp((speedPct - 0.72) / 0.5, 0, 1);
    if (G.boosting) smear = Math.min(1, smear + 0.55);
    if (smear > 0.03 && blurCtx && !lowQuality) {
      ctx.save();
      ctx.globalAlpha = 0.34 * smear;
      ctx.drawImage(blurCanvas, -6 * smear, -4 * smear, W + 12 * smear, H + 8 * smear);
      ctx.restore();
    }
    if (blurCtx && !lowQuality) {
      blurCtx.setTransform(1, 0, 0, 1, 0, 0);
      blurCtx.clearRect(0, 0, blurCanvas.width, blurCanvas.height);
      blurCtx.drawImage(canvas, 0, 0, blurCanvas.width, blurCanvas.height);
    }

    // vignette
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    // film grain
    if (grainPattern && !lowQuality) {
      ctx.save();
      ctx.globalAlpha = 0.045;
      ctx.globalCompositeOperation = 'overlay';
      ctx.translate((Math.random() * 128) | 0, (Math.random() * 128) | 0);
      ctx.fillStyle = grainPattern;
      ctx.fillRect(-128, -128, W + 256, H + 256);
      ctx.restore();
    }

    // tension vignette when boosting or damaged
    if (G.boosting) {
      var g2 = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
      g2.addColorStop(0, 'rgba(0,180,255,0)');
      g2.addColorStop(1, 'rgba(0,120,220,0.28)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    }
    if (G.damage > 60) {
      var g3 = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.7);
      g3.addColorStop(0, 'rgba(255,0,40,0)');
      g3.addColorStop(1, 'rgba(255,0,40,' + (0.1 + (G.damage - 60) * 0.006) + ')');
      ctx.fillStyle = g3;
      ctx.fillRect(0, 0, W, H);
    }

    // hit flash / lightning
    if (G.flash > 0.01) {
      ctx.fillStyle = 'rgba(255,255,255,' + G.flash * 0.55 + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (G.lightning > 0.01) {
      ctx.fillStyle = 'rgba(160,200,255,' + G.lightning * 0.3 + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (G.crashFlash > 0.01) {
      ctx.fillStyle = 'rgba(255,60,30,' + G.crashFlash * 0.3 + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ── HUD ──────────────────────────────────────────────────────
  var FONT = '"Bahnschrift","DIN Alternate","Arial Narrow",system-ui,"Segoe UI",Roboto,sans-serif';
  var MONO = '"SF Mono","JetBrains Mono",ui-monospace,Menlo,Consolas,monospace';

  function setFont(size, weight, mono) {
    ctx.font = (weight || 600) + ' ' + size.toFixed(1) + 'px ' + (mono ? MONO : FONT);
  }

  function spacedText(text, x, y, spacing, align) {
    ctx.textAlign = 'left';
    var chars = String(text).split('');
    var total = 0;
    var i;
    for (i = 0; i < chars.length; i++) total += ctx.measureText(chars[i]).width + spacing;
    total -= spacing;
    var start = x;
    if (align === 'center') start = x - total / 2;
    else if (align === 'right') start = x - total;
    var cx = start;
    for (i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, y);
      cx += ctx.measureText(chars[i]).width + spacing;
    }
    return total;
  }

  function drawHUD(G, speedPct) {
    var s = clamp(Math.min(W, H) / 820, 0.56, 1.6);
    if (W < 560) s = Math.max(s, W / 560 * 0.9);
    var pad = 18 * s;
    var top = pad + 6 * s;
    var panelW = Math.min(W * 0.42, 260 * s);

    // ── score block ──
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 12 * s;

    // score label
    ctx.fillStyle = 'rgba(190,210,235,0.85)';
    setFont(10 * s, 700);
    spacedText('SCORE', pad, top + 8 * s, 2.6 * s, 'left');

    // multiplier chip
    var mult = G.multiplier;
    var chipX = pad;
    var chipY = top + 16 * s;
    var chipW = 46 * s;
    var chipH = 22 * s;
    ctx.shadowBlur = 0;
    ctx.fillStyle = mult > 1 ? 'rgba(255,106,26,0.9)' : 'rgba(255,255,255,0.14)';
    RacerSprites.rr(ctx, chipX, chipY, chipW, chipH, 6 * s);
    ctx.fill();
    ctx.fillStyle = '#0b0f18';
    setFont(13 * s, 800, true);
    ctx.textAlign = 'center';
    ctx.fillText('x' + mult, chipX + chipW / 2, chipY + chipH * 0.72);

    // score number
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    setFont(32 * s, 700, true);
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 14 * s;
    ctx.fillText(L.formatNum(G.score), pad + chipW + 10 * s, chipY + chipH * 0.86);

    // health bar
    var hpY = chipY + chipH + 12 * s;
    var hpW = panelW;
    var hpH = 7 * s;
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    RacerSprites.rr(ctx, pad, hpY, hpW, hpH, hpH / 2);
    ctx.fill();
    var hp = clamp(1 - G.damage / 100, 0, 1);
    var hpCol = hp > 0.55 ? '#31e58a' : hp > 0.28 ? '#ffc53d' : '#ff3b52';
    ctx.fillStyle = hpCol;
    ctx.shadowColor = hpCol;
    ctx.shadowBlur = 10 * s;
    RacerSprites.rr(ctx, pad, hpY, Math.max(2, hpW * hp), hpH, hpH / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(200,215,235,0.65)';
    setFont(8.5 * s, 700);
    spacedText('CONDITION', pad, hpY + hpH + 9 * s, 1.8 * s, 'left');

    // ── level / progress ──
    var lvlY = hpY + hpH + 26 * s;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    setFont(11.5 * s, 800);
    var lvlLabel = 'LEVEL ' + G.level.level + ' · ' + G.level.name;
    spacedText(lvlLabel, pad, lvlY, 1.4 * s, 'left');
    var pbY = lvlY + 9 * s;
    var pbH = 5 * s;
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    RacerSprites.rr(ctx, pad, pbY, panelW, pbH, pbH / 2);
    ctx.fill();
    var prog = clamp(G.distance / G.level.target, 0, 1);
    var grd = ctx.createLinearGradient(pad, 0, pad + panelW, 0);
    grd.addColorStop(0, '#00e5ff');
    grd.addColorStop(0.6, '#7cf9ff');
    grd.addColorStop(1, '#ffffff');
    ctx.fillStyle = grd;
    RacerSprites.rr(ctx, pad, pbY, Math.max(2, panelW * prog), pbH, pbH / 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(190,210,235,0.7)';
    setFont(9 * s, 600, true);
    ctx.textAlign = 'right';
    ctx.fillText(
      L.kmOf(G.distance).toFixed(2) + ' / ' + L.kmOf(G.level.target).toFixed(2) + ' KM',
      pad + panelW,
      pbY + pbH + 11 * s
    );
    ctx.restore();

    // nitro tank, tucked under the score stack
    drawNitro(G, s, pad, pbY + pbH + 30 * s, panelW);

    // ── speedometer (top right) ──
    drawSpeedo(G, s, speedPct);

    // ── toasts ──
    drawToasts(G, s);
  }

  function drawSpeedo(G, s, speedPct) {
    var r = clamp(Math.min(W, H) * 0.115, 52, 128) * (W < 560 ? 1.15 : 1);
    var cx = W - r - 20 * s;
    var cy = r + 20 * s + (W < 560 ? 74 : 42) * s;
    var kmh = L.speedKmh(G.speed);
    var maxKmh = Math.round(L.speedKmh(G.level.maxSpeed * (G.level.nitroPower || 1.2)) / 20) * 20;
    var startA = Math.PI * 0.75;
    var endA = Math.PI * 2.25;
    var span = endA - startA;

    ctx.save();
    // glass disc
    var disc = ctx.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
    disc.addColorStop(0, 'rgba(14,20,32,0.72)');
    disc.addColorStop(0.75, 'rgba(8,11,18,0.82)');
    disc.addColorStop(1, 'rgba(4,6,10,0.9)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // outer glow ring tinted by speed
    var heat = clamp((speedPct - 0.6) / 0.7, 0, 1);
    ctx.lineWidth = 2 * s;
    ctx.strokeStyle = 'rgba(120,190,255,' + (0.18 + heat * 0.5) + ')';
    ctx.shadowColor = heat > 0.4 ? 'rgba(255,110,40,0.8)' : 'rgba(0,190,255,0.6)';
    ctx.shadowBlur = 14 * s;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // redline arc
    ctx.strokeStyle = 'rgba(255,60,70,0.6)';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.87, startA + span * 0.78, endA);
    ctx.stroke();

    // ticks
    var ticks = 28;
    for (var i = 0; i <= ticks; i++) {
      var t = i / ticks;
      var a = startA + span * t;
      var major = i % 4 === 0;
      var rr0 = r * (major ? 0.72 : 0.8);
      var rr1 = r * 0.9;
      ctx.strokeStyle = t > 0.86 ? 'rgba(255,90,90,0.9)' : 'rgba(200,220,245,' + (major ? 0.85 : 0.35) + ')';
      ctx.lineWidth = major ? 2.1 * s : 1 * s;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rr0, cy + Math.sin(a) * rr0);
      ctx.lineTo(cx + Math.cos(a) * rr1, cy + Math.sin(a) * rr1);
      ctx.stroke();
    }

    // needle
    var prog = clamp(kmh / maxKmh, 0, 1);
    var nA = startA + span * prog;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(nA);
    ctx.shadowColor = 'rgba(255,120,40,0.9)';
    ctx.shadowBlur = 12 * s;
    var needleGrad = ctx.createLinearGradient(0, 0, r * 0.92, 0);
    needleGrad.addColorStop(0, 'rgba(255,255,255,0.9)');
    needleGrad.addColorStop(0.75, '#ffd08a');
    needleGrad.addColorStop(1, '#ff4a12');
    ctx.fillStyle = needleGrad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -r * 0.035);
    ctx.lineTo(r * 0.92, 0);
    ctx.lineTo(-r * 0.1, r * 0.035);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // hub
    ctx.fillStyle = '#0b1018';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.4 * s;
    ctx.stroke();

    // digital speed
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    setFont(r * 0.44, 700, true);
    ctx.fillText(String(Math.round(kmh)), cx, cy + r * 0.5);
    ctx.fillStyle = 'rgba(190,210,235,0.8)';
    setFont(r * 0.13, 700);
    spacedText('KM/H', cx, cy + r * 0.66, 1.6 * s, 'center');

    // gear / boost tag
    var gear = clamp(Math.floor((G.speed / G.level.maxSpeed) * 6) + 1, 1, 6);
    ctx.fillStyle = 'rgba(0,229,255,0.16)';
    RacerSprites.rr(ctx, cx - r * 0.2, cy - r * 0.5, r * 0.4, r * 0.24, 4 * s);
    ctx.fill();
    ctx.fillStyle = '#9df3ff';
    setFont(r * 0.15, 800, true);
    ctx.fillText(G.boosting ? 'N2O' : 'G' + gear, cx, cy - r * 0.33);
    ctx.restore();
  }

  function drawNitro(G, s, x, y, barW) {
    var barH = 9 * s;
    var ratio = clamp(G.nitro / 100, 0, 1);

    ctx.save();
    ctx.fillStyle = 'rgba(6,10,18,0.55)';
    RacerSprites.rr(ctx, x - 2 * s, y - 2 * s, barW + 4 * s, barH + 4 * s, (barH + 4 * s) / 2);
    ctx.fill();

    var g = ctx.createLinearGradient(x, 0, x + barW, 0);
    g.addColorStop(0, '#0090ff');
    g.addColorStop(0.55, '#00e5ff');
    g.addColorStop(1, '#c8fbff');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(0,220,255,' + (G.boosting ? 0.95 : 0.6) + ')';
    ctx.shadowBlur = (G.boosting ? 20 : 10) * s;
    RacerSprites.rr(ctx, x, y, Math.max(2, barW * ratio), barH, barH / 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = 'rgba(4,8,14,0.55)';
    for (var i = 1; i < 10; i++) {
      ctx.fillRect(x + (barW / 10) * i, y, 1.3 * s, barH);
    }

    ctx.fillStyle = 'rgba(180,240,255,0.92)';
    setFont(9 * s, 800);
    spacedText('NITRO', x, y - 7 * s, 2.2 * s, 'left');
    ctx.restore();
  }

  function drawToasts(G, s) {
    var toasts = G.toasts;
    var baseY = H * (0.27 + (G.level && G.level.themeIndex === 3 ? 0.02 : 0));
    ctx.save();
    ctx.textAlign = 'center';
    for (var i = 0; i < toasts.length; i++) {
      var t = toasts[i];
      var life = t.life / t.max;
      var alpha = Math.min(1, life * 2.4);
      var rise = (1 - life) * 30 * s;
      var size = (t.big ? 26 : 16) * s;
      var y = baseY + rise + (toasts.length - 1 - i) * 32 * s;
      ctx.globalAlpha = alpha;
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 9 * s;
      if (t.sub) {
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        setFont(size * 0.48, 700);
        spacedText(t.sub, W / 2, y - size * 0.95, 1.6 * s, 'center');
      }
      ctx.fillStyle = t.color || '#fff';
      setFont(size, 800);
      spacedText(t.text, W / 2, y, 1.2 * s, 'center');
    }
    ctx.restore();
  }

  function drawCenterText(G) {
    var c = G.center;
    if (!c) return;
    var s = clamp(Math.min(W, H) / 820, 0.6, 1.7);
    var life = c.life / c.max;
    var pop = 1 + (1 - life) * 0.06;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, life * 3);
    ctx.translate(W / 2, H * 0.44);
    ctx.scale(pop, pop);
    var size = (c.size || 64) * s;
    if (c.sub) {
      ctx.fillStyle = 'rgba(215,232,255,0.9)';
      setFont(Math.max(9, 12 * s), 700);
      spacedText(c.sub, 0, -size * 0.72 - 4 * s, 3.4 * s, 'center');
    }
    ctx.font = '800 ' + size + 'px ' + FONT;
    ctx.fillStyle = c.color || '#fff';
    ctx.shadowColor = c.glow || 'rgba(255,106,26,0.9)';
    ctx.shadowBlur = 30 * s;
    ctx.fillText(c.text, 0, 0);
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // ── public API ───────────────────────────────────────────────
  root.RacerRender = {
    init: init,
    resize: resize,
    setTheme: setTheme,
    setQuality: function (low) {
      lowQuality = !!low;
    },
    isLowQuality: function () {
      return lowQuality;
    },
    draw: draw,
    spawnParticle: spawnParticle,
    getWidth: function () {
      return W;
    },
    getHeight: function () {
      return H;
    },
    CAMERA_DEPTH: CAMERA_DEPTH,
    PLAYER_Z: PLAYER_Z,
    ROAD_WIDTH: ROAD_WIDTH,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
