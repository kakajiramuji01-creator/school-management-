// Data layer — hybrid store.
//
// PRIMARY MODE ("server"): the app talks to the backend in ../server
// (SQLite database, encrypted at rest). On boot the client probes
// GET /api/health; if a server answers, the full state is loaded from
// /api/db (role-filtered, password hashes stripped) and every mutation
// is persisted back as a diff of changed sections (PUT /api/db), which
// the server authorises per role before merging into the database.
//
// FALLBACK MODE ("local"): when no backend is reachable (static hosting,
// opening dist/index.html directly), the same store works offline on
// localStorage with the demo seed — validated on every load so corrupt
// data reseeds instead of crashing. Encrypted backups (AES-256-GCM,
// passphrase-derived key) work in both modes.
import { buildSeed } from './seed.mjs';
import { hashPassword } from './hash.js';
import { tryValidateState, validateAndNormalizeState } from './validate.mjs';

const KEY = 'schoolmgmt:v1';
const SECTION_KEYS = [
  'settings', 'classes', 'subjects', 'teachers', 'students', 'users',
  'timetable', 'fees', 'exams', 'marks', 'attendance', 'leaves', 'notices',
];
const BACKUP_APP = 'schoolmgmt-backup';
const BACKUP_ITER = 210000;

let state = null;
let serverSnapshot = null; // last state known to match the server DB
let mode = null; // null=unknown | 'server' | 'local'
let probePromise = null;
let lastLocalProbeAt = 0;
let serverUser = null;
let syncError = '';
let sessionExpiredHandler = null;
let putChain = Promise.resolve();
const listeners = new Set();

