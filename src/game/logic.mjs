// Pure game logic for the car driving game.
// No three.js here on purpose, so it can be unit tested with `node --test`.

export const MAX_SPEED = 35; // m/s (about 126 km/h) top speed
export const ROAD_HALF_WIDTH = 4.2; // metres from road centre to edge
export const CAR_HALF_WIDTH = 0.95;
export const CAR_HALF_LENGTH = 2.2;
export const LANE_RIGHT = 2.1; // our lane (lateral offset from road centre)
export const LANE_ONCOMING = -2.1; // oncoming traffic lane
export const WEATHER_LENGTH = 1500; // metres driven before the weather changes

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- road ----------------------------------------------------------

/** Centre line of the road: x position for a given distance s along the road. */
export function roadCenterX(s) {
  return 18 * Math.sin(s * 0.006) + 8 * Math.sin(s * 0.017 + 1);
}

/** Derivative of roadCenterX (how much the road bends at s). */
export function roadSlope(s) {
  return 18 * 0.006 * Math.cos(s * 0.006) + 8 * 0.017 * Math.cos(s * 0.017 + 1);
}

/**
 * Yaw (rotation.y) that makes an object face along the road.
 * dir = +1 means driving in the direction of increasing s (the car drives toward -z).
 * dir = -1 means driving the opposite way (oncoming traffic).
 */
export function trafficYaw(dir, s) {
  const k = roadSlope(s);
  return Math.atan2(-dir * k, dir);
}

export function roadYaw(s) {
  return trafficYaw(1, s);
}

// ---------- player car -----------------------------------------------------

export function createCar() {
  return { s: 0, t: LANE_RIGHT, speed: 0, yaw: 0, crashed: false, invuln: 0 };
}

/**
 * Advance the player car by dt seconds.
 * input: { throttle 0..1, brake 0..1, steer -1..1 } (steer +1 = toward +t)
 */
export function stepCar(car, input, dt) {
  const throttle = car.crashed ? 0 : clamp(input.throttle ?? 0, 0, 1);
  const brake = clamp(input.brake ?? 0, 0, 1);
  const steer = clamp(input.steer ?? 0, -1, 1);

  // Engine force fades out near top speed; drag and rolling resistance push back.
  let a = throttle * 12 * Math.max(0, 1 - car.speed / MAX_SPEED);
  a -= 0.0015 * car.speed * car.speed + (car.speed > 0 ? 0.4 : 0);
  a -= brake * 22;
  car.speed = clamp(car.speed + a * dt, 0, MAX_SPEED);

  const speedFactor = car.speed / MAX_SPEED;
  const limit = ROAD_HALF_WIDTH - CAR_HALF_WIDTH;
  car.t = clamp(car.t + steer * 4.5 * speedFactor * dt, -limit, limit);
  car.s += car.speed * dt;

  // Visual yaw: lean into the steering, smoothly.
  const targetYaw = -steer * 0.14 * speedFactor;
  car.yaw += (targetYaw - car.yaw) * Math.min(1, dt * 6);

  car.invuln = Math.max(0, car.invuln - dt);
  return car;
}

// ---------- traffic --------------------------------------------------------

export function createTraffic(dir, t) {
  return { dir, t, s: 0, speed: 0 };
}

/** Put a traffic car ahead of the player (or far enough ahead to be safe). */
export function respawnTraffic(tr, carS, rand) {
  if (tr.dir < 0) {
    tr.s = carS + 280 + rand() * 220; // oncoming: comes toward us
    tr.speed = 14 + rand() * 10;
  } else {
    tr.s = carS + 220 + rand() * 180; // same direction: slower than us
    tr.speed = 11 + rand() * 7;
  }
  return tr;
}

export function stepTraffic(tr, dt) {
  tr.s += tr.dir * tr.speed * dt;
  return tr;
}

export function needsRespawn(tr, carS) {
  const behind = tr.dir < 0 ? 40 : 60;
  return tr.s < carS - behind || tr.s > carS + 520;
}

export function hitsCar(car, tr) {
  return (
    Math.abs(tr.s - car.s) < CAR_HALF_LENGTH * 2 * 0.85 &&
    Math.abs(tr.t - car.t) < CAR_HALF_WIDTH * 2 * 0.85
  );
}

// ---------- weather ----------------------------------------------------------
// Colours are hex numbers here; the renderer converts them.
// sunElev/sunAz in degrees. particles: 'none' | 'leaves' | 'petals' | 'snow' | 'rain'.

