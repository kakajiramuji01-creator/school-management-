import * as THREE from 'three';
import './style.css';

/* ============================================================
   MAPLE DRIVE — 3D autumn highway car game
   Pause menu · Garage · Settings (Drive/Sound/Picture/Touch/Help)
   Built like the screenshots: cream cards, Baaz 82, bridge highway.
   ============================================================ */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/* ---------------- Data ---------------- */
const VEHICLES = [
  { id: 'kestrel',  name: 'Kestrel 6S', maker: 'Aeroline', year: 2021, engine: 'Twin-Turbo V8',    hp: 520, kg: 1380, top: 248, type: 'car',  icon: '🚗', accel: 8.2, len: 4.6 },
  { id: 'shikra',   name: 'Shikra R',   maker: 'Aeroline', year: 2019, engine: 'V8 · RWD',         hp: 441, kg: 1290, top: 222, type: 'car',  icon: '🚗', accel: 7.4, len: 4.5 },
  { id: 'baaz',     name: 'Baaz 82',    maker: 'Tezra',    year: 1982, engine: 'Turbocharged V6',  hp: 362, kg: 1150, top: 174, type: 'car',  icon: '🚗', accel: 6.6, len: 4.6, retro: true },
  { id: 'tsubame',  name: 'Tsubame RR', maker: 'Kaze',     year: 2023, engine: '998cc · 4-cyl',    hp: 210, kg: 195,  top: 299, type: 'bike', icon: '🏍', accel: 9.0, len: 2.2 },
  { id: 'komorebi', name: 'Komorebi',   maker: 'Kaze',     year: 2020, engine: '899cc · Twin',     hp: 178, kg: 205,  top: 265, type: 'bike', icon: '🏍', accel: 8.0, len: 2.1 },
];
const PAINTS = [
  { name: 'Maple',   hex: '#b83a1f' },
  { name: 'Steel',   hex: '#707294' },
  { name: 'Sunset',  hex: '#e88a2e' },
  { name: 'Teal',    hex: '#1f6f6b' },
  { name: 'Pearl',   hex: '#e9e2d2' },
  { name: 'Midnight',hex: '#262644' },
  { name: 'Violet',  hex: '#4b3f9e' },
  { name: 'Sakura',  hex: '#d97b9b' },
];
const GLOWS = [
  { name: 'Cyan', hex: '#22d3ee' }, { name: 'Pink', hex: '#f472b6' },
  { name: 'Orange', hex: '#fb923c' }, { name: 'Lime', hex: '#a3e635' },
];
const CAMERAS = ['Chase', 'Near', 'Hood', 'Far', 'Top'];
const AUTUMN = [0xd96c1e, 0xe88a2e, 0xc24e1f, 0xe0a92e, 0xa83e22, 0x7d9b4a, 0xe2762a];

/* ---------------- Settings (persisted) ---------------- */
const SAVE_KEY = 'maple-drive:v1';
const defaults = {
  vehicle: 2, paint: 0, spoiler: false, stripes: true, glow: false, glowColor: 0,
  traffic: true, camera: 0, units: 'km/h',
  engineOn: true, engVol: 60, musicOn: false, musicVol: 40, muteAll: false,
  graphics: 'Auto', rain: true, instruments: 'Full', fullscreen: false,
  touchControls: true, touchSize: 'Normal', sensitivity: 'Normal',
};
let S = { ...defaults };
try { Object.assign(S, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* fresh */ }
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} };
const veh = () => VEHICLES[S.vehicle];
const topMs = () => veh().top / 3.6;
const unitFactor = () => (S.units === 'mph' ? 0.621371 : 1);
const toUnit = (ms) => Math.round(ms * 3.6 * unitFactor());

/* ---------------- Mode / state ---------------- */
let mode = 'menu';            // menu | driving | paused | garage | settings | help
let settingsReturn = 'paused', garageReturn = 'paused';
let speed = 0, odo = 0, topSpeedSeen = 0, steer = 0, throttleVis = 0;
let crashCooldown = 0, shakeTime = 0, garageAngle = 2.35, garageRotate = false, menuAngle = 0.6;
let camPos = new THREE.Vector3(10, 5, 12);
let pauseFocus = 0, autoDegraded = false;

/* ============================================================
   THREE — renderer / scene / lights / sky
   ============================================================ */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
$('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe3c493, 130, 640);

const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.1, 2200);
camera.position.copy(camPos);

const hemi = new THREE.HemisphereLight(0xcfe5ff, 0x9a7b4f, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe3b3, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
sun.shadow.camera.near = 10; sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0004;
scene.add(sun); scene.add(sun.target);

/* gradient sky dome (follows the player) */
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(1000, 24, 14),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x6fa8d8) },
      mid: { value: new THREE.Color(0xf2d9a7) },
      bot: { value: new THREE.Color(0xe8b07a) },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;' +
      'void main(){ float h = normalize(vP).y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.65, h)) : mix(bot, mid, smoothstep(-0.25, 0.12, h)); gl_FragColor = vec4(c, 1.0); }',
  })
);
scene.add(skyDome);

/* shared materials */
const M = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.42, metalness: 0.12 }),
  shoulder: new THREE.MeshStandardMaterial({ color: 0x6b5f4c, roughness: 1 }),
  ground: new THREE.MeshStandardMaterial({ color: 0x87955a, roughness: 1 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xcbbfa3, roughness: 0.9 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xe9dab4, roughness: 0.7, metalness: 0.1 }),
  rail: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.85 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf5efdd, roughness: 0.6 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x141e2c, roughness: 0.12, metalness: 0.9 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.7, metalness: 0.3 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.15, metalness: 1 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.95 }),
  hubGold: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.3, metalness: 0.9 }),
  hubSilver: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.25, metalness: 1 }),
  signBrown: new THREE.MeshStandardMaterial({ color: 0x5d4630, roughness: 0.8 }),
};
const autumnMats = AUTUMN.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));

function box(w, h, d, mat, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
  return m;
}
function tube(a, b, r, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 5), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/* ============================================================
   VEHICLE BUILDER — detailed player vehicles
   Front faces -Z.
   ============================================================ */
function plateTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#22406e'; g.lineWidth = 10; g.strokeRect(5, 5, 246, 118);
  g.fillStyle = '#22406e'; g.font = 'bold 58px Arial'; g.textAlign = 'center';
  g.fillText('36-27', 128, 84);
  g.font = 'bold 20px Arial'; g.fillText('MAPLE', 128, 28);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let plateTex = null;

function makeWheel(r, w, hubMat) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 20), M.tire);
  tire.rotation.z = Math.PI / 2; tire.castShadow = true; g.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.02, 14), hubMat);
  hub.rotation.z = Math.PI / 2; g.add(hub);
  for (let i = 0; i < 5; i++) {
    const sp = box(w + 0.04, r * 0.94, r * 0.18, hubMat);
    sp.rotation.x = (i / 5) * Math.PI * 2; g.add(sp);
  }
  return g;
}

