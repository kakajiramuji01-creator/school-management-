import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ============================================================
   MIDNIGHT RACER — 7-Pillar Racing Engine (completed from the
   pasted snippet): realistic geometry, PBR, GI lighting,
   planar reflections, physics/animation, cinematic post,
   spatial audio + police heat chases. Forward direction: +Z.
   Screen-right is -X (camera behind the car looking +Z).
   ============================================================ */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/* ---------------- Settings ---------------- */
const SAVE_KEY = 'midnight-racer:v1';
const PAINTS = ['#0ea5e9', '#e11d48', '#84cc16', '#8b5cf6', '#f97316', '#e2e8f0', '#facc15'];
const CAMERAS = ['Chase', 'Near', 'Hood', 'Cinematic'];
let S = { color: 0, quality: 'Auto', camera: 0 };
try { Object.assign(S, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* fresh */ }
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} };
const TOP_SPEED = 64; // m/s ≈ 230 km/h

/* ---------------- State ---------------- */
let mode = 'menu'; // menu | driving | paused | busted
let speed = 0, prevSpeed = 0, accelSm = 0, steerSm = 0, throttleVis = 0;
let odo = 0, topSeen = 0, score = 0, nearMisses = 0;
let heatPts = 0, heatLevel = 0, infractionTimer = 99, bustTimer = 0, ramCooldown = 0, crashCooldown = 0;
let driftAmt = 0, speedRatioNow = 0, shakeTime = 0, cinematicIdx = 0, cinematicTimer = 0;
let autoStage = 0;
const camPos = new THREE.Vector3(-5, 3.4, -34);

/* ============================================================
   RENDERER / SCENE / CAMERA
   ============================================================ */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.info.autoReset = false;
$('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060811);
scene.fog = new THREE.FogExp2(0x060811, 0.0078);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 900);
camera.position.copy(camPos);

/* ---- Pillar 3: Global illumination (PMREM RoomEnvironment IBL) + lights ---- */
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();
} catch (e) { console.warn('PMREM env skipped:', e); }

scene.add(new THREE.HemisphereLight(0x3b82f6, 0x0f172a, 0.8));
const moonLight = new THREE.DirectionalLight(0x93c5fd, 2.2);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
moonLight.shadow.camera.near = 5;
moonLight.shadow.camera.far = 160;
moonLight.shadow.camera.left = -45; moonLight.shadow.camera.right = 45;
moonLight.shadow.camera.top = 45; moonLight.shadow.camera.bottom = -45;
moonLight.shadow.bias = -0.0005;
moonLight.shadow.normalBias = 0.03;
scene.add(moonLight); scene.add(moonLight.target);

/* ---- Post-processing chain (Pillar 6) ---- */
const composerRT = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, composerRT);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.65, 0.55, 0.55);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* ============================================================
   PROCEDURAL TEXTURES (Pillar 2: PBR albedo + roughness)
   ============================================================ */
function radialTexture(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}
const blobTex = radialTexture([[0, 'rgba(0,0,0,0.85)'], [0.55, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']]);
const glowTex = radialTexture([[0, 'rgba(255,255,255,0.95)'], [0.4, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
const smokeTex = radialTexture([[0, 'rgba(200,205,215,0.8)'], [0.6, 'rgba(180,185,195,0.35)'], [1, 'rgba(170,175,185,0)']], 64);

function createAsphaltTextures() {
  const size = 512;
  const cc = document.createElement('canvas'); cc.width = cc.height = size;
  const rc = document.createElement('canvas'); rc.width = rc.height = size;
  const g = cc.getContext('2d'), rg = rc.getContext('2d');
  g.fillStyle = '#14171f'; g.fillRect(0, 0, size, size);
  rg.fillStyle = '#707070'; rg.fillRect(0, 0, size, size);
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const v = 18 + Math.random() * 22;
    g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(x, y, 2, 2);
    const rv = 40 + Math.random() * 140;
    rg.fillStyle = `rgb(${rv},${rv},${rv})`; rg.fillRect(x, y, 3, 3);
  }
  for (let i = 0; i < 18; i++) {
    const rx = Math.random() * size, ry = Math.random() * size;
    const grad = rg.createRadialGradient(rx, ry, 5, rx, ry, 75);
    grad.addColorStop(0, 'rgba(15,15,15,0.85)');
    grad.addColorStop(1, 'rgba(120,120,120,0)');
    rg.fillStyle = grad; rg.fillRect(rx - 75, ry - 75, 150, 150);
  }
  // lane markings baked in: white edges + amber centre dashes
  g.fillStyle = '#e2e8f0';
  g.fillRect(16, 0, 8, size); g.fillRect(size - 24, 0, 8, size);
  g.fillStyle = '#f59e0b';
  for (let y = 0; y < size; y += 64) g.fillRect(size / 2 - 3, y, 6, 32);
  const map = new THREE.CanvasTexture(cc);
  const roughnessMap = new THREE.CanvasTexture(rc);
  [map, roughnessMap].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2.5); t.anisotropy = 8; });
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, roughnessMap };
}
const roadTex = createAsphaltTextures();

function buildingTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0e17'; g.fillRect(0, 0, 128, 256);
  for (let y = 8; y < 248; y += 16) for (let x = 8; x < 120; x += 16) {
    if (Math.random() < 0.42) {
      g.fillStyle = pick(['#ffd27a', '#ffe9b0', '#9fd8ff', '#ffb27a']);
      g.globalAlpha = rand(0.55, 1);
    } else { g.fillStyle = '#161c2c'; g.globalAlpha = 1; }
    g.fillRect(x, y, 9, 11);
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 3);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const winTex = buildingTexture();

/* ---------------- Materials ---------------- */
const M = {
  road: new THREE.MeshStandardMaterial({ map: roadTex.map, roughnessMap: roadTex.roughnessMap, bumpMap: roadTex.roughnessMap, bumpScale: 0.03, roughness: 0.55, metalness: 0.15, transparent: true, opacity: 0.82, envMapIntensity: 0.9 }),
  ground: new THREE.MeshStandardMaterial({ color: 0x070a12, roughness: 1, envMapIntensity: 0.2 }),
  sidewalk: new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.9, envMapIntensity: 0.35 }),
  pole: new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.5, metalness: 0.8, envMapIntensity: 0.8 }),
  lampHead: new THREE.MeshStandardMaterial({ color: 0xfff3cf, emissive: 0xffd9a0, emissiveIntensity: 3.2 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0a0f1c, metalness: 0.9, roughness: 0.07, clearcoat: 1, envMapIntensity: 1.7 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.15, metalness: 1, envMapIntensity: 1.6 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7, metalness: 0.3, envMapIntensity: 0.5 }),
  hub: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.25, metalness: 1, envMapIntensity: 1.4 }),
};
const buildingMats = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xffca7a, emissiveIntensity: 0.85, color: 0x8a93a8, roughness: 0.92, envMapIntensity: 0.25 }));
const skylineMat = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xbfd9ff, emissiveIntensity: 0.5, color: 0x39415a, roughness: 1 });