export const WEATHER = [
  { id: 'sunny', name: 'Sunny Day', sunElev: 58, sunAz: 200, turbidity: 3, rayleigh: 1.2, sunIntensity: 3.0, hemi: 0.9, hemiColor: 0xbfd8ff, exposure: 1.0, bloom: 0.15, fogDensity: 0.0035, fogColor: 0xc9dcea, grass: 0x7a9a45, treeTint: 0xffffff, wet: 0, snow: 0, stars: 0, night: 0, particles: 'leaves' },
  { id: 'golden', name: 'Golden Hour', sunElev: 14, sunAz: 250, turbidity: 6, rayleigh: 2.2, sunIntensity: 3.2, hemi: 0.8, hemiColor: 0xffe0b0, exposure: 1.05, bloom: 0.35, fogDensity: 0.0065, fogColor: 0xf2b880, grass: 0x8a9a3a, treeTint: 0xffd9a0, wet: 0, snow: 0, stars: 0, night: 0, particles: 'leaves' },
  { id: 'rain', name: 'Green Rain', sunElev: 40, sunAz: 210, turbidity: 10, rayleigh: 0.8, sunIntensity: 0.9, hemi: 0.8, hemiColor: 0xaab8c4, exposure: 0.95, bloom: 0.2, fogDensity: 0.011, fogColor: 0x8a9aa6, grass: 0x5f7f3a, treeTint: 0xc8e0a0, wet: 1, snow: 0, stars: 0, night: 0, particles: 'rain' },
  { id: 'fog', name: 'Morning Fog', sunElev: 30, sunAz: 190, turbidity: 12, rayleigh: 0.6, sunIntensity: 1.0, hemi: 1.0, hemiColor: 0xdde4e8, exposure: 1.0, bloom: 0.4, fogDensity: 0.03, fogColor: 0xd7dde0, grass: 0x6f8f48, treeTint: 0xe0d0b0, wet: 0.3, snow: 0, stars: 0, night: 0, particles: 'none' },
  { id: 'blossom', name: 'Cherry Blossom', sunElev: 50, sunAz: 200, turbidity: 3, rayleigh: 1.4, sunIntensity: 2.8, hemi: 0.9, hemiColor: 0xffe4ec, exposure: 1.0, bloom: 0.4, fogDensity: 0.005, fogColor: 0xffd6e4, grass: 0x90a85a, treeTint: 0xffb7cf, wet: 0, snow: 0, stars: 0, night: 0, particles: 'petals' },
  { id: 'sunset', name: 'Sunset', sunElev: 4, sunAz: 265, turbidity: 8, rayleigh: 3, sunIntensity: 2.6, hemi: 0.6, hemiColor: 0xffb08a, exposure: 1.0, bloom: 0.5, fogDensity: 0.008, fogColor: 0xff9a6b, grass: 0x7b7f3a, treeTint: 0xffc08a, wet: 0, snow: 0, stars: 0, night: 0, particles: 'leaves' },
  { id: 'night', name: 'Starry Night', sunElev: -20, sunAz: 0, turbidity: 2, rayleigh: 0.5, sunIntensity: 0, hemi: 0.18, hemiColor: 0x2a3d66, exposure: 1.1, bloom: 0.6, fogDensity: 0.008, fogColor: 0x0b1322, grass: 0x2a3a2a, treeTint: 0x607060, wet: 0, snow: 0, stars: 1, night: 1, particles: 'none' },
  { id: 'nightrain', name: 'Night Rain', sunElev: -20, sunAz: 0, turbidity: 2, rayleigh: 0.5, sunIntensity: 0, hemi: 0.18, hemiColor: 0x2a3d66, exposure: 1.1, bloom: 0.7, fogDensity: 0.016, fogColor: 0x101828, grass: 0x25352a, treeTint: 0x506050, wet: 1, snow: 0, stars: 0.2, night: 1, particles: 'rain' },
  { id: 'snow', name: 'Snowfall', sunElev: 24, sunAz: 200, turbidity: 10, rayleigh: 0.8, sunIntensity: 1.8, hemi: 1.1, hemiColor: 0xdfe8f0, exposure: 1.05, bloom: 0.3, fogDensity: 0.012, fogColor: 0xdfe8f0, grass: 0xe8eef2, treeTint: 0xdfe9f2, wet: 0, snow: 1, stars: 0, night: 0, particles: 'snow' },
  { id: 'snownight', name: 'Snowy Night', sunElev: -15, sunAz: 0, turbidity: 2, rayleigh: 0.5, sunIntensity: 0, hemi: 0.3, hemiColor: 0x3a4f7a, exposure: 1.1, bloom: 0.6, fogDensity: 0.014, fogColor: 0x1b2740, grass: 0x9aa8b8, treeTint: 0xc8d4e0, wet: 0, snow: 1, stars: 0.5, night: 1, particles: 'snow' },
];

/** Which weather is active after driving `distance` metres. */
export function weatherIndexFor(distance) {
  return Math.floor(Math.max(0, distance) / WEATHER_LENGTH) % WEATHER.length;
}

/** Menu / garage background: cycle the weathers every 12 seconds. */
export function demoWeatherIndex(time) {
  return Math.floor(Math.max(0, time) / 12) % WEATHER.length;
}

export function formatKm(metres) {
  return (metres / 1000).toFixed(2);
}

export function kmh(speed) {
  return Math.round(speed * 3.6);
}
