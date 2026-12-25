import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// The game ships as plain browser scripts (they must work from file:// inside
// the Electron build), so load the pure logic module into a VM sandbox.
const source = fs.readFileSync(new URL('../public/game/js/logic.js', import.meta.url), 'utf8');
const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const L = sandbox.module.exports;

test('game logic exposes the level model', () => {
  assert.equal(typeof L.levelConfig, 'function');
  assert.equal(typeof L.buildTrack, 'function');
  assert.equal(L.SEG_LENGTH, 200);
  assert.equal(L.THEMES.length, 4);
});

test('levels get harder every step', () => {
  let prev = L.levelConfig(1);
  assert.equal(prev.level, 1);
  assert.equal(prev.name, 'SUNSET STRIP');
  for (let level = 2; level <= 12; level++) {
    const cur = L.levelConfig(level);
    assert.ok(cur.maxSpeed > prev.maxSpeed, `maxSpeed grows at ${level}`);
    assert.ok(cur.target > prev.target, `distance target grows at ${level}`);
    assert.ok(cur.traffic >= prev.traffic, `traffic never thins at ${level}`);
    assert.ok(cur.roadWidthMul <= prev.roadWidthMul, `road never widens at ${level}`);
    prev = cur;
  }
});

test('themes rotate through day, dusk, night and storm', () => {
  const keys = [1, 2, 3, 4, 5].map((n) => L.levelConfig(n).theme.key);
  assert.deepEqual(keys, ['sunset', 'dusk', 'night', 'storm', 'sunset']);
  assert.equal(L.levelConfig(5).name, 'SUNSET STRIP II');
  assert.equal(L.levelConfig(4).theme.weather, 'rain');
  assert.ok(L.levelConfig(3).theme.night > 0.9);
});

test('difficulty is clamped so late levels stay playable', () => {
  const a = L.levelConfig(15);
  const b = L.levelConfig(40);
  assert.equal(a.maxSpeed, b.maxSpeed);
  assert.equal(a.roadWidthMul, b.roadWidthMul);
  assert.ok(a.roadWidthMul >= 0.76);
});

test('combo multiplier ramps and caps', () => {
  assert.equal(L.comboMultiplier(0), 1);
  assert.equal(L.comboMultiplier(2), 1);
  assert.equal(L.comboMultiplier(3), 2);
  assert.equal(L.comboMultiplier(9), 4);
  assert.equal(L.comboMultiplier(21), 8);
  assert.equal(L.comboMultiplier(999), 8);
});

test('scoring rewards passes, near misses and distance', () => {
  assert.equal(L.overtakePoints(1), 60);
  assert.equal(L.overtakePoints(4), 240);
  assert.ok(L.nearMissPoints(1) > L.overtakePoints(1));
  assert.ok(L.distancePoints(1, 11000) > 0);
  assert.ok(L.levelBonus(3, 100, 8) > L.levelBonus(1, 20, 1));
  assert.ok(L.levelBonus(2, -50, 1) > 0, 'negative health never gives negative bonus');
});

test('speed and distance convert to readable units', () => {
  assert.equal(Math.round(L.speedKmh(4400)), 100);
  assert.equal(L.kmOf(300000), 1);
  assert.ok(L.speedKmh(L.levelConfig(1).maxSpeed) > 200);
  assert.ok(L.speedKmh(L.levelConfig(9).maxSpeed) > L.speedKmh(L.levelConfig(1).maxSpeed));
  assert.equal(L.formatNum(1234567), '1,234,567');
});