function buildCar(def, detailed = true) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: PAINTS[S.paint].hex, metalness: 0.55, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.25 });
  const L = def.len, W = def.id === 'baaz' ? 1.92 : 1.95;
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x7a0f0f, emissive: 0xff2211, emissiveIntensity: 0.9, roughness: 0.3 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffedb5, emissiveIntensity: 1.6 });

  /* body */
  const body = box(W, 0.52, L, paint, 0, 0.52, 0, true); g.add(body);
  const nose = box(W * 0.96, 0.3, 0.9, paint, 0, 0.42, -L / 2 - 0.18, true); nose.rotation.x = 0.1; g.add(nose);
  const cabin = box(W * 0.8, 0.48, L * 0.42, detailed ? paint : M.glass, 0, 0.95, L * 0.06, true); g.add(cabin);
  const roofGlass = box(W * 0.72, 0.34, L * 0.36, M.glass, 0, 1.12, L * 0.1, true); g.add(roofGlass);
  /* bumpers + side skirts */
  g.add(box(W + 0.04, 0.3, 0.22, M.black, 0, 0.38, -L / 2 - 0.34));
  g.add(box(W + 0.04, 0.32, 0.22, M.black, 0, 0.4, L / 2 + 0.16));

  /* lights */
  [-1, 1].forEach((s) => {
    const hl = box(0.42, 0.13, 0.06, headMat, s * W * 0.32, 0.56, -L / 2 - 0.63); g.add(hl);
    const mir = box(0.22, 0.1, 0.12, paint, s * (W / 2 + 0.14), 0.92, -L * 0.16, true); g.add(mir);
  });
  if (def.retro) {
    [-1, 1].forEach((s) => [-0.62, -0.28].forEach((off) => {
      const tl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 16), brakeMat);
      tl.rotation.x = Math.PI / 2; tl.position.set(s * W * 0.36 + off * 0, 0.58, L / 2 + 0.29);
      tl.position.x = s * (W * 0.36) + off * 0.55; g.add(tl);
    }));
    /* rear deck louvers — the Baaz signature */
    for (let i = 0; i < 6; i++) {
      const lv = box(W * 0.78, 0.045, 0.24, M.black, 0, 0.82 + i * 0.012, L * 0.14 + i * 0.17);
      lv.rotation.x = -0.55; g.add(lv);
    }
    const deckVent = box(W * 0.8, 0.3, 0.5, M.black, 0, 0.66, L * 0.44); g.add(deckVent);
  } else {
    g.add(box(W * 0.86, 0.12, 0.07, brakeMat, 0, 0.6, L / 2 + 0.28));
    const slope = box(W * 0.78, 0.05, L * 0.3, M.glass, 0, 0.86, L * 0.3); slope.rotation.x = 0.32; g.add(slope);
  }

  /* exhausts + plate */
  const exN = def.retro ? [-0.55, -0.38, 0.38, 0.55] : [-0.5, 0.5];
  exN.forEach((x) => {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.3, 10), M.chrome);
    ex.rotation.x = Math.PI / 2; ex.position.set(x, 0.22, L / 2 + 0.3); g.add(ex);
  });
  if (detailed) {
    if (!plateTex) plateTex = plateTexture();
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 }));
    plate.position.set(0, 0.48, L / 2 + 0.285); g.add(plate);
    const plateF = plate.clone(); plateF.position.z = -L / 2 - 0.46; plateF.rotation.y = Math.PI; g.add(plateF);
  }

  /* spoiler (toggleable) */
  const spoiler = new THREE.Group();
  [-1, 1].forEach((s) => spoiler.add(box(0.09, 0.3, 0.09, M.black, s * 0.55, 0.15, 0)));
  const wing = box(1.7, 0.06, 0.42, paint, 0, 0.34, 0.06, true); wing.rotation.x = 0.09; spoiler.add(wing);
  spoiler.position.set(0, 0.78, L / 2 - 0.25);
  g.add(spoiler);

  /* racing stripes (toggleable) */
  const stripes = new THREE.Group();
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.35, metalness: 0.4 });
  [-0.22, 0.22].forEach((x) => {
    stripes.add(box(0.26, 0.03, L * 0.9, stripeMat, x, 0.795, 0));
    stripes.add(box(0.26, 0.03, L * 0.34, stripeMat, x, 1.47, L * 0.08));
  });
  g.add(stripes);

  /* wheels */
  const wr = def.retro ? 0.34 : 0.36;
  const wheels = [], fronts = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], i) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * (W / 2 - 0.05), wr, sz * L * 0.33);
    const wh = makeWheel(wr, 0.3, def.retro ? M.hubGold : M.hubSilver);
    pivot.add(wh); g.add(pivot);
    wheels.push(wh); if (sz < 0) fronts.push(pivot);
  });

  /* wheel-arch darkening */
  g.add(box(W + 0.02, 0.2, L * 0.24, M.black, 0, 0.3, -L * 0.33));
  g.add(box(W + 0.02, 0.2, L * 0.24, M.black, 0, 0.3, L * 0.33));

  /* underglow */
  const glowMat = new THREE.MeshBasicMaterial({ color: GLOWS[S.glowColor].hex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.6, L + 1.4), glowMat);
  glowPlane.rotation.x = -Math.PI / 2; glowPlane.position.y = 0.05; g.add(glowPlane);
  const glowLight = new THREE.PointLight(GLOWS[S.glowColor].hex, 0, 7, 1.6);
  glowLight.position.y = 0.4; g.add(glowLight);

  g.userData = { paintMats: [paint], wheels, fronts, spoiler, stripes, glowPlane, glowLight, brakeMat, def };
  return g;
}

function buildBike(def) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: PAINTS[S.paint].hex, metalness: 0.5, roughness: 0.28, clearcoat: 0.9 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x7a0f0f, emissive: 0xff2211, emissiveIntensity: 0.9 });
  const wheels = [], fronts = [];
  [-0.95, 0.95].forEach((z) => {
    const pivot = new THREE.Group(); pivot.position.set(0, 0.34, z);
    const wh = makeWheel(0.34, 0.13, M.hubSilver); pivot.add(wh); g.add(pivot);
    wheels.push(wh); if (z < 0) fronts.push(pivot);
  });
  const tank = box(0.34, 0.3, 0.85, paint, 0, 0.82, -0.18, true); tank.rotation.x = -0.12; g.add(tank);
  const tail = box(0.26, 0.18, 0.7, paint, 0, 0.84, 0.62, true); tail.rotation.x = 0.28; g.add(tail);
  const seat = box(0.3, 0.1, 0.55, M.black, 0, 0.8, 0.32); g.add(seat);
  const engine = box(0.36, 0.34, 0.55, M.black, 0, 0.42, 0.05); g.add(engine);
  const fork = tube(new THREE.Vector3(0, 0.98, -0.72), new THREE.Vector3(0, 0.34, -0.95), 0.035, M.chrome); g.add(fork);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8), M.black);
  bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.0, -0.68); g.add(bar);
  const shield = box(0.3, 0.34, 0.04, M.glass, 0, 0.94, -0.78); shield.rotation.x = 0.35; g.add(shield);
  const hl = box(0.16, 0.12, 0.06, new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffedb5, emissiveIntensity: 1.8 }), 0, 0.78, -0.86); g.add(hl);
  const tl = box(0.18, 0.09, 0.05, brakeMat, 0, 0.92, 0.96); tl.rotation.x = 0.3; g.add(tl);
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.7, 10), M.chrome);
  ex.rotation.x = Math.PI / 2 - 0.18; ex.position.set(0.16, 0.38, 0.55); g.add(ex);

  /* rider */
  const rider = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0x23233d, roughness: 0.8 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.42, 4, 10), suit);
  torso.position.set(0, 1.18, 0.12); torso.rotation.x = 0.62; torso.castShadow = true; rider.add(torso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), paint);
  helmet.position.set(0, 1.38, -0.16); helmet.castShadow = true; rider.add(helmet);
  const visor = box(0.24, 0.09, 0.06, M.glass, 0, 1.4, -0.3); rider.add(visor);
  [-1, 1].forEach((s) => {
    rider.add(tube(new THREE.Vector3(s * 0.2, 1.28, -0.05), new THREE.Vector3(s * 0.24, 1.0, -0.62), 0.045, suit)); // arms
    rider.add(tube(new THREE.Vector3(s * 0.14, 0.92, 0.3), new THREE.Vector3(s * 0.2, 0.52, 0.05), 0.06, suit));    // legs
  });
  g.add(rider);

  const glowMat = new THREE.MeshBasicMaterial({ color: GLOWS[S.glowColor].hex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.0), glowMat);
  glowPlane.rotation.x = -Math.PI / 2; glowPlane.position.y = 0.05; g.add(glowPlane);
  const glowLight = new THREE.PointLight(GLOWS[S.glowColor].hex, 0, 6, 1.6);
  glowLight.position.y = 0.4; g.add(glowLight);

  g.userData = { paintMats: [paint], wheels, fronts, spoiler: null, stripes: null, glowPlane, glowLight, brakeMat, def, rider };
  return g;
}

