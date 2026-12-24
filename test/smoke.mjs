// Runtime smoke test (run with: npx vite-node test/smoke.mjs)
// Simulates a browser environment with in-memory storage, then exercises
// the seed, auth (local fallback mode), CRUD and encrypted
// backup/restore paths end-to-end.
import assert from 'node:assert/strict';

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}
globalThis.localStorage = makeStorage();
globalThis.sessionStorage = makeStorage();

const db = await import('../src/lib/db.js');
const auth = await import('../src/lib/auth.js');

// --- seed ------------------------------------------------------------------
const d = db.getDb();
assert.equal(d.classes.length, 6, 'classes');
assert.equal(d.students.length, 18, 'students');
assert.equal(d.teachers.length, 8, 'teachers');
assert.equal(d.users.length, 1 + 8 + 18, 'users');
assert.ok(d.timetable.length > 0, 'timetable seeded');
assert.ok(d.fees.length > 0, 'fees seeded');
assert.ok(d.marks.length > 0, 'marks seeded');
assert.ok(d.attendance.length > 0, 'attendance seeded');

// timetable must have no teacher double-booked at seed
{
  const seen = new Map();
  for (const t of d.timetable) {
    const k = `${t.teacherId}|${t.day}|${t.period}`;
    assert.ok(!seen.has(k), `conflict: ${k}`);
    seen.set(k, t.classId);
  }
}

// every subject cell must resolve to a real subject and teacher
for (const t of d.timetable) {
  assert.ok(d.subjects.some((s) => s.id === t.subjectId), 'subject exists');
  assert.ok(d.teachers.some((x) => x.id === t.teacherId), 'teacher exists');
  assert.ok(d.classes.some((c) => c.id === t.classId), 'class exists');
}

// --- auth (local fallback mode; no backend in this process) -----------------
assert.equal((await auth.login('admin', 'admin123')).ok, true, 'admin login');
assert.equal((await auth.login('ADMIN', 'admin123')).ok, true, 'case-insensitive login');
assert.equal((await auth.login('admin', 'wrong')).ok, false, 'bad password rejected');
assert.equal((await auth.login('ghost', 'x')).ok, false, 'unknown user rejected');
assert.equal(auth.currentUser()?.role, 'admin', 'session resolves user');

// legacy hash must have been upgraded to PBKDF2 after the good admin login
{
  const admin = db.getDb().users.find((u) => u.username === 'admin');
  assert.ok(admin.hash.startsWith('pbkdf2$'), 'legacy hash upgraded to pbkdf2');
}

// change password: rejects short, accepts valid, new password works
assert.equal((await auth.changePassword('admin123', 'short')).ok, false, 'short password rejected');
assert.equal((await auth.changePassword('wrong-old', 'newadmin123')).ok, false, 'wrong current password rejected');
assert.equal((await auth.changePassword('admin123', 'newadmin123')).ok, true, 'password changed');
await auth.logout();
assert.equal(auth.currentUser(), null, 'after logout');
assert.equal((await auth.login('admin', 'admin123')).ok, false, 'old password no longer works');
assert.equal((await auth.login('admin', 'newadmin123')).ok, true, 'new password works');
assert.equal((await auth.changePassword('newadmin123', 'admin123')).ok, true, 'password changed back');
await auth.logout();

// lockout (local mode keeps the sessionStorage lockout as a fallback)
for (let i = 0; i < 4; i++) await auth.login('teacher1', 'bad');
assert.equal((await auth.login('teacher1', 'bad')).ok, false, 'locks after 5 failures');
assert.match((await auth.login('teacher1', 'bad')).error ?? '', /Try again in \d+s/, 'lock message');
assert.equal((await auth.login('teacher1', 'teach123')).ok, false, 'locked even for good password');
sessionStorage.clear(); // drop the lock for the rest of the test
assert.equal((await auth.login('teacher1', 'teach123')).ok, true, 'teacher login after unlock');
assert.equal(auth.currentUser().role, 'teacher', 'teacher role');
await auth.logout();
assert.equal(auth.currentUser(), null, 'logout clears session');

assert.equal((await auth.login('student1', 'stud123')).ok, true, 'student login');
await auth.logout();

// --- CRUD + encrypted backup ------------------------------------------------
db.updateDb((x) => {
  x.students.push({ id: 'stu_test', rollNo: '6A-99', name: 'Test Student', classId: 'c6a' });
});
assert.equal(db.getDb().students.length, 19, 'student added');

const envelope = await db.exportBackup('backup-pass-123');
const backupText = JSON.stringify(envelope);
assert.ok(!backupText.includes('Aarav'), 'encrypted backup hides plaintext');
assert.ok(!backupText.includes('Test Student'), 'encrypted backup hides new student');

db.updateDb((x) => {
  x.students = [];
});
assert.equal(db.getDb().students.length, 0, 'students cleared');

await assert.rejects(db.importBackup(backupText, 'wrong-pass-123'), /Wrong passphrase/, 'wrong passphrase rejected');
assert.equal(db.getDb().students.length, 0, 'data untouched after wrong passphrase');

await db.importBackup(backupText, 'backup-pass-123');
assert.equal(db.getDb().students.length, 19, 'encrypted backup restored');

await assert.rejects(db.importBackup('{"nope":1}'), /Invalid backup/, 'bad backup rejected');
// a structurally-valid JSON with broken references must also be rejected
{
  const broken = JSON.parse(db.exportJson());
  broken.students[0].classId = 'no-such-class';
  await assert.rejects(db.importBackup(JSON.stringify(broken)), /Invalid backup/, 'broken references rejected');
}

await db.resetDb();
assert.equal(db.getDb().students.length, 18, 'reset reseeds');

// --- SSR render smoke: every route must render for every role ---------------
const { renderToString } = await import('react-dom/server');
const React = (await import('react')).default;
const { HashRouter } = await import('react-router-dom');

globalThis.document = {
  title: '',
  addEventListener() {},
  removeEventListener() {},
  getElementById: () => null,
  querySelector: () => null,
  createElement: () => ({ style: {}, setAttribute() {}, click() {}, appendChild() {} }),
};
globalThis.window = {
  location: { hash: '#/', pathname: '/', search: '', href: 'http://localhost/#/', origin: 'http://localhost' },
  addEventListener() {},
  removeEventListener() {},
  history: { state: null, pushState() {}, replaceState() {} },
  confirm: () => true,
};
globalThis.document.defaultView = globalThis.window;
globalThis.window.document = globalThis.document;

const App = (await import('../src/App.jsx')).default;

function renderRoute(hash, username) {
  globalThis.window.location.hash = hash;
  sessionStorage.clear();
  if (username) {
    sessionStorage.setItem(
      'schoolmgmt:session',
      JSON.stringify({ username, at: Date.now() })
    );
  }
  const html = renderToString(
    React.createElement(HashRouter, null, React.createElement(App))
  );
  assert.ok(html.length > 400, `route ${hash} as ${username || 'guest'} rendered too little`);
  assert.ok(!html.includes('undefined<'), `route ${hash} as ${username || 'guest'} has undefined nodes`);
  return html;
}

const ROUTES = ['/', '/students', '/teachers', '/timetable', '/attendance', '/fees', '/exams', '/leaves', '/settings'];
renderRoute('#/login', null);
for (const u of ['admin', 'teacher1', 'student1']) {
  for (const r of ROUTES) {
    renderRoute(`#${r}`, u);
  }
}
sessionStorage.clear();
console.log('✅ smoke: seed, auth (lockout, pbkdf2 upgrade, change-password), CRUD, encrypted backup/restore, SSR render all OK');
