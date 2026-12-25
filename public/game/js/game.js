/* ============================================================
   APEX RUSH — game core
   State machine, physics, traffic, scoring, input and menus.
   ============================================================ */
(function (root) {
  'use strict';

  var L = root.RacerLogic;
  var R = root.RacerRender;
  var S = root.RacerSprites;
  var A = root.RacerAudio;
  var doc = root.document;

  var STEP = 1 / 60;
  var LANE_OFFSETS = [-0.66, 0, 0.66];
  var STORE_BEST = 'apexrush:best:v1';
  var STORE_PAINT = 'apexrush:paint:v1';
  var STORE_SOUND = 'apexrush:sound:v1';

  var PAINTS = [
    { name: 'Nitro Orange', body: '#ff6a1a', dark: '#7a2a04', glass: '#171d27', css: 'linear-gradient(150deg,#ffb066,#ff6a1a 45%,#a3300a)' },
    { name: 'Cyber Cyan', body: '#0f8ba8', dark: '#04303c', glass: '#141e27', css: 'linear-gradient(150deg,#7ff0ff,#0f8ba8 45%,#074450)' },
    { name: 'Blood Red', body: '#b31324', dark: '#42060d', glass: '#1a1519', css: 'linear-gradient(150deg,#ff7a86,#b31324 45%,#5a0812)' },
    { name: 'Chrome', body: '#c7d0da', dark: '#454d57', glass: '#1a222b', css: 'linear-gradient(150deg,#ffffff,#c7d0da 45%,#77828f)' },
    { name: 'Midnight', body: '#252a34', dark: '#0a0d12', glass: '#161d26', css: 'linear-gradient(150deg,#6b7688,#252a34 45%,#0b0e13)' },
    { name: 'Toxic Lime', body: '#9fd11f', dark: '#3a4f06', glass: '#182018', css: 'linear-gradient(150deg,#eaff8a,#9fd11f 45%,#4d6a08)' },
  ];

  var G = null;
  var state = 'menu';
  var acc = 0;
  var last = 0;
  var rafId = 0;
  var touchMode = false;
  var overlayEl, canvasEl;
  var dom = {};

  // ─────────────────────────────────────────────────────────────
  // input
  // ─────────────────────────────────────────────────────────────
  var input = { left: false, right: false, brake: false, nitro: false };

  function bindKeyboard() {
    function setKey(e, down) {
      var k = e.key;
      var handled = true;
      switch (k) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          input.left = down;
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          input.right = down;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
        case ' ':
        case 'Spacebar':
          input.brake = down;
          break;
        case 'ArrowUp':
        case 'w':
        case 'W':
        case 'Shift':
        case 'n':
        case 'N':
          input.nitro = down;
          break;
        case 'p':
        case 'P':
        case 'Escape':
          if (down) togglePause();
          break;
        case 'm':
        case 'M':
          if (down) toggleSound();
          break;
        case 'Enter':
          if (down) primaryAction();
          break;
        default:
          handled = false;
      }
      if (handled) e.preventDefault();
    }
    doc.addEventListener('keydown', function (e) {
      if (e.repeat) {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].indexOf(e.key) >= 0) e.preventDefault();
        return;
      }
      setKey(e, true);
    });
    doc.addEventListener('keyup', function (e) {
      setKey(e, false);
    });
    root.addEventListener('blur', function () {
      input.left = input.right = input.brake = input.nitro = false;
      if (state === 'race' || state === 'countdown') togglePause();
    });
    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden && (state === 'race' || state === 'countdown')) togglePause();
    });
  }

  function bindTouch() {
    var buttons = doc.querySelectorAll('.tbtn');
    Array.prototype.forEach.call(buttons, function (btn) {
      var act = btn.getAttribute('data-act');
      function press(e) {
        e.preventDefault();
        btn.classList.add('active');
        input[act] = true;
        if (!A.isReady()) A.init();
        A.resume();
      }
      function release(e) {
        if (e) e.preventDefault();
        btn.classList.remove('active');
        input[act] = false;
      }
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
      btn.addEventListener('contextmenu', function (e) {
        e.preventDefault();
      });
    });

    // drag-to-steer anywhere on the canvas (great for one-handed play)
    var dragging = false;
    var lastX = 0;
    canvasEl.addEventListener('pointerdown', function (e) {
      if (!touchMode || (state !== 'race' && state !== 'countdown')) return;
      dragging = true;
      lastX = e.clientX;
    });
    canvasEl.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX;
      lastX = e.clientX;
      if (dx > 2) {
        input.right = true;
        input.left = false;
        setTimeout(function () {
          input.right = false;
        }, 90);
      } else if (dx < -2) {
        input.left = true;
        input.right = false;
        setTimeout(function () {
          input.left = false;
        }, 90);
      }
    });
    function endDrag() {
      dragging = false;
    }
    canvasEl.addEventListener('pointerup', endDrag);
    canvasEl.addEventListener('pointercancel', endDrag);
  }

  // ─────────────────────────────────────────────────────────────
  // persistence + UI helpers
  // ─────────────────────────────────────────────────────────────
  function readJSON(key, fallback) {
    try {
      var raw = root.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function writeJSON(key, value) {
    try {
      root.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* storage may be blocked — the game still works */
    }
  }

  var best = readJSON(STORE_BEST, { score: 0, level: 1, km: 0 });
  var paintIndex = L.clamp(readJSON(STORE_PAINT, 0) | 0, 0, PAINTS.length - 1);
  var soundOn = readJSON(STORE_SOUND, true);

  function showScreen(name) {
    var screens = doc.querySelectorAll('.screen');
    Array.prototype.forEach.call(screens, function (el) {
      el.classList.toggle('hidden', el.getAttribute('data-screen') !== name);
    });
    overlayEl.classList.remove('hidden');
    overlayEl.classList.toggle('is-clear', name === 'clear');
    dom.topbar.classList.add('hidden');
    dom.touch.classList.add('hidden');
    dom.touch.classList.remove('visible');
  }

  function hideOverlay() {
    overlayEl.classList.add('hidden');
    dom.topbar.classList.remove('hidden');
    if (touchMode) {
      dom.touch.classList.remove('hidden');
      dom.touch.classList.add('visible');
    }
  }

  function updateBestDisplay() {
    dom.bestScore.textContent = L.formatNum(best.score);
    dom.bestLevel.textContent = best.level;
    dom.bestDistance.textContent = (best.km || 0).toFixed(1);
  }

  function syncSoundUI() {
    dom.soundPill.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
    dom.soundPill.classList.toggle('off', !soundOn);
    dom.btnMute.classList.toggle('muted', !soundOn);
  }

  function toggleSound() {
    soundOn = !soundOn;
    A.setEnabled(soundOn);
    writeJSON(STORE_SOUND, soundOn);
    syncSoundUI();
    if (soundOn) {
      if (!A.isReady()) A.init();
      A.resume();
      A.ui();
      if (G && (state === 'race' || state === 'countdown')) A.updateEngine(G.speed / G.level.maxSpeed, G.boosting);
    }
  }

  function buildSwatches() {
    dom.swatches.innerHTML = '';
    PAINTS.forEach(function (p, i) {
      var b = doc.createElement('button');
      b.className = 'swatch';
      b.style.background = p.css;
      b.style.color = p.body;
      b.title = p.name;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', p.name);
      b.setAttribute('aria-checked', i === paintIndex ? 'true' : 'false');
      b.addEventListener('click', function () {
        paintIndex = i;
        writeJSON(STORE_PAINT, paintIndex);
        buildSwatches();
        if (A.isReady()) A.ui();
      });
      dom.swatches.appendChild(b);
    });
  }

  // ─────────────────────────────────────────────────────────────
  // game state
  // ─────────────────────────────────────────────────────────────
  function newState() {
    return {
      track: null,
      level: null,
      position: 0,
      distance: 0,
      playerX: 0,
      speed: 0,
      score: 0,
      combo: 0,
      comboTimer: 0,
      multiplier: 1,
      nitro: 55,
      damage: 0,
      time: 0,
      bob: 0,
      steer: 0,
      steerSmooth: 0,
      boosting: false,
      braking: false,
      offRoad: false,
      shake: 0,
      flash: 0,
      crashFlash: 0,
      lightning: 0,
      radar: 0,
      backdropOffset: 0,
      crashSpin: 0,
      cars: [],
      particles: [],
      toasts: [],
      center: null,
      rain: [],
      drawDistance: 300,
      paint: PAINTS[paintIndex],
      touchMode: touchMode,
      invuln: 0,
      wasRecord: false,
      nitroFired: false,
      lastBeat: null,
      stats: { overtakes: 0, nearMisses: 0, crashes: 0, bestCombo: 0, topKmh: 0, crashesTotal: 0 },
      runLevel: 1,
      attract: false,
      countdown: 0,
    };
  }

  function buildRain(count) {
    var rain = [];
    for (var i = 0; i < count; i++) {
      rain.push({
        x: Math.random() * root.innerWidth,
        y: Math.random() * root.innerHeight,
        len: 12 + Math.random() * 26,
        spd: 900 + Math.random() * 900,
      });
    }
    return rain;
  }

  function themeColorsForCars() {
    return S.CAR_COLORS;
  }

  // ─────────────────────────────────────────────────────────────
  // level lifecycle
  // ─────────────────────────────────────────────────────────────
  function prepareLevel(levelNumber, keep) {
    var cfg = L.levelConfig(levelNumber);
    var track = L.buildTrack(cfg);
    var themeKey = cfg.theme.key;

    G.level = cfg;
    G.track = track;
    G.runLevel = levelNumber;
    G.drawDistance = Math.min(320, Math.max(220, Math.round((R.getWidth() * R.getHeight()) / 6000)));
    R.setTheme(themeKey, themeColorsForCars());

    G.position = 0;
    G.distance = 0;
    G.playerX = 0;
    G.speed = 0;
    G.steerSmooth = 0;
    G.boosting = false;
    G.braking = false;
    G.offRoad = false;
    G.invuln = 0;
    G.combo = 0;
    G.comboTimer = 0;
    G.multiplier = 1;
    G.crashSpin = 0;
    G.shake = 0;
    G.particles = [];
    G.toasts = [];
    G.center = null;
    if (!keep) {
      G.score = 0;
      G.damage = 0;
      G.nitro = 55;
      G.stats = { overtakes: 0, nearMisses: 0, crashes: 0, bestCombo: 0, topKmh: 0, crashesTotal: 0 };
    } else {
      G.damage = Math.max(0, G.damage - 34);
      G.nitro = Math.max(G.nitro, 70);
    }
    G.rain = cfg.theme.weather === 'rain' ? buildRain(Math.round(R.getWidth() < 700 ? 90 : 150)) : [];
    spawnTraffic();
  }

  function spawnTraffic() {
    G.cars = [];
    var variants = S.buildSprites(G.level.theme.key, themeColorsForCars()).cars || [];
    var count = G.level.traffic;
    for (var i = 0; i < count; i++) {
      // bias most traffic into the visible corridor, keep a few further out
      var ahead = i < count * 0.72 ? 2200 + Math.random() * 18000 : 20000 + Math.random() * 52000;
      G.cars.push(makeCar(variants, ahead, i));
    }
  }

  function makeCar(variants, ahead, seed) {
    var variant = variants[(Math.random() * variants.length) | 0];
    var lane = LANE_OFFSETS[(Math.random() * LANE_OFFSETS.length) | 0];
    var speedBase = G.level.maxSpeed * G.level.trafficSpeed * (0.72 + Math.random() * 0.5);
    if (variant.type === 'truck') speedBase *= 0.82;
    return {
      z: G.position + ahead,
      offset: lane + (Math.random() - 0.5) * 0.08,
      targetOffset: lane,
      laneTimer: 3 + Math.random() * 7,
      speed: speedBase,
      sprite: variant,
      type: variant.type,
      roadWidthMul: G.level.roadWidthMul,
      passed: false,
      hitTimer: 0,
      widthPad: variant.type === 'truck' ? 0.1 : 0,
    };
  }

  function recycleCar(car) {
    var variants = S.buildSprites(G.level.theme.key, themeColorsForCars()).cars || [];
    var variant = variants[(Math.random() * variants.length) | 0];
    var lane = LANE_OFFSETS[(Math.random() * LANE_OFFSETS.length) | 0];
    car.z = G.position + 22000 + Math.random() * 20000;
    car.offset = lane + (Math.random() - 0.5) * 0.08;
    car.targetOffset = lane;
    car.speed = G.level.maxSpeed * G.level.trafficSpeed * (0.72 + Math.random() * 0.5);
    if (variant.type === 'truck') car.speed *= 0.82;
    car.sprite = variant;
    car.type = variant.type;
    car.widthPad = variant.type === 'truck' ? 0.1 : 0;
    car.passed = false;
    car.hitTimer = 0;
    car.laneTimer = 3 + Math.random() * 7;
  }

  function startGame() {
    G = newState();
    G.paint = PAINTS[paintIndex];
    startLevel(1, false);
  }

  function startLevel(n, keep) {
    if (!G) G = newState();
    G.paint = PAINTS[paintIndex];
    prepareLevel(n, keep);
    state = 'countdown';
    G.countdown = 4.35;
    G.lastBeat = null;
    G.center = {
      text: 'LEVEL ' + n,
      sub: G.level.name,
      life: 1.15,
      max: 1.15,
      size: 52,
      color: '#ffffff',
      glow: 'rgba(255,106,26,0.95)',
    };
    hideOverlay();
    if (A.isReady()) {
      A.resume();
      A.beep(392, 0.16, 0.14);
    }
  }

  function beginRace() {
    state = 'race';
    G.speed = G.level.maxSpeed * 0.12;
    G.center = null;
    if (A.isReady()) A.countdown(true);
  }

  function abandonRun() {
    state = 'menu';
    A.engineOff();
    G = newState();
    G.attract = true;
    prepareLevel(1, false);
    G.attract = true;
    state = 'menu';
    G.center = null;
    showScreen('start');
  }

  function primaryAction() {
    if (state === 'menu') startGame();
    else if (state === 'paused') resumeGame();
    else if (state === 'clear') nextLevel();
    else if (state === 'over') startGame();
  }

  function togglePause() {
    if (state === 'race' || state === 'countdown') {
      state = 'paused';
      A.engineOff();
      showScreen('pause');
      input.left = input.right = input.brake = input.nitro = false;
    } else if (state === 'paused') {
      resumeGame();
    }
  }

  function resumeGame() {
    if (!G || !G.level) return;
    state = G.countdown > 0 ? 'countdown' : 'race';
    hideOverlay();
    A.resume();
  }

  function commitBest() {
    if (G.score > (best.score || 0)) {
      best = {
        score: Math.round(G.score),
        level: G.runLevel,
        km: Number(L.kmOf(G.distance).toFixed(1)),
      };
      writeJSON(STORE_BEST, best);
      updateBestDisplay();
    }
  }

  function levelCleared() {
    state = 'clear';
    A.engineOff();
    A.levelUp();
    G.multiplier = L.comboMultiplier(G.combo);
    var bonus = L.levelBonus(G.runLevel, 100 - G.damage, G.multiplier);
    G.score += bonus;
    commitBest();
    dom.clearLevelNo.textContent = String(G.runLevel);
    dom.clearLevelName.textContent = G.level.name;
    dom.clearStats.innerHTML = statsHTML([
      ['SCORE', L.formatNum(G.score)],
      ['DISTANCE', L.kmOf(G.distance).toFixed(2) + ' km'],
      ['OVERTAKES', G.stats.overtakes],
      ['NEAR MISSES', G.stats.nearMisses],
      ['BEST COMBO', 'x' + L.comboMultiplier(G.stats.bestCombo)],
      ['TOP SPEED', Math.round(G.stats.topKmh) + ' km/h'],
      ['BONUS', '+' + L.formatNum(bonus), true],
    ]);
    setTimeout(function () {
      if (state === 'clear') showScreen('clear');
    }, 700);
    G.center = {
      text: 'LEVEL CLEAR',
      sub: 'TARGET DISTANCE REACHED',
      life: 1.4,
      max: 1.4,
      size: 46,
      color: '#7dffb5',
      glow: 'rgba(49,229,138,0.9)',
    };
  }

  function wreckOut() {
    state = 'wrecked';
    A.engineOff();
    A.crash(1.3);
    A.gameOver();
    G.crashSpin = 0;
    G.wasRecord = G.score > (best.score || 0);
    commitBest();
    var html = statsHTML([
      ['LEVEL REACHED', G.runLevel],
      ['DISTANCE', L.kmOf(G.distance).toFixed(2) + ' km'],
      ['OVERTAKES', G.stats.overtakes],
      ['CRASHES', G.stats.crashesTotal],
      ['TOP SPEED', Math.round(G.stats.topKmh) + ' km/h'],
      ['BEST SCORE', L.formatNum(Math.max(best.score, G.score))],
    ]);
    setTimeout(function () {
      if (state !== 'wrecked') return;
      dom.overScore.textContent = L.formatNum(G.score);
      dom.overStats.innerHTML = html;
      dom.overTitle.textContent = G.wasRecord ? 'NEW RECORD' : 'WRECKED';
      showScreen('over');
      state = 'over';
      overlayEl.querySelector('[data-screen="over"]').scrollTop = 0;
    }, 1500);
  }

  function statsHTML(rows) {
    return rows
      .map(function (r) {
        return '<div class="stat' + (r[2] ? ' bonus' : '') + '"><b>' + r[1] + '</b><small>' + r[0] + '</small></div>';
      })
      .join('');
  }

  function nextLevel() {
    startLevel(G.runLevel + 1, true);
  }

  // ─────────────────────────────────────────────────────────────
  // update
  // ─────────────────────────────────────────────────────────────
  function update(dt) {
    G.time += dt;
    updateTraffic(dt);
    updateEffects(dt);

    if (state === 'countdown') {
      G.countdown -= dt;
      if (G.countdown <= 3) {
        var beat = Math.ceil(G.countdown);
        if (beat > 0 && beat !== G.lastBeat) {
          G.lastBeat = beat;
          G.center = {
            text: String(beat),
            sub: 'LEVEL ' + G.runLevel + ' · ' + G.level.name,
            life: 0.9,
            max: 0.9,
            size: 96,
            color: '#ffffff',
            glow: 'rgba(255,106,26,0.9)',
          };
          if (A.isReady()) A.countdown(false);
        }
      }
      if (G.countdown <= 0) {
        beginRace();
        G.center = {
          text: 'GO!',
          sub: '',
          life: 0.8,
          max: 0.8,
          size: 110,
          color: '#7dffb5',
          glow: 'rgba(49,229,138,0.95)',
        };
      }
      G.speed *= 1 - dt * 4;
      A.updateEngine(0.06, false);
      return;
    }

    if (state === 'menu') {
      attractDrive(dt);
      return;
    }

    if (state === 'clear') {
      G.speed *= 1 - dt * 2.2;
      G.position = (G.position + G.speed * dt) % G.track.length;
      A.updateEngine(G.speed / G.level.maxSpeed, false);
      return;
    }

    if (state === 'wrecked') {
      G.speed *= 1 - dt * 1.6;
      G.position = (G.position + G.speed * dt) % G.track.length;
      G.crashSpin += dt * 1.6;
      if (Math.random() < 0.5) {
        G.particles.push(R.spawnParticle(innerWidth / 2 + (Math.random() - 0.5) * 160, innerHeight * 0.82, (Math.random() - 0.5) * 80, -60 - Math.random() * 120, 50, 'smoke'));
      }
      return;
    }

    if (state === 'paused' || state === 'over') return;

    raceUpdate(dt);
  }

  function attractDrive(dt) {
    if (!G || !G.track) return;
    var seg = findSeg(G.position + R.PLAYER_Z);
    var weave = Math.sin(G.time * 0.55) * 0.32 + Math.sin(G.time * 0.21) * 0.16;
    G.steerSmooth = L.lerp(G.steerSmooth, weave - seg.curve * 0.06, 1 - Math.exp(-dt * 3));
    G.playerX = L.clamp(G.playerX + G.steerSmooth * dt * 0.55, -0.9, 0.9);
    var target = G.level.maxSpeed * 0.52;
    G.speed = L.lerp(G.speed, target, 1 - Math.exp(-dt * 1.4));
    G.position = (G.position + G.speed * dt) % G.track.length;
    G.distance += G.speed * dt;
    G.backdropOffset -= (seg.curve * 0.32 + G.steerSmooth * 0.9) * dt * 60;
    G.bob = Math.sin(G.time * 8.5) * 1.6;
    if (Math.random() < 0.4) {
      G.particles.push(R.spawnParticle(innerWidth / 2 + (Math.random() - 0.5) * 200, innerHeight * 0.9, (Math.random() - 0.5) * 40, -20 - Math.random() * 40, 26, 'dust'));
    }
    A.engineOff();
  }

  function findSeg(z) {
    var segs = G.track.segments;
    return segs[Math.floor(z / L.SEG_LENGTH) % segs.length];
  }

  function raceUpdate(dt) {
    var lvl = G.level;
    var seg = findSeg(G.position + R.PLAYER_Z);
    var pct = G.speed / lvl.maxSpeed;

    // ── nitro ──
    var wantBoost = input.nitro && G.nitro > 2;
    G.boosting = wantBoost;
    if (G.boosting) {
      G.nitro = Math.max(0, G.nitro - 27 * dt);
      if (!G.nitroFired) {
        G.nitroFired = true;
        if (A.isReady()) A.nitro();
      }
    } else {
      G.nitroFired = false;
      G.nitro = Math.min(100, G.nitro + 1.7 * dt);
    }

    // ── throttle / brake ──
    var maxSpeed = lvl.maxSpeed * (G.boosting ? lvl.nitroPower : 1);
    var accel = lvl.maxSpeed / (4.0 * lvl.drag);
    G.braking = input.brake;
    if (input.brake) {
      G.speed += (-lvl.maxSpeed / 1.45) * dt;
    } else {
      G.speed += accel * dt * (1 - Math.max(0, pct - 0.75) * 1.2);
    }
    if (G.offRoad && G.speed > lvl.maxSpeed * 0.52) {
      // grass and gravel scrub speed — you can still fight your way back
      G.speed += (-lvl.maxSpeed / 1.15) * dt;
    }
    if (G.speed > maxSpeed) G.speed = Math.max(maxSpeed, G.speed - lvl.maxSpeed * dt * 0.9);
    G.speed = L.clamp(G.speed, 0, maxSpeed);
    pct = G.speed / lvl.maxSpeed;

    // ── steering ──
    var steerTarget = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    G.steerSmooth = L.lerp(G.steerSmooth, steerTarget, 1 - Math.exp(-dt * 11));
    G.playerX += G.steerSmooth * dt * 1.28 * L.clamp(pct, 0.18, 1.35);
    // centrifugal push on bends
    G.playerX -= seg.curve * pct * pct * dt * 0.1;
    // gentle auto-centre so the car doesn't drift off forever
    G.playerX -= G.playerX * dt * (G.offRoad ? 0.85 : 0.22);
    G.playerX = L.clamp(G.playerX, -1.65, 1.65);
    G.offRoad = Math.abs(G.playerX) > 1.02;

    // ── advance ──
    G.position = (G.position + G.speed * dt) % G.track.length;
    G.distance += G.speed * dt;
    G.backdropOffset -= (seg.curve * 0.3 + G.steerSmooth * 0.9) * dt * 60;
    G.bob = Math.sin(G.time * 9.2) * 1.6 * pct + Math.sin(G.time * 3.1) * 1.2;

    // ── score ──
    var running = true;
    if (G.comboTimer > 0) {
      G.comboTimer -= dt;
      if (G.comboTimer <= 0) {
        G.combo = 0;
        G.multiplier = 1;
      }
    }
    G.multiplier = L.comboMultiplier(G.combo);
    G.score += L.distancePoints(dt, G.speed) * G.multiplier;
    G.stats.topKmh = Math.max(G.stats.topKmh, L.speedKmh(G.speed));

    // ── collisions & passes ──
    checkTraffic(dt);

    // ── off-road feedback ──
    if (G.offRoad) {
      G.shake = Math.max(G.shake, 0.35);
      G.radar -= dt;
      if (G.radar <= 0) {
        G.radar = 0.22;
        if (A.isReady()) A.scrape();
        G.particles.push(R.spawnParticle(innerWidth / 2 + (Math.random() - 0.5) * 160, innerHeight * 0.9, (Math.random() - 0.5) * 120, -60, 26, 'dust'));
      }
    }

    // ── tyre smoke on hard cornering ──
    if (Math.abs(G.steerSmooth) > 0.75 && pct > 0.75 && !G.offRoad && Math.random() < 0.5) {
      G.particles.push(
        R.spawnParticle(
          innerWidth / 2 + G.steerSmooth * innerWidth * 0.16 + (Math.random() - 0.5) * 60,
          innerHeight * 0.9,
          (Math.random() - 0.5) * 90,
          -25 - Math.random() * 40,
          30,
          'smoke'
        )
      );
    }

    // ── engine audio ──
    A.updateEngine(pct, G.boosting);

    // ── level progress ──
    if (running && state === 'race' && G.distance >= lvl.target) levelCleared();

    // rain
    if (G.rain.length) {
      for (var i = 0; i < G.rain.length; i++) {
        var d = G.rain[i];
        d.y += (d.spd + G.speed * 0.02) * dt;
        d.x -= G.speed * 0.02 * dt + 30 * dt;
        if (d.y > innerHeight + 30) {
          d.y = -30;
          d.x = Math.random() * innerWidth;
        }
        if (d.x < -20) d.x = innerWidth + 10;
      }
    }
  }

  function checkTraffic(dt) {
    var playerZ = G.position + R.PLAYER_Z;
    var halfW = 0.185 + 0.19;
    for (var i = 0; i < G.cars.length; i++) {
      var car = G.cars[i];
      if (car.hitTimer > 0) car.hitTimer -= dt;
      var dz = car.z - playerZ;
      var dx = car.offset - G.playerX;

      // collision window
      if (
        car.hitTimer <= 0 &&
        G.invuln <= 0 &&
        Math.abs(dz) < 330 &&
        Math.abs(dx) < halfW - 0.03 + (car.widthPad || 0)
      ) {
        crashInto(car);
      }

      // pass detection (car falls behind the player)
      if (!car.passed && dz < -420) {
        car.passed = true;
        if (state === 'race') {
          var gap = Math.abs(dx);
          if (gap < halfW + 0.16 && gap > halfW) {
            G.stats.nearMisses++;
            G.combo++;
            G.comboTimer = 3.6;
            G.multiplier = L.comboMultiplier(G.combo);
            G.score += L.nearMissPoints(G.multiplier);
            G.nitro = Math.min(100, G.nitro + 11);
            addToast('NEAR MISS +' + L.nearMissPoints(G.multiplier), 'x' + G.multiplier + ' MULTIPLIER', '#ffd166');
            if (A.isReady()) A.nearMiss();
          } else {
            G.stats.overtakes++;
            G.combo++;
            G.comboTimer = 3.6;
            G.multiplier = L.comboMultiplier(G.combo);
            G.score += L.overtakePoints(G.multiplier);
            G.nitro = Math.min(100, G.nitro + 5);
            addToast('OVERTAKE +' + L.overtakePoints(G.multiplier), '', '#8fe8ff');
            if (A.isReady()) A.overtake();
          }
          G.stats.bestCombo = Math.max(G.stats.bestCombo, G.combo);
        }
      }
    }
  }

  function crashInto(car) {
    var impact = 0.5 + 0.5 * (G.speed / G.level.maxSpeed);
    G.damage = Math.min(100, G.damage + 9 + 13 * impact);
    G.stats.crashes++;
    G.stats.crashesTotal++;
    G.combo = 0;
    G.comboTimer = 0;
    G.multiplier = 1;
    G.speed *= 0.42;
    G.shake = 1;
    G.crashFlash = 1;
    G.invuln = 1.1;
    G.nitro = Math.max(0, G.nitro - 15);
    car.hitTimer = 1.6;
    car.offset += L.sign(car.offset - G.playerX || 1) * 0.12;
    car.targetOffset = car.offset;
    addToast('CRASH!', 'COMBO LOST', '#ff5a6a');
    if (A.isReady()) A.crash(impact);
    for (var i = 0; i < 16; i++) {
      G.particles.push(
        R.spawnParticle(
          innerWidth / 2 + (Math.random() - 0.5) * 220,
          innerHeight * 0.78 + (Math.random() - 0.5) * 60,
          (Math.random() - 0.5) * 620,
          -120 - Math.random() * 320,
          28 + Math.random() * 20,
          'spark'
        )
      );
    }
    if (G.damage >= 100) wreckOut();
  }

  function updateTraffic(dt) {
    for (var i = 0; i < G.cars.length; i++) {
      var car = G.cars[i];
      car.z += car.speed * dt;
      car.laneTimer -= dt;
      if (car.laneTimer <= 0 && car.type !== 'truck') {
        car.laneTimer = 4 + Math.random() * 9;
        if (Math.random() < 0.45) {
          var next = LANE_OFFSETS[(Math.random() * LANE_OFFSETS.length) | 0];
          car.targetOffset = next;
        }
      }
      car.offset += (car.targetOffset - car.offset) * Math.min(1, dt * 1.8);
      if (car.z < G.position - 3000 || car.z > G.position + 200000) {
        recycleCar(car);
        car.passed = false;
      }
    }
    // keep at least a couple of cars close so the road never feels empty
    var closeCount = 0;
    for (var c = 0; c < G.cars.length; c++) {
      if (G.cars[c].z - G.position < 60000) closeCount++;
    }
    if (closeCount < Math.max(3, G.level ? G.level.traffic * 0.45 : 4) && G.cars.length) {
      var pick = G.cars[(Math.random() * G.cars.length) | 0];
      if (pick.z - G.position > 62000) {
        pick.z = G.position + 12000 + Math.random() * 30000;
        pick.passed = false;
      }
    }
  }

  function updateEffects(dt) {
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 2.4);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 2.6);
    if (G.crashFlash > 0) G.crashFlash = Math.max(0, G.crashFlash - dt * 2.2);
    if (G.lightning > 0) G.lightning = Math.max(0, G.lightning - dt * 2.2);
    if (G.invuln > 0) G.invuln = Math.max(0, G.invuln - dt);

    if (G.level && G.level.theme.weather === 'rain' && Math.random() < dt * 0.22) {
      G.lightning = 0.85;
    }

    for (var i = G.particles.length - 1; i >= 0; i--) {
      var p = G.particles[i];
      p.life -= dt * 60;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
      p.vx *= 1 - dt * 1.2;
      if (p.life <= 0) G.particles.splice(i, 1);
    }
    if (G.particles.length > 90) G.particles.splice(0, G.particles.length - 90);

    for (var t = G.toasts.length - 1; t >= 0; t--) {
      G.toasts[t].life -= dt * 60;
      if (G.toasts[t].life <= 0) G.toasts.splice(t, 1);
    }
    if (G.center) {
      G.center.life -= dt;
      if (G.center.life <= 0) G.center = null;
    }
  }

  function addToast(text, sub, color) {
    // refresh an identical toast instead of stacking duplicates
    for (var i = G.toasts.length - 1; i >= 0; i--) {
      if (G.toasts[i].text === text) {
        G.toasts[i].life = G.toasts[i].max;
        G.toasts[i].sub = sub || G.toasts[i].sub;
        return;
      }
    }
    G.toasts.push({ text: text, sub: sub || '', color: color || '#fff', life: 75, max: 75 });
    if (G.toasts.length > 3) G.toasts.shift();
  }

  // ─────────────────────────────────────────────────────────────
  // loop
  // ─────────────────────────────────────────────────────────────
  function frame(now) {
    rafId = root.requestAnimationFrame(frame);
    if (!last) last = now;
    var dtReal = Math.min(0.1, (now - last) / 1000);
    last = now;

    if (state === 'menu' || state === 'paused' || state === 'over') {
      // keep a light idle animation running behind the menu
      if (state === 'menu') {
        acc += dtReal;
        while (acc >= STEP) {
          update(STEP);
          acc -= STEP;
        }
      } else {
        G.time += dtReal;
      }
    } else {
      acc += dtReal;
      var guard = 0;
      while (acc >= STEP && guard < 6) {
        update(STEP);
        acc -= STEP;
        guard++;
      }
      if (acc > STEP * 6) acc = 0;
    }

    R.draw(G);
    monitorPerformance();
  }

  var fps = 0;
  var fpsFrames = 0;
  var fpsLast = 0;

  var slowWindows = 0;
  var fastWindows = 0;

  function monitorPerformance() {
    fpsFrames++;
    var now = performance.now();
    if (!fpsLast) fpsLast = now;
    if (now - fpsLast > 600) {
      fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
      fpsFrames = 0;
      fpsLast = now;

      // adaptive quality: keep phones smooth without hurting a desktop GPU
      if (fps < 40) {
        slowWindows++;
        fastWindows = 0;
      } else if (fps > 55) {
        fastWindows++;
        slowWindows = 0;
      }
      var low = R.isLowQuality();
      if (!low && slowWindows >= 2) {
        R.setQuality(true);
        if (G && G.level) G.drawDistance = 170;
      } else if (low && fastWindows >= 4) {
        R.setQuality(false);
        if (G && G.level) {
          G.drawDistance = Math.min(320, Math.max(220, Math.round((R.getWidth() * R.getHeight()) / 6000)));
        }
      }
    }
  }

  // ─────────────────────────────────────────────────────────────
  // boot
  // ─────────────────────────────────────────────────────────────
  var photosLoaded = false;
  var photosFailed = false;
  var pendingStart = false;

  function boot() {
    canvasEl = doc.getElementById('game');
    overlayEl = doc.getElementById('overlay');
    R.init(canvasEl);

    dom.bestScore = doc.getElementById('bestScore');
    dom.bestLevel = doc.getElementById('bestLevel');
    dom.bestDistance = doc.getElementById('bestDistance');
    dom.swatches = doc.getElementById('swatches');
    dom.soundPill = doc.getElementById('soundPill');
    dom.btnMute = doc.getElementById('btnMute');
    dom.btnPause = doc.getElementById('btnPause');
    dom.touch = doc.getElementById('touch');
    dom.topbar = doc.getElementById('topbar');
    dom.clearLevelNo = doc.getElementById('clearLevelNo');
    dom.clearLevelName = doc.getElementById('clearLevelName');
    dom.clearStats = doc.getElementById('clearStats');
    dom.overScore = doc.getElementById('overScore');
    dom.overStats = doc.getElementById('overStats');
    dom.overTitle = doc.getElementById('overTitle');

    touchMode =
      root.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in root ||
      Math.min(root.innerWidth, root.innerHeight) < 620;
    G = newState();
    G.touchMode = touchMode;

    A.setEnabled(soundOn);
    buildSwatches();
    updateBestDisplay();
    syncSoundUI();

    // start in attract mode behind the menu
    prepareLevel(1, false);
    G.attract = true;
    state = 'menu';
    showScreen('start');

    // The car renders are local WebP files, so they resolve almost instantly;
    // procedural art covers the few frames in between.
    var startLabel = doc.querySelector('#btnStart span');
    if (startLabel) startLabel.textContent = 'WARMING UP';
    S.loadPhotos(function (ok) {
      photosLoaded = ok;
      photosFailed = !ok;
      if (startLabel) startLabel.textContent = 'START ENGINE';
      if (!ok) {
        // assets blocked: keep playing with the drawn cars
        if (pendingStart) {
          pendingStart = false;
          startGame();
        }
        return;
      }
      // swap the procedural cars for the photographic ones
      S.resetCars();
      if (G && G.level && (state === 'menu' || state === 'countdown')) {
        var colors = themeColorsForCars();
        R.setTheme(G.level.theme.key, colors);
        S.buildSprites(G.level.theme.key, colors);
        if (state === 'countdown') spawnTraffic();
      }
      if (pendingStart) {
        pendingStart = false;
        startGame();
      }
    });

    bindKeyboard();
    bindTouch();

    doc.getElementById('btnStart').addEventListener('click', function () {
      if (!A.isReady()) A.init();
      A.resume();
      A.ui();
      if (!photosLoaded && !photosFailed) {
        pendingStart = true;
        return;
      }
      startGame();
    });
    doc.getElementById('btnResume').addEventListener('click', function () {
      A.ui();
      resumeGame();
    });
    doc.getElementById('btnRestart').addEventListener('click', function () {
      A.ui();
      if (!G || !G.level) return startGame();
      startLevel(G.runLevel, true);
    });
    doc.getElementById('btnNextLevel').addEventListener('click', function () {
      A.ui();
      nextLevel();
    });
    doc.getElementById('btnRetry').addEventListener('click', function () {
      A.ui();
      startGame();
    });
    ['btnQuit', 'btnQuit2', 'btnQuit3'].forEach(function (id) {
      doc.getElementById(id).addEventListener('click', function () {
        A.ui();
        abandonRun();
      });
    });
    dom.btnPause.addEventListener('click', togglePause);
    dom.btnMute.addEventListener('click', toggleSound);
    dom.soundPill.addEventListener('click', toggleSound);

    root.addEventListener('resize', function () {
      R.resize();
      if (G && G.level) G.drawDistance = Math.min(320, Math.max(220, Math.round((R.getWidth() * R.getHeight()) / 6000)));
    });
    root.addEventListener('orientationchange', function () {
      setTimeout(function () {
        R.resize();
      }, 240);
    });

    rafId = root.requestAnimationFrame(frame);
  }

  // lightweight debug handle (handy for automated smoke tests)
  root.__apex = {
    get state() {
      return state;
    },
    get G() {
      return G;
    },
    get input() {
      return input;
    },
    get fps() {
      return fps;
    },
    start: function () {
      startGame();
    },
    jumpTo: function (level) {
      G = newState();
      G.paint = PAINTS[paintIndex];
      startLevel(Math.max(1, level | 0), false);
    },
    nearFinish: function (meters) {
      if (!G || !G.level) return;
      G.distance = Math.max(0, G.level.target - (meters || 400) * 300);
      G.position = (G.distance * 1) % G.track.length;
    },
    hurt: function () {
      if (G) {
        G.damage = 96;
        G.invuln = 0;
        if (G.cars.length) {
          var car = G.cars[0];
          car.z = G.position + R.PLAYER_Z;
          car.offset = G.playerX;
          car.hitTimer = 0;
        }
      }
    },
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof globalThis !== 'undefined' ? globalThis : this);