function buildVehicle(def) { return def.type === 'bike' ? buildBike(def) : buildCar(def, true); }

function applyVehicleVisuals() {
  const u = player.userData;
  u.paintMats.forEach((m) => m.color.set(PAINTS[S.paint].hex));
  if (u.spoiler) u.spoiler.visible = S.spoiler;
  if (u.stripes) u.stripes.visible = S.stripes && veh().type === 'car';
  const glowOn = S.glow;
  u.glowPlane.visible = glowOn;
  u.glowLight.intensity = glowOn ? 14 : 0;
  u.glowPlane.material.color.set(GLOWS[S.glowColor].hex);
  u.glowLight.color.set(GLOWS[S.glowColor].hex);
}

/* player */
let player = buildVehicle(veh());
player.position.set(4.6, 0, 0);
scene.add(player);
applyVehicleVisuals();

/* ============================================================
   WORLD — endless bridge highway segments
   ============================================================ */
const SEG_LEN = 50, SEG_COUNT = 26;
const segments = [];
let segCounter = 0;

function makeTree(scale = 1) {
  const t = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.6, 6), M.trunk);
  trunk.position.y = 0.8; trunk.castShadow = true; t.add(trunk);
  const mat = pick(autumnMats);
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.6, 8), mat);
  c1.position.y = 2.6; c1.castShadow = true; t.add(c1);
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.0, 8), mat);
  c2.position.y = 4.1; c2.castShadow = true; t.add(c2);
  t.scale.setScalar(scale);
  t.userData.canopyMat = mat;
  return t;
}

function makeTower() {
  const t = new THREE.Group();
  [-1, 1].forEach((s) => {
    const pylon = box(1.3, 27, 1.8, M.cream, s * 9.8, 13.5, 0, true);
    pylon.rotation.z = -s * 0.055; t.add(pylon);
    t.add(box(2.2, 1.2, 3.4, M.concrete, s * 9.8, 0.6, 0));
  });
  const beamTop = box(21, 1.1, 1.4, M.cream, 0, 24.5, 0, true); t.add(beamTop);
  const beamMid = box(20.2, 0.9, 1.1, M.cream, 0, 13, 0); t.add(beamMid);
  [-1, 1].forEach((s) => {
    const top = new THREE.Vector3(s * 9.9, 25, 0);
    const midA = new THREE.Vector3(s * 9.9, 15, 0);
    [-30, -20, -10, 10, 20, 30].forEach((z) => t.add(tube(top, new THREE.Vector3(s * 9.6, 0.6, z), 0.045, M.cream)));
    [-16, 16].forEach((z) => t.add(tube(midA, new THREE.Vector3(s * 9.6, 0.6, z), 0.04, M.cream)));
  });
  return t;
}

function makeSegment() {
  const seg = new THREE.Group();
  const foliage = [];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, SEG_LEN), M.ground);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; ground.receiveShadow = true; seg.add(ground);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(16.4, SEG_LEN), M.asphalt);
  road.rotation.x = -Math.PI / 2; road.receiveShadow = true; seg.add(road);

  [-1, 1].forEach((s) => { // edge lines
    seg.add(box(0.18, 0.02, SEG_LEN, M.white, s * 7.7, 0.012, 0));
    seg.add(box(3.4, 0.02, SEG_LEN, M.shoulder, s * 9.9, 0.005, 0)); // shoulder strip
  });

  /* centre median with autumn bushes (like the screenshot bridge) */
  seg.add(box(2.1, 0.22, SEG_LEN, M.concrete, 0, 0.11, 0));
  for (let i = 0; i < 7; i++) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(0.7, 1.15), 0), pick(autumnMats));
    bush.scale.y = 0.65;
    bush.position.set(rand(-0.45, 0.45), 0.45, -SEG_LEN / 2 + 4 + i * (SEG_LEN - 8) / 6 + rand(-1.5, 1.5));
    bush.castShadow = true; seg.add(bush); foliage.push(bush);
  }

  /* lane dashes */
  [4.6, -4.6].forEach((x) => {
    for (let z = -SEG_LEN / 2 + 3; z < SEG_LEN / 2; z += 6) seg.add(box(0.16, 0.02, 3, M.white, x, 0.012, z));
  });

  /* guardrails */
  [-1, 1].forEach((s) => {
    seg.add(box(0.08, 0.14, SEG_LEN, M.rail, s * 8.5, 0.72, 0));
    seg.add(box(0.08, 0.12, SEG_LEN, M.rail, s * 8.5, 0.42, 0));
    for (let z = -SEG_LEN / 2 + 3; z < SEG_LEN / 2; z += 6) seg.add(box(0.14, 0.8, 0.14, M.rail, s * 8.5, 0.4, z));
  });

  /* roadside trees */
  for (let i = 0; i < 9; i++) {
    const s = i % 2 ? 1 : -1;
    const tree = makeTree(rand(0.8, 1.5));
    tree.position.set(s * rand(12, 30), 0, rand(-SEG_LEN / 2, SEG_LEN / 2));
    tree.rotation.y = rand(0, Math.PI * 2);
    seg.add(tree); foliage.push(tree);
  }

  /* occasional brown highway sign (right side) */
  const sign = new THREE.Group();
  sign.add(box(0.09, 2.4, 0.09, M.rail, -0.65, 1.2, 0));
  sign.add(box(0.09, 2.4, 0.09, M.rail, 0.65, 1.2, 0));
  sign.add(box(1.9, 0.95, 0.08, M.signBrown, 0, 2.5, 0));
  sign.add(box(1.6, 0.18, 0.09, M.white, 0, 2.55, 0.01));
  sign.position.set(9.8, 0, rand(-15, 15));
  seg.add(sign); foliage.push(sign);

  const tower = makeTower();
  tower.visible = false;
  seg.add(tower);

  seg.userData = { foliage, tower };
  return seg;
}

function randomizeSegment(seg) {
  seg.userData.foliage.forEach((f) => {
    f.visible = Math.random() > 0.22;
    if (f.userData.canopyMat) f.rotation.y = rand(0, Math.PI * 2);
    if (f.geometry && f.geometry.type === 'IcosahedronGeometry') {
      const s = rand(0.8, 1.35); f.scale.set(s, s * 0.65, s);
      f.material = pick(autumnMats);
    }
  });
  seg.userData.tower.visible = (segCounter++ % 5 === 2);
}

for (let i = 0; i < SEG_COUNT; i++) {
  const seg = makeSegment();
  seg.position.z = 100 - i * SEG_LEN;
  randomizeSegment(seg);
  scene.add(seg); segments.push(seg);
}

