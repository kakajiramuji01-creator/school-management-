// School Management backend — zero-framework Node HTTP server.
//
// - Database: SQLite file (Node's built-in node:sqlite, falling back to
//   better-sqlite3 on older Node/Electron). The application state is
//   stored as ONE AES-256-GCM ciphertext row, so the .db file contains
//   no plaintext student/fee/password data (verify with `strings`).
// - Auth: scrypt password hashes, DB-backed brute-force lockout
//   (5 failures → 60s lock), server-side sessions (random token in an
//   HttpOnly cookie; only its SHA-256 hash is stored).
// - Authorization: GET /api/db returns a role-filtered state (password
//   hashes stripped; students/teachers only receive their own records).
//   PUT /api/db merges changed sections only after per-role checks —
//   a student cannot write students/fees/marks, a teacher cannot write
//   fees/users, nobody can self-approve a leave, etc.
// - Backups: passphrase-encrypted envelopes (PBKDF2 + AES-256-GCM),
//   decryptable by both this server and the browser codec.
// - Also serves the built frontend (dist/) so `npm start` is one process.
import http from 'node:http';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed } from '../src/lib/seed.mjs';
import { validateAndNormalizeState } from '../src/lib/validate.mjs';
import {
  DUMMY_HASH,
  decryptBackup,
  decryptText,
  deriveKey,
  encryptBackup,
  encryptText,
  hashPassword,
  hashToken,
  needsUpgrade,
  newSessionToken,
  verifyPassword,
} from './crypto.mjs';

const SECTION_KEYS = [
  'settings', 'classes', 'subjects', 'teachers', 'students', 'users',
  'timetable', 'fees', 'exams', 'marks', 'attendance', 'leaves', 'notices',
];
const SESSION_MS = 12 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_MS = 60_000;
const BODY_LIMIT = 10 * 1024 * 1024;
const COOKIE = 'school_session';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// ------------------------------------------------------------------- SQLite

function adaptDb(db) {
  const exec = (s) => db.exec(s);
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const tx = (fn) => {
    exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      exec('COMMIT');
      return r;
    } catch (e) {
      try {
        exec('ROLLBACK');
      } catch {}
      throw e;
    }
  };
  return { exec, get, all, run, tx, close: () => db.close() };
}

async function openDatabase(dbPath) {
  try {
    const mod = await import('node:sqlite');
    const db = new mod.DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;');
    return adaptDb(db);
  } catch (e1) {
    try {
      const mod = await import('better-sqlite3');
      const db = new mod.default(dbPath);
      db.pragma('journal_mode=WAL');
      db.pragma('synchronous=NORMAL');
      return adaptDb(db);
    } catch {
      throw new Error(
        `No SQLite driver available (node:sqlite failed: ${e1.message}). Use Node >= 22 or install better-sqlite3.`
      );
    }
  }
}

function loadOrCreateKeyFile(keyPath) {
  try {
    const existing = fs.readFileSync(keyPath, 'utf8').trim();
    if (existing) return existing;
  } catch {}
  const secret = cryptoRandomSecret();
  try {
    fs.writeFileSync(keyPath, secret, { mode: 0o600, flag: 'wx' });
  } catch {
    try {
      return fs.readFileSync(keyPath, 'utf8').trim() || secret;
    } catch {}
  }
  return secret;
}
function cryptoRandomSecret() {
  return randomBytes(32).toString('base64');
}

// ------------------------------------------------------------ state shaping

export function publicUser(u) {
  return { username: u.username, role: u.role, name: u.name, refId: u.refId ?? null };
}

function stripUsers(users) {
  return users.map((u) => ({ ...u, hash: '' }));
}

