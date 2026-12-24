import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed.mjs';
import { hashPassword } from '../src/lib/hash.js';
import { validateAndNormalizeState } from '../src/lib/validate.mjs';

const seed = () => structuredClone(buildSeed(hashPassword));

test('seed data passes validation', () => {
  const s = validateAndNormalizeState(seed());
  assert.equal(s.students.length, 18);
  assert.equal(s.users.length, 27);
  assert.equal(s.classes.length, 6);
});

test('missing sections are rejected', () => {
  const s = seed();
  delete s.teachers;
  assert.throws(() => validateAndNormalizeState(s), /"teachers" must be an array/);
});

test('duplicate usernames are rejected', () => {
  const s = seed();
  s.users.push({ ...s.users[0] });
  assert.throws(() => validateAndNormalizeState(s), /Duplicate username/);
});

test('out-of-range marks are rejected', () => {
  const s = seed();
  s.marks[0].score = 150;
  assert.throws(() => validateAndNormalizeState(s), /out of range/);
});

test('invalid attendance values are rejected', () => {
  const s = seed();
  s.attendance[0].records[Object.keys(s.attendance[0].records)[0]] = 'X';
  assert.throws(() => validateAndNormalizeState(s), /Invalid attendance value/);
});

test('unknown references are rejected', () => {
  const s = seed();
  s.students[0].classId = 'ghost-class';
  assert.throws(() => validateAndNormalizeState(s), /unknown class/);
});

test('empty password hashes rejected unless explicitly allowed (API view)', () => {
  const s = seed();
  s.users = s.users.map((u) => ({ ...u, hash: '' }));
  assert.throws(() => validateAndNormalizeState(s), /no password hash/);
  const ok = validateAndNormalizeState(s, { allowEmptyHashes: true, strictRefs: false });
  assert.equal(ok.users.length, 27);
});

test('unknown extra fields are dropped (whitelist normalize)', () => {
  const s = seed();
  s.students[0].evilField = 'x';
  s.users[0].isSuperAdmin = true;
  const clean = validateAndNormalizeState(s);
  assert.equal(clean.students[0].evilField, undefined);
  assert.equal(clean.users[0].isSuperAdmin, undefined);
});