test('track segments are stitched together without gaps', () => {
  const cfg = L.levelConfig(2);
  const track = L.buildTrack(cfg);
  assert.ok(track.segments.length > 500);
  assert.ok(track.length >= cfg.target, 'track outruns the level target');

  for (let i = 0; i < 220; i++) {
    const seg = track.segments[i];
    assert.equal(seg.index, i);
    assert.equal(seg.p1.world.z, i * L.SEG_LENGTH);
    assert.equal(seg.p2.world.z, (i + 1) * L.SEG_LENGTH);
    assert.equal(seg.p1.world.y, seg.p2.world.y === undefined ? seg.p1.world.y : seg.p1.world.y);
    const next = track.segments[i + 1];
    assert.equal(next.p1.world.y, seg.p2.world.y, 'heights line up');
    assert.equal(next.p1.world.z, seg.p2.world.z, 'z lines up');
    assert.ok(Number.isFinite(seg.curve));
    assert.ok(Math.abs(seg.curve) < 14, 'curves stay drivable');
  }
});

test('track is deterministic for a seed and differs between levels', () => {
  const a = L.buildTrack(L.levelConfig(3));
  const b = L.buildTrack(L.levelConfig(3));
  const c = L.buildTrack(L.levelConfig(4));
  // the handcrafted opening is shared, the procedural tail is seeded
  const shape = (t) => t.segments.slice(1600, 1720).map((s) => s.curve.toFixed(3)).join(',');
  assert.equal(shape(a), shape(b));
  assert.notEqual(shape(a), shape(c));
});

test('scenery and lighting are placed along the road', () => {
  const day = L.buildTrack(L.levelConfig(1));
  const night = L.buildTrack(L.levelConfig(3));
  const count = (t, key) => t.segments.reduce((n, s) => n + s.sprites.filter((sp) => (key === 'any' ? true : sp.name === key)).length, 0);
  assert.ok(count(day, 'any') > 200, 'roadside furniture exists');
  assert.ok(count(day, 'palm1') + count(day, 'palm2') > 0, 'sunset levels are palm-lined');
  assert.ok(count(night, 'light') > 10, 'night levels get street lights');
  assert.ok(count(night, 'building1') > 0, 'night levels get city blocks');
  assert.equal(count(day, 'light'), 0, 'daytime has no street lights');
  assert.ok(
    night.segments.some((s) => s.lights.length > 0),
    'street lights cast pools on the road'
  );
  for (const seg of night.segments.slice(0, 300)) {
    for (const sp of seg.sprites) {
      assert.ok(typeof sp.name === 'string' && sp.name.length > 0);
      assert.ok(Number.isFinite(sp.offset));
      assert.ok(sp.scale > 0);
    }
  }
});

test('math helpers behave', () => {
  assert.equal(L.clamp(5, 0, 3), 3);
  assert.equal(L.clamp(-5, 0, 3), 0);
  assert.equal(L.lerp(0, 10, 0.5), 5);
  assert.equal(L.sign(-3), -1);
  assert.equal(L.sign(0), 0);
  const rng = L.makeRng(42);
  const first = rng();
  assert.equal(first, L.makeRng(42)());
  assert.ok(first >= 0 && first < 1);
});

test('photoreal car assets ship with the game', () => {
  const sprites = fs.readFileSync(new URL('../public/game/js/sprites.js', import.meta.url), 'utf8');
  const files = [...sprites.matchAll(/'(assets\/car-[a-z-]+\.webp)'/g)].map((m) => m[1]);
  assert.equal(files.length, 6, 'hero + five traffic bodies are referenced');
  assert.equal(new Set(files).size, 6, 'each body is referenced once');
  let total = 0;
  for (const rel of files) {
    const file = new URL('../public/game/' + rel, import.meta.url);
    assert.ok(fs.existsSync(file), `${rel} exists`);
    const head = fs.readFileSync(file).subarray(0, 12).toString('latin1');
    assert.equal(head.slice(0, 4), 'RIFF', `${rel} is a RIFF container`);
    assert.equal(head.slice(8, 12), 'WEBP', `${rel} is WebP`);
    total += fs.statSync(file).size;
  }
  assert.ok(total < 900 * 1024, `car art stays under 900 KB (${Math.round(total / 1024)} KB)`);
});
