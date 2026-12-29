// Google Photorealistic 3D Maps driving mode (map.html).
// Two drive modes: free drive (WASD / arrows) and route follow (Routes API).
document.body.dataset.booted = '1'; // page script ran (see boot-msg in map.html)
import { buildPath } from './geo.mjs';
import { createDrive, stepFree, stepRoute } from './drive.mjs';
import { searchPlaces, computeRoute } from './api.mjs';

const KEY_STORAGE = 'maps3d:googleKey';
const CHASE = { range: 120, tilt: 62 }; // camera behind the car
const INDIA = { lat: 20.5937, lng: 78.9629 };

const $ = (id) => document.getElementById(id);
const els = {
  panel: $('panel'),
  keyBox: $('key-box'),
  key: $('key'),
  saveKey: $('save-key'),
  clearKey: $('clear-key'),
  mapWrap: $('map-wrap'),
  qStart: $('q-start'),
  goStart: $('go-start'),
  resStart: $('res-start'),
  qDest: $('q-dest'),
  goDest: $('go-dest'),
  resDest: $('res-dest'),
  free: $('free-btn'),
  route: $('route-btn'),
  stop: $('stop-btn'),
  mode: $('map-mode'),
  status: $('status'),
  error: $('error'),
  hud: $('hud'),
};

const state = {
  key: localStorage.getItem(KEY_STORAGE) || '',
  map: null,
  start: null,
  dest: null,
  routeLine: null,
  drive: null,
  running: null, // 'free' | 'route' | null
  lastT: 0,
  keys: new Set(),
};

function showError(msg) {
  els.error.textContent = msg || '';
  els.error.hidden = !msg;
}
function setStatus(msg) {
  els.status.textContent = msg;
}