/** Role-filtered view of the state for GET /api/db (hashes always stripped). */
export function filterStateForUser(state, user) {
  const out = structuredClone(state);
  // Admin receives ALL user accounts (hashes stripped) — the admin UI
  // manages students/teachers and sends the users section back on PUT.
  // Sending only the admin's own record here would make that PUT delete
  // every other login account. Non-admins receive only their own record.
  out.users = stripUsers(
    user.role === 'admin' ? state.users : state.users.filter((u) => u.username === user.username)
  );
  if (user.role === 'admin') return out;

  if (user.role === 'teacher') {
    const me = state.teachers.find((t) => t.id === user.refId);
    const myClassIds = new Set(me?.classIds || []);
    const myStudentIds = new Set(state.students.filter((s) => myClassIds.has(s.classId)).map((s) => s.id));
    out.students = state.students.filter((s) => myClassIds.has(s.classId));
    out.fees = [];
    out.marks = state.marks.filter((m) => myStudentIds.has(m.studentId));
    out.attendance = state.attendance.filter((a) => myClassIds.has(a.classId));
    out.leaves = state.leaves.filter((l) => l.type === 'teacher' && l.refId === user.refId);
    return out;
  }

  // student
  out.students = state.students.filter((s) => s.id === user.refId);
  out.fees = state.fees.filter((f) => f.studentId === user.refId);
  out.marks = state.marks.filter((m) => m.studentId === user.refId);
  out.attendance = state.attendance
    .filter((a) => a.records && a.records[user.refId])
    .map((a) => ({ date: a.date, classId: a.classId, records: { [user.refId]: a.records[user.refId] } }));
  out.leaves = state.leaves.filter((l) => l.type === 'student' && l.refId === user.refId);
  return out;
}

function defaultHashForRole(role) {
  return hashPassword(role === 'admin' ? 'admin123' : role === 'teacher' ? 'teach123' : 'stud123');
}

/** For whole-state writes: never let a client overwrite an existing
 *  user's identity (username/role/refId) or blank out their hash. */
function preserveUserIdentities(storedUsers, incomingUsers) {
  const byName = new Map(storedUsers.map((u) => [u.username.toLowerCase(), u]));
  return incomingUsers.map((u) => {
    const existing = byName.get(String(u.username || '').toLowerCase());
    if (!existing) {
      return { ...u, hash: u.hash && String(u.hash).trim() ? u.hash : defaultHashForRole(u.role) };
    }
    return {
      ...existing,
      name: typeof u.name === 'string' && u.name.trim() ? u.name : existing.name,
      hash: u.hash && String(u.hash).trim() ? u.hash : existing.hash,
    };
  });
}

function mergeOwnLeaves(storedLeaves, incoming, type, refId) {
  if (!Array.isArray(incoming)) throw new HttpError(400, 'Section "leaves" must be an array.');
  const isMine = (l) => l && l.type === type && l.refId === refId;
  const mineStored = storedLeaves.filter(isMine);
  const storedById = new Map(mineStored.map((l) => [l.id, l]));
  const incomingIds = new Set();
  for (const l of incoming) {
    if (!isMine(l)) throw new HttpError(403, 'You can only modify your own leave requests.');
    incomingIds.add(l.id);
    const prev = storedById.get(l.id);
    if (prev) {
      if (l.status !== prev.status) {
        throw new HttpError(403, 'Leave status can only be changed by an administrator.');
      }
    } else if (l.status !== 'pending') {
      throw new HttpError(403, 'New leave requests must start as "pending".');
    }
  }
  for (const l of mineStored) {
    if (!incomingIds.has(l.id) && l.status !== 'pending') {
      throw new HttpError(403, 'Only pending leave requests can be withdrawn.');
    }
  }
  return storedLeaves.filter((l) => !isMine(l)).concat(incoming);
}

