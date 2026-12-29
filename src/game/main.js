document.body.dataset.booted = '1'; // page script ran (see boot-msg in game.html)
import * as THREE from 'three';
import * as L from './logic.mjs';
import { Graphics, QUALITY } from './graphics.js';
import { World } from './world.js';
import { Weather } from './weather.js';
import { PlayerCar, buildCarMesh, PAINTS, TRAFFIC_COLORS, loadCarTemplate, setCarTemplate } from './car.js';
import { createInput } from './input.js';
import { UI } from './ui.js';
import { loadSettings, saveSettings } from './settings.js';
import { Sound } from './sound.js';

// Modes: 'menu' | 'playing' | 'paused' | 'garage' | 'settings'
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const settings = loadSettings(isTouch ? 'low' : 'medium');

const g = new Graphics(document.getElementById('scene'));
const world = new World(g.scene);
const weather = new Weather(g, world);
const sound = new Sound(settings.sound);
const input = createInput();
let player = null; // created once the car model has loaded
let ready = false;
const ui = new UI({
  onAction: handleAction,
  onColor: (name) => {
    settings.color = name;
    saveSettings(settings);
    player?.setColor(PAINTS[name]);
    ui.setSelectedColor(name);
  },
  onQuality: (name) => setQuality(name),
  onCamera: (name) => {
    settings.camera = name;
    saveSettings(settings);
    ui.setSelectedCamera(name);
  },
});

const car = L.createCar();
let traffic = [];

function buildCars() {
  player = new PlayerCar(g.scene, PAINTS[settings.color] ?? PAINTS.red);
  traffic = TRAFFIC_COLORS.slice(0, 8).map((hex, i) => {
    const dir = i % 2 === 0 ? -1 : 1;
    const tr = L.createTraffic(dir, dir < 0 ? L.LANE_ONCOMING : L.LANE_RIGHT);
    L.respawnTraffic(tr, 0, Math.random);
    const { group, wheels } = buildCarMesh(hex);
    g.scene.add(group);
    return { tr, mesh: group, wheels };
  });
}

let mode = 'menu';
let returnTo = 'menu';
let lastWeatherIdx = -1;
let steer = 0;
let shake = 0;
let demoTime = 0;
let orbit = 0;
const carPos = new THREE.Vector3();
const fwd = new THREE.Vector3();
const desired = new THREE.Vector3();
const look = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camReady = false;

function setQuality(name) {
  settings.quality = name;
  saveSettings(settings);
  g.setQuality(name);
  world.setQuality(QUALITY[name]);
  weather.setDensity(QUALITY[name].particles);
  ui.setSelectedQuality(name);
}

function setMode(next) {
  mode = next;
  ui.setHud(mode === 'playing');
  ui.setTouch(mode === 'playing' && isTouch);
  const screen = { playing: null, paused: 'pause' }[mode] ?? mode;
  ui.showScreen(screen);
  ui.setSelectedColor(settings.color);
  ui.setSelectedQuality(settings.quality);
  ui.setSelectedCamera(settings.camera);
}

function recordBest() {
  settings.best = Math.max(settings.best, Math.round(car.s));
  saveSettings(settings);
}

function startRun() {
  Object.assign(car, L.createCar());
  for (const x of traffic) L.respawnTraffic(x.tr, 0, Math.random);
  shake = 0;
}

function crash() {
  car.crashed = true;
  car.speed = 0;
  shake = 0.8;
  sound.crash();
  ui.toast('Crash! Press R to repair');
}

function repair() {
  car.crashed = false;
  car.speed = 0;
  car.yaw = 0;
  car.invuln = 3; // a few seconds of safety so you can pull away
  sound.chime();
  ui.toast('Repaired. Drive on!');
}

function toggleSound() {
  settings.sound = !settings.sound;
  saveSettings(settings);
  sound.setEnabled(settings.sound);
  ui.setSound(settings.sound);
  ui.toast(settings.sound ? 'Sound on' : 'Sound off');
}

function handleAction(name) {
  switch (name) {
    case 'play':
      if (!ready) return;
      sound.start(); // needs the click that starts the game
      startRun();
      setMode('playing');
      break;
    case 'sound':
      toggleSound();
      break;
    case 'resume':
      setMode('playing');
      break;
    case 'garage':
      returnTo = mode;
      setMode('garage');
      break;
    case 'settings':
      returnTo = mode;
      setMode('settings');
      break;
    case 'back':
      setMode(returnTo);
      break;
    case 'menu':
      recordBest();
      setMode('menu');
      break;
  }
}

function togglePause() {
  if (mode === 'playing') {
    recordBest();
    setMode('paused');
  } else if (mode === 'paused') {
    setMode('playing');
  } else if (mode === 'garage' || mode === 'settings') {
    setMode(returnTo);
  }
}