/* backdrop: mountains, lake, hills, clouds — follows player */
const backdrop = new THREE.Group();
{
  const mtnMat = new THREE.MeshStandardMaterial({ color: 0x6f9a6a, roughness: 1, flatShading: true });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fa, roughness: 0.9, flatShading: true });
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x9aa860, roughness: 1, flatShading: true });
  [[-130, -260, 95, 78], [150, -340, 120, 95], [-190, -480, 140, 110], [210, -180, 80, 62], [60, -560, 160, 120], [-80, -620, 150, 105]].forEach(([x, z, r, h]) => {
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mtnMat);
    mtn.position.set(x, h / 2 - 4, z); mtn.rotation.y = rand(0, 3); backdrop.add(mtn);
    const snow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.34, h * 0.34, 7), snowMat);
    snow.position.set(x, h - 4 - h * 0.17, z); snow.rotation.y = mtn.rotation.y; backdrop.add(snow);
  });
  [[-85, -140], [95, -220], [-120, -380], [130, -420]].forEach(([x, z]) => {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(rand(38, 58), 10, 7), hillMat);
    hill.scale.y = 0.42; hill.position.set(x, -4, z); backdrop.add(hill);
  });
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(150, 520), new THREE.MeshStandardMaterial({ color: 0x79b4c7, roughness: 0.25, metalness: 0.4 }));
  lake.rotation.x = -Math.PI / 2; lake.position.set(-150, -0.4, -260); backdrop.add(lake);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, fog: false });
  for (let i = 0; i < 10; i++) {
    const cl = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(rand(6, 13), 8, 6), cloudMat);
      puff.scale.y = 0.45; puff.position.set(j * rand(7, 11) - 14, rand(-1, 1.5), rand(-3, 3)); cl.add(puff);
    }
    cl.position.set(rand(-320, 320), rand(85, 150), rand(-600, -120));
    backdrop.add(cl);
  }
}
scene.add(backdrop);

/* ============================================================
   TRAFFIC
   ============================================================ */
const trafficGroup = new THREE.Group(); scene.add(trafficGroup);
const trafficDefs = [
  { len: 4.4, color: 0x8a93a6 }, { len: 4.7, color: 0x7496b8 }, { len: 4.3, color: 0xb8b0a0 },
  { len: 5.2, color: 0x9c7a5a }, { len: 4.5, color: 0x7d8f6a }, { len: 4.6, color: 0x706a8a },
  { len: 5.6, color: 0xa66a4a }, { len: 4.4, color: 0x5f7d8c }, { len: 4.8, color: 0xc0b49a }, { len: 4.5, color: 0x8c6a7d },
];
const traffic = [];
function simpleTrafficCar(colorHex, len) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.5 });
  const isTruck = len > 5.3;
  if (isTruck) {
    g.add(box(2.1, 1.1, 1.5, paint, 0, 0.95, -len / 2 + 0.8, true));
    g.add(box(2.2, 2.0, len - 1.8, M.white, 0, 1.45, 0.7, true));
  } else {
    g.add(box(1.85, 0.55, len, paint, 0, 0.55, 0, true));
    g.add(box(1.6, 0.5, len * 0.45, M.glass, 0, 0.98, 0.15, true));
  }
  const wheels = [];
  [[-0.85, -len * 0.32], [0.85, -len * 0.32], [-0.85, len * 0.32], [0.85, len * 0.32]].forEach(([x, z]) => {
    const w = makeWheel(0.34, 0.24, M.hubSilver); w.position.set(x, 0.34, z); g.add(w); wheels.push(w);
  });
  const hl = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffedb5, emissiveIntensity: 1.4 });
  [-0.6, 0.6].forEach((x) => g.add(box(0.34, 0.12, 0.06, hl, x, 0.62, -len / 2 - 0.02)));
  g.userData = { wheels, len };
  return g;
}
trafficDefs.forEach((td, i) => {
  const mesh = simpleTrafficCar(td.color, td.len);
  const oncoming = i % 3 === 2;
  traffic.push({ mesh, oncoming, speed: 0, laneX: 0, len: td.len });
  trafficGroup.add(mesh);
});
function respawnTraffic(t, aheadZ) {
  t.oncoming = Math.random() < 0.35;
  const lanes = t.oncoming ? [-3.1, -6.0] : [3.1, 6.0];
  t.laneX = pick(lanes);
  t.speed = t.oncoming ? rand(15, 23) : rand(11, 20);
  t.mesh.position.set(t.laneX, 0, aheadZ - rand(0, 160));
  t.mesh.rotation.y = t.oncoming ? Math.PI : 0;
}
traffic.forEach((t, i) => respawnTraffic(t, -140 - i * 65));

/* ============================================================
   AUDIO — engine, music, horn, crash (all synthesized)
   ============================================================ */
let actx = null, engOsc = null, engOsc2 = null, engGain = null, engFilter = null, musicTimer = null, musicStep = 0;
function ensureAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth';
    engOsc2 = actx.createOscillator(); engOsc2.type = 'square';
    engFilter = actx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 500;
    engGain = actx.createGain(); engGain.gain.value = 0;
    engOsc.connect(engFilter); engOsc2.connect(engFilter);
    engFilter.connect(engGain); engGain.connect(actx.destination);
    engOsc.start(); engOsc2.start();
  } catch (e) { actx = null; }
}
function updateAudio(rpmRatio) {
  if (!actx || !engOsc) return;
  const on = S.engineOn && !S.muteAll && mode !== 'menu';
  const f = 52 + rpmRatio * 175;
  engOsc.frequency.setTargetAtTime(f, actx.currentTime, 0.06);
  engOsc2.frequency.setTargetAtTime(f * 0.5 + 2, actx.currentTime, 0.06);
  engFilter.frequency.setTargetAtTime(320 + rpmRatio * 1100, actx.currentTime, 0.08);
  engGain.gain.setTargetAtTime(on ? (S.engVol / 100) * 0.11 : 0, actx.currentTime, 0.1);
}
function setMusic(on) {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  if (!on || !actx) return;
  const scale = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3];
  const melody = [0, 2, 4, 3, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 2, 3];
  musicTimer = setInterval(() => {
    if (!S.musicOn || S.muteAll || !actx) return;
    const o = actx.createOscillator(), gn = actx.createGain();
    o.type = 'triangle';
    o.frequency.value = scale[melody[musicStep % melody.length]];
    const vol = (S.musicVol / 100) * 0.07;
    gn.gain.setValueAtTime(vol, actx.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.34);
    o.connect(gn); gn.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + 0.36);
    musicStep++;
  }, 270);
}
function horn() {
  ensureAudio(); if (!actx) return;
  [370, 466].forEach((fq) => {
    const o = actx.createOscillator(), gn = actx.createGain();
    o.type = 'square'; o.frequency.value = fq;
    gn.gain.setValueAtTime(0.06, actx.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.35);
    o.connect(gn); gn.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.38);
  });
}
function crashSound() {
  if (!actx) return;
  const len = actx.sampleRate * 0.18;
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = actx.createBufferSource(); src.buffer = buf;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
  const gn = actx.createGain(); gn.gain.value = S.muteAll ? 0 : 0.25;
  src.connect(f); f.connect(gn); gn.connect(actx.destination); src.start();
}

/* ============================================================
   UI — toast, pills, HUD
   ============================================================ */