export const uid = (p = 'id') =>
  `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function notify() {
  for (const cb of [...listeners]) cb();
}
export function notifyDb() {
  notify();
}
export function subscribe(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export function getSyncError() {
  return syncError;
}
export function setSessionExpiredHandler(fn) {
  sessionExpiredHandler = fn;
}
export function getServerUser() {
  return serverUser;
}
export function setServerUser(u) {
  serverUser = u;
}
export function getMode() {
  return mode;
}
export function isServerMode() {
  return mode === 'server';
}

// ------------------------------------------------------------- API client

// Session token fallback: the primary session mechanism is the server's
// HttpOnly cookie. In embedded-preview iframes (cross-site contexts)
// browsers withhold SameSite=Lax cookies, so the client ALSO sends the
// server-issued token as an Authorization: Bearer header. The token is
// kept only in sessionStorage (tab-scoped, cleared on logout/expiry);
// the server stores only its SHA-256 hash and can revoke it any time.
const TOKEN_KEY = 'schoolmgmt:token';
let authToken = null;

export function setAuthToken(t) {
  authToken = t || null;
  try {
    if (authToken) sessionStorage.setItem(TOKEN_KEY, authToken);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function getAuthToken() {
  if (authToken) return authToken;
  try {
    authToken = sessionStorage.getItem(TOKEN_KEY) || null;
  } catch {
    authToken = null;
  }
  return authToken;
}

export function clearAuthToken() {
  setAuthToken(null);
}

export async function apiFetch(path, opts = {}) {
  const token = getAuthToken();
  return fetch(path, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-School-Client': '1',
      ...(token
        ? { Authorization: `Bearer ${token}`, 'X-School-Token': token }
        : {}),
      ...(opts.headers || {}),
    },
    ...opts,
  });
}

async function probeOnce() {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 1500) : null;
  try {
    const res = await fetch('/api/health', {
      signal: ctrl ? ctrl.signal : undefined,
      headers: { Accept: 'application/json' },
    });
    if (timer) clearTimeout(timer);
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const j = await res.json().catch(() => null);
    return !!(j && j.ok);
  } catch {
    if (timer) clearTimeout(timer);
    return false;
  }
}

/**
 * Detect whether the backend server is reachable (relative /api only —
 * the Vite dev server proxies it; the production server serves both the
 * app and the API from one origin). Retries briefly because in dev both
 * processes start together. A negative result is re-checked after 10s.
 */
export function probeServer() {
  if (mode === 'server') return Promise.resolve(true);
  if (Date.now() - lastLocalProbeAt < 10000 && mode === 'local') return Promise.resolve(false);
  if (!probePromise) {
    probePromise = (async () => {
      for (let i = 0; i < 3; i++) {
        if (await probeOnce()) {
          mode = 'server';
          probePromise = null;
          return true;
        }
        if (i < 2) await new Promise((r) => setTimeout(r, 500));
      }
      mode = 'local';
      lastLocalProbeAt = Date.now();
      probePromise = null;
      return false;
    })();
  }
  return probePromise;
}

// --------------------------------------------------------------- local IO

function loadLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const r = tryValidateState(JSON.parse(raw));
      if (r.ok) return r.state;
      // Corrupt/incompatible local data: fall through and reseed.
      console.warn('[schoolmgmt] local data invalid, reseeding:', r.error);
    }
  } catch {
    /* storage unavailable — seed in memory */
  }
  return validateAndNormalizeState(buildSeed(hashPassword));
}

function persistLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage full / unavailable — keep running from memory
  }
}

export function getDb() {
  if (!state) {
    state = loadLocal();
    if (mode !== 'server') persistLocal();
  }
  return state;
}

// -------------------------------------------------------------- server IO

/** Load the role-filtered state from the server into the cache. */
export async function loadServerDb() {
  const res = await apiFetch('/api/db');
  if (res.status === 401) {
    if (sessionExpiredHandler) sessionExpiredHandler();
    throw new Error('Session expired. Please sign in again.');
  }
  if (!res.ok) throw new Error(`Could not load data from server (${res.status}).`);
  const data = await res.json();
  const r = tryValidateState(data.state, { allowEmptyHashes: true, strictRefs: false });
  if (!r.ok) throw new Error(`Server returned invalid data: ${r.error}`);
  state = r.state;
  serverSnapshot = structuredClone(state);
  syncError = '';
  notify();
  return state;
}

/** Forget the server cache (logout / session expiry — privacy on shared PCs). */
export function clearServerCache() {
  state = null;
  serverSnapshot = null;
}

function queueServerPersist() {
  const run = async () => {
    if (mode !== 'server' || !serverSnapshot || !state) return;
    const sections = {};
    for (const k of SECTION_KEYS) {
      if (JSON.stringify(state[k]) !== JSON.stringify(serverSnapshot[k])) {
        sections[k] = structuredClone(state[k]);
      }
    }
    if (!Object.keys(sections).length) return;
    try {
      const res = await apiFetch('/api/db', {
        method: 'PUT',
        body: JSON.stringify({ sections }),
      });
      if (res.status === 401) {
        if (sessionExpiredHandler) sessionExpiredHandler();
        return;
      }
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error((j && j.error) || `Server rejected the changes (${res.status}).`);
      }
      for (const k of Object.keys(sections)) serverSnapshot[k] = structuredClone(sections[k]);
      if (syncError) {
        syncError = '';
        notify();
      }
    } catch (e) {
      syncError = e.message || 'Could not save to server.';
      notify();
    }
  };
  putChain = putChain.then(run, run);
  return putChain;
}

function persist() {
  if (mode === 'server') queueServerPersist();
  else persistLocal();
}

// --------------------------------------------------------------- store API

export function setDb(next) {
  state = next;
  persist();
  notify();
}

/** Deep-clone + mutate + save. React sees a new top-level reference. */
export function updateDb(fn) {
  const next = structuredClone(getDb());
  fn(next);
  state = next;
  persist();
  notify();
}

/** Reset to demo seed. Server mode: asks the server (admin only). */
export async function resetDb() {
  if (mode === 'server') {
    const res = await apiFetch('/api/admin/reset', { method: 'POST' });
    if (res.status === 401) {
      if (sessionExpiredHandler) sessionExpiredHandler();
      throw new Error('Session expired. Please sign in again.');
    }
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      throw new Error((j && j.error) || 'Reset failed.');
    }
    await loadServerDb();
    return;
  }
  state = validateAndNormalizeState(buildSeed(hashPassword));
  persistLocal();
  notify();
}

export function exportJson() {
  return JSON.stringify(getDb(), null, 2);
}

// -------------------------------------------------- encrypted backup codec
// Envelope: { app, v, kdf:'pbkdf2-sha256', iter, salt, iv, ct } (base64)
// AES-256-GCM with a PBKDF2-SHA256-derived key from the user's passphrase.
// The backend uses the identical format (Node crypto), so backups are
// portable between offline and server modes.

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveBackupKey(passphrase, salt, iterations) {
  const keyMat = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    keyMat,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isBackupEnvelope(x) {
  return !!(x && typeof x === 'object' && x.app === BACKUP_APP && typeof x.ct === 'string');
}

export async function encryptBackupObject(obj, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveBackupKey(passphrase, salt, BACKUP_ITER);
  const plain = new TextEncoder().encode(JSON.stringify(obj));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return {
    app: BACKUP_APP,
    v: 1,
    kdf: 'pbkdf2-sha256',
    iter: BACKUP_ITER,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    ct: bytesToB64(ct),
  };
}

export async function decryptBackupEnvelope(env, passphrase) {
  if (!isBackupEnvelope(env)) throw new Error('Not an encrypted School Management backup.');
  const iterations = Number(env.iter);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 2000000) {
    throw new Error('Corrupt backup file (bad KDF parameters).');
  }
  let plain;
  try {
    const key = await deriveBackupKey(passphrase, b64ToBytes(env.salt), iterations);
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(env.iv) },
      key,
      b64ToBytes(env.ct)
    );
  } catch {
    throw new Error('Wrong passphrase or corrupted backup file.');
  }
  try {
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('Corrupted backup file.');
  }
}

/**
 * Create an encrypted backup envelope (object). Server mode: the server
 * encrypts the FULL database (including password hashes — safe, because
 * the file itself is encrypted) with the passphrase. Local mode: the
 * browser encrypts the local store.
 */
export async function exportBackup(passphrase) {
  if (!passphrase || String(passphrase).length < 8) {
    throw new Error('Backup passphrase must be at least 8 characters.');
  }
  if (mode === 'server') {
    const res = await apiFetch('/api/backup/export', {
      method: 'POST',
      body: JSON.stringify({ passphrase }),
    });
    if (res.status === 401) {
      if (sessionExpiredHandler) sessionExpiredHandler();
      throw new Error('Session expired. Please sign in again.');
    }
    const j = await res.json().catch(() => null);
    if (!res.ok || !j || !j.envelope) throw new Error((j && j.error) || 'Backup export failed.');
    return j.envelope;
  }
  return encryptBackupObject(structuredClone(getDb()), passphrase);
}

/**
 * Restore a backup. Server mode: the encrypted envelope is sent to the
 * server, which decrypts + validates + replaces the database (admin
 * only). Local mode: decrypts in the browser first. Legacy plaintext
 * backups are still accepted in local mode (strictly validated).
 */
export async function importBackup(text, passphrase) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }
  if (mode === 'server') {
    if (!isBackupEnvelope(parsed)) {
      throw new Error(
        'Server restore needs an encrypted backup (.json downloaded from this server). Old plaintext backups are not accepted here.'
      );
    }
    const res = await apiFetch('/api/backup/import', {
      method: 'POST',
      body: JSON.stringify({ passphrase: passphrase || '', envelope: parsed }),
    });
    if (res.status === 401) {
      if (sessionExpiredHandler) sessionExpiredHandler();
      throw new Error('Session expired. Please sign in again.');
    }
    const j = await res.json().catch(() => null);
    if (!res.ok) throw new Error((j && j.error) || 'Backup restore failed.');
    await loadServerDb();
    return;
  }
  let candidate = parsed;
  if (isBackupEnvelope(parsed)) {
    if (!passphrase) throw new Error('Enter the backup passphrase to restore this encrypted backup.');
    candidate = await decryptBackupEnvelope(parsed, passphrase);
  }
  const r = tryValidateState(candidate);
  if (!r.ok) throw new Error(`Invalid backup: ${r.error}`);
  state = r.state;
  persistLocal();
  notify();
}

/** Backwards-compatible name (now async — see importBackup). */
export async function importJson(text, passphrase) {
  return importBackup(text, passphrase);
}
