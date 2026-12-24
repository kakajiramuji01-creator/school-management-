// Runtime smoke test (run with: npx vite-node test/smoke.mjs)
// Simulates a browser environment with in-memory storage, then exercises
// the seed, auth, CRUD and backup paths end-to-end.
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

// --- auth ------------------------------------------------------------------
assert.equal(auth.login('admin', 'admin123').ok, true, 'admin login');
assert.equal(auth.login('ADMIN', 'admin123').ok, true, 'case-insensitive login');
assert.equal(auth.login('admin', 'wrong').ok, false, 'bad password rejected');
assert.equal(auth.login('ghost', 'x').ok, false, 'unknown user rejected');
assert.equal(auth.currentUser()?.role, 'admin', 'session resolves user');

for (let i = 0; i < 4; i++) auth.login('teacher1', 'bad');
assert.equal(auth.login('teacher1', 'bad').ok, false, 'locks after 5 failures');
assert.match(auth.login('teacher1', 'bad').error ?? '', /Try again in \d+s/, 'lock message');
assert.equal(auth.login('teacher1', 'teach123').ok, false, 'locked even for good password');
sessionStorage.clear(); // drop the lock for the rest of the test
assert.equal(auth.login('teacher1', 'teach123').ok, true, 'teacher login after unlock');
assert.equal(auth.currentUser().role, 'teacher', 'teacher role');
auth.logout();
assert.equal(auth.currentUser(), null, 'logout clears session');

assert.equal(auth.login('student1', 'stud123').ok, true, 'student login');
auth.logout();

// --- CRUD + backup ---------------------------------------------------------
db.updateDb((x) => {
  x.students.push({ id: 'stu_test', rollNo: '6A-99', name: 'Test Student', classId: 'c6a' });
});
assert.equal(db.getDb().students.length, 19, 'student added');

const json = db.exportJson();
db.updateDb((x) => {
  x.students = [];
});
assert.equal(db.getDb().students.length, 0, 'students cleared');
db.importJson(json);
assert.equal(db.getDb().students.length, 19, 'backup restored');
assert.throws(() => db.importJson('{"nope":1}'), /valid/i, 'bad backup rejected');

db.resetDb();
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
console.log('✅ smoke: seed, auth (lockout), CRUD, backup/restore, SSR render all OK');