function box(w, h, d, mat, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m;
}
function rbox(w, h, d, r, mat, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m;
}
function makeBlob(w, l, opacity = 0.45) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2; return m;
}
function makeWheel(r, w) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 22), M.tire);
  tire.rotation.z = Math.PI / 2; tire.castShadow = true; g.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.03, 14), M.hub);
  hub.rotation.z = Math.PI / 2; g.add(hub);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.68, r * 0.68, w * 0.45, 18), M.chrome);
  disc.rotation.z = Math.PI / 2; g.add(disc);
  for (let i = 0; i < 5; i++) {
    const sp = box(w + 0.04, r * 0.95, r * 0.2, M.hub);
    sp.rotation.x = (i / 5) * Math.PI * 2; g.add(sp);
  }
  return g;
}

/* ============================================================
   Pillar 1/5: HERO CAR (completed from the snippet) + suspension
   Car front faces +Z (their convention).
   ============================================================ */
function buildHeroCar() {
  const carGroup = new THREE.Group();
  const chassis = new THREE.Group();
  carGroup.add(chassis);

  const bodyMat = new THREE.MeshPhysicalMaterial({ color: PAINTS[S.color], metalness: 0.85, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 });

  const lowerBody = rbox(2.0, 0.55, 4.4, 0.12, bodyMat, 0, 0.55, 0, true); chassis.add(lowerBody);
  const nose = rbox(1.9, 0.28, 0.95, 0.09, bodyMat, 0, 0.47, 2.0, true); nose.rotation.x = 0.12; chassis.add(nose);
  const cabin = rbox(1.65, 0.48, 2.2, 0.12, M.glass, 0, 1.02, -0.2, true); chassis.add(cabin);
  const roof = rbox(1.55, 0.08, 1.5, 0.04, bodyMat, 0, 1.27, -0.25, true); chassis.add(roof);
  // rear spoiler
  [-1, 1].forEach((s) => chassis.add(box(0.08, 0.26, 0.1, M.pole, s * 0.6, 0.95, -2.05)));
  const wing = rbox(1.75, 0.06, 0.42, 0.03, bodyMat, 0, 1.1, -2.12, true); wing.rotation.x = -0.08; chassis.add(wing);
  chassis.add(box(1.9, 0.18, 0.14, M.pole, 0, 0.32, -2.24)); // rear valance

  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 5 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff0033, emissive: 0xff1144, emissiveIntensity: 3.5 });
  [-0.72, 0.72].forEach((x) => chassis.add(box(0.38, 0.12, 0.08, headMat, x, 0.62, 2.21)));
  chassis.add(box(1.85, 0.1, 0.08, tailMat, 0, 0.68, -2.21)); // tail bar

  // real headlight spotlights
  [-0.7, 0.7].forEach((x) => {
    const spot = new THREE.SpotLight(0xe0f2fe, 45, 55, Math.PI / 5, 0.5, 1.2);
    spot.position.set(x, 0.7, 2.2);
    spot.target.position.set(x * 1.3, 0.1, 20);
    chassis.add(spot, spot.target);
  });

  // exhausts
  [-0.55, 0.55].forEach((x) => {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.3, 10), M.chrome);
    ex.rotation.x = Math.PI / 2; ex.position.set(x, 0.26, -2.28); chassis.add(ex);
  });

  // wheels (front pair on steering pivots)
  const wheels = [], fronts = [];
  [[-0.98, 1.35], [0.98, 1.35], [-0.98, -1.35], [0.98, -1.35]].forEach(([x, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.38, z);
    const w = makeWheel(0.38, 0.28);
    pivot.add(w); carGroup.add(pivot);
    wheels.push(w); if (z > 0) fronts.push(pivot);
  });

  // neon underglow + contact blob
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.0), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x22d3ee, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.045; glow.renderOrder = 3; carGroup.add(glow);
  const blob = makeBlob(2.6, 5.0, 0.4); blob.position.y = 0.03; carGroup.add(blob);

  carGroup.userData = { bodyMat, chassis, wheels, fronts, tailMat, len: 4.4 };
  return carGroup;
}
const player = buildHeroCar();
player.position.set(-5, 0, 0);
scene.add(player);

/* ---------------- Traffic & police vehicle builders ---------------- */
function simpleCar(colorHex, len, isPolice = false) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.6, roughness: 0.35, envMapIntensity: 0.9 });
  const body = rbox(1.9, 0.55, len, 0.12, paint, 0, 0.55, 0, true); g.add(body);
  const cab = rbox(1.6, 0.46, len * 0.44, 0.1, M.glass, 0, 1.0, -len * 0.04, true); g.add(cab);
  if (isPolice) {
    const stripe = box(1.94, 0.22, len * 0.9, new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.4, metalness: 0.3, envMapIntensity: 0.8 }), 0, 0.62, 0);
    g.add(stripe);
  }
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 4 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff0022, emissive: 0xff1144, emissiveIntensity: 3 });
  [-0.6, 0.6].forEach((x) => g.add(box(0.36, 0.12, 0.07, headMat, x, 0.6, len / 2 + 0.01)));
  [-0.6, 0.6].forEach((x) => g.add(box(0.36, 0.12, 0.07, tailMat, x, 0.62, -len / 2 - 0.01)));
  const wheels = [];
  [[-0.9, len * 0.32], [0.9, len * 0.32], [-0.9, -len * 0.32], [0.9, -len * 0.32]].forEach(([x, z]) => {
    const w = makeWheel(0.34, 0.24); w.position.set(x, 0.34, z); g.add(w); wheels.push(w);
  });
  const blob = makeBlob(2.5, len + 0.8, 0.38); blob.position.y = 0.028; g.add(blob);
  g.userData = { wheels, len, headMat, tailMat, paint };
  return g;
}

function buildPoliceBar(g) {
  const bar = new THREE.Group();
  bar.add(box(1.25, 0.09, 0.34, M.pole, 0, 0, 0));
  const matR = new THREE.MeshStandardMaterial({ color: 0x330008, emissive: 0xff2244, emissiveIntensity: 0.3 });
  const matB = new THREE.MeshStandardMaterial({ color: 0x000833, emissive: 0x2255ff, emissiveIntensity: 0.3 });
  bar.add(box(0.58, 0.13, 0.3, matR, -0.32, 0.1, 0));
  bar.add(box(0.58, 0.13, 0.3, matB, 0.32, 0.1, 0));
  bar.position.set(0, 1.3, -0.1);
  g.add(bar);
  const light = new THREE.PointLight(0xff2244, 0, 32, 1.6);
  light.position.set(0, 1.7, -0.1);
  g.add(light);
  g.userData.matR = matR; g.userData.matB = matB; g.userData.sirenLight = light;
  return g;
}