function updateCamera(dt) {
  if (mode === 'paused') return;
  const speedF = car.speed / L.MAX_SPEED;
  carPos.set(L.roadCenterX(car.s) + car.t, 0, -car.s);
  const yaw = L.roadYaw(car.s) + car.yaw;
  fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));

  let k = 1 - Math.exp(-dt * 6);
  let fov = 55;
  if (mode === 'playing' && settings.camera === 'cockpit') {
    desired.copy(carPos).addScaledVector(fwd, 0.5);
    desired.y = 1.25;
    look.copy(carPos).addScaledVector(fwd, 30);
    look.y = 1.1;
    k = 1 - Math.exp(-dt * 14);
    fov = 62 + 10 * speedF;
  } else if (mode === 'playing') {
    desired.copy(carPos).addScaledVector(fwd, -(7.5 + speedF * 2.5));
    desired.y = 2.6 + speedF * 0.3;
    look.copy(carPos).addScaledVector(fwd, 8);
    look.y = 1.0;
    fov = 55 + 15 * speedF;
  } else {
    // Menu, garage, settings: slow cinematic orbit around the car.
    orbit += dt * 0.12;
    desired.set(carPos.x + Math.sin(orbit) * 9, 3.2, carPos.z + Math.cos(orbit) * 9);
    look.set(carPos.x, 1.1, carPos.z);
    k = 1 - Math.exp(-dt * 3);
  }

  if (!camReady) {
    g.camera.position.copy(desired);
    camLook.copy(look);
    camReady = true;
  }
  g.camera.position.lerp(desired, k);
  camLook.lerp(look, k);
  if (shake > 0) {
    g.camera.position.x += (Math.random() - 0.5) * shake * 0.6;
    g.camera.position.y += (Math.random() - 0.5) * shake * 0.6;
  }
  g.camera.lookAt(camLook);
  if (g.camera.fov !== fov) {
    g.camera.fov += (fov - g.camera.fov) * Math.min(1, dt * 4);
    g.camera.updateProjectionMatrix();
  }
}

function step(dt) {
  const inp = input.read();

  if (inp.sound) toggleSound();
  if (inp.pause) togglePause();
  if (inp.camera) {
    settings.camera = settings.camera === 'chase' ? 'cockpit' : 'chase';
    saveSettings(settings);
    ui.setSelectedCamera(settings.camera);
    ui.toast(settings.camera === 'chase' ? 'Chase camera' : 'Cockpit camera');
  }
  if (inp.repair && mode === 'playing' && car.crashed) repair();

  // Smooth the steering a little so keyboard steering feels natural.
  steer += (inp.steer - steer) * Math.min(1, dt * 8);

  if (mode === 'playing' && ready) {
    if (car.crashed) {
      L.stepCar(car, { throttle: 0, brake: 1, steer: 0 }, dt);
    } else {
      L.stepCar(car, { throttle: inp.throttle, brake: inp.brake, steer }, dt);
    }
    shake = Math.max(0, shake - dt);
    const active = traffic.slice(0, world.trafficCount);
    for (const x of active) {
      L.stepTraffic(x.tr, dt);
      if (L.needsRespawn(x.tr, car.s)) L.respawnTraffic(x.tr, car.s, Math.random);
      if (!car.crashed && car.invuln <= 0 && L.hitsCar(car, x.tr)) crash();
    }
  }

  const playing = mode === 'playing' || mode === 'paused';
  const idx = playing ? L.weatherIndexFor(car.s) : L.demoWeatherIndex(demoTime);
  demoTime += dt;
  if (mode === 'playing' && idx !== lastWeatherIdx && lastWeatherIdx !== -1) {
    ui.toast(`Weather: ${L.WEATHER[idx].name}`);
  }
  lastWeatherIdx = idx;

  weather.update(dt, idx, g.camera.position);
  world.update(car.s, dt);
  sound.update({
    playing: mode === 'playing' && !car.crashed,
    speed: car.speed,
    maxSpeed: L.MAX_SPEED,
    throttle: inp.throttle,
    wet: weather.look.wet,
  });
  if (ready) {
    world.placeTraffic(traffic.slice(0, world.trafficCount), dt);
    player.update(car, dt, weather.look.night);
  }
  updateCamera(dt);
  g.followSun(carPos);

  if (mode === 'playing') {
    ui.hud({
      speedKmh: L.kmh(car.speed),
      km: L.formatKm(car.s),
      best: (Math.max(settings.best, car.s) / 1000).toFixed(2),
      weather: L.WEATHER[idx].name,
      crashed: car.crashed,
    });
  }
}

// Initial state
setQuality(settings.quality);
ui.setSelectedColor(settings.color);
ui.setSelectedCamera(settings.camera);
ui.setSound(settings.sound);
ui.setTouch(false);
ui.setLoading(true);
setMode('menu');

let last = performance.now();
g.renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  step(dt);
  g.render();
});

// Load the 3D car model, then build the cars. If it fails, the box car is used.
loadCarTemplate()
  .then((model) => setCarTemplate(model))
  .catch((err) => console.warn('Car model failed to load, using the box car.', err))
  .finally(() => {
    buildCars();
    ready = true;
    ui.setLoading(false);
  });

// Pause automatically if the player switches tabs.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'playing') togglePause();
});