let toastTimer = null;
function toast(text, ms = 1400, crash = false) {
  const t = $('toast');
  t.textContent = text; t.classList.toggle('crash', crash);
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
function refreshPill() {
  $('carPillName').textContent = veh().name;
  $('carPillDist').textContent = (odo / 1000).toFixed(1) + ' km';
}
function buildTicks() {
  const ticks = $('ticks');
  ticks.innerHTML = '';
  const max = Math.ceil(toUnit(topMs()) / 20) * 20;
  const svgNS = 'http://www.w3.org/2000/svg';
  for (let v = 0; v <= max; v += 10) {
    const major = v % 20 === 0;
    const a = (-120 + (v / max) * 240) * Math.PI / 180;
    const r1 = major ? 66 : 71, r2 = 79;
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', 100 + Math.sin(a) * r1); line.setAttribute('y1', 100 - Math.cos(a) * r1);
    line.setAttribute('x2', 100 + Math.sin(a) * r2); line.setAttribute('y2', 100 - Math.cos(a) * r2);
    line.setAttribute('class', 'tick' + (major ? ' major' : ''));
    ticks.appendChild(line);
    if (major) {
      const lab = document.createElementNS(svgNS, 'text');
      lab.setAttribute('x', 100 + Math.sin(a) * 54); lab.setAttribute('y', 100 - Math.cos(a) * 54 + 5);
      lab.setAttribute('class', 'tick-label'); lab.textContent = v;
      ticks.appendChild(lab);
    }
  }
  return max;
}
let gaugeMax = 200;
function refreshGauge() { gaugeMax = buildTicks(); $('speedUnit').textContent = S.units; $('speedUnitMini').textContent = S.units; }

/* ============================================================
   UI — mode management
   ============================================================ */
function setHintBar(html) {
  const hb = $('hintBar');
  if (!html) { hb.classList.add('hidden'); return; }
  hb.innerHTML = html; hb.classList.remove('hidden');
}
const drivingHints = '<span class="hint-pill"><kbd>W A S D</kbd> Drive</span><span class="hint-pill"><kbd>Space</kbd> Handbrake</span><span class="hint-pill"><kbd>C</kbd> Camera</span><span class="hint-pill"><kbd>H</kbd> Horn</span><span class="hint-pill"><kbd>Esc</kbd> Pause</span>';

function showMode() {
  const driving = mode === 'driving';
  $('mainMenu').classList.toggle('hidden', mode !== 'menu');
  $('pauseMenu').classList.toggle('hidden', mode !== 'paused');
  $('garagePanel').classList.toggle('hidden', mode !== 'garage');
  $('garageHints').classList.toggle('hidden', mode !== 'garage');
  $('settingsPanel').classList.toggle('hidden', mode !== 'settings');
  $('helpPanel').classList.toggle('hidden', mode !== 'help');
  $('brandPill').classList.toggle('hidden', mode !== 'paused');
  $('carPill').classList.toggle('hidden', mode === 'menu' || mode === 'help');

  const showSpeedo = driving && S.instruments === 'Full';
  const showMini = driving && S.instruments === 'Minimal';
  $('hud').classList.toggle('hidden', !(driving && S.instruments !== 'Off'));
  $('speedo').classList.toggle('hidden', !showSpeedo);
  $('speedoMini').classList.toggle('hidden', !showMini);
  setHintBar(driving ? drivingHints : '');

  const touchVisible = driving && S.touchControls && (('ontouchstart' in window) || innerWidth < 760);
  $('touchControls').classList.toggle('hidden', !touchVisible);
  $('rainLens').classList.toggle('hidden', !(S.rain && driving));
}

function startDriving() { ensureAudio(); mode = 'driving'; showMode(); toast('🏁 Chalao! ' + veh().name, 1200); }
function openPause() { if (mode === 'driving') { mode = 'paused'; pauseFocus = 0; updatePauseCards(); showMode(); } }
function openGarage(from) {
  garageReturn = from === 'menu' ? 'menu' : 'paused';
  garageRotate = false; $('customiseBody').classList.add('hidden'); $('customiseChevron').textContent = '›';
  mode = 'garage'; garageAngle = 2.35; showMode();
}
function openSettings(from) { settingsReturn = from; mode = 'settings'; renderSettings(); showMode(); }
function backFromSettings() { mode = settingsReturn === 'menu' ? 'menu' : (settingsReturn || 'paused'); showMode(); }
function toMenu() { mode = 'menu'; speed = 0; showMode(); }

function updatePauseCards() {
  document.querySelectorAll('.pause-card').forEach((c, i) => c.classList.toggle('focused', i === pauseFocus));
}
document.querySelectorAll('.pause-card').forEach((card, i) => {
  card.addEventListener('mouseenter', () => { pauseFocus = i; updatePauseCards(); });
  card.addEventListener('click', () => pauseCardAction(card.dataset.act));
});
function pauseCardAction(act) {
  ensureAudio();
  if (act === 'resume') startDriving();
  else if (act === 'garage') openGarage('paused');
  else if (act === 'settings') openSettings('paused');
  else if (act === 'main') toMenu();
}
$('btnPlay').addEventListener('click', startDriving);
$('btnMenuGarage').addEventListener('click', () => openGarage('menu'));
$('btnMenuSettings').addEventListener('click', () => openSettings('menu'));
$('btnMenuHelp').addEventListener('click', () => { mode = 'help'; showMode(); });
$('btnHelpBack').addEventListener('click', toMenu);

/* ============================================================
   UI — Garage
   ============================================================ */
function fmtTop() {
  return S.units === 'mph' ? Math.round(veh().top * 0.621371) + ' mph' : veh().top + ' km/h';
}
function renderGarage() {
  const v = veh();
  $('gMaker').textContent = v.maker + ' · ' + v.year;
  $('gName').textContent = v.name;
  $('gEngine').textContent = v.engine;
  $('gPower').textContent = v.hp.toLocaleString('en-IN') + ' hp';
  $('gWeight').textContent = v.kg.toLocaleString('en-IN') + ' kg';
  $('gTop').textContent = fmtTop();
  $('paintName').textContent = PAINTS[S.paint].name;
  document.querySelectorAll('.swatch').forEach((el, i) => el.classList.toggle('selected', i === S.paint));
  document.querySelectorAll('.vehicle-card').forEach((el, i) => el.classList.toggle('selected', i === S.vehicle));
  $('swSpoiler').classList.toggle('on', S.spoiler);
  $('swStripes').classList.toggle('on', S.stripes);
  $('swGlow').classList.toggle('on', S.glow);
  document.querySelectorAll('.glow-dot').forEach((el, i) => el.classList.toggle('selected', i === S.glowColor));
}
function buildGarageUI() {
  const sw = $('swatches');
  PAINTS.forEach((p, i) => {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.style.background = 'radial-gradient(circle at 32% 30%, ' + p.hex + 'ee, ' + p.hex + ' 65%)';
    b.title = p.name;
    b.addEventListener('click', () => { ensureAudio(); S.paint = i; applyVehicleVisuals(); renderGarage(); save(); toast('🎨 Paint: ' + p.name, 900); });
    sw.appendChild(b);
  });
  const row = $('vehicleRow');
  VEHICLES.forEach((v, i) => {
    const b = document.createElement('button');
    b.className = 'vehicle-card';
    b.innerHTML = '<span class="v-icon">' + v.icon + '</span>' + v.name;
    b.addEventListener('click', () => selectVehicle(i));
    row.appendChild(b);
  });
  const gr = $('glowRow');
  GLOWS.forEach((gl, i) => {
    const b = document.createElement('button');
    b.className = 'glow-dot'; b.style.background = gl.hex; b.title = gl.name;
    b.addEventListener('click', () => { S.glowColor = i; S.glow = true; applyVehicleVisuals(); renderGarage(); save(); });
    gr.appendChild(b);
  });
  $('customiseToggle').addEventListener('click', () => {
    const body = $('customiseBody');
    const open = body.classList.toggle('hidden') === false;
    $('customiseChevron').textContent = open ? '⌃' : '›';
  });
  $('swSpoiler').parentElement.addEventListener('click', () => { S.spoiler = !S.spoiler; applyVehicleVisuals(); renderGarage(); save(); });
  $('swStripes').parentElement.addEventListener('click', () => { S.stripes = !S.stripes; applyVehicleVisuals(); renderGarage(); save(); });
  $('swGlow').parentElement.addEventListener('click', () => { S.glow = !S.glow; applyVehicleVisuals(); renderGarage(); save(); });
}
function selectVehicle(i) {
  ensureAudio();
  if (i === S.vehicle && player) { renderGarage(); return; }
  S.vehicle = i;
  const old = player;
  player = buildVehicle(veh());
  player.position.copy(old.position);
  player.rotation.copy(old.rotation);
  scene.remove(old);
  old.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  scene.add(player);
  applyVehicleVisuals();
  refreshGauge(); refreshPill(); renderGarage(); save();
  toast(veh().icon + ' ' + veh().name + ' — ' + veh().hp + ' hp', 1300);
}

/* ============================================================
   UI — Settings
   ============================================================ */
const SETTING_TABS = ['Drive', 'Sound', 'Picture', 'Touch', 'Help'];
let activeTab = 0, selectedRow = 0;

function rowsFor(tab) {
  if (tab === 'Drive') return [
    { label: 'Road traffic', type: 'toggle', desc: 'Add passing cars and oncoming traffic.', get: () => S.traffic, set: (v) => { S.traffic = v; } },
    { label: 'Camera', type: 'step', desc: 'Drive ke time camera view. Quick change ke liye C dabao.', get: () => CAMERAS[S.camera], cycle: (d) => { S.camera = (S.camera + d + CAMERAS.length) % CAMERAS.length; } },
    { label: 'Speed & distance', type: 'step', desc: 'Speedometer aur distance ki unit badlo.', get: () => S.units, cycle: (d) => { S.units = S.units === 'km/h' ? 'mph' : 'km/h'; refreshGauge(); renderGarage(); } },
  ];
  if (tab === 'Sound') return [
    { label: 'Engine sound', type: 'toggle', desc: 'Engine ki awaaz on/off karo.', get: () => S.engineOn, set: (v) => { S.engineOn = v; } },
    { label: 'Engine volume', type: 'range', desc: 'Engine ki awaaz kitni tez ho.', get: () => S.engVol + '%', adjust: (d) => { S.engVol = clamp(S.engVol + d * 10, 0, 100); } },
    { label: 'Music', type: 'toggle', desc: 'Drive ke time halki si background music.', get: () => S.musicOn, set: (v) => { S.musicOn = v; ensureAudio(); setMusic(v); } },
    { label: 'Music volume', type: 'range', desc: 'Music ki awaaz kitni tez ho.', get: () => S.musicVol + '%', adjust: (d) => { S.musicVol = clamp(S.musicVol + d * 10, 0, 100); } },
    { label: 'Mute all', type: 'toggle', desc: 'Sari awaazein band karo.', get: () => S.muteAll, set: (v) => { S.muteAll = v; } },
  ];
  if (tab === 'Picture') return [
    { label: 'Graphics', type: 'step', desc: 'Choose a lower setting if the picture is not smooth.', get: () => S.graphics, cycle: (d) => { const opts = ['Auto', 'High', 'Low']; let i = opts.indexOf(S.graphics); S.graphics = opts[(i + d + 3) % 3]; autoDegraded = false; applyGraphics(); } },
    { label: 'Rain on lens', type: 'toggle', desc: 'Camera lens par baarish ki boondein dikhao.', get: () => S.rain, set: (v) => { S.rain = v; } },
    { label: 'Instruments', type: 'step', desc: 'Speedometer kitna dikhe — Full, Minimal ya Off.', get: () => S.instruments, cycle: (d) => { const opts = ['Full', 'Minimal', 'Off']; let i = opts.indexOf(S.instruments); S.instruments = opts[(i + d + 3) % 3]; } },
    { label: 'Fullscreen', type: 'toggle', desc: 'Poori screen par game khelo.', get: () => !!document.fullscreenElement, set: (v) => setFullscreen(v) },
  ];
  if (tab === 'Touch') return [
    { label: 'Touch controls', type: 'toggle', desc: 'Mobile par on-screen steering buttons dikhao.', get: () => S.touchControls, set: (v) => { S.touchControls = v; } },
    { label: 'Button size', type: 'step', desc: 'Touch buttons kitne bade hon.', get: () => S.touchSize, cycle: (d) => { const opts = ['Small', 'Normal', 'Large']; let i = opts.indexOf(S.touchSize); S.touchSize = opts[(i + d + 3) % 3]; applyTouchSize(); } },
    { label: 'Steering sensitivity', type: 'step', desc: 'Gaadi kitni jaldi mudti hai.', get: () => S.sensitivity, cycle: (d) => { const opts = ['Low', 'Normal', 'High']; let i = opts.indexOf(S.sensitivity); S.sensitivity = opts[(i + d + 3) % 3]; } },
  ];
  return [];
}

function renderSettings() {
  const tabsEl = $('settingsTabs');
  tabsEl.innerHTML = '';
  SETTING_TABS.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'settings-tab' + (i === activeTab ? ' active' : '');
    b.textContent = t;
    b.addEventListener('click', () => { activeTab = i; selectedRow = 0; ensureAudio(); renderSettings(); });
    tabsEl.appendChild(b);
  });

  const rowsEl = $('settingsRows');
  rowsEl.innerHTML = '';
  const tabName = SETTING_TABS[activeTab];
  if (tabName === 'Help') {
    rowsEl.innerHTML = '<div class="help-body"><table class="help-table">' +
      '<tr><td><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></td><td>Drive / brake / steering (arrow keys bhi)</td></tr>' +
      '<tr><td><kbd>Space</kbd></td><td>Handbrake</td></tr>' +
      '<tr><td><kbd>C</kbd></td><td>Camera change · Garage mein rotate</td></tr>' +
      '<tr><td><kbd>Esc</kbd> / <kbd>P</kbd></td><td>Pause menu</td></tr>' +
      '<tr><td><kbd>H</kbd></td><td>Horn bajao</td></tr>' +
      '<tr><td><kbd>Q</kbd> / <kbd>E</kbd></td><td>Settings category badlo</td></tr>' +
      '</table><p class="help-note">Traffic se takraane se speed kam ho jayegi. Door tak drive karke distance badhao! 🍁</p></div>';
    $('settingsDesc').textContent = 'Har key ka kaam yahan dekho.';
    return;
  }

  const rows = rowsFor(tabName);
  selectedRow = clamp(selectedRow, 0, rows.length - 1);
  rows.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'set-row' + (i === selectedRow ? ' selected' : '');
    const lab = document.createElement('span'); lab.className = 'set-label'; lab.textContent = r.label;
    row.appendChild(lab);
    if (r.type === 'toggle') {
      const sw = document.createElement('span');
      sw.className = 'switch' + (r.get() ? ' on' : '');
      sw.innerHTML = '<span class="knob"></span>';
      row.appendChild(sw);
    } else {
      const st = document.createElement('span'); st.className = 'stepper';
      const minus = document.createElement('button'); minus.className = 'step-btn'; minus.textContent = '−';
      const val = document.createElement('span'); val.className = 'step-val'; val.textContent = r.get();
      const plus = document.createElement('button'); plus.className = 'step-btn'; plus.textContent = '+';
      if (r.type === 'range' && ((S.engVol === 0 && r.label.includes('Engine')) || (S.musicVol === 0 && r.label.includes('Music')))) { minus.disabled = true; }
      minus.addEventListener('click', (e) => { e.stopPropagation(); adjustRow(-1); });
      plus.addEventListener('click', (e) => { e.stopPropagation(); adjustRow(1); });
      st.append(minus, val, plus);
      row.appendChild(st);
    }
    row.addEventListener('click', () => {
      ensureAudio();
      if (selectedRow !== i) { selectedRow = i; renderSettings(); return; }
      if (rows[i].type === 'toggle') adjustRow(1);
    });
    row.addEventListener('mouseenter', () => { if (selectedRow !== i) { selectedRow = i; renderSettings(); } });
    rowsEl.appendChild(row);
  });
  $('settingsDesc').textContent = rows[selectedRow] ? rows[selectedRow].desc : '';
}