/* ---------------- Traffic ---------------- */
const traffic = [];
const trafficColors = [0x8a93a6, 0x7496b8, 0xb8b0a0, 0x9c7a5a, 0x7d8f6a, 0x706a8a, 0xa66a4a, 0x5f7d8c, 0xc0b49a, 0x8c6a7d, 0x64748b, 0x7f1d1d];
for (let i = 0; i < 12; i++) {
  const truck = i % 5 === 4;
  const len = truck ? 6.4 : rand(4.2, 4.9);
  const mesh = simpleCar(pick(trafficColors), len);
  if (truck) {
    const cargo = rbox(2.1, 1.9, len - 1.6, 0.06, new THREE.MeshStandardMaterial({ color: 0xd6dae2, roughness: 0.6, metalness: 0.4, envMapIntensity: 0.7 }), 0, 1.45, -len * 0.16, true);
    mesh.add(cargo);
  }
  scene.add(mesh);
  traffic.push({ mesh, len, oncoming: false, speed: 0, laneX: 0, prevRel: 0 });
}
function respawnTraffic(t, ahead = false) {
  t.oncoming = Math.random() < 0.32;
  t.laneX = t.oncoming ? pick([3.1, 6.8]) : pick([-3.1, -6.8]);
  t.speed = t.oncoming ? rand(16, 24) : rand(13, 21);
  const z = ahead ? player.position.z + rand(230, 430) : player.position.z + rand(150, 650);
  t.mesh.position.set(t.laneX, 0, z);
  t.mesh.rotation.y = t.oncoming ? Math.PI : 0;
  t.prevRel = z - player.position.z;
}
traffic.forEach((t) => respawnTraffic(t));

/* ---------------- Police ---------------- */
const policeMesh = buildPoliceBar(simpleCar(0x0b0d12, 4.7, true));
policeMesh.visible = false;
scene.add(policeMesh);
const police = { mesh: policeMesh, active: false, speed: 0, x: 0, z: 0, ramCd: 0, levelWhenSpawned: 0 };
function spawnPolice() {
  police.active = true;
  police.levelWhenSpawned = heatLevel;
  policeMesh.visible = true;
  police.speed = Math.max(speed + 4, 14);
  police.x = clamp(player.position.x, -9, 9);
  police.z = player.position.z - 48;
  policeMesh.position.set(police.x, 0, police.z);
  toast('🚔 POLICE INBOUND — HEAT ' + heatLevel, 1800, true);
}
function despawnPolice(escaped) {
  police.active = false;
  policeMesh.visible = false;
  if (escaped && police.levelWhenSpawned > 0) {
    const bonus = 250 * police.levelWhenSpawned;
    score += bonus;
    toast('🏆 ESCAPED! +' + bonus, 1800);
  }
}

/* ============================================================
   WORLD — night city segments (road + sidewalks + buildings + lamps)
   ============================================================ */
const SEG_LEN = 50, SEG_COUNT = 18, ROAD_W = 22;
const segments = [];
const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1); unitBoxGeo.translate(0, 0.5, 0);

function makeBuilding() {
  const m = new THREE.Mesh(unitBoxGeo, pick(buildingMats));
  m.castShadow = false; m.receiveShadow = false;
  return m;
}
function randomizeBuilding(b) {
  const side = Math.random() < 0.5 ? -1 : 1;
  const near = Math.random() < 0.65;
  b.position.set(side * (near ? rand(16.5, 24) : rand(27, 42)), 0, rand(-SEG_LEN / 2, SEG_LEN / 2));
  b.scale.set(rand(7, 13), rand(9, 34), rand(7, 13));
  b.rotation.y = pick([0, Math.PI / 2]) + rand(-0.06, 0.06);
  b.material = pick(buildingMats);
}
function makeLamp(side, z) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.6, 8), M.pole);
  pole.position.y = 2.8; g.add(pole);
  const arm = box(1.7, 0.08, 0.08, M.pole, -side * 0.8, 5.55, 0); g.add(arm);
  g.add(box(0.55, 0.12, 0.26, M.lampHead, -side * 1.55, 5.5, 0));
  g.position.set(side * 12.3, 0, z);
  return g;
}
function makeSegment() {
  const seg = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, SEG_LEN), M.ground);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.08; ground.receiveShadow = true; seg.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, SEG_LEN), M.road);
  road.rotation.x = -Math.PI / 2; road.receiveShadow = true; seg.add(road);
  [-1, 1].forEach((s) => seg.add(box(3.2, 0.18, SEG_LEN, M.sidewalk, s * 12.6, 0.09, 0)));
  const buildings = [];
  for (let i = 0; i < 5; i++) { const b = makeBuilding(); randomizeBuilding(b); seg.add(b); buildings.push(b); }
  seg.add(makeLamp(-1, -SEG_LEN / 4));
  seg.add(makeLamp(1, SEG_LEN / 4));
  seg.userData.buildings = buildings;
  return seg;
}
function randomizeSegment(seg) { seg.userData.buildings.forEach(randomizeBuilding); }
for (let i = 0; i < SEG_COUNT; i++) {
  const seg = makeSegment();
  seg.position.z = -60 + i * SEG_LEN;
  scene.add(seg); segments.push(seg);
}

/* backdrop: starfield + moon + far skyline (follows the player) */
const backdrop = new THREE.Group();
{
  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) {
    const az = rand(0, Math.PI * 2), el = rand(0.12, 1.35), r = 420;
    sp[i * 3] = Math.cos(az) * Math.cos(el) * r;
    sp[i * 3 + 1] = Math.sin(el) * r;
    sp[i * 3 + 2] = Math.sin(az) * Math.cos(el) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  backdrop.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe4ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xdbeafe, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  moon.scale.set(85, 85, 1); moon.position.set(120, 115, 430); backdrop.add(moon);
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const b = new THREE.Mesh(unitBoxGeo, skylineMat);
    b.scale.set(rand(14, 26), rand(28, 72), rand(14, 26));
    b.position.set(side * rand(58, 105), 0, rand(-80, 520));
    backdrop.add(b);
  }
}
scene.add(backdrop);

