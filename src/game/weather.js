import * as THREE from 'three';
import * as L from './logic.mjs';

const NUMBERS = ['sunElev', 'sunAz', 'turbidity', 'rayleigh', 'sunIntensity', 'hemi', 'exposure', 'bloom', 'fogDensity', 'wet', 'snow', 'stars', 'night'];
const COLORS = ['hemiColor', 'fogColor', 'grass', 'treeTint'];

const DOT_KINDS = {
  leaves: { max: 420, palette: [0xd9822b, 0xc2552a, 0xe0a526, 0x9b3d1e, 0xe8b54c], size: 0.14, opacity: 0.95, fall: 1.1, sway: 1.6 },
  petals: { max: 500, color: 0xffc2d6, size: 0.11, opacity: 0.9, fall: 0.9, sway: 1.3 },
  snow: { max: 1400, color: 0xffffff, size: 0.07, opacity: 0.9, fall: 1.7, sway: 0.7 },
};
const BOX = 45; // particles live in a box around the camera
const HEIGHT = 24;

let dotTex = null;
function dotTexture() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

/** Keep v within `half` of centre c, wrapping around (endless particle field). */
function wrap(v, c, half) {
  const span = 2 * half;
  const d = v - c;
  return c + ((((d + half) % span) + span) % span) - half;
}

class Dots {
  constructor(scene, cfg) {
    this.cfg = cfg;
    const n = (this.n = cfg.max);
    this.pos = new Float32Array(n * 3);
    this.phase = new Float32Array(n);
    const colors = new Float32Array(n * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < n; i++) {
      this.pos[i * 3] = (Math.random() * 2 - 1) * BOX;
      this.pos[i * 3 + 1] = Math.random() * HEIGHT;
      this.pos[i * 3 + 2] = (Math.random() * 2 - 1) * BOX;
      this.phase[i] = Math.random() * Math.PI * 2;
      if (cfg.palette) tmp.setHex(cfg.palette[i % cfg.palette.length]);
      else tmp.setHex(0xffffff);
      colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: cfg.size,
      map: dotTexture(),
      vertexColors: true,
      color: cfg.color ?? 0xffffff,
      transparent: true,
      opacity: cfg.opacity,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.object = new THREE.Points(geo, mat);
    this.object.frustumCulled = false;
    this.object.visible = false;
    scene.add(this.object);
  }

  setDensity(scale) {
    this.object.geometry.setDrawRange(0, Math.floor(this.n * scale));
  }

  update(dt, cam, time) {
    const { fall, sway } = this.cfg;
    const p = this.pos;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      p[k + 1] -= fall * dt;
      p[k] += Math.sin(time * 0.9 + this.phase[i]) * sway * dt;
      p[k + 2] += Math.cos(time * 0.7 + this.phase[i]) * sway * dt;
      p[k] = wrap(p[k], cam.x, BOX);
      p[k + 2] = wrap(p[k + 2], cam.z, BOX);
      p[k + 1] = wrap(p[k + 1], HEIGHT / 2, HEIGHT / 2);
    }
    this.object.geometry.attributes.position.needsUpdate = true;
  }
}

/** Rain: thin streaks falling fast around the camera. */
class Rain {
  constructor(scene) {
    this.n = 1400;
    this.pos = new Float32Array(this.n * 3);
    this.verts = new Float32Array(this.n * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.verts, 3));
    for (let i = 0; i < this.n; i++) {
      this.pos[i * 3] = (Math.random() * 2 - 1) * BOX;
      this.pos[i * 3 + 1] = Math.random() * HEIGHT;
      this.pos[i * 3 + 2] = (Math.random() * 2 - 1) * BOX;
    }
    const mat = new THREE.LineBasicMaterial({ color: 0xbfd4e6, transparent: true, opacity: 0.45, depthWrite: false });
    this.object = new THREE.LineSegments(geo, mat);
    this.object.frustumCulled = false;
    this.object.visible = false;
    scene.add(this.object);
  }

  setDensity(scale) {
    this.object.geometry.setDrawRange(0, Math.floor(this.n * 2 * scale));
  }

  update(dt, cam) {
    const len = 0.9;
    const fall = 28;
    const p = this.pos;
    const v = this.verts;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      p[k + 1] -= fall * dt;
      p[k] = wrap(p[k], cam.x, BOX);
      p[k + 2] = wrap(p[k + 2], cam.z, BOX);
      p[k + 1] = wrap(p[k + 1], HEIGHT / 2, HEIGHT / 2);
      const o = i * 6;
      v[o] = p[k] - 0.2; // slight slant
      v[o + 1] = p[k + 1] + len;
      v[o + 2] = p[k + 2];
      v[o + 3] = p[k];
      v[o + 4] = p[k + 1];
      v[o + 5] = p[k + 2];
    }
    this.object.geometry.attributes.position.needsUpdate = true;
  }
}

export class Weather {
  constructor(graphics, world) {
    this.g = graphics;
    this.world = world;
    const first = L.WEATHER[0];
    this.look = {};
    for (const k of NUMBERS) this.look[k] = first[k];
    for (const k of COLORS) this.look[k] = new THREE.Color(first[k]);
    this.index = 0;
    this.target = first;
    this.time = 0;
    this.density = 1;
    this.systems = {
      leaves: new Dots(graphics.scene, DOT_KINDS.leaves),
      petals: new Dots(graphics.scene, DOT_KINDS.petals),
      snow: new Dots(graphics.scene, DOT_KINDS.snow),
      rain: new Rain(graphics.scene),
    };
    this.setDensity(1);
  }

  setDensity(scale) {
    this.density = scale;
    for (const s of Object.values(this.systems)) s.setDensity(scale);
  }

  /** Blend towards the weather at index `idx` and animate particles around `camPos`. */
  update(dt, idx, camPos) {
    if (idx !== this.index) {
      this.index = idx;
      this.target = L.WEATHER[idx];
    }
    const t = this.target;
    const look = this.look;
    const k = 1 - Math.exp(-dt * 1.2); // about 2.5 s to fully change weather
    for (const n of NUMBERS) look[n] += (t[n] - look[n]) * k;
    const tmp = new THREE.Color();
    for (const c of COLORS) look[c].lerp(tmp.setHex(t[c]), k);

    this.g.applyLook(look, dt);
    this.world.applyLook(look);

    this.time += dt;
    for (const [name, sys] of Object.entries(this.systems)) {
      const on = name === t.particles;
      sys.object.visible = on;
      if (on) sys.update(dt, camPos, this.time);
    }
  }
}