/** Load the Maps JavaScript API with the user's key and the maps3d library. */
function loadGoogle(key) {
  return new Promise((resolve, reject) => {
    window.gm_authFailure = () =>
      showError('Google ne key reject ki. Check karo: key sahi hai, Maps JavaScript API, Maps 3D, Places API (New), Routes API enable hain, aur billing on hai.');
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=beta&libraries=maps3d`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Google Maps script load nahi hui (network ya key check karo)'));
    document.head.appendChild(s);
  });
}

async function initMap() {
  await loadGoogle(state.key);
  const lib = await google.maps.importLibrary('maps3d');
  const map = new lib.Map3DElement({
    center: { lat: INDIA.lat, lng: INDIA.lng, altitude: 0 },
    range: 3000000,
    tilt: 0,
    heading: 0,
    mode: els.mode.value,
  });
  els.mapWrap.appendChild(map);
  state.map = map;
  state.Polyline3D = lib.Polyline3DElement;
  setStatus('Map ready. Pehle start location search karo.');
  requestAnimationFrame(loop);
}

/** Show search results as buttons. Clicking one sets start or destination. */
function renderResults(listEl, results, onPick) {
  listEl.innerHTML = '';
  for (const r of results) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'result';
    b.innerHTML = `<strong></strong><small></small>`;
    b.querySelector('strong').textContent = r.name;
    b.querySelector('small').textContent = r.address;
    b.addEventListener('click', () => onPick(r));
    li.appendChild(b);
    listEl.appendChild(li);
  }
  if (!results.length) listEl.innerHTML = '<li class="none">Koi result nahi mila</li>';
}

async function search(which) {
  const isStart = which === 'start';
  const q = (isStart ? els.qStart : els.qDest).value.trim();
  const listEl = isStart ? els.resStart : els.resDest;
  if (!q) return;
  showError('');
  listEl.innerHTML = '<li class="none">Search ho raha hai...</li>';
  try {
    const results = await searchPlaces(state.key, q);
    renderResults(listEl, results, (place) => pick(which, place));
  } catch (e) {
    listEl.innerHTML = '';
    showError(e.message);
  }
}

function pick(which, place) {
  const p = { lat: place.lat, lng: place.lng, name: place.name };
  if (which === 'start') {
    state.start = p;
    els.resStart.innerHTML = `<li class="none">Start: ${escapeHtml(p.name)}</li>`;
  } else {
    state.dest = p;
    els.resDest.innerHTML = `<li class="none">Destination: ${escapeHtml(p.name)}</li>`;
  }
  flyTo(p, 900);
  setStatus('Start aur destination set karo, phir Free drive ya Route drive dabao.');
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function flyTo(p, durationMillis) {
  state.map.stopCameraAnimation?.();
  state.map.flyCameraTo({
    endCamera: { center: { lat: p.lat, lng: p.lng, altitude: 0 }, range: 500, tilt: 60, heading: 0 },
    durationMillis,
  });
}

function clearRoute() {
  if (state.routeLine) {
    state.routeLine.remove();
    state.routeLine = null;
  }
}

function startFree() {
  if (!state.start) return showError('Pehle start location search karke select karo.');
  showError('');
  clearRoute();
  state.drive = createDrive(state.start);
  state.running = 'free';
  setStatus('Free drive: W/A/S/D ya arrow keys. Space = brake.');
}

async function startRoute() {
  if (!state.start || !state.dest) return showError('Start aur destination dono select karo.');
  showError('');
  setStatus('Route dhoondh rahe hain...');
  try {
    const route = await computeRoute(state.key, state.start, state.dest);
    const path = buildPath(route.points);
    clearRoute();
    state.routeLine = new state.Polyline3D({
      path: route.points.map((p) => ({ lat: p.lat, lng: p.lng, altitude: 2 })),
      strokeColor: '#2563eb',
      outerColor: '#ffffff',
      strokeWidth: 8,
      outerWidth: 0.25,
      altitudeMode: 'RELATIVE_TO_GROUND',
      drawsOccludedSegments: true,
    });
    state.map.append(state.routeLine);
    state.drive = createDrive(state.start);
    state.drive.path = path;
    state.running = 'route';
    setStatus(`Route: ${(route.distanceM / 1000).toFixed(1)} km, ~${Math.round(route.durationS / 60)} min. W = gaadi chalao, S/Space = brake.`);
  } catch (e) {
    showError(e.message);
  }
}

function stop() {
  state.running = null;
  if (state.drive) state.drive.speed = 0;
  setStatus('Ruk gaye. Dobara drive karne ke liye mode chuno.');
}

/** Read keyboard into the drive input. Typing in the search boxes is ignored. */
function readInput() {
  const k = state.keys;
  const fwd = k.has('KeyW') || k.has('ArrowUp');
  const back = k.has('KeyS') || k.has('ArrowDown');
  const left = k.has('KeyA') || k.has('ArrowLeft');
  const right = k.has('KeyD') || k.has('ArrowRight');
  const space = k.has('Space');
  return {
    throttle: fwd ? 1 : 0,
    brake: space || back ? 1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
  };
}

function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - (state.lastT || t)) / 1000);
  state.lastT = t;
  const d = state.drive;
  if (!state.running || !d || !state.map) return;

  const input = readInput();
  if (state.running === 'free') stepFree(d, input, dt);
  else stepRoute(d, input, dt);

  const center = { lat: d.lat, lng: d.lng, altitude: 0 };
  state.map.center = center;
  state.map.heading = d.heading;
  state.map.tilt = CHASE.tilt;
  state.map.range = CHASE.range;

  const kmhNow = Math.round(d.speed * 3.6);
  if (state.running === 'route') {
    const left = Math.max(0, (d.path.total - d.s) / 1000);
    els.hud.textContent = `${kmhNow} km/h · ${left.toFixed(2)} km baaki`;
    if (d.done) {
      state.running = null;
      setStatus('Destination pahunch gaye!');
    }
  } else {
    els.hud.textContent = `${kmhNow} km/h · ${(d.distance / 1000).toFixed(2)} km`;
  }
}

function bindEvents() {
  els.saveKey.addEventListener('click', () => {
    const v = els.key.value.trim();
    if (!v) return showError('Key paste karo.');
    localStorage.setItem(KEY_STORAGE, v);
    location.reload(); // the Maps script is loaded once, with the key, so reload to apply it
  });
  els.clearKey.addEventListener('click', () => {
    localStorage.removeItem(KEY_STORAGE);
    location.reload();
  });
  els.goStart.addEventListener('click', () => search('start'));
  els.goDest.addEventListener('click', () => search('dest'));
  els.qStart.addEventListener('keydown', (e) => e.key === 'Enter' && search('start'));
  els.qDest.addEventListener('keydown', (e) => e.key === 'Enter' && search('dest'));
  els.free.addEventListener('click', startFree);
  els.route.addEventListener('click', startRoute);
  els.stop.addEventListener('click', stop);
  els.mode.addEventListener('change', () => {
    if (state.map) state.map.mode = els.mode.value;
  });

  const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    state.keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => state.keys.delete(e.code));
  window.addEventListener('blur', () => state.keys.clear());
}

function boot() {
  bindEvents();
  if (!state.key) {
    els.keyBox.hidden = false;
    setStatus('Google Maps API key daalo (sirf aapke browser mein save hogi).');
    return;
  }
  els.keyBox.hidden = true;
  initMap().catch((e) => showError(e.message));
}

boot();