/* ---- Pillar 4: planar reflector UNDER the transparent PBR asphalt ---- */
const reflector = new Reflector(new THREE.PlaneGeometry(ROAD_W, 560), {
  clipBias: 0.003,
  textureWidth: Math.round(1024 * Math.min(devicePixelRatio, 1.5)),
  textureHeight: Math.round(1024 * Math.min(devicePixelRatio, 1.5)),
  color: 0x4a5468,
});
reflector.rotation.x = -Math.PI / 2;
reflector.position.y = -0.02;
scene.add(reflector);

/* ============================================================
   PARTICLES — drift smoke + crash sparks
   ============================================================ */
const smokePool = [];
for (let i = 0; i < 26; i++) {
  const mat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false });
  const spr = new THREE.Sprite(mat);
  spr.visible = false; spr.scale.set(0.7, 0.7, 1);
  scene.add(spr);
  smokePool.push({ spr, life: 0, max: 1, vel: new THREE.Vector3() });
}
let smokeTimer = 0;
function spawnSmoke(x, y, z) {
  const p = smokePool.find((s) => s.life <= 0);
  if (!p) return;
  p.life = 0.001; p.max = rand(0.6, 1.1);
  p.spr.visible = true;
  p.spr.position.set(x + rand(-0.2, 0.2), y, z + rand(-0.2, 0.2));
  p.vel.set(rand(-0.5, 0.5), rand(0.7, 1.4), rand(-3.2, -1.8));
}
function updateSmoke(dt) {
  smokePool.forEach((p) => {
    if (p.life <= 0) return;
    p.life += dt;
    const t = p.life / p.max;
    if (t >= 1) { p.life = 0; p.spr.visible = false; return; }
    p.spr.position.addScaledVector(p.vel, dt);
    const sc = 0.7 + t * 2.6;
    p.spr.scale.set(sc, sc, 1);
    p.spr.material.opacity = 0.5 * (1 - t) * Math.min(1, t / 0.12);
  });
}
const SPARK_N = 80;
const sparkPos = new Float32Array(SPARK_N * 3);
const sparkVel = new Float32Array(SPARK_N * 3);
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
const sparkMat = new THREE.PointsMaterial({ color: 0xffb347, size: 0.16, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
sparkPoints.frustumCulled = false;
scene.add(sparkPoints);
let sparkLife = 0;
function spawnSparks(x, y, z) {
  for (let i = 0; i < SPARK_N; i++) {
    sparkPos[i * 3] = x; sparkPos[i * 3 + 1] = y; sparkPos[i * 3 + 2] = z;
    const a = rand(0, Math.PI * 2), e = rand(-0.3, 1.2), sp = rand(3, 11);
    sparkVel[i * 3] = Math.cos(a) * sp; sparkVel[i * 3 + 1] = Math.sin(e) * sp + 2; sparkVel[i * 3 + 2] = Math.sin(a) * sp * 0.6;
  }
  sparkLife = 1;
  sparkGeo.attributes.position.needsUpdate = true;
}
function updateSparks(dt) {
  if (sparkLife <= 0) { sparkMat.opacity = 0; return; }
  sparkLife -= dt * 1.3;
  for (let i = 0; i < SPARK_N; i++) {
    sparkVel[i * 3 + 1] -= 13 * dt;
    sparkPos[i * 3] += sparkVel[i * 3] * dt;
    sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
    sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
    if (sparkPos[i * 3 + 1] < 0.04) { sparkPos[i * 3 + 1] = 0.04; sparkVel[i * 3 + 1] *= -0.45; }
  }
  sparkMat.opacity = clamp(sparkLife, 0, 1);
  sparkGeo.attributes.position.needsUpdate = true;
}

/* ============================================================
   Pillar 7 (audio): SPATIAL AUDIO — real 3D panners.
   Engine/wind/skid are cabin sounds; traffic & siren are
   positioned in 3D space around the listener (the car).
   ============================================================ */
let actx = null, master = null, engOsc = null, engOsc2 = null, engGain = null, engFilter = null;
let windGain = null, skidGain = null, sirenGain = null, sirenPan = null, noiseBuf = null;
let audioOn = false;
const trafficVoices = [];
function makeNoiseBuffer() {
  const len = actx.sampleRate * 2;
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.6 + last * 2.2; }
  return buf;
}
function makePanner(refDist = 7) {
  const p = actx.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'inverse';
  p.refDistance = refDist;
  p.rolloffFactor = 1.1;
  p.connect(master);
  return p;
}
function ensureAudio() {
  if (actx) { if (actx.state === 'suspended' && audioOn) actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = 0.9;
    const comp = actx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    master.connect(comp); comp.connect(actx.destination);
    noiseBuf = makeNoiseBuffer();
    // listener faces +Z (direction of travel), up +Y
    const L = actx.listener;
    const setL = (fn, v) => { if (typeof fn === 'function') fn.call(L, v); else if (L.positionX) L.positionX.value = v; };
    if (L.positionX) { L.positionX.value = player.position.x; L.positionY.value = 1.1; L.positionZ.value = player.position.z; L.forwardX.value = 0; L.forwardY.value = 0; L.forwardZ.value = 1; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    // engine
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth';
    engOsc2 = actx.createOscillator(); engOsc2.type = 'square';
    engFilter = actx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 480;
    engGain = actx.createGain(); engGain.gain.value = 0;
    engOsc.connect(engFilter); engOsc2.connect(engFilter); engFilter.connect(engGain); engGain.connect(master);
    engOsc.start(); engOsc2.start();
    // wind
    const wSrc = actx.createBufferSource(); wSrc.buffer = noiseBuf; wSrc.loop = true;
    const wF = actx.createBiquadFilter(); wF.type = 'lowpass'; wF.frequency.value = 520;
    windGain = actx.createGain(); windGain.gain.value = 0;
    wSrc.connect(wF); wF.connect(windGain); windGain.connect(master); wSrc.start();
    // skid
    const sSrc = actx.createBufferSource(); sSrc.buffer = noiseBuf; sSrc.loop = true; sSrc.playbackRate.value = 1.6;
    const sF = actx.createBiquadFilter(); sF.type = 'bandpass'; sF.frequency.value = 900; sF.Q.value = 2.4;
    skidGain = actx.createGain(); skidGain.gain.value = 0;
    sSrc.connect(sF); sF.connect(skidGain); skidGain.connect(master); sSrc.start();
    // siren (two-tone via LFO) through a 3D panner that follows the police car
    const siren = actx.createOscillator(); siren.type = 'square'; siren.frequency.value = 800;
    const lfo = actx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 0.55;
    const lfoGain = actx.createGain(); lfoGain.gain.value = 165;
    lfo.connect(lfoGain); lfoGain.connect(siren.frequency);
    sirenPan = makePanner(9);
    sirenGain = actx.createGain(); sirenGain.gain.value = 0;
    siren.connect(sirenGain); sirenGain.connect(sirenPan);
    siren.start(); lfo.start();
    // pooled spatial traffic voices (engine hums positioned in 3D)
    for (let i = 0; i < 3; i++) {
      const src = actx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = rand(0.85, 1.1);
      const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 620; bp.Q.value = 0.9;
      const g = actx.createGain(); g.gain.value = 0;
      const pan = makePanner(6);
      src.connect(bp); bp.connect(g); g.connect(pan); src.start();
      trafficVoices.push({ pan, gain: g, bp, assigned: null });
    }
    audioOn = true;
  } catch (e) { actx = null; }
}
function setPanPos(pan, x, y, z) {
  const t = actx.currentTime;
  if (pan.positionX) {
    pan.positionX.setTargetAtTime(x, t, 0.05);
    pan.positionY.setTargetAtTime(y, t, 0.05);
    pan.positionZ.setTargetAtTime(z, t, 0.05);
  } else if (pan.setPosition) pan.setPosition(x, y, z);
}
function updateAudio(rpmRatio) {
  if (!actx || !engOsc) return;
  const t = actx.currentTime;
  const f = 50 + rpmRatio * 190;
  engOsc.frequency.setTargetAtTime(f, t, 0.06);
  engOsc2.frequency.setTargetAtTime(f * 0.5 + 2, t, 0.06);
  engFilter.frequency.setTargetAtTime(320 + rpmRatio * 1150, t, 0.08);
  engGain.gain.setTargetAtTime(mode === 'menu' ? 0 : 0.085, t, 0.1);
  if (windGain) windGain.gain.setTargetAtTime(speedRatioNow * speedRatioNow * 0.13, t, 0.15);
  if (skidGain) skidGain.gain.setTargetAtTime(driftAmt * 0.08, t, 0.06);
  // listener follows the car
  const L = actx.listener;
  if (L.positionX) {
    L.positionX.setTargetAtTime(player.position.x, t, 0.05);
    L.positionY.setTargetAtTime(1.1, t, 0.05);
    L.positionZ.setTargetAtTime(player.position.z, t, 0.05);
  }
  // siren follows police in 3D
  if (sirenPan && sirenGain) {
    const dist = police.active ? Math.hypot(player.position.x - police.x, player.position.z - police.z) : 999;
    setPanPos(sirenPan, police.x, 1.6, police.z);
    sirenGain.gain.setTargetAtTime(police.active ? clamp(30 / Math.max(dist, 1), 0, 1) * 0.14 : 0, t, 0.1);
  }
  // nearest traffic cars get the 3D voices
  if (trafficVoices.length) {
    const near = traffic.filter((c) => Math.abs(c.mesh.position.z - player.position.z) < 80)
      .sort((a, b) => Math.abs(a.mesh.position.z - player.position.z) - Math.abs(b.mesh.position.z - player.position.z)).slice(0, 3);
    trafficVoices.forEach((v, i) => {
      const c = near[i];
      if (c) {
        setPanPos(v.pan, c.mesh.position.x, 0.8, c.mesh.position.z);
        const d = Math.max(Math.abs(c.mesh.position.z - player.position.z), 4);
        v.gain.gain.setTargetAtTime(clamp(16 / d, 0, 1) * 0.2, t, 0.08);
        v.bp.frequency.setTargetAtTime(420 + c.speed * 16, t, 0.1);
      } else v.gain.gain.setTargetAtTime(0, t, 0.08);
    });
  }
}
function horn() {
  ensureAudio(); if (!actx || !audioOn) return;
  [370, 466].forEach((fq) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square'; o.frequency.value = fq;
    g.gain.setValueAtTime(0.07, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.35);
    o.connect(g); g.connect(master || actx.destination); o.start(); o.stop(actx.currentTime + 0.38);
  });
}
function crashSound() {
  if (!actx || !audioOn) return;
  const len = Math.floor(actx.sampleRate * 0.2);
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = actx.createBufferSource(); src.buffer = buf;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 750;
  const g = actx.createGain(); g.gain.value = 0.3;
  src.connect(f); f.connect(g); g.connect(master || actx.destination); src.start();
}
function bustSting() {
  if (!actx || !audioOn) return;
  [660, 440].forEach((fq, i) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square'; o.frequency.value = fq;
    const t0 = actx.currentTime + i * 0.22;
    g.gain.setValueAtTime(0.09, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.4);
    o.connect(g); g.connect(master || actx.destination); o.start(t0); o.stop(t0 + 0.45);
  });
}
$('audio-btn').addEventListener('click', () => {
  if (!actx) { ensureAudio(); audioOn = true; }
  else if (audioOn) { actx.suspend(); audioOn = false; }
  else { actx.resume(); audioOn = true; }
  $('audio-btn').textContent = audioOn ? '🔇 Spatial Audio ON' : '🔊 Enable Spatial Audio';
  $('audio-btn').classList.toggle('on', audioOn);
});