function adjustRow(d) {
  const rows = rowsFor(SETTING_TABS[activeTab]);
  const r = rows[selectedRow];
  if (!r) return;
  ensureAudio();
  if (r.type === 'toggle') r.set(!r.get());
  else if (r.type === 'range') r.adjust(d);
  else r.cycle(d);
  save(); renderSettings(); showMode(); renderGarage();
}

function applyGraphics() {
  const g = S.graphics;
  if (g === 'Low') {
    renderer.setPixelRatio(1);
    sun.castShadow = false;
  } else {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    sun.castShadow = true;
  }
}
function applyTouchSize() {
  document.body.classList.remove('touch-small', 'touch-large');
  if (S.touchSize === 'Small') document.body.classList.add('touch-small');
  if (S.touchSize === 'Large') document.body.classList.add('touch-large');
}
function setFullscreen(on) {
  if (on) {
    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  } else if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}
document.addEventListener('fullscreenchange', () => { if (mode === 'settings') renderSettings(); });

/* ============================================================
   INPUT
   ============================================================ */
const keys = {};
const touch = { gas: false, brake: false, left: false, right: false };
function bindHold(id, prop) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); ensureAudio(); touch[prop] = true; };
  const off = (e) => { e.preventDefault(); touch[prop] = false; };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
}
bindHold('tGas', 'gas'); bindHold('tBrake', 'brake'); bindHold('tLeft', 'left'); bindHold('tRight', 'right');

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  ensureAudio();
  keys[e.code] = true;

  if (mode === 'driving') {
    if (e.code === 'Escape' || e.code === 'KeyP') openPause();
    else if (e.code === 'KeyC') { S.camera = (S.camera + 1) % CAMERAS.length; save(); toast('📷 Camera: ' + CAMERAS[S.camera], 900); }
    else if (e.code === 'KeyH') horn();
  } else if (mode === 'paused') {
    if (e.code === 'Escape' || e.code === 'KeyP') startDriving();
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { pauseFocus = (pauseFocus + 3) % 4; updatePauseCards(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { pauseFocus = (pauseFocus + 1) % 4; updatePauseCards(); }
    else if (e.code === 'Enter' || e.code === 'Space') pauseCardAction(document.querySelectorAll('.pause-card')[pauseFocus].dataset.act);
  } else if (mode === 'garage') {
    if (e.code === 'Escape' || e.code === 'KeyP') { mode = garageReturn; showMode(); }
    else if (e.code === 'ArrowLeft') { S.paint = (S.paint + PAINTS.length - 1) % PAINTS.length; applyVehicleVisuals(); renderGarage(); save(); }
    else if (e.code === 'ArrowRight') { S.paint = (S.paint + 1) % PAINTS.length; applyVehicleVisuals(); renderGarage(); save(); }
    else if (e.code === 'KeyC') garageRotate = !garageRotate;
    else if (e.code === 'Tab') { e.preventDefault(); selectVehicle((S.vehicle + 1) % VEHICLES.length); }
  } else if (mode === 'settings') {
    const rows = rowsFor(SETTING_TABS[activeTab]);
    if (e.code === 'Escape') backFromSettings();
    else if (e.code === 'KeyQ') { activeTab = (activeTab + SETTING_TABS.length - 1) % SETTING_TABS.length; selectedRow = 0; renderSettings(); }
    else if (e.code === 'KeyE') { activeTab = (activeTab + 1) % SETTING_TABS.length; selectedRow = 0; renderSettings(); }
    else if (e.code === 'ArrowUp') { selectedRow = (selectedRow + rows.length - 1) % Math.max(rows.length, 1); renderSettings(); }
    else if (e.code === 'ArrowDown') { selectedRow = (selectedRow + 1) % Math.max(rows.length, 1); renderSettings(); }
    else if (e.code === 'ArrowLeft') adjustRow(-1);
    else if (e.code === 'ArrowRight') adjustRow(1);
    else if (e.code === 'Enter' || e.code === 'Space') adjustRow(1);
  } else if (mode === 'menu') {
    if (e.code === 'Enter' || e.code === 'Space') startDriving();
  } else if (mode === 'help') {
    if (e.code === 'Escape') toMenu();
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('pointerdown', () => ensureAudio(), { once: false });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ============================================================
   GAME LOOP
   ============================================================ */
const clock = new THREE.Clock();
let fpsFrames = 0, fpsTime = 0;
const railX = 7.35;

function updateDriving(dt) {
  const up = keys.KeyW || keys.ArrowUp || touch.gas;
  const down = keys.KeyS || keys.ArrowDown || touch.brake;
  const left = keys.KeyA || keys.ArrowLeft || touch.left;
  const right = keys.KeyD || keys.ArrowRight || touch.right;
  const hand = keys.Space;
  const top = topMs();

  throttleVis = lerp(throttleVis, up ? 1 : 0, 1 - Math.exp(-dt * 8));
  if (up) speed += veh().accel * (1 - clamp(speed / top, 0, 1) * 0.92) * dt;
  if (down) {
    if (speed > 0.5) speed -= 11 * dt;
    else speed -= 4.5 * dt; // reverse
  }
  if (!up && !down) speed -= speed * 0.35 * dt + Math.sign(speed) * 0.4 * dt; // engine braking / roll
  if (hand) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 13 * dt);
  speed = clamp(speed, -9, top * 1.04);
  if (Math.abs(speed) < 0.05 && !up && !down) speed = 0;

  /* steering */
  const sensMap = { Low: 0.65, Normal: 1, High: 1.45 };
  const steerTarget = (left ? -1 : 0) + (right ? 1 : 0);
  steer = lerp(steer, steerTarget, 1 - Math.exp(-dt * 7));
  const speedFactor = clamp(Math.abs(speed) / 9, 0, 1);
  /* lateral speed grows with road speed; steering flips naturally in reverse */
  const latVel = steer * sensMap[S.sensitivity] * Math.min(Math.abs(speed) * 0.24, 6.5) * (speed < 0 ? -1 : 1);
  player.position.x += latVel * dt;
  if (Math.abs(player.position.x) > railX) {
    player.position.x = Math.sign(player.position.x) * railX;
    if (Math.abs(speed) > 8) { speed *= (1 - 0.5 * dt); shakeTime = Math.max(shakeTime, 0.12); }
  }

  player.position.z -= speed * dt;
  odo += Math.abs(speed) * dt;
  topSpeedSeen = Math.max(topSpeedSeen, Math.abs(speed));

  /* vehicle visuals */
  const u = player.userData;
  const dirSign = speed < 0 ? -1 : 1;
  u.wheels.forEach((w) => { w.rotation.x -= (speed * dt) / 0.34; });
  u.fronts.forEach((f) => { f.rotation.y = steer * 0.42; });
  player.rotation.y = lerp(player.rotation.y, -steer * 0.13 * dirSign, 1 - Math.exp(-dt * 6));
  player.rotation.z = lerp(player.rotation.z, -steer * 0.045 * speedFactor, 1 - Math.exp(-dt * 6));
  player.rotation.x = lerp(player.rotation.x, (down && speed > 1 ? -0.02 : 0) + (up ? 0.012 : 0), 1 - Math.exp(-dt * 5));
  if (u.rider) u.rider.rotation.z = -steer * 0.35;
  u.brakeMat.emissiveIntensity = (down || hand) ? 3.2 : 0.9;

  /* traffic collision */
  crashCooldown -= dt;
  if (S.traffic && crashCooldown <= 0 && Math.abs(speed) > 4) {
    for (const t of traffic) {
      const dz = t.mesh.position.z - player.position.z;
      const dx = t.mesh.position.x - player.position.x;
      const halfLen = (t.len + veh().len) / 2;
      if (Math.abs(dz) < halfLen * 0.92 && Math.abs(dx) < 1.75) {
        crashCooldown = 1.1; shakeTime = 0.4;
        speed *= 0.22;
        player.position.x += (dx >= 0 ? -1 : 1) * 1.1;
        player.position.x = clamp(player.position.x, -railX, railX);
        toast('💥 Crash! Speed kam ho gayi', 1100, true);
        crashSound();
        break;
      }
    }
  }
  return { latVel };
}

function updateWorld(dt) {
  const pz = player.position.z;
  segments.forEach((seg) => {
    if (seg.position.z - SEG_LEN / 2 > pz + 130) {
      let minZ = Infinity;
      segments.forEach((s2) => { minZ = Math.min(minZ, s2.position.z); });
      seg.position.z = minZ - SEG_LEN;
      randomizeSegment(seg);
    }
  });

  backdrop.position.z = pz;
  skyDome.position.copy(player.position);

  sun.position.set(player.position.x + 70, 95, pz - 55);
  sun.target.position.set(player.position.x, 0, pz - 30);
  sun.target.updateMatrixWorld();

  /* traffic movement */
  trafficGroup.visible = S.traffic;
  if (S.traffic) {
    traffic.forEach((t) => {
      t.mesh.position.z += (t.oncoming ? t.speed : -t.speed) * dt;
      t.mesh.userData.wheels.forEach((w) => { w.rotation.x -= ((t.oncoming ? -t.speed : t.speed) * dt) / 0.34; });
      const rel = t.mesh.position.z - pz;
      if (!t.oncoming && rel > 40) respawnTraffic(t, pz - 520);
      if (t.oncoming && rel < -720) respawnTraffic(t, pz - 520);
      if (rel > 500 || rel < -900) respawnTraffic(t, pz - 520);
    });
  }
}

function updateCamera(dt) {
  const p = player.position;
  let targetPos, lookAt;
  if (mode === 'menu') {
    menuAngle += dt * 0.12;
    targetPos = new THREE.Vector3(p.x + Math.sin(menuAngle) * 8.5, 2.4, p.z + Math.cos(menuAngle) * 8.5);
    lookAt = new THREE.Vector3(p.x, 0.8, p.z);
  } else if (mode === 'garage') {
    if (garageRotate) garageAngle += dt * 0.55;
    targetPos = new THREE.Vector3(p.x + Math.sin(garageAngle) * 8.2, 2.3, p.z + Math.cos(garageAngle) * 8.2);
    lookAt = new THREE.Vector3(p.x, 0.75, p.z - 0.3);
  } else if (mode === 'paused' || mode === 'settings' || mode === 'help') {
    const off = CAM_OFFSETS[S.camera];
    targetPos = new THREE.Vector3(p.x + off[0], off[1], p.z + off[2]);
    lookAt = new THREE.Vector3(p.x * 0.85, 1.0, p.z - 7);
  } else {
    const off = CAM_OFFSETS[S.camera];
    targetPos = new THREE.Vector3(p.x + off[0], off[1], p.z + off[2]);
    lookAt = new THREE.Vector3(p.x * 0.85, 1.0, p.z - 7);
    if (S.camera === 2) lookAt.set(p.x * 0.9, 0.9, p.z - 25); // Hood
  }
  const k = 1 - Math.exp(-dt * (mode === 'driving' ? 5.5 : 3.2));
  camPos.lerp(targetPos, k);
  camera.position.copy(camPos);
  if (shakeTime > 0) {
    shakeTime -= dt;
    camera.position.x += rand(-0.22, 0.22) * shakeTime * 2.4;
    camera.position.y += rand(-0.16, 0.16) * shakeTime * 2.4;
  }
  camera.lookAt(lookAt);

  const speedRatio = clamp(Math.abs(speed) / topMs(), 0, 1);
  const targetFov = mode === 'driving' ? 62 + speedRatio * 11 : 58;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 3));
    camera.updateProjectionMatrix();
  }
}
const CAM_OFFSETS = [
  [0, 3.1, 9.0],     // Chase
  [0, 1.9, 5.4],     // Near
  [0, 1.28, -1.1],   // Hood
  [0, 5.6, 13.5],    // Far
  [0, 21, 0.6],      // Top
];

