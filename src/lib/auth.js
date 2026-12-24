// Authentication — server-backed in PRIMARY mode, local fallback offline.
//
// Server mode: credentials are verified by the backend (scrypt hashes in
// the encrypted SQLite database, DB-backed lockout). The session is an
// HttpOnly cookie holding a random token whose SHA-256 hash is stored in
// the DB — it cannot be forged by editing browser storage, and logout /
// expiry truly invalidate it server-side. The legacy sessionStorage
// session is IGNORED in server mode.
//
// Local mode (no backend reachable — static hosting / offline file):
// same behaviour as before, but passwords are verified with PBKDF2 and
// upgraded from the legacy demo hash on first successful login. This
// mode is for demo/offline use only; the security boundary is the server.
import {
  apiFetch,
  clearAuthToken,
  clearServerCache,
  getDb,
  getMode,
  getServerUser,
  isServerMode,
  loadServerDb,
  notifyDb,
  probeServer,
  setAuthToken,
  setServerUser,
  setSessionExpiredHandler,
  updateDb,
} from './db.js';
import { hashPasswordStrong, needsUpgrade, verifyPassword } from './hash.js';

const SESSION_KEY = 'schoolmgmt:session';
const LOCK_PREFIX = 'schoolmgmt:lock:';
const MAX_ATTEMPTS = 5;
const LOCK_MS = 60_000;
const SESSION_MS = 12 * 60 * 60 * 1000;

export const ROLE_LABEL = { admin: 'Administrator', teacher: 'Teacher', student: 'Student' };

// When the server reports 401 mid-session, drop the cached user + data so
// route guards re-render and send the user back to /login.
setSessionExpiredHandler(() => {
  setServerUser(null);
  clearAuthToken();
  clearServerCache();
  notifyDb();
});

/** Synchronous current-user accessor used by pages (cache-backed). */
export function currentUser() {
  if (isServerMode()) return getServerUser();
  const s = getSession();
  if (!s) return null;
  const u = getDb().users.find((x) => x.username === s.username);
  if (!u) {
    logout();
    return null;
  }
  return u;
}

export async function login(username, password) {
  const server = await probeServer();
  if (server) {
    let res;
    try {
      res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: String(username), password: String(password) }),
      });
    } catch {
      return { ok: false, error: 'Could not reach the server. Please try again.' };
    }
    const j = await res.json().catch(() => null);
    if (res.ok && j && j.ok && j.user) {
      setServerUser(j.user);
      if (j.token) setAuthToken(j.token);
      try {
        await loadServerDb();
      } catch (firstErr) {
        // One automatic retry for transient network/proxy hiccups.
        try {
          await new Promise((r) => setTimeout(r, 600));
          await loadServerDb();
        } catch {
          setServerUser(null);
          clearAuthToken();
          clearServerCache();
          const detail = firstErr?.message || 'network error';
          return {
            ok: false,
            error: `Signed in, but loading school data failed (${detail}). Please press the preview refresh button and try again.`,
          };
        }
      }
      notifyDb();
      return { ok: true };
    }
    return { ok: false, error: (j && j.error) || 'Invalid username or password.' };
  }

  // ---- local fallback (offline demo mode) ----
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
  const okPw = user ? await verifyPassword(password, user.hash) : false;

  if (!user || !okPw) {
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
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
    } catch {}
    return {
      ok: false,
      error:
        attempts >= MAX_ATTEMPTS
          ? 'Too many attempts. Locked for 60 seconds.'
          : 'Invalid username or password.',
    };
  }

  try {
    sessionStorage.removeItem(key);
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ username: user.username, at: now }));
  } catch {}

  // Upgrade legacy hashes to PBKDF2 transparently on first good login.
  if (needsUpgrade(user.hash)) {
    try {
      const strong = await hashPasswordStrong(password);
      updateDb((d) => {
        const u = d.users.find((x) => x.username === user.username);
        if (u) u.hash = strong;
      });
    } catch {}
  }
  notifyDb();
  return { ok: true };
}

export async function logout() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {}
  if (isServerMode()) {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
    } catch {}
    setServerUser(null);
    clearAuthToken();
    clearServerCache();
  }
  notifyDb();
}

export function getSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (!s) return null;
    if (Date.now() - s.at > SESSION_MS) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

/**
 * Boot-time reconciliation: probe for a backend; in server mode trust
 * ONLY the server session (GET /api/auth/me) and load the DB. In local
 * mode there is nothing to do (currentUser() reads storage lazily).
 */
export async function initSession() {
  const server = await probeServer();
  if (!server) return;
  try {
    const res = await apiFetch('/api/auth/me');
    if (res.ok) {
      const j = await res.json().catch(() => null);
      if (j && j.user) {
        setServerUser(j.user);
        await loadServerDb().catch(() => {});
        notifyDb();
        return;
      }
    }
  } catch {}
  setServerUser(null);
  notifyDb();
}

export async function changePassword(oldPw, newPw) {
  if (String(newPw || '').length < 8) {
    return { ok: false, error: 'New password must be at least 8 characters.' };
  }
  if (isServerMode()) {
    let res;
    try {
      res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPassword: String(oldPw), newPassword: String(newPw) }),
      });
    } catch {
      return { ok: false, error: 'Could not reach the server.' };
    }
    const j = await res.json().catch(() => null);
    if (res.status === 401 && (!j || !j.error)) {
      setServerUser(null);
      clearAuthToken();
      clearServerCache();
      notifyDb();
      return { ok: false, error: 'Session expired. Please sign in again.' };
    }
    if (res.ok && j && j.ok) return { ok: true };
    return { ok: false, error: (j && j.error) || 'Could not change password.' };
  }

  const s = getSession();
  if (!s) return { ok: false, error: 'Not signed in.' };
  const user = getDb().users.find((u) => u.username === s.username);
  if (!user || !(await verifyPassword(oldPw, user.hash))) {
    return { ok: false, error: 'Current password is incorrect.' };
  }
  const strong = await hashPasswordStrong(newPw);
  updateDb((d) => {
    const u = d.users.find((x) => x.username === s.username);
    if (u) u.hash = strong;
  });
  return { ok: true };
}

export { getMode };