/* ============================================================
   UI — toast, modes, start/pause/busted
   ============================================================ */
let toastTimer = null;
function toast(text, ms = 1500, warn = false) {
  const t = $('toast');
  t.textContent = text;
  t.classList.toggle('warn', warn);
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
const touch = { gas: false, brake: false, left: false, right: false };
function showMode() {
  $('startScreen').classList.toggle('hidden', mode !== 'menu');
  $('pauseOverlay').classList.toggle('hidden', mode !== 'paused');
  $('bustedOverlay').classList.toggle('hidden', mode !== 'busted');
  $('hud').classList.toggle('hidden', !(mode === 'driving' || mode === 'paused'));
  $('controls-hint').classList.toggle('hidden', mode !== 'driving');
  const touchVisible = mode === 'driving' && (('ontouchstart' in window) || innerWidth < 760);
  $('touchControls').classList.toggle('hidden', !touchVisible);
}
function resetRun() {
  speed = 0; prevSpeed = 0; steerSm = 0; heatPts = 0; heatLevel = 0; bustTimer = 0;
  score = 0; nearMisses = 0; odo = 0; topSeen = 0; infractionTimer = 99;
  police.active = false; policeMesh.visible = false;
}
function startDriving() {
  ensureAudio();
  if (actx && !audioOn) { actx.resume(); audioOn = true; $('audio-btn').textContent = '🔇 Spatial Audio ON'; $('audio-btn').classList.add('on'); }
  mode = 'driving';
  showMode();
  toast('🏁 Chalao! Heat se bacho 🚔', 1600);
}
$('btnDrive').addEventListener('click', startDriving);
$('btnResume').addEventListener('click', () => { mode = 'driving'; showMode(); });
$('btnRestartP').addEventListener('click', () => { resetRun(); mode = 'driving'; showMode(); toast('⟲ New run!', 1200); });
$('btnRestartB').addEventListener('click', () => { resetRun(); mode = 'driving'; showMode(); toast('🏎💨 Dobara try karo — is baar escape!', 1600); });
$('btnMenuP').addEventListener('click', () => { resetRun(); mode = 'menu'; showMode(); });
$('btnMenuB').addEventListener('click', () => { resetRun(); mode = 'menu'; showMode(); });

function buildSwatches() {
  const wrap = $('swatches'); wrap.innerHTML = '';
  PAINTS.forEach((hex, i) => {
    const b = document.createElement('button');
    b.className = 'swatch' + (i === S.color ? ' selected' : '');
    b.style.background = 'radial-gradient(circle at 32% 30%, ' + hex + 'ee, ' + hex + ' 65%)';
    b.title = hex;
    b.addEventListener('click', () => {
      S.color = i;
      player.userData.bodyMat.color.set(PAINTS[i]);
      document.querySelectorAll('.swatch').forEach((el, j) => el.classList.toggle('selected', j === i));
      save();
    });
    wrap.appendChild(b);
  });
}
function buildQualityPills() {
  document.querySelectorAll('#qualityPills .qpill').forEach((b) => {
    b.classList.toggle('active', b.dataset.q === S.quality);
    b.addEventListener('click', () => {
      S.quality = b.dataset.q; autoStage = 0;
      document.querySelectorAll('#qualityPills .qpill').forEach((el) => el.classList.toggle('active', el.dataset.q === S.quality));
      applyQuality(); save();
    });
  });
}

/* ============================================================
   INPUT
   ============================================================ */
const keys = {};
function bindHold(id, prop) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); touch[prop] = true; };
  const off = (e) => { e.preventDefault(); touch[prop] = false; };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
}
bindHold('tGas', 'gas'); bindHold('tBrake', 'brake'); bindHold('tLeft', 'left'); bindHold('tRight', 'right');
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (mode === 'driving') { mode = 'paused'; showMode(); }
    else if (mode === 'paused') { mode = 'driving'; showMode(); }
  } else if (mode === 'driving') {
    if (e.code === 'KeyC') { S.camera = (S.camera + 1) % CAMERAS.length; save(); toast('📷 ' + CAMERAS[S.camera], 900); }
    else if (e.code === 'KeyH') horn();
  } else if (mode === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
    startDriving();
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

/* ============================================================
   GAMEPLAY — physics, heat, police AI
   ============================================================ */
const HEAT_THRESHOLDS = [0, 50, 140, 240, 360, 500];
function heatFromPts() {
  let lvl = 0;
  HEAT_THRESHOLDS.forEach((th, i) => { if (heatPts >= th) lvl = i; });
  return Math.min(lvl, 5);
}
function addHeat(pts) {
  const before = heatLevel;
  heatPts = clamp(heatPts + pts, 0, 560);
  infractionTimer = 0;
  heatLevel = heatFromPts();
  if (heatLevel > before) {
    toast('🚔 HEAT LEVEL ' + heatLevel + ' ' + '★'.repeat(heatLevel), 1700, true);
    if (heatLevel >= 1 && !police.active && mode === 'driving') spawnPolice();
  }
}

function updateDriving(dt) {
  const up = keys.KeyW || keys.ArrowUp || touch.gas;
  const down = keys.KeyS || keys.ArrowDown || touch.brake;
  const left = keys.KeyA || keys.ArrowLeft || touch.left;
  const right = keys.KeyD || keys.ArrowRight || touch.right;
  const hand = keys.Space;

  throttleVis = lerp(throttleVis, up ? 1 : 0, 1 - Math.exp(-dt * 8));
  if (up) speed += 10.5 * (1 - clamp(speed / TOP_SPEED, 0, 1) * 0.88) * dt;
  if (down) speed += (speed > 0.5 ? -11 : -4.5) * dt;
  if (!up && !down) speed -= speed * 0.3 * dt + Math.sign(speed) * 0.35 * dt;
  if (hand) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 13 * dt);
  speed = clamp(speed, -9, TOP_SPEED * 1.03);
  if (Math.abs(speed) < 0.05 && !up && !down) speed = 0;

  /* steering: D = screen-right = -X */
  const steerIn = (right ? 1 : 0) - (left ? 1 : 0);
  steerSm = lerp(steerSm, steerIn, 1 - Math.exp(-dt * 7));
  speedRatioNow = clamp(Math.abs(speed) / TOP_SPEED, 0, 1);
  const latCap = lerp(6.5, 3.1, speedRatioNow);
  const latVel = -steerSm * Math.min(Math.abs(speed) * 0.22, latCap) * (speed < 0 ? -1 : 1);
  player.position.x += latVel * dt;

  /* road edges are solid */
  if (Math.abs(player.position.x) > 9.9) {
    player.position.x = Math.sign(player.position.x) * 9.9;
    if (Math.abs(speed) > 8) { speed *= (1 - 0.6 * dt); shakeTime = Math.max(shakeTime, 0.14); }
  }

  player.position.z += speed * dt;
  odo += Math.abs(speed) * dt;
  topSeen = Math.max(topSeen, Math.abs(speed));
  score += Math.abs(speed) * dt * 0.35;

  /* drift state */
  const driftTarget = (hand && Math.abs(speed) > 9) ? 1 : (Math.abs(steerSm) > 0.65 && speedRatioNow > 0.55 ? 0.45 : 0);
  driftAmt = lerp(driftAmt, driftTarget, 1 - Math.exp(-dt * 6));

  /* vehicle visuals + suspension */
  const u = player.userData;
  const accel = dt > 0 ? (speed - prevSpeed) / dt : 0;
  accelSm = lerp(accelSm, accel, 1 - Math.exp(-dt * 5));
  prevSpeed = speed;
  const dirSign = speed < 0 ? -1 : 1;
  u.wheels.forEach((w) => { w.rotation.x += (speed * dt) / 0.38; });
  u.fronts.forEach((f) => { f.rotation.y = -steerSm * 0.42 * dirSign; });
  player.rotation.y = lerp(player.rotation.y, (-steerSm * 0.14 - driftAmt * steerSm * 0.22) * dirSign, 1 - Math.exp(-dt * 6));
  u.chassis.rotation.x = lerp(u.chassis.rotation.x, clamp(-accelSm * 0.007, -0.07, 0.055), 1 - Math.exp(-dt * 7));
  u.chassis.rotation.z = lerp(u.chassis.rotation.z, steerSm * 0.045 * speedRatioNow * dirSign + driftAmt * steerSm * 0.05, 1 - Math.exp(-dt * 7));
  u.chassis.position.y = Math.sin(player.position.z * 0.4) * 0.012 * speedRatioNow;
  u.tailMat.emissiveIntensity = (down || hand) ? 10 : 3.5;

  /* drift smoke */
  smokeTimer -= dt;
  if (driftAmt > 0.3 && smokeTimer <= 0) {
    smokeTimer = 0.05;
    spawnSmoke(player.position.x - 0.9, 0.25, player.position.z - 1.4);
    spawnSmoke(player.position.x + 0.9, 0.25, player.position.z - 1.4);
  }

  /* infractions feed the heat meter */
  infractionTimer += dt;
  if (driftAmt > 0.55 && Math.abs(speed) > 16) addHeat(dt * 7);
  if (speed > 46) {
    const anyNear = traffic.some((c) => Math.abs(c.mesh.position.z - player.position.z) < 55);
    if (anyNear || police.active) addHeat(dt * 5);
  }
  /* heat cools down when things calm down */
  const distToPolice = police.active ? Math.hypot(player.position.x - police.x, player.position.z - police.z) : 999;
  if (infractionTimer > 3 && distToPolice > 55) {
    heatPts = clamp(heatPts - dt * 9, 0, 560);
    heatLevel = heatFromPts();
  }
  if (heatLevel >= 1 && !police.active && mode === 'driving') spawnPolice();
  if (heatLevel === 0 && police.active && distToPolice > 130) despawnPolice(true);

  crashCooldown -= dt;
  ramCooldown -= dt;
  return { latVel };
}

