// Backend integration tests: real HTTP server + real SQLite file on disk.
// Covers auth/lockout, encryption at rest, role-filtered reads,
// role-enforced writes, password upgrade, encrypted backup round-trip.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/server.mjs';
import { hashPassword as legacyHash } from '../src/lib/hash.js';

let app;
let base;
let tmpDir;

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolmgmt-test-'));
  app = await startServer({
    host: '127.0.0.1',
    port: 0,
    dbPath: path.join(tmpDir, 'test.db'),
    secretKey: 'test-secret-key-for-integration-tests',
    staticDir: path.join(tmpDir, 'dist-empty'),
  });
  base = `http://127.0.0.1:${app.port}`;
});

after(async () => {
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function api(pathname, { method = 'GET', cookie, body, rawHeaders } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-School-Client': '1',
    ...(cookie ? { Cookie: cookie } : {}),
    ...(rawHeaders || {}),
  };
  const res = await fetch(base + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  const setCookie = res.headers.get('set-cookie');
  return {
    status: res.status,
    json,
    text,
    headers: res.headers,
    cookie: setCookie ? setCookie.split(';')[0] : null,
  };
}

async function login(u, p) {
  const r = await api('/api/auth/login', { method: 'POST', body: { username: u, password: p } });
  return r;
}

const NEW_LEAVE = (over = {}) => ({
  id: 'lv_test1',
  type: 'student',
  refId: 'stu_1',
  from: '2027-02-01',
  to: '2027-02-02',
  reason: 'Integration test leave',
  status: 'pending',
  appliedOn: '2027-01-01',
  ...over,
});

test('backend server (HTTP + SQLite + encryption + RBAC)', async (t) => {
  let adminCookie;
  let studentCookie;
  let teacherCookie;

  await t.test('health endpoint and security headers', async () => {
    const r = await api('/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('content-security-policy') || '', /frame-ancestors 'self'/);
    assert.ok(!(r.headers.get('content-security-policy') || '').includes("'none'"), 'preview iframe framing allowed');
    assert.notEqual(r.headers.get('x-frame-options'), 'DENY');
  });

  await t.test('unauthenticated and forged sessions are rejected', async () => {
    assert.equal((await api('/api/db')).status, 401);
    assert.equal((await api('/api/db', { cookie: 'school_session=forged-token' })).status, 401);
    assert.equal((await api('/api/auth/me')).status, 401);
  });

  await t.test('mutating requests without the client header are rejected (CSRF guard)', async () => {
    const res = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin123' }),
    });
    assert.equal(res.status, 403);
  });

  await t.test('brute-force lockout after 5 failures (DB-backed)', async () => {
    for (let i = 0; i < 4; i++) {
      const r = await login('teacher2', 'wrong');
      assert.equal(r.status, 401, `attempt ${i + 1}`);
    }
    const fifth = await login('teacher2', 'wrong');
    assert.equal(fifth.status, 429, '5th failure locks');
    const correctWhileLocked = await login('teacher2', 'teach123');
    assert.equal(correctWhileLocked.status, 429, 'even the correct password is blocked while locked');
    assert.match(correctWhileLocked.json.error, /Try again in \d+s/);
  });

  await t.test('admin login; GET /api/db strips password hashes', async () => {
    const r = await login('admin', 'admin123');
    assert.equal(r.status, 200);
    assert.ok(r.cookie, 'session cookie set');
    assert.equal(r.json.user.role, 'admin');
    adminCookie = r.cookie;

    const dbRes = await api('/api/db', { cookie: adminCookie });
    assert.equal(dbRes.status, 200);
    assert.equal(dbRes.json.state.students.length, 18);
    assert.ok(dbRes.json.state.users.every((u) => u.hash === ''), 'hashes stripped');
    assert.ok(!dbRes.text.includes('scrypt$'), 'no hash material in response');
  });

  await t.test('Bearer token works when cookies are blocked (embedded preview)', async () => {
    const r = await login('teacher3', 'teach123');
    assert.equal(r.status, 200);
    assert.ok(r.json.token, 'login returns token for header fallback');
    const dbRes = await api('/api/db', { rawHeaders: { Authorization: `Bearer ${r.json.token}` } });
    assert.equal(dbRes.status, 200, 'header-only auth accepted');
    const me = await api('/api/auth/me', { rawHeaders: { Authorization: `Bearer ${r.json.token}` } });
    assert.equal(me.json.user.username, 'teacher3');
    assert.equal(me.json.user.token, undefined, '/me does not leak the token');
    const bad = await api('/api/db', { rawHeaders: { Authorization: 'Bearer garbage' } });
    assert.equal(bad.status, 401);
    const custom = await api('/api/db', { rawHeaders: { 'X-School-Token': r.json.token } });
    assert.equal(custom.status, 200, 'custom-header token accepted (proxy-safe path)');
  });

  await t.test('session cookie uses SameSite=None; Secure behind HTTPS proxy (preview iframe)', async () => {
    const res = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-School-Client': '1', 'x-forwarded-proto': 'https' },
      body: JSON.stringify({ username: 'teacher4', password: 'teach123' }),
    });
    assert.equal(res.status, 200);
    const sc = res.headers.get('set-cookie') || '';
    assert.match(sc, /SameSite=None/i);
    assert.match(sc, /;\s*Secure/i);
    assert.match(sc, /HttpOnly/i);
    await res.text();
  });

  await t.test('database file contains no plaintext (encrypted at rest)', async () => {
    const candidates = [app.dbPath, app.dbPath + '-wal', app.dbPath + '-shm'];
    let all = '';
    for (const f of candidates) {
      if (fs.existsSync(f)) all += fs.readFileSync(f).toString('latin1');
    }
    assert.ok(all.length > 0, 'db files exist');
    assert.ok(!all.includes('Aarav Verma'), 'student name encrypted');
    assert.ok(!all.includes('admin123'), 'password not stored in plaintext');
    assert.ok(!all.includes('scrypt$'), 'password hashes encrypted too');
  });

  await t.test('student sees only own records and cannot write other sections', async () => {
    const r = await login('student1', 'stud123');
    assert.equal(r.status, 200);
    studentCookie = r.cookie;

    const dbRes = await api('/api/db', { cookie: studentCookie });
    assert.equal(dbRes.json.state.students.length, 1, 'only self');
    assert.equal(dbRes.json.state.students[0].id, 'stu_1');
    assert.ok(dbRes.json.state.fees.every((f) => f.studentId === 'stu_1'), 'own fees only');
    assert.ok(dbRes.json.state.marks.every((m) => m.studentId === 'stu_1'), 'own marks only');
    assert.equal(dbRes.json.state.users.length, 1, 'own user only');

    const putStudents = await api('/api/db', {
      method: 'PUT',
      cookie: studentCookie,
      body: { sections: { students: dbRes.json.state.students } },
    });
    assert.equal(putStudents.status, 403, 'student cannot write students');

    const putFees = await api('/api/db', {
      method: 'PUT',
      cookie: studentCookie,
      body: { sections: { fees: [] } },
    });
    assert.equal(putFees.status, 403, 'student cannot write fees');
  });

  await t.test('student can apply for own leave but cannot self-approve', async () => {
    const dbRes = await api('/api/db', { cookie: studentCookie });
    const leaves = [...dbRes.json.state.leaves, NEW_LEAVE()];
    const ok = await api('/api/db', { method: 'PUT', cookie: studentCookie, body: { sections: { leaves } } });
    assert.equal(ok.status, 200, 'own pending leave accepted');

    const after = await api('/api/db', { cookie: studentCookie });
    assert.ok(after.json.state.leaves.some((l) => l.id === 'lv_test1'), 'leave persisted');

    const selfApprove = after.json.state.leaves.map((l) =>
      l.id === 'lv_test1' ? { ...l, status: 'approved' } : l
    );
    const denied = await api('/api/db', {
      method: 'PUT',
      cookie: studentCookie,
      body: { sections: { leaves: selfApprove } },
    });
    assert.equal(denied.status, 403, 'self-approval blocked');

    const forgedForOther = await api('/api/db', {
      method: 'PUT',
      cookie: studentCookie,
      body: { sections: { leaves: [NEW_LEAVE({ id: 'lv_evil', refId: 'stu_2' })] } },
    });
    assert.equal(forgedForOther.status, 403, 'leave for someone else blocked');
  });

  await t.test('teacher can write attendance/marks only for own classes', async () => {
    const r = await login('teacher1', 'teach123');
    assert.equal(r.status, 200);
    teacherCookie = r.cookie;

    const dbRes = await api('/api/db', { cookie: teacherCookie });
    const state = dbRes.json.state;
    assert.equal(state.fees.length, 0, 'teachers do not receive fee data');
    const me = state.teachers.find((x) => x.id === 'tch_1');
    const myClassIds = me.classIds;
    assert.ok(myClassIds.length > 0, 'teacher has classes');
    const myStudents = state.students.filter((s) => myClassIds.includes(s.classId));
    assert.ok(myStudents.length > 0);
    const otherClass = state.classes.find((c) => !myClassIds.includes(c.id));

    const feesPut = await api('/api/db', {
      method: 'PUT',
      cookie: teacherCookie,
      body: { sections: { fees: [] } },
    });
    assert.equal(feesPut.status, 403, 'teacher cannot write fees');

    const usersPut = await api('/api/db', {
      method: 'PUT',
      cookie: teacherCookie,
      body: { sections: { users: state.users } },
    });
    assert.equal(usersPut.status, 403, 'teacher cannot write users');

    const attOwn = await api('/api/db', {
      method: 'PUT',
      cookie: teacherCookie,
      body: {
        sections: {
          attendance: [
            ...state.attendance,
            { date: '2027-01-04', classId: myClassIds[0], records: { [myStudents[0].id]: 'P' } },
          ],
        },
      },
    });
    assert.equal(attOwn.status, 200, 'own-class attendance accepted');

    const attOther = await api('/api/db', {
      method: 'PUT',
      cookie: teacherCookie,
      body: {
        sections: {
          attendance: [
            ...state.attendance,
            { date: '2027-01-04', classId: otherClass.id, records: { [myStudents[0].id]: 'P' } },
          ],
        },
      },
    });
    assert.equal(attOther.status, 403, 'other-class attendance blocked');

    const marksOwn = await api('/api/db', {
      method: 'PUT',
      cookie: teacherCookie,
      body: {
        sections: {
          marks: [
            ...state.marks.filter(
              (m) => !(m.studentId === myStudents[0].id && m.subjectId === 'sub_math' && m.examId === 'ex_mid')
            ),
            { examId: 'ex_mid', studentId: myStudents[0].id, subjectId: 'sub_math', score: 77 },
          ],
        },
      },
    });
    assert.equal(marksOwn.status, 200, 'own-class marks accepted');

    // teacher's filtered view contains no foreign students — pick one via admin
    const adminState = (await api('/api/db', { cookie: adminCookie })).json.state;
    const foreign = adminState.students.find((s) => !myClassIds.includes(s.classId));
    assert.ok(foreign, 'a foreign student exists');
    const marksOther = await api('/api/db', {
      method: 'PUT',
      cookie: teacherCookie,
      body: {
        sections: {
          marks: [...state.marks, { examId: 'ex_mid', studentId: foreign.id, subjectId: 'sub_math', score: 99 }],
        },
      },
    });
    assert.equal(marksOther.status, 403, 'other-class marks blocked');
  });

  await t.test('admin creates a student (legacy hash upgraded on first login)', async () => {
    const dbRes = await api('/api/db', { cookie: adminCookie });
    const state = dbRes.json.state;
    const students = [
      ...state.students,
      {
        id: 'stu_new1', rollNo: '6-A-99', name: 'New Kid', classId: 'c6a',
        gender: 'Male', dob: '2014-01-01', phone: '', parentName: 'Parent', address: '',
      },
    ];
    const users = [
      ...state.users,
      { username: 'studentnew', role: 'student', name: 'New Kid', refId: 'stu_new1', hash: legacyHash('stud123') },
    ];
    const put = await api('/api/db', {
      method: 'PUT',
      cookie: adminCookie,
      body: { sections: { students, users } },
    });
    assert.equal(put.status, 200, put.text);

    const loginRes = await login('studentnew', 'stud123');
    assert.equal(loginRes.status, 200, 'new student can sign in with the demo password');

    // Even an admin-session PUT must not silently change role/refId of an
    // existing user (identity fields are preserved server-side).
    const db2 = await api('/api/db', { cookie: adminCookie });
    const tampered = db2.json.state.users.map((u) =>
      u.username === 'studentnew' ? { ...u, role: 'admin' } : u
    );
    const put2 = await api('/api/db', {
      method: 'PUT',
      cookie: adminCookie,
      body: { sections: { users: tampered } },
    });
    assert.equal(put2.status, 200);
    const me = await api('/api/auth/me', { cookie: loginRes.cookie });
    assert.equal(me.json.user.role, 'student', 'role tampering ignored');
  });

  await t.test('invalid data is rejected with 400 (referential integrity)', async () => {
    const dbRes = await api('/api/db', { cookie: adminCookie });
    const bad = {
      id: 'stu_bad', rollNo: 'X-1', name: 'Bad Ref', classId: 'no-such-class',
      gender: '', dob: '', phone: '', parentName: '', address: '',
    };
    const put = await api('/api/db', {
      method: 'PUT',
      cookie: adminCookie,
      body: { sections: { students: [...dbRes.json.state.students, bad] } },
    });
    assert.equal(put.status, 400);
    assert.match(put.json.error, /unknown class/);
  });

  await t.test('change password enforces length and takes effect', async () => {
    const r = await login('student2', 'stud123');
    assert.equal(r.status, 200);
    const short = await api('/api/auth/change-password', {
      method: 'POST', cookie: r.cookie, body: { oldPassword: 'stud123', newPassword: 'short' },
    });
    assert.equal(short.status, 400);
    const ok = await api('/api/auth/change-password', {
      method: 'POST', cookie: r.cookie, body: { oldPassword: 'stud123', newPassword: 'stud12345' },
    });
    assert.equal(ok.status, 200);
    await api('/api/auth/logout', { method: 'POST', cookie: r.cookie, body: {} });
    assert.equal((await api('/api/auth/me', { cookie: r.cookie })).status, 401, 'logout invalidates session');
    assert.equal((await login('student2', 'stud123')).status, 401, 'old password dead');
    assert.equal((await login('student2', 'stud12345')).status, 200, 'new password works');
  });

  await t.test('encrypted backup round-trip (export → change → restore)', async () => {
    // add marker student
    const dbRes = await api('/api/db', { cookie: adminCookie });
    const withMarker = [
      ...dbRes.json.state.students,
      {
        id: 'stu_marker', rollNo: '6-A-98', name: 'Backup Marker', classId: 'c6a',
        gender: '', dob: '', phone: '', parentName: '', address: '',
      },
    ];
    assert.equal(
      (await api('/api/db', { method: 'PUT', cookie: adminCookie, body: { sections: { students: withMarker } } })).status,
      200
    );

    const exp = await api('/api/backup/export', {
      method: 'POST', cookie: adminCookie, body: { passphrase: 'backup-pass-123' },
    });
    assert.equal(exp.status, 200);
    const envelopeText = JSON.stringify(exp.json.envelope);
    assert.ok(!envelopeText.includes('Backup Marker'), 'backup file is encrypted');

    // remove marker, then restore from backup
    const without = withMarker.filter((s) => s.id !== 'stu_marker');
    assert.equal(
      (await api('/api/db', { method: 'PUT', cookie: adminCookie, body: { sections: { students: without } } })).status,
      200
    );

    const wrong = await api('/api/backup/import', {
      method: 'POST', cookie: adminCookie, body: { passphrase: 'wrong-pass-123', envelope: exp.json.envelope },
    });
    assert.equal(wrong.status, 400, 'wrong passphrase rejected');

    const right = await api('/api/backup/import', {
      method: 'POST', cookie: adminCookie, body: { passphrase: 'backup-pass-123', envelope: exp.json.envelope },
    });
    assert.equal(right.status, 200, 'correct passphrase restores');

    const restored = await api('/api/db', { cookie: adminCookie });
    assert.ok(restored.json.state.students.some((s) => s.id === 'stu_marker'), 'marker is back');

    // import invalidates other users' sessions
    assert.equal((await api('/api/db', { cookie: studentCookie })).status, 401, 'old student session invalidated');
  });

  await t.test('logout then login again still works end-to-end', async () => {
    const r = await login('admin', 'admin123');
    assert.equal(r.status, 200);
    const dbRes = await api('/api/db', { cookie: r.cookie });
    assert.equal(dbRes.status, 200);
    assert.ok(dbRes.json.state.students.length >= 18);
  });
});
