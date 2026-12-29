import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/game/logic.mjs';

test('car accelerates from standstill and levels off below top speed', () => {
  const car = L.createCar();
  for (let i = 0; i < 60 * 30; i++) L.stepCar(car, { throttle: 1 }, 1 / 60);
  assert.ok(car.speed > 25, `expected speed > 25 m/s, got ${car.speed}`);
  assert.ok(car.speed < L.MAX_SPEED, 'speed must stay below the cap');
  assert.ok(car.s > 500, 'distance must grow while driving');
});

test('braking brings the car to a stop and never goes negative', () => {
  const car = L.createCar();
  car.speed = 20;
  for (let i = 0; i < 60 * 5; i++) L.stepCar(car, { brake: 1 }, 1 / 60);
  assert.equal(car.speed, 0);
});

test('crashed car cannot accelerate', () => {
  const car = L.createCar();
  car.crashed = true;
  for (let i = 0; i < 120; i++) L.stepCar(car, { throttle: 1 }, 1 / 60);
  assert.equal(car.speed, 0);
});

test('steering is clamped inside the road', () => {
  const car = L.createCar();
  car.speed = L.MAX_SPEED;
  for (let i = 0; i < 60 * 10; i++) L.stepCar(car, { throttle: 1, steer: 1 }, 1 / 60);
  const limit = L.ROAD_HALF_WIDTH - L.CAR_HALF_WIDTH;
  assert.ok(Math.abs(car.t) <= limit + 1e-9);
  assert.equal(car.t, limit);
});

test('steering has no effect when standing still', () => {
  const car = L.createCar();
  const t0 = car.t;
  L.stepCar(car, { steer: 1 }, 1);
  assert.equal(car.t, t0);
});

test('roadSlope matches the numerical derivative of roadCenterX', () => {
  for (const s of [-200, 0, 37.5, 512, 1300]) {
    const h = 1e-4;
    const numeric = (L.roadCenterX(s + h) - L.roadCenterX(s - h)) / (2 * h);
    assert.ok(Math.abs(numeric - L.roadSlope(s)) < 1e-6, `slope mismatch at s=${s}`);
  }
});

test('yaw makes the car face along the road; oncoming faces the opposite way', () => {
  const s = 300;
  const k = L.roadSlope(s);
  const yaw = L.roadYaw(s);
  // forward vector for rotation.y = yaw is (-sin, 0, -cos)
  const f = [-Math.sin(yaw), -Math.cos(yaw)];
  // forward should be parallel to (k, -1)
  assert.ok(Math.abs(f[0] * -1 - f[1] * k) < 1e-9, 'forward parallel to road direction');
  const yawOn = L.trafficYaw(-1, s);
  const g = [-Math.sin(yawOn), -Math.cos(yawOn)];
  assert.ok(Math.abs(g[0] + f[0]) < 1e-9 && Math.abs(g[1] + f[1]) < 1e-9, 'oncoming is opposite');
});

test('weather cycles through every preset in order', () => {
  const n = L.WEATHER.length;
  const seen = [];
  for (let i = 0; i < n; i++) seen.push(L.weatherIndexFor(i * L.WEATHER_LENGTH + 1));
  assert.deepEqual(seen, [...Array(n).keys()]);
  assert.equal(L.weatherIndexFor(n * L.WEATHER_LENGTH), 0, 'wraps around');
  assert.equal(L.weatherIndexFor(-50), 0, 'negative distance is clamped');
});

test('every weather preset has valid numeric ranges', () => {
  for (const w of L.WEATHER) {
    assert.ok(['none', 'leaves', 'petals', 'snow', 'rain'].includes(w.particles), w.id);
    for (const k of ['wet', 'snow', 'stars', 'night']) assert.ok(w[k] >= 0 && w[k] <= 1, `${w.id}.${k}`);
    assert.ok(w.sunElev >= -90 && w.sunElev <= 90, `${w.id}.sunElev`);
  }
});

test('hitsCar detects overlap with traffic in the same lane and not otherwise', () => {
  const car = L.createCar();
  car.s = 100;
  car.t = L.LANE_RIGHT;
  assert.equal(L.hitsCar(car, { s: 103, t: L.LANE_RIGHT }), true);
  assert.equal(L.hitsCar(car, { s: 130, t: L.LANE_RIGHT }), false, 'far ahead');
  assert.equal(L.hitsCar(car, { s: 100, t: L.LANE_ONCOMING }), false, 'other lane');
});

test('oncoming traffic moves toward the player, same-direction moves away', () => {
  const rand = () => 0.5;
  const on = L.respawnTraffic(L.createTraffic(-1, L.LANE_ONCOMING), 0, rand);
  const same = L.respawnTraffic(L.createTraffic(1, L.LANE_RIGHT), 0, rand);
  const s0 = on.s;
  L.stepTraffic(on, 1);
  assert.ok(on.s < s0, 'oncoming s decreases');
  const s1 = same.s;
  L.stepTraffic(same, 1);
  assert.ok(same.s > s1, 'same-direction s increases');
});

test('traffic respawns when it passes or falls too far ahead', () => {
  const tr = L.createTraffic(-1, L.LANE_ONCOMING);
  tr.s = -100;
  assert.equal(L.needsRespawn(tr, 0), true);
  tr.s = 900;
  assert.equal(L.needsRespawn(tr, 0), true);
  tr.s = 200;
  assert.equal(L.needsRespawn(tr, 0), false);
});