function updateTraffic(dt) {
  traffic.forEach((t) => {
    t.mesh.position.z += (t.oncoming ? -t.speed : t.speed) * dt;
    const rel = t.mesh.position.z - player.position.z;
    /* near-miss: overtaking a same-direction car closely at speed */
    if (mode === 'driving' && !t.oncoming && t.prevRel > 0 && rel <= 0) {
      const dx = Math.abs(t.mesh.position.x - player.position.x);
      if (dx > 1.7 && dx < 3.6 && speed - t.speed > 4) {
        nearMisses++; score += 100; addHeat(28);
        toast('🔥 NEAR MISS +100', 1100);
      }
    }
    t.prevRel = rel;
    /* collision */
    if (mode === 'driving' && crashCooldown <= 0 && Math.abs(speed) > 3) {
      const dz = t.mesh.position.z - player.position.z;
      const dx = t.mesh.position.x - player.position.x;
      if (Math.abs(dz) < (t.len + 4.4) / 2 * 0.92 && Math.abs(dx) < 1.8) {
        crashCooldown = 1.1; shakeTime = 0.4;
        speed *= 0.25;
        player.position.x += (dx >= 0 ? 1 : -1) * 1.2;
        player.position.x = clamp(player.position.x, -9.9, 9.9);
        spawnSparks(player.position.x, 0.6, player.position.z + 2.2);
        crashSound();
        addHeat(45);
        toast('💥 CRASH! Heat badha', 1200, true);
      }
    }
    t.mesh.userData.wheels.forEach((w) => { w.rotation.x += ((t.oncoming ? -t.speed : t.speed) * dt) / 0.34; });
    if (rel < -45 || rel > 750) respawnTraffic(t, true);
  });
}

