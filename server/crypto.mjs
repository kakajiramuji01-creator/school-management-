// Server-side cryptography (Node built-ins only).
//
// - Passwords: scrypt (per-user random salt) — format
//   "scrypt$N$r$p$saltB64$hashB64". Verification also accepts the
//   browser's pbkdf2$… format and the old legacy demo hash so accounts
//   created offline can sign in once and are then upgraded to scrypt.
// - Database at rest: the whole app state is stored in SQLite as a
//   single AES-256-GCM ciphertext (key derived from the server secret).
// - Backups: same envelope format the browser uses — PBKDF2-SHA256
//   (210k iterations) + AES-256-GCM with a user passphrase.
// - Sessions: random tokens; only SHA-256 hashes are stored in the DB.
import crypto from 'node:crypto';
import { hashPassword as legacyHash } from '../src/lib/hash.js';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEYLEN = 64;
const BACKUP_ITER = 210000;

// ---------------------------------------------------------------- passwords

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(pw), salt, KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

/** A valid-format hash of a random password, for timing-equalised dummy verifications. */
export const DUMMY_HASH = (() => {
  const salt = Buffer.from('sm-dummy-salt-16');
  const derived = crypto.scryptSync('dummy-password-not-real', salt, KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
})();

function safeEqual(a, b) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function verifyPassword(pw, stored) {
  if (typeof stored !== 'string' || !stored) return false;
  try {
    if (stored.startsWith('scrypt$')) {
      const parts = stored.split('$');
      if (parts.length !== 6) return false;
      const N = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      if (![N, r, p].every((n) => Number.isInteger(n) && n > 0)) return false;
      const salt = Buffer.from(parts[4], 'base64');
      const expected = Buffer.from(parts[5], 'base64');
      const derived = crypto.scryptSync(String(pw), salt, expected.length, { N, r, p });
      return safeEqual(derived, expected);
    }
    if (stored.startsWith('pbkdf2$')) {
      const parts = stored.split('$');
      if (parts.length !== 4) return false;
      const iterations = Number(parts[1]);
      if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 2000000) return false;
      const salt = Buffer.from(parts[2], 'base64');
      const expected = Buffer.from(parts[3], 'base64');
      const derived = crypto.pbkdf2Sync(String(pw), salt, iterations, expected.length, 'sha256');
      return safeEqual(derived, expected);
    }
    if (/^[0-9a-f]{16}$/.test(stored)) {
      return safeEqual(Buffer.from(legacyHash(pw)), Buffer.from(stored));
    }
  } catch {
    return false;
  }
  return false;
}

export function needsUpgrade(stored) {
  return !(typeof stored === 'string' && stored.startsWith('scrypt$'));
}

// ------------------------------------------------------------ AES-256-GCM

/** Derive a 32-byte key from arbitrary secret material. */
export function deriveKey(secretMaterial) {
  return crypto.createHash('sha256').update(String(secretMaterial)).digest();
}

export function encryptText(plaintext, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64')}.${tag.toString('base64')}.${ct.toString('base64')}`;
}

export function decryptText(payload, key) {
  const parts = String(payload).split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Bad ciphertext format.');
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ct = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

// ------------------------------------------------------------------ tokens

export function newSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

// ------------------------------------------------------ backup envelopes
// Identical format to the browser codec in src/lib/db.js.

export function encryptBackup(obj, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(String(passphrase), salt, BACKUP_ITER, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  return {
    app: 'schoolmgmt-backup',
    v: 1,
    kdf: 'pbkdf2-sha256',
    iter: BACKUP_ITER,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ct: Buffer.concat([ct, cipher.getAuthTag()]).toString('base64'),
  };
}

export function decryptBackup(env, passphrase) {
  if (!env || env.app !== 'schoolmgmt-backup' || typeof env.ct !== 'string') {
    throw new Error('Not an encrypted School Management backup.');
  }
  const iterations = Number(env.iter);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 2000000) {
    throw new Error('Corrupt backup file (bad KDF parameters).');
  }
  try {
    const salt = Buffer.from(env.salt, 'base64');
    const iv = Buffer.from(env.iv, 'base64');
    const raw = Buffer.from(env.ct, 'base64');
    if (raw.length < 17) throw new Error('short');
    const ct = raw.subarray(0, raw.length - 16);
    const tag = raw.subarray(raw.length - 16);
    const key = crypto.pbkdf2Sync(String(passphrase), salt, iterations, 32, 'sha256');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    return JSON.parse(plain);
  } catch {
    throw new Error('Wrong passphrase or corrupted backup file.');
  }
}
