import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as L from './logic.mjs';
import toyCarUrl from './assets/ToyCar.glb?url';

export const PAINTS = {
  red: 0xc62828,
  blue: 0x1565c0,
  white: 0xeceff1,
  yellow: 0xf9a825,
  black: 0x212126,
  green: 0x2e7d32,
};

export const TRAFFIC_COLORS = [0xe53935, 0x1e88e5, 0xfdd835, 0xf5f5f5, 0x455a64, 0x8e24aa, 0x43a047, 0xff7043];

const paintCache = new Map();
function paintMat(hex) {
  if (!paintCache.has(hex)) {
    paintCache.set(
      hex,
      new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.28,
        metalness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      }),
    );
  }
  return paintCache.get(hex);
}

const mats = {
  glass: new THREE.MeshPhysicalMaterial({ color: 0x16222e, metalness: 0.2, roughness: 0.05, clearcoat: 1 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.85 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xc0c6cc, metalness: 0.9, roughness: 0.3 }),
  head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 0.6 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x600000, emissive: 0xff1010, emissiveIntensity: 0.8 }),
};

// ---------- real 3D model (Khronos ToyCar, CC0) ----------------------------
// Loaded once at start-up. If loading fails the game falls back to the box car below.
const CAR_LENGTH = 4.3; // metres, the model is scaled to this length
let template = null; // normalised model, forward = -z, bottom on y = 0

/** Load and normalise the car model. Resolves to null if it can't be loaded. */
export async function loadCarTemplate() {
  const gltf = await new GLTFLoader().loadAsync(toyCarUrl);
  const root = gltf.scene;

  // Keep only the body and glass. The "Fabric" mesh is a large sheen cloth that
  // surrounds the car, and the cameras are editor helpers; both are removed.
  const drop = [];
  root.traverse((o) => {
    if (o.name === 'Fabric' || o.isCamera) drop.push(o);
  });
  for (const o of drop) o.parent?.remove(o);

  const wrapper = new THREE.Group();
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  // In this file the car's length runs along z (the root node rotates it upright).
  const k = CAR_LENGTH / size.z;
  root.position.set(-centre.x, -box.min.y, -centre.z);
  wrapper.scale.setScalar(k);

  // In this file the front of the car is -z (headlights and bumper; the tail fin is at +z).
  // That already matches the game's forward direction, so no extra rotation is needed.
  const model = new THREE.Group();
  model.add(wrapper);

  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.userData.partName = o.material?.name;
    }
  });
  return model;
}

/** Called once after loadCarTemplate(). Pass null to keep the box car. */
export function setCarTemplate(model) {
  template = model;
}

function applyPaint(group, hex) {
  const paint = paintMat(hex);
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.partName === 'Glass') o.material = mats.glass;
    else o.material = paint; // body parts
  });
}

/** Car model for the given paint colour. Uses the 3D model when it is loaded. */
export function buildCarMesh(hex) {
  if (template) {
    const group = template.clone(true);
    applyPaint(group, hex);
    return { group, wheels: [] };
  }
  return buildBoxCar(hex);
}

/** Low-poly fallback: body, glass cabin, wheels, lights. Forward is -z. */
function buildBoxCar(hex) {
  const group = new THREE.Group();
  const paint = paintMat(hex);
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
    return m;
  };

  add(new THREE.BoxGeometry(1.9, 0.7, 4.3), paint, 0, 0.7, 0); // lower body
  add(new THREE.BoxGeometry(1.7, 0.55, 2.3), mats.glass, 0, 1.3, -0.15); // cabin
  add(new THREE.BoxGeometry(1.75, 0.08, 2.2), paint, 0, 1.62, -0.15); // roof
  for (const x of [-0.62, 0.62]) {
    add(new THREE.BoxGeometry(0.42, 0.16, 0.06), mats.head, x, 0.8, -2.17);
    add(new THREE.BoxGeometry(0.42, 0.16, 0.06), mats.tail, x, 0.8, 2.17);
  }

  // Wheels: pivot group spins around X.
  const tyreGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 18).rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.32, 12).rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [x, z] of [[-0.95, -1.4], [0.95, -1.4], [-0.95, 1.4], [0.95, 1.4]]) {
    const w = new THREE.Group();
    w.position.set(x, 0.36, z);
    const tyre = new THREE.Mesh(tyreGeo, mats.tyre);
    const rim = new THREE.Mesh(rimGeo, mats.rim);
    tyre.castShadow = true;
    w.add(tyre, rim);
    group.add(w);
    wheels.push(w);
  }
  return { group, wheels };
}

/** The car the player drives. Owns its model, headlight and per-frame placement. */
export class PlayerCar {
  constructor(scene, hex) {
    this.scene = scene;
    this.color = hex;
    // One spotlight is always in the scene (intensity 0 by day) so shaders never recompile.
    this.head = new THREE.SpotLight(0xfff1d0, 0, 90, 0.42, 0.35, 1.6);
    this.head.position.set(0, 0.9, -2.2);
    this.head.target.position.set(0, 0, -20);
    this.build();
  }

  build() {
    if (this.model) this.scene.remove(this.model.group);
    this.model = buildCarMesh(this.color);
    this.model.group.add(this.head, this.head.target);
    this.scene.add(this.model.group);
  }

  setColor(hex) {
    this.color = hex;
    this.build();
  }

  update(state, dt, night) {
    const g = this.model.group;
    g.position.set(L.roadCenterX(state.s) + state.t, 0, -state.s);
    g.rotation.y = L.roadYaw(state.s) + state.yaw;
    if (state.crashed) g.position.y = 0.04 * Math.sin(performance.now() * 0.05);
    const spin = (state.speed * dt) / 0.36;
    for (const w of this.model.wheels) w.rotation.x += spin;
    this.head.intensity = 120 * night;
  }
}