function updatePolice(dt, tNow) {
  if (!police.active) return;
  const distZ = player.position.z - police.z;
  const dist = Math.hypot(player.position.x - police.x, distZ);
  let desired = clamp(speed + (distZ - 16) * 0.22 + heatLevel * 1.4, 0, TOP_SPEED * 1.12);
  if (speed < 5) desired = Math.max(desired, 13);
  police.speed = lerp(police.speed, desired, 1 - Math.exp(-dt * 1.3));
  police.z += police.speed * dt;
  const latRate = 0.55 + heatLevel * 0.2;
  police.x = lerp(police.x, clamp(player.position.x, -9.5, 9.5), 1 - Math.exp(-dt * latRate));
  policeMesh.position.set(police.x, 0, police.z);
  policeMesh.rotation.y = clamp((player.position.x - police.x) * 0.1, -0.45, 0.45);
  policeMesh.userData.wheels.forEach((w) => { w.rotation.x += (police.speed * dt) / 0.34; });
  /* flashing lightbar */
  const phase = (tNow * 2.6) % 1 < 0.5;
  policeMesh.userData.matR.emissiveIntensity = phase ? 8 : 0.25;
  policeMesh.userData.matB.emissiveIntensity = phase ? 0.25 : 8;
  const L = policeMesh.userData.sirenLight;
  L.intensity = 30;
  L.color.setHex(phase ? 0xff2244 : 0x2255ff);

  if (mode !== 'driving') return;
  /* ram */
  if (ramCooldown <= 0 && Math.abs(player.position.z - police.z) < 4.4 && Math.abs(player.position.x - police.x) < 1.9) {
    if (speed > 12) {
      ramCooldown = 1.2; shakeTime = 0.45;
      speed *= 0.65; police.speed *= 0.8;
      player.position.x += (player.position.x >= police.x ? -1 : 1) * 1.3;
      spawnSparks(player.position.x, 0.6, player.position.z - 2);
      crashSound(); addHeat(35);
      toast('💥 POLICE RAM!', 1200, true);
    }
  }
  /* bust meter: trapped slow near the cop */
  if (dist < 5.5 && speed < 9) bustTimer += dt * (1.25 - speed / 10);
  else bustTimer = Math.max(0, bustTimer - dt * 1.4);
  if (bustTimer > 2.4) {
    mode = 'busted';
    bustSting();
    $('bustedStats').textContent = 'Score ' + Math.round(score).toLocaleString('en-IN') + ' · ' + (odo / 1000).toFixed(1) + ' km · Top ' + Math.round(topSeen * 3.6) + ' km/h · Near misses ' + nearMisses;
    showMode();
  }
}

/* ============================================================
   WORLD UPDATE
   ============================================================ */
function updateWorld(dt) {
  const pz = player.position.z;
  segments.forEach((seg) => {
    if (seg.position.z + SEG_LEN / 2 < pz - 130) {
      let maxZ = -Infinity;
      segments.forEach((s2) => { maxZ = Math.max(maxZ, s2.position.z); });
      seg.position.z = maxZ + SEG_LEN;
      randomizeSegment(seg);
    }
  });
  backdrop.position.z = pz;
  reflector.position.z = pz + 170;
  moonLight.position.set(player.position.x + 30, 50, pz + 20);
  moonLight.target.position.set(player.position.x, 0, pz);
  moonLight.target.updateMatrixWorld();
}

/* ============================================================
   CAMERA — chase/near/hood/cinematic + menu front arc
   ============================================================ */
