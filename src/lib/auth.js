// Session auth with brute-force lockout (demo-grade; see README).
import { getDb, updateDb } from './db.js';
import { hashPassword } from './hash.js';

const SESSION_KEY = 'schoolmgmt:session';
const LOCK_PREFIX = 'schoolmgmt:lock:';
const MAX_ATTEMPTS = 5;
const LOCK_MS = 60_000;
const SESSION_MS = 12 * 60 * 60 * 1000;

export function login(username, password) {
  const key = LOCK_PREFIX + String(username).toLowerCase().trim();
  let lock = null;
  try {
    lock = JSON.parse(sessionStorage.getItem(key) || 'null');
  } catch {
    lock = null;
  }
  const now = Date.now();
  if (lock && lock.until > now) {
    const secs = Math.ceil((lock.until - now) / 1000);
    return { ok: false, error: `Too many attempts. Try again in ${secs}s.` };
  }

  const uname = String(username).toLowerCase().trim();
  const user = getDb().users.find((u) => u.username.toLowerCase() === uname);

  if (!user || user.hash !== hashPassword(password)) {
    let prev = 0;
    if (lock) {
      const expired = lock.until > 0 && lock.until <= now;
      prev = expired ? 0 : lock.attempts || 0;
    }
    const attempts = prev + 1;
    const payload =
      attempts >= MAX_ATTEMPTS
        ? { attempts: 0, until: now + LOCK_MS }
        : { attempts, until: 0 };
    try { sessionStorage.setItem(key, JSON.stringify(payload)); } catch { /* storage blocked */ }
    return {
      ok: false,
      error:
        attempts >= MAX_ATTEMPTS
          ? 'Too many attempts. Locked for 60 seconds.'
          : 'Invalid username or password.',
    };
  }

  try { sessionStorage.removeItem(key); } catch { /* ignore */ }
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ username: user.username, at: now })); } catch { /* ignore */ }
  return { ok: true };
}

export function logout() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

export function getSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (!s) return null;
    if (Date.now() - s.at > SESSION_MS) {
      logout();
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function currentUser() {
  const s = getSession();
  if (!s) return null;
  const u = getDb().users.find((x) => x.username === s.username);
  if (!u) {
    logout();
    return null;
  }
  return u;
}

export function changePassword(oldPw, newPw) {
  const s = getSession();
  if (!s) return { ok: false, error: 'Not signed in.' };
  const user = getDb().users.find((u) => u.username === s.username);
  if (!user || user.hash !== hashPassword(oldPw)) {
    return { ok: false, error: 'Current password is incorrect.' };
  }
  if (!newPw || String(newPw).length < 6) {
    return { ok: false, error: 'New password must be at least 6 characters.' };
  }
  updateDb((d) => {
    const u = d.users.find((x) => x.username === s.username);
    if (u) u.hash = hashPassword(newPw);
  });
  return { ok: true };
}

export const ROLE_LABEL = { admin: 'Administrator', teacher: 'Teacher', student: 'Student' };