/** Merge client-sent sections into the stored state with role checks. */
export function mergeSections(stored, sections, user) {
  if (!isObj(sections)) throw new HttpError(400, 'Body must contain a "sections" object.');
  for (const k of Object.keys(sections)) {
    if (!SECTION_KEYS.includes(k)) throw new HttpError(400, `Unknown section "${k}".`);
  }
  const out = { ...stored };

  if (user.role === 'admin') {
    for (const [k, v] of Object.entries(sections)) {
      if (k === 'users') {
        if (!Array.isArray(v)) throw new HttpError(400, 'Section "users" must be an array.');
        out.users = preserveUserIdentities(stored.users, v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  if (user.role === 'teacher') {
    const me = stored.teachers.find((t) => t.id === user.refId);
    const myClassIds = new Set(me?.classIds || []);
    const myStudentIds = new Set(stored.students.filter((s) => myClassIds.has(s.classId)).map((s) => s.id));
    for (const [k, v] of Object.entries(sections)) {
      if (k === 'attendance') {
        if (!Array.isArray(v)) throw new HttpError(400, 'Section "attendance" must be an array.');
        for (const a of v) {
          if (!myClassIds.has(a?.classId)) {
            throw new HttpError(403, 'Teachers can only mark attendance for their own classes.');
          }
        }
        out.attendance = stored.attendance.filter((a) => !myClassIds.has(a.classId)).concat(v);
      } else if (k === 'marks') {
        if (!Array.isArray(v)) throw new HttpError(400, 'Section "marks" must be an array.');
        for (const m of v) {
          if (!myStudentIds.has(m?.studentId)) {
            throw new HttpError(403, 'Teachers can only enter marks for students in their own classes.');
          }
        }
        out.marks = stored.marks.filter((m) => !myStudentIds.has(m.studentId)).concat(v);
      } else if (k === 'leaves') {
        out.leaves = mergeOwnLeaves(stored.leaves, v, 'teacher', user.refId);
      } else {
        throw new HttpError(403, `Teachers cannot modify "${k}".`);
      }
    }
    return out;
  }

  // student
  for (const [k, v] of Object.entries(sections)) {
    if (k === 'leaves') {
      out.leaves = mergeOwnLeaves(stored.leaves, v, 'student', user.refId);
    } else {
      throw new HttpError(403, `Students cannot modify "${k}".`);
    }
  }
  return out;
}

// ------------------------------------------------------------------- server

export async function startServer(opts = {}) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = opts.rootDir || path.resolve(here, '..');
  const host = opts.host || process.env.HOST || '0.0.0.0';
  const port = opts.port ?? (process.env.PORT ? Number(process.env.PORT) : 5174);
  const dbPath = opts.dbPath || process.env.SCHOOL_DB_PATH || path.join(rootDir, 'data', 'school.db');
  const staticDir = opts.staticDir || path.join(rootDir, 'dist');

  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  const secret =
    opts.secretKey ||
    process.env.SCHOOL_SECRET_KEY ||
    loadOrCreateKeyFile(path.join(path.dirname(path.resolve(dbPath)), '.secret.key'));
  const encKey = deriveKey(secret);

  const sql = await openDatabase(path.resolve(dbPath));
  sql.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      ciphertext TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(username);
    CREATE TABLE IF NOT EXISTS login_attempts (
      username TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL,
      locked_until INTEGER NOT NULL DEFAULT 0
    );
  `);

  let currentState = null;
  function saveState(candidate) {
    let clean;
    try {
      clean = validateAndNormalizeState(candidate);
    } catch (e) {
      throw new HttpError(400, e.message || 'Invalid data.');
    }
    const ciphertext = encryptText(JSON.stringify(clean), encKey);
    sql.tx(() => {
      sql.run(
        'INSERT INTO app_state(id, ciphertext, updated_at) VALUES(1, ?, ?) ON CONFLICT(id) DO UPDATE SET ciphertext=excluded.ciphertext, updated_at=excluded.updated_at',
        ciphertext,
        new Date().toISOString()
      );
    });
    currentState = clean;
    return clean;
  }

  {
    const row = sql.get('SELECT ciphertext FROM app_state WHERE id = 1');
    if (!row) {
      saveState(buildSeed(hashPassword));
    } else {
      try {
        currentState = validateAndNormalizeState(JSON.parse(decryptText(row.ciphertext, encKey)));
      } catch (e) {
        sql.close();
        throw new Error(
          `Stored database could not be decrypted/validated (${e.message}). ` +
            'If the secret key changed, restore data/school.db together with its .secret.key, or move the old file away to start fresh.'
        );
      }
    }
  }

  // ---------------------------------------------------------- http helpers
  // NOTE on framing: the live-preview environment embeds this app in an
  // iframe. `frame-ancestors 'none'` / X-Frame-Options: DENY would make
  // the browser refuse to display it there at all (blank/error page), so
  // framing is restricted to self + the preview hosts instead. Click-
  // jacking protection for other origins is preserved.
  const SECURITY_HEADERS = {
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self' https://*.e2b.app https://e2b.app https://*.arena.ai https://arena.ai; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };

  function sendJson(res, status, obj, extraHeaders = {}) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body),
      ...extraHeaders,
    });
    res.end(body);
  }

  function readJsonBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > BODY_LIMIT) {
          reject(new HttpError(413, 'Request body too large.'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) return resolve({});
        try {
          resolve(JSON.parse(text));
        } catch {
          reject(new HttpError(400, 'Invalid JSON body.'));
        }
      });
      req.on('error', () => reject(new HttpError(400, 'Could not read request body.')));
    });
  }

  function parseCookies(req) {
    const out = {};
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')) {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
  }

  function wantsSecureCookie(req) {
    return (
      process.env.COOKIE_SECURE === '1' ||
      req.headers['x-forwarded-proto'] === 'https' ||
      !!req.socket.encrypted
    );
  }

  function sessionCookie(req, token, maxAgeSec) {
    // Over HTTPS (incl. the embedded live preview) use SameSite=None so
    // the cookie is also sent inside cross-site preview iframes, where
    // Lax cookies are withheld. On plain HTTP (local dev) fall back to
    // Lax, which browsers accept there. CSRF stays covered by the
    // required X-School-Client header on mutating requests.
    if (wantsSecureCookie(req)) {
      return `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=None; Secure; Max-Age=${maxAgeSec}`;
    }
    return `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}`;
  }

  // A session token can arrive either as the HttpOnly cookie (preferred)
  // or as an Authorization: Bearer header. The header path exists for
  // embedded-preview environments where cross-site iframe contexts block
  // SameSite=Lax cookies; the browser client keeps the header token in
  // sessionStorage (tab-scoped) as a fallback.
  function resolveToken(req) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      const t = auth.slice(7).trim();
      if (t) return t;
    }
    // Custom header fallback: some hosting/preview proxies strip the
    // Authorization header, but pass ordinary custom headers through
    // (the login endpoint's X-School-Client header proves this path).
    const custom = req.headers['x-school-token'];
    if (typeof custom === 'string' && custom.trim()) return custom.trim();
    return parseCookies(req)[COOKIE] || null;
  }

  function logAuthFailure(req) {
    // Booleans only — never log credential values.
    console.log(
      `[auth] 401 ${req.method} ${req.url} cookie=${parseCookies(req)[COOKIE] ? 'yes' : 'no'} authorization=${req.headers.authorization ? 'yes' : 'no'} x-school-token=${req.headers['x-school-token'] ? 'yes' : 'no'}`
    );
  }

  function getAuthUser(req) {
    const token = resolveToken(req);
    if (!token) return null;
    const row = sql.get('SELECT username, expires_at FROM sessions WHERE token_hash = ?', hashToken(token));
    if (!row) return null;
    if (row.expires_at <= Date.now()) {
      sql.run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
      return null;
    }
    const raw = currentState.users.find((u) => u.username === row.username);
    if (!raw) {
      sql.run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
      return null;
    }
    return { ...publicUser(raw), token };
  }

  function requireAuth(req) {
    const user = getAuthUser(req);
    if (!user) {
      logAuthFailure(req);
      throw new HttpError(401, 'Please sign in.');
    }
    return user;
  }

  function requireAdmin(user) {
    if (user.role !== 'admin') throw new HttpError(403, 'Administrator access required.');
  }

  function requireClientHeader(req) {
    if (req.headers['x-school-client'] !== '1') {
      throw new HttpError(403, 'Missing client header.');
    }
  }

  // --------------------------------------------------------------- handlers

  async function handleLogin(req, res) {
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    if (!username || !password) throw new HttpError(400, 'Username and password are required.');
    const key = username.toLowerCase();
    const now = Date.now();

    const attempt = sql.get('SELECT attempts, locked_until FROM login_attempts WHERE username = ?', key);
    if (attempt && attempt.locked_until > now) {
      const secs = Math.ceil((attempt.locked_until - now) / 1000);
      sendJson(res, 429, { ok: false, error: `Too many attempts. Try again in ${secs}s.` });
      return;
    }

    const user = currentState.users.find((u) => u.username.toLowerCase() === key);
    const okPw = user ? verifyPassword(password, user.hash) : verifyPassword(password, DUMMY_HASH);

    if (!user || !okPw) {
      const prev = attempt && attempt.locked_until > 0 && attempt.locked_until <= now ? 0 : attempt?.attempts || 0;
      const attempts = prev + 1;
      sql.tx(() => {
        if (attempts >= MAX_ATTEMPTS) {
          sql.run(
            'INSERT INTO login_attempts(username, attempts, locked_until) VALUES(?, 0, ?) ON CONFLICT(username) DO UPDATE SET attempts=0, locked_until=excluded.locked_until',
            key,
            now + LOCK_MS
          );
        } else {
          sql.run(
            'INSERT INTO login_attempts(username, attempts, locked_until) VALUES(?, ?, 0) ON CONFLICT(username) DO UPDATE SET attempts=excluded.attempts, locked_until=0',
            key,
            attempts
          );
        }
      });
      console.log(`[auth] login failed username=${key} attempts=${attempts}`);
      if (attempts >= MAX_ATTEMPTS) {
        sendJson(res, 429, { ok: false, error: 'Too many attempts. Locked for 60 seconds.' });
      } else {
        sendJson(res, 401, { ok: false, error: 'Invalid username or password.' });
      }
      return;
    }

    sql.run('DELETE FROM login_attempts WHERE username = ?', key);

    // Transparent upgrade: legacy/pbkdf2 → scrypt on successful login.
    if (needsUpgrade(user.hash)) {
      const upgraded = structuredClone(currentState);
      const target = upgraded.users.find((u) => u.username === user.username);
      if (target) {
        target.hash = hashPassword(password);
        try {
          saveState(upgraded);
        } catch {}
      }
    }

    const fresh = currentState.users.find((u) => u.username === user.username) || user;
    const token = newSessionToken();
    sql.tx(() => {
      sql.run('DELETE FROM sessions WHERE expires_at <= ?', now);
      sql.run(
        'INSERT INTO sessions(token_hash, username, created_at, expires_at) VALUES(?, ?, ?, ?)',
        hashToken(token),
        fresh.username,
        now,
        now + SESSION_MS
      );
    });
    console.log(`[auth] login ok username=${fresh.username}`);
    sendJson(res, 200, { ok: true, user: publicUser(fresh), token }, { 'Set-Cookie': sessionCookie(req, token, Math.floor(SESSION_MS / 1000)) });
  }

  async function handleApi(req, res, pathname) {
    const method = req.method || 'GET';

    if (pathname === '/api/health') {
      if (method !== 'GET') throw new HttpError(405, 'Method not allowed.');
      sendJson(res, 200, { ok: true, mode: 'server', time: new Date().toISOString() });
      return;
    }

    if (method === 'POST' || method === 'PUT') requireClientHeader(req);

    if (pathname === '/api/auth/login' && method === 'POST') return handleLogin(req, res);

    if (pathname === '/api/auth/logout' && method === 'POST') {
      await readJsonBody(req).catch(() => ({}));
      const token = resolveToken(req);
      if (token) sql.run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
      return;
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getAuthUser(req);
      if (!user) sendJson(res, 401, { ok: false, error: 'Not signed in.' });
      else sendJson(res, 200, { ok: true, user: publicUser(user) });
      return;
    }

    if (pathname === '/api/auth/change-password' && method === 'POST') {
      const user = requireAuth(req);
      const body = await readJsonBody(req);
      const oldPw = String(body.oldPassword || '');
      const newPw = String(body.newPassword || '');
      const raw = currentState.users.find((u) => u.username === user.username);
      if (!raw || !verifyPassword(oldPw, raw.hash)) {
        sendJson(res, 401, { ok: false, error: 'Current password is incorrect.' });
        return;
      }
      if (newPw.length < 8) throw new HttpError(400, 'New password must be at least 8 characters.');
      if (newPw.length > 200) throw new HttpError(400, 'Password is too long.');
      const next = structuredClone(currentState);
      next.users.find((u) => u.username === user.username).hash = hashPassword(newPw);
      saveState(next);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/db' && method === 'GET') {
      const user = requireAuth(req);
      sendJson(res, 200, { ok: true, state: filterStateForUser(currentState, user) });
      return;
    }

    if (pathname === '/api/db' && method === 'PUT') {
      const user = requireAuth(req);
      const body = await readJsonBody(req);
      let candidate;
      if (body && body.replace === true) {
        requireAdmin(user);
        if (!isObj(body.state)) throw new HttpError(400, 'Body must contain a "state" object.');
        const incoming = structuredClone(body.state);
        if (Array.isArray(incoming.users)) {
          incoming.users = preserveUserIdentities(currentState.users, incoming.users);
        }
        candidate = incoming;
      } else {
        candidate = mergeSections(currentState, body?.sections, user);
      }
      saveState(candidate);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/admin/reset' && method === 'POST') {
      const user = requireAuth(req);
      requireAdmin(user);
      await readJsonBody(req).catch(() => ({}));
      saveState(buildSeed(hashPassword));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/backup/export' && method === 'POST') {
      const user = requireAuth(req);
      requireAdmin(user);
      const body = await readJsonBody(req);
      const passphrase = String(body.passphrase || '');
      if (passphrase.length < 8) throw new HttpError(400, 'Backup passphrase must be at least 8 characters.');
      sendJson(res, 200, { ok: true, envelope: encryptBackup(currentState, passphrase) });
      return;
    }

    if (pathname === '/api/backup/import' && method === 'POST') {
      const user = requireAuth(req);
      requireAdmin(user);
      const body = await readJsonBody(req);
      const passphrase = String(body.passphrase || '');
      if (!passphrase) throw new HttpError(400, 'Backup passphrase is required.');
      let decrypted;
      try {
        decrypted = decryptBackup(body.envelope, passphrase);
      } catch (e) {
        throw new HttpError(400, e.message);
      }
      try {
        saveState(decrypted);
      } catch (e) {
        if (e instanceof HttpError) throw new HttpError(400, `Invalid backup: ${e.message}`);
        throw e;
      }
      // Invalidate other sessions (users/passwords may have changed).
      const token = resolveToken(req);
      if (token) {
        sql.run('DELETE FROM sessions WHERE token_hash != ?', hashToken(token));
      } else {
        sql.run('DELETE FROM sessions');
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    throw new HttpError(404, 'API route not found.');
  }

  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.map': 'application/json',
    '.txt': 'text/plain; charset=utf-8',
  };

  function serveFile(res, method, filePath) {
    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const rel = path.relative(path.resolve(staticDir), filePath);
    let cache = 'public, max-age=3600';
    if (rel.startsWith('assets' + path.sep)) cache = 'public, max-age=31536000, immutable';
    if (path.basename(filePath) === 'index.html') cache = 'no-cache';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cache,
      'Content-Length': stat.size,
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }

  async function handleStatic(req, res, pathname) {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
    let rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
    const root = path.resolve(staticDir);
    let filePath = path.resolve(root, rel);
    if (!(filePath === root || filePath.startsWith(root + path.sep))) {
      throw new HttpError(403, 'Forbidden.');
    }
    try {
      if (fs.statSync(filePath).isFile()) {
        serveFile(res, method, filePath);
        return;
      }
    } catch {}
    // SPA fallback for extensionless routes.
    if (!path.extname(rel)) {
      const index = path.join(root, 'index.html');
      if (fs.existsSync(index)) {
        serveFile(res, method, index);
        return;
      }
    }
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found. (If you are running the Vite dev server, open the Vite URL; the API server serves the app only after `npm run build`.)');
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname);
      } else {
        await handleStatic(req, res, pathname);
      }
    } catch (e) {
      if (e instanceof HttpError) {
        if (!res.headersSent) sendJson(res, e.status, { ok: false, error: e.message });
      } else {
        console.error('[schoolmgmt] request error:', e);
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'Internal server error.' });
        else res.end();
      }
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const actualPort = server.address().port;

  return {
    server,
    host,
    port: actualPort,
    dbPath: path.resolve(dbPath),
    staticDir,
    getState: () => currentState,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          try {
            sql.close();
          } catch {}
          resolve();
        });
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      }),
  };
}

// ---------------------------------------------------------------------- CLI

const isMain = (() => {
  try {
    return !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (isMain) {
  startServer()
    .then((app) => {
      console.log(`[schoolmgmt] server listening on http://${app.host}:${app.port}`);
      console.log(`[schoolmgmt] database: ${app.dbPath} (AES-256-GCM encrypted)`);
      console.log(`[schoolmgmt] static frontend: ${app.staticDir}`);
      const shutdown = () => {
        app.close().then(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((e) => {
      console.error('[schoolmgmt] failed to start:', e.message);
      process.exit(1);
    });
}
