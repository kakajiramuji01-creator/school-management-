import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Quality presets. "High" is the best-looking option; "Low" is for weak phones.
export const QUALITY = {
  low: { label: 'Low', pixelRatio: 1, shadowSize: 0, bloom: false, env: false, trees: 220, traffic: 4, particles: 0.35 },
  medium: { label: 'Medium', pixelRatio: 1.25, shadowSize: 1024, bloom: true, env: true, trees: 420, traffic: 6, particles: 0.7 },
  high: { label: 'High', pixelRatio: 2, shadowSize: 2048, bloom: true, env: true, trees: 650, traffic: 8, particles: 1 },
};

const deg = THREE.MathUtils.degToRad;

function makeSky() {
  const sky = new Sky();
  sky.scale.setScalar(4000);
  return sky;
}

function makeStars() {
  const n = 1400;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1; // upper hemisphere only
    const th = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u) * 3000;
    pos[i * 3] = Math.cos(th) * r;
    pos[i * 3 + 1] = Math.abs(u) * 3000;
    pos[i * 3 + 2] = Math.sin(th) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffffff, size: 2.2, sizeAttenuation: false,
    transparent: true, opacity: 0, depthWrite: false, fog: false,
  });
  const stars = new THREE.Points(geo, mat);
  stars.visible = false;
  return stars;
}

function setSkyParams(sky, look, sunDir) {
  const u = sky.material.uniforms;
  u.sunPosition.value.copy(sunDir);
  u.turbidity.value = look.turbidity;
  u.rayleigh.value = look.rayleigh;
}

export class Graphics {
  constructor(canvas) {
    const renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    }));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc9dcea, 0.0035);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 6000);
    this.sunDir = new THREE.Vector3(0, 1, 0);

    // Sky (visible) and a second sky used only to build reflections (environment map).
    this.sky = makeSky();
    this.scene.add(this.sky);
    this.envScene = new THREE.Scene();
    this.skyEnv = makeSky();
    this.envScene.add(this.skyEnv);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envTarget = null;
    this.envTimer = 0;

    this.stars = makeStars();
    this.scene.add(this.stars);

    // Sun with soft shadows.
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 3);
    this.sunLight.castShadow = true;
    Object.assign(this.sunLight.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 400 });
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x6b5a3a, 0.8);
    this.scene.add(this.hemi);

    // Post-processing: 4x MSAA render target -> bloom -> tone mapping/output.
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.6, 0.85);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.quality = { name: 'medium', ...QUALITY.medium };
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(name) {
    const q = (this.quality = { name, ...(QUALITY[name] ?? QUALITY.medium) });
    this.renderer.shadowMap.enabled = q.shadowSize > 0;
    const sm = this.sunLight.shadow;
    if (sm.map) {
      sm.map.dispose();
      sm.map = null;
    }
    sm.mapSize.set(q.shadowSize || 256, q.shadowSize || 256);
    this.scene.environment = q.env && this.envTarget ? this.envTarget.texture : null;
    this.envTimer = 99; // rebuild reflections soon
    this.resize();
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    const pr = Math.min(devicePixelRatio, this.quality.pixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
  }

  /** Apply a blended weather "look" (see weather.js). */
  applyLook(look, dt) {
    this.sunDir.setFromSphericalCoords(1, deg(90 - look.sunElev), deg(look.sunAz));
    setSkyParams(this.sky, look, this.sunDir);
    setSkyParams(this.skyEnv, look, this.sunDir);

    // Low sun = warmer light.
    const warm = THREE.MathUtils.clamp(1 - look.sunElev / 25, 0, 1);
    this.sunLight.intensity = look.sunIntensity;
    this.sunLight.color.setRGB(1, 0.95 - 0.2 * warm, 0.85 - 0.5 * warm);
    this.hemi.intensity = look.hemi;
    this.hemi.color.copy(look.hemiColor);

    this.scene.fog.density = look.fogDensity;
    this.scene.fog.color.copy(look.fogColor);
    this.renderer.toneMappingExposure = look.exposure;
    this.bloom.strength = look.bloom;
    this.bloom.enabled = this.quality.bloom;

    this.stars.material.opacity = look.stars;
    this.stars.visible = look.stars > 0.01;

    if (this.quality.env) {
      this.envTimer += dt;
      if (this.envTimer > 1.5 || !this.envTarget) this.updateEnvironment();
    }
  }

  updateEnvironment() {
    this.envTimer = 0;
    const old = this.envTarget;
    this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 10000);
    this.scene.environment = this.envTarget.texture;
    old?.dispose();
  }

  /** Keep the sun and shadow box centred on the car. */
  followSun(focus) {
    this.sunLight.target.position.copy(focus);
    this.sunLight.position.copy(focus).addScaledVector(this.sunDir, 150);
  }

  render() {
    // Sky and stars move with the camera so they never fall outside the sky dome.
    this.sky.position.copy(this.camera.position);
    this.skyEnv.position.set(0, 0, 0);
    this.stars.position.copy(this.camera.position);
    if (this.quality.bloom) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