function updateHUD() {
  const kmh = Math.abs(speed) * 3.6 * unitFactor();
  const disp = Math.round(kmh);
  $('speedVal').textContent = disp;
  $('speedValMini').textContent = disp;
  const ratio = clamp(Math.abs(speed) / topMs(), 0, 1);
  const angle = -120 + clamp(Math.abs(speed) * 3.6 * unitFactor() / gaugeMax, 0, 1) * 240;
  $('needle').setAttribute('transform', 'rotate(' + angle + ' 100 100)');

  /* fake gearbox: 5 gears, rpm cycles within each */
  let gear = 1, rpm;
  if (Math.abs(speed) < 0.2 && !keys.KeyW && !keys.ArrowUp) { gear = 0; rpm = 0.16 + throttleVis * 0.45; }
  else if (speed < -0.2) { gear = -1; rpm = 0.3 + ratio * 0.4; }
  else {
    const gProgress = ratio * 5;
    gear = clamp(Math.floor(gProgress) + 1, 1, 5);
    rpm = 0.22 + (gProgress % 1) * 0.72;
    if (ratio > 0.98) rpm = 0.94;
  }
  $('gearVal').textContent = gear === 0 ? 'N' : gear < 0 ? 'R' : 'D' + gear;
  $('rpmFill').style.width = (clamp(rpm, 0, 1) * 100).toFixed(1) + '%';
  $('odoChip').textContent = (odo / 1000).toFixed(2) + ' km';
  $('topChip').textContent = 'Top ' + Math.round(topSpeedSeen * 3.6 * unitFactor()) + ' ' + S.units;
  refreshPill();
  return clamp(rpm, 0.08, 1);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (mode === 'driving') {
    updateDriving(dt);
  } else {
    /* ease to a stop outside driving */
    speed = lerp(speed, 0, 1 - Math.exp(-dt * 2.2));
    if (Math.abs(speed) < 0.05) speed = 0;
    player.position.z -= speed * dt;
    odo += Math.abs(speed) * dt;
    const u = player.userData;
    u.wheels.forEach((w) => { w.rotation.x -= (speed * dt) / 0.34; });
    u.brakeMat.emissiveIntensity = 0.9;
  }

  updateWorld(dt);
  updateCamera(dt);

  let rpmRatio = 0.15;
  if (mode === 'driving') rpmRatio = updateHUD();
  else if (mode === 'paused' || mode === 'garage' || mode === 'settings') rpmRatio = 0.18;

  if (actx) updateAudio(mode === 'driving' ? rpmRatio : 0.18 + throttleVis * 0.3);

  /* Auto graphics: degrade gently if the device struggles */
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 3) {
    const fps = fpsFrames / fpsTime;
    if (S.graphics === 'Auto' && !autoDegraded && fps < 38 && mode === 'driving') {
      autoDegraded = true;
      renderer.setPixelRatio(1);
      toast('⚙ Graphics auto-adjusted for smoothness', 1600);
    }
    fpsFrames = 0; fpsTime = 0;
  }

  renderer.render(scene, camera);
}

/* ============================================================
   INIT
   ============================================================ */
buildGarageUI();
refreshGauge();
refreshPill();
renderGarage();
applyGraphics();
applyTouchSize();
showMode();
/* if the user had fullscreen on last time, reflect real state */
animate();