function updateCamera(dt) {
  const p = player.position;
  let targetPos, lookAt;
  if (mode === 'menu') {
    const a = Math.sin(clock.elapsedTime * 0.16) * 0.7;
    targetPos = new THREE.Vector3(p.x + Math.sin(a) * 8.5, 2.1 + Math.sin(clock.elapsedTime * 0.23) * 0.35, p.z + Math.cos(a) * 8.5);
    lookAt = new THREE.Vector3(p.x - 1.6, 0.9, p.z);
  } else if (S.camera === 3) {
    cinematicTimer -= dt;
    if (cinematicTimer <= 0) { cinematicTimer = 4.2; cinematicIdx = (cinematicIdx + 1) % 4; }
    const shots = [
      [p.x - 5, 1.1, p.z + 10],
      [p.x + 8.5, 1.6, p.z + 1],
      [p.x, 5.5, p.z - 13],
      [p.x + 3.2, 1.4, p.z - 5],
    ];
    const s = shots[cinematicIdx];
    targetPos = new THREE.Vector3(s[0], s[1], s[2]);
    lookAt = new THREE.Vector3(p.x, 0.9, p.z);
  } else {
    const offs = [[0.75, 3.3, -9.5], [0.85, 1.9, -5.2], [0, 1.12, 1.3]];
    const o = offs[S.camera] || offs[0];
    targetPos = new THREE.Vector3(p.x * o[0], o[1], p.z + o[2]);
    lookAt = S.camera === 2
      ? new THREE.Vector3(p.x * 0.95, 0.9, p.z + 30)
      : new THREE.Vector3(p.x * 0.9, 1.05, p.z + 9);
  }
  const k = 1 - Math.exp(-dt * (S.camera === 3 && mode === 'driving' ? 2.3 : mode === 'driving' ? 6 : 3.2));
  camPos.lerp(targetPos, k);
  camera.position.copy(camPos);
  if (shakeTime > 0) {
    shakeTime -= dt;
    camera.position.x += rand(-0.22, 0.22) * shakeTime * 2.4;
    camera.position.y += rand(-0.16, 0.16) * shakeTime * 2.4;
  }
  camera.lookAt(lookAt);
  const targetFov = mode === 'driving' ? 60 + speedRatioNow * 14 : 58;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 3));
    camera.updateProjectionMatrix();
  }
}

/* ============================================================
   HUD + QUALITY CONTROL
   ============================================================ */
function updateHUD(rpmRatio) {
  $('speed-val').textContent = Math.round(Math.abs(speed) * 3.6) + ' KM/H';
  let gear;
  if (speed < -0.4) gear = 'R';
  else if (Math.abs(speed) < 0.3 && !keys.KeyW && !keys.ArrowUp) gear = 'N';
  else gear = 'D' + clamp(1 + Math.floor(speedRatioNow * 5), 1, 6);
  $('gear-val').textContent = gear;
  $('heat-val').textContent = '★'.repeat(heatLevel) + '☆'.repeat(5 - heatLevel);
  $('heat-val').style.color = heatLevel >= 3 ? '#f43f5e' : heatLevel >= 1 ? '#fb923c' : '#64748b';
  $('score-val').textContent = Math.round(score).toLocaleString('en-IN');
  $('dist-val').textContent = (odo / 1000).toFixed(1) + ' km';
  return clamp(rpmRatio, 0.08, 1);
}
function fxFullOn() { return S.quality !== 'Low' && autoStage < 2; }
function applyPixelRatio() {
  const base = S.quality === 'Low' ? 1 : Math.min(devicePixelRatio, 2);
  const pr = [base, Math.min(base, 1.25), 1][autoStage] || 1;
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  composer.setSize(innerWidth, innerHeight);
}
function applyQuality() {
  moonLight.castShadow = S.quality !== 'Low';
  applyPixelRatio();
}

/* ============================================================
   MAIN LOOP
   ============================================================ */
const clock = new THREE.Clock();
let fpsFrames = 0, fpsTime = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  renderer.info.reset();

  let rpmRatio = 0.16;
  if (mode === 'driving') {
    updateDriving(dt);
    updateTraffic(dt);
    speedRatioNow = clamp(Math.abs(speed) / TOP_SPEED, 0, 1);
    const gProgress = speedRatioNow * 6;
    rpmRatio = Math.abs(speed) < 0.3 && !keys.KeyW && !keys.ArrowUp ? 0.16 + throttleVis * 0.4 : 0.25 + (gProgress % 1) * 0.7;
    updateHUD(rpmRatio);
  } else if (mode === 'busted') {
    speed = lerp(speed, 0, 1 - Math.exp(-dt * 2));
    player.position.z += speed * dt;
    updateTraffic(dt);
    driftAmt = lerp(driftAmt, 0, 1 - Math.exp(-dt * 4));
    speedRatioNow = clamp(Math.abs(speed) / TOP_SPEED, 0, 1);
  } else {
    /* menu / paused: ease to stop, world mostly still */
    speed = lerp(speed, 0, 1 - Math.exp(-dt * 2.2));
    if (Math.abs(speed) < 0.05) speed = 0;
    driftAmt = lerp(driftAmt, 0, 1 - Math.exp(-dt * 4));
    speedRatioNow = clamp(Math.abs(speed) / TOP_SPEED, 0, 1);
    player.userData.tailMat.emissiveIntensity = 3.5;
  }

  updatePolice(dt, clock.elapsedTime);
  updateWorld(dt);
  updateCamera(dt);
  updateSmoke(dt);
  updateSparks(dt);
  if (actx && audioOn) updateAudio(mode === 'driving' ? rpmRatio : 0.15);

  /* Auto quality control: FPS watch -> step quality down/up */
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 3) {
    const fps = fpsFrames / fpsTime;
    $('fps-val').textContent = Math.round(fps) + (autoStage ? ' ·Q' + (2 - autoStage) : '');
    $('draws-val').textContent = renderer.info.render.calls;
    if (S.quality === 'Auto' && mode === 'driving' && fps < 38 && autoStage < 2) {
      autoStage++; applyPixelRatio();
    } else if (S.quality === 'Auto' && mode === 'driving' && fps > 57 && autoStage > 0) {
      autoStage--; applyPixelRatio();
    }
    fpsFrames = 0; fpsTime = 0;
  }

  reflector.visible = fxFullOn();
  if (fxFullOn()) composer.render();
  else renderer.render(scene, camera);
}

/* ---------------- Init ---------------- */
function showErr(e) {
  const b = document.getElementById('errbar');
  if (b) { b.hidden = false; b.textContent = '⚠ Error: ' + (e && e.message ? e.message : e); }
  console.error(e);
}
try {
  buildSwatches();
  buildQualityPills();
  player.userData.bodyMat.color.set(PAINTS[S.color]);
  applyQuality();
  showMode();
  animate();
} catch (e) { showErr(e); }
