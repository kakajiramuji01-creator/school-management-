// Demo-grade password hashing (fast non-cryptographic hash with a salt).
// Fine for a local/offline demo app; a networked production deployment
// should use server-side salted hashing (bcrypt/argon2/scrypt) instead.

const SALT = 'sm::v1::';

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
