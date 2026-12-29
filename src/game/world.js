import * as THREE from 'three';
import * as L from './logic.mjs';

const CHUNKS = 24; // road pieces that recycle around the car
const CHUNK_LEN = 30; // metres per road piece
const SEG = 6; // subdivisions per piece (keeps curves smooth)
const BEHIND = 60; // metres kept behind the car
const TREE_MAX = 650;
const LAMP_MAX = 20;
const LAMP_GAP = 40;
const AUTUMN = [0xd9822b, 0xc2552a, 0xe0a526, 0x9b3d1e, 0xb8862b, 0xe8b54c, 0x7d8a2e];
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

/** Noise texture: tiny speckles so big flat surfaces don't look plastic. */
function noiseTexture(repeat) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * size * 0.25; i++) {
    const v = 200 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgba(${v},${v},${v},0.5)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(repeat, repeat);
  return t;
}

/** Asphalt tile (10 m long) with edge lines and a dashed centre line. */
function roadTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4a4d52';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3000; i++) {
    const v = 60 + Math.floor(Math.random() * 60);
    ctx.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
  }
  ctx.fillStyle = '#e9e6dc';
  ctx.fillRect(6, 0, 7, size); // left edge line
  ctx.fillRect(size - 13, 0, 7, size); // right edge line
  ctx.fillRect(size / 2 - 3, 0, 6, size * 0.4); // dash (4 m) of the 10 m tile
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.treeCount = QUALITY_DEFAULT.trees;
    this.trafficCount = QUALITY_DEFAULT.traffic;

    // Ground: follows the car. Texture offset keeps it world-fixed.
    this.groundMat = new THREE.MeshStandardMaterial({ map: noiseTexture(300), color: 0x7a9a45, roughness: 0.95 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    scene.add(this.ground);

    // Road: a ring of pieces that is recycled as the car moves forward.
    this.roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.8 });
    this.chunks = [];
    const verts = (SEG + 1) * 2;
    const index = [];
    for (let r = 0; r < SEG; r++) {
      const a = r * 2, b = a + 1, c = a + 2, d = a + 3;
      index.push(a, c, b, b, c, d);
    }
    for (let i = 0; i < CHUNKS; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(verts * 2), 2));
      const normals = new Float32Array(verts * 3);
      for (let k = 0; k < verts; k++) normals[k * 3 + 1] = 1;
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setIndex(index);
      const mesh = new THREE.Mesh(geo, this.roadMat);
      mesh.receiveShadow = true;
      scene.add(mesh);
      const chunk = { mesh, geo, s0: -BEHIND + i * CHUNK_LEN };
      this.fillChunk(chunk);
      this.chunks.push(chunk);
    }

    // Trees: two kinds (broadleaf and pine), instanced for speed.
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 3, 6).translate(0, 1.5, 0);
    const leafGeo = new THREE.IcosahedronGeometry(2.1, 1).translate(0, 4.6, 0);
    const pineGeo = new THREE.ConeGeometry(1.7, 5.5, 7).translate(0, 4.25, 0);
    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3d24, roughness: 1 });
    this.leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
    this.pineMat = new THREE.MeshStandardMaterial({ color: 0x2d5a3b, roughness: 0.9, flatShading: true });
    this.trunks = new THREE.InstancedMesh(trunkGeo, this.trunkMat, TREE_MAX);
    this.leaves = new THREE.InstancedMesh(leafGeo, this.leafMat, TREE_MAX);
    this.pines = new THREE.InstancedMesh(pineGeo, this.pineMat, TREE_MAX);
    for (const m of [this.trunks, this.leaves, this.pines]) {
      m.castShadow = true;
      m.frustumCulled = false;
      scene.add(m);
    }
    this.trees = [];
    for (let i = 0; i < TREE_MAX; i++) {
      const tree = { s: 0, side: 1, d: 0, scale: 1, rot: Math.random() * Math.PI * 2, kind: Math.random() < 0.3 ? 1 : 0 };
      this.respawnTree(tree, -BEHIND + Math.random() * 720);
      this.trees.push(tree);
      this.leaves.setColorAt(i, new THREE.Color(AUTUMN[Math.floor(Math.random() * AUTUMN.length)]));
    }

    // Street lamps: a pool of poles that recycles; heads glow at night.
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.1, 7, 6).translate(0, 3.5, 0);
    const headGeo = new THREE.BoxGeometry(0.9, 0.12, 0.35).translate(0, 7, 0);
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.5, metalness: 0.6 });
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0.2 });
    this.poles = new THREE.InstancedMesh(poleGeo, this.poleMat, LAMP_MAX);
    this.heads = new THREE.InstancedMesh(headGeo, this.lampMat, LAMP_MAX);
    this.poles.castShadow = true;
    this.poles.frustumCulled = false;
    this.heads.frustumCulled = false;
    scene.add(this.poles, this.heads);
    this.lamps = [];
    for (let i = 0; i < LAMP_MAX; i++) {
      this.lamps.push({ s: -BEHIND + i * LAMP_GAP, side: i % 2 ? 1 : -1 });
    }

    this.trunks.count = this.leaves.count = this.pines.count = this.treeCount;
  }

  setQuality(q) {
    this.treeCount = q.trees;
    this.trafficCount = q.traffic;
    this.trunks.count = this.leaves.count = this.pines.count = q.trees;
  }

  /** Weather-dependent colours and surface wetness. */
  applyLook(look) {
    this.groundMat.color.copy(look.grass);
    this.roadMat.roughness = 0.85 - 0.55 * look.wet;
    this.roadMat.color.setScalar(1 - 0.35 * look.wet);
    this.leafMat.color.copy(look.treeTint);
    this.lampMat.emissiveIntensity = 0.15 + 2.2 * look.night;
  }

  respawnTree(tree, s) {
    tree.s = s;
    tree.side = Math.random() < 0.5 ? -1 : 1;
    tree.d = 7 + Math.random() * 35;
    tree.scale = 0.75 + Math.random() * 0.7;
  }

  fillChunk(c) {
    const pos = c.geo.attributes.position.array;
    const uv = c.geo.attributes.uv.array;
    for (let r = 0; r <= SEG; r++) {
      const s = c.s0 + (r * CHUNK_LEN) / SEG;
      const x = L.roadCenterX(s);
      const v = s / 10; // one texture tile every 10 m
      const left = r * 2;
      const right = left + 1;
      pos[left * 3] = x - L.ROAD_HALF_WIDTH;
      pos[left * 3 + 1] = 0.02;
      pos[left * 3 + 2] = -s;
      pos[right * 3] = x + L.ROAD_HALF_WIDTH;
      pos[right * 3 + 1] = 0.02;
      pos[right * 3 + 2] = -s;
      uv[left * 2] = 0;
      uv[left * 2 + 1] = v;
      uv[right * 2] = 1;
      uv[right * 2 + 1] = v;
    }
    c.geo.attributes.position.needsUpdate = true;
    c.geo.attributes.uv.needsUpdate = true;
    c.geo.computeBoundingSphere();
  }

  /** Move the scenery for the car at distance carS. Call once per frame. */
  update(carS, dt) {
    this.time += dt;

    // Ground follows the car; compensate the texture so it stays put in the world.
    const gx = L.roadCenterX(carS);
    this.ground.position.set(gx, 0, -carS);
    const tex = this.groundMat.map;
    tex.offset.set(gx / 10, carS / 10); // ground.position.z = -carS, so -z/10 = carS/10

    // Road pieces behind the car move to the front.
    let maxS = -Infinity;
    for (const c of this.chunks) maxS = Math.max(maxS, c.s0);
    for (const c of this.chunks) {
      if (c.s0 + CHUNK_LEN < carS - BEHIND) {
        maxS += CHUNK_LEN;
        c.s0 = maxS;
        this.fillChunk(c);
      }
    }

    // Trees.
    const t = this.time;
    for (let i = 0; i < this.treeCount; i++) {
      const tr = this.trees[i];
      if (tr.s < carS - BEHIND - 10) this.respawnTree(tr, carS + 620 + Math.random() * 60);
      const x = L.roadCenterX(tr.s) + tr.side * tr.d;
      _p.set(x, 0, -tr.s);
      _v.setScalar(tr.scale);
      _q.setFromEuler(_e.set(0, tr.rot, 0));
      _m.compose(_p, _q, _v);
      this.trunks.setMatrixAt(i, _m);
      if (tr.kind === 0) {
        const sway = Math.sin(t * 1.3 + tr.s * 0.05) * 0.025;
        _q2.setFromEuler(_e.set(sway, tr.rot, sway * 0.5));
        _m.compose(_p, _q2, _v);
        this.leaves.setMatrixAt(i, _m);
        _m.compose(_p, _q, _zero);
        this.pines.setMatrixAt(i, _m);
      } else {
        _m.compose(_p, _q, _zero);
        this.leaves.setMatrixAt(i, _m);
        _m.compose(_p, _q, _v);
        this.pines.setMatrixAt(i, _m);
      }
    }
    this.trunks.instanceMatrix.needsUpdate = true;
    this.leaves.instanceMatrix.needsUpdate = true;
    this.pines.instanceMatrix.needsUpdate = true;

    // Lamps: alternate sides, recycle 20 poles over 800 m.
    for (let i = 0; i < LAMP_MAX; i++) {
      const lamp = this.lamps[i];
      while (lamp.s < carS - BEHIND - LAMP_GAP) lamp.s += LAMP_GAP * LAMP_MAX;
      const x = L.roadCenterX(lamp.s) + lamp.side * (L.ROAD_HALF_WIDTH + 0.6);
      _p.set(x, 0, -lamp.s);
      _q.identity();
      _v.set(1, 1, 1);
      _m.compose(_p, _q, _v);
      this.poles.setMatrixAt(i, _m);
      _p.x = x - lamp.side * 0.45; // head reaches over the road
      _m.compose(_p, _q, _v);
      this.heads.setMatrixAt(i, _m);
    }
    this.poles.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
  }

  /** Place traffic cars (list of { tr, mesh, wheels }) and spin their wheels. */
  placeTraffic(list, dt) {
    for (let i = 0; i < list.length; i++) {
      const { tr, mesh, wheels } = list[i];
      mesh.visible = i < this.trafficCount;
      mesh.position.set(L.roadCenterX(tr.s) + tr.t, 0, -tr.s);
      mesh.rotation.y = L.trafficYaw(tr.dir, tr.s);
      const spin = (tr.speed * dt) / 0.36;
      for (const w of wheels) w.rotation.x += spin;
    }
  }
}

// Mirrors QUALITY.medium so World can be built before the first setQuality call.
const QUALITY_DEFAULT = { trees: 420, traffic: 6 };
