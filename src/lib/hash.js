// Password hashing helpers (browser side).
//
// Three stored formats are recognised:
//   1. "scrypt$N$r$p$saltB64$hashB64"  — created by the backend server
//      (preferred, verified server-side; never created in the browser).
//   2. "pbkdf2$iterations$saltB64$hashB64" — created here via WebCrypto
//      PBKDF2-SHA256 for the offline/local fallback mode.
//   3. Legacy 16-hex demo hash — kept ONLY so old local data created by
//      earlier versions can still sign in once; it is upgraded to PBKDF2
//      immediately after a successful local login. Do not create new
//      legacy hashes for real passwords (it is still used for the
//      auto-created demo accounts studentN/stud123 etc., which the server
//      upgrades to scrypt on first login).

const SALT = 'sm::v1::';
const PBKDF2_ITER = 210000;
const PBKDF2_KEYLEN = 32; // bytes

/** Legacy demo hash (sync). Kept for backwards compatibility only. */
export function hashPassword(pw) {
  const s = SALT + String(pw) + '::end';
  let h1 = 0x811c9dc5;
  let h2 = 0x1000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 + c + i * 31, 0x85ebca6b) ^ (h2 >>> 13);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function isLegacyHash(stored) {
  return typeof stored === 'string' && /^[0-9a-f]{16}$/.test(stored);
}

function toB64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function fromB64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function ctEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function pbkdf2(pw, saltBytes, iterations, keylenBytes) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pw)), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    key,
    keylenBytes * 8
  );
  return new Uint8Array(bits);
}

/** Strong browser-side hash: PBKDF2-SHA256, 210k iterations, random salt. */
export async function hashPasswordStrong(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await pbkdf2(pw, salt, PBKDF2_ITER, PBKDF2_KEYLEN);
  return `pbkdf2$${PBKDF2_ITER}$${toB64(salt)}$${toB64(derived)}`;
}

/**
 * Verify a password against a stored hash (browser side).
 * Supports pbkdf2$… (async WebCrypto) and the legacy demo format.
 * Returns false for scrypt$ hashes — those are verified by the server.
 */
export async function verifyPassword(pw, stored) {
  if (typeof stored !== 'string' || !stored) return false;
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 2000000) return false;
    try {
      const salt = fromB64(parts[2]);
      const expected = fromB64(parts[3]);
      const derived = await pbkdf2(pw, salt, iterations, expected.length);
      return ctEqual(derived, expected);
    } catch {
      return false;
    }
  }
  if (isLegacyHash(stored)) return hashPassword(pw) === stored;
  return false;
}

/** True if the stored hash should be replaced with a stronger format. */
export function needsUpgrade(stored) {
  return typeof stored === 'string' && !stored.startsWith('pbkdf2$') && !stored.startsWith('scrypt$');
}
