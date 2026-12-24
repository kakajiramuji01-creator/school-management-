// Shared state validation + normalization.
// Used by the browser store (local mode), the backup importer and the
// backend server, so a malformed/corrupt payload can never crash the app
// or smuggle unexpected fields into the database.
import { CLASS_DAYS, PERIODS } from './domain.mjs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ROLES = ['admin', 'teacher', 'student'];
const LEAF_TYPES = ['teacher', 'student'];
const LEAF_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

function fail(msg) {
  throw new Error(msg);
}
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const str = (v, dflt = '') => (typeof v === 'string' ? v : dflt);
const reqStr = (v, label) => {
  if (typeof v !== 'string' || !v.trim()) fail(`Missing or invalid "${label}".`);
  return v;
};
const dateStr = (v, label, allowEmpty = true) => {
  if (v == null || v === '') {
    if (allowEmpty) return '';
    fail(`Missing "${label}".`);
  }
  if (typeof v !== 'string' || !DATE_RE.test(v)) fail(`Invalid date in "${label}" (expected YYYY-MM-DD).`);
  return v;
};
function arr(v, label) {
  if (!Array.isArray(v)) fail(`"${label}" must be an array.`);
  return v;
}
function uniqueIds(items, label) {
  const seen = new Set();
  for (const it of items) {
    if (seen.has(it.id)) fail(`Duplicate id "${it.id}" in "${label}".`);
    seen.add(it.id);
  }
  return seen;
}

function normSettings(s) {
  if (!isObj(s)) fail('"settings" must be an object.');
  return {
    schoolName: str(s.schoolName),
    session: str(s.session),
    address: str(s.address),
    phone: str(s.phone),
    email: str(s.email),
  };
}

function normClasses(raw) {
  return arr(raw, 'classes').map((c) => {
    if (!isObj(c)) fail('Each class must be an object.');
    const name = reqStr(c.name, 'class name');
    const section = str(c.section);
    return {
      id: reqStr(c.id, 'class id'),
      name,
      section,
      label: str(c.label) || `${name.replace(/^Class\s*/i, '')}-${section}`,
    };
  });
}

function normSubjects(raw) {
  return arr(raw, 'subjects').map((s) => {
    if (!isObj(s)) fail('Each subject must be an object.');
    return { id: reqStr(s.id, 'subject id'), name: reqStr(s.name, 'subject name'), code: reqStr(s.code, 'subject code') };
  });
}

function normTeachers(raw, classIds) {
  return arr(raw, 'teachers').map((t) => {
    if (!isObj(t)) fail('Each teacher must be an object.');
    const cids = Array.isArray(t.classIds) ? t.classIds.filter((x) => typeof x === 'string') : [];
    return {
      id: reqStr(t.id, 'teacher id'),
      empId: str(t.empId),
      name: reqStr(t.name, 'teacher name'),
      subject: str(t.subject),
      email: str(t.email),
      phone: str(t.phone),
      classIds: classIds ? cids.filter((id) => classIds.has(id)) : cids,
    };
  });
}

function normStudents(raw, classIds, strictRefs) {
  return arr(raw, 'students').map((s) => {
    if (!isObj(s)) fail('Each student must be an object.');
    const classId = reqStr(s.classId, 'student classId');
    if (strictRefs && classIds && !classIds.has(classId)) fail(`Student references unknown class "${classId}".`);
    return {
      id: reqStr(s.id, 'student id'),
      rollNo: reqStr(s.rollNo, 'student rollNo'),
      name: reqStr(s.name, 'student name'),
      classId,
      gender: str(s.gender),
      dob: dateStr(s.dob, 'student dob'),
      phone: str(s.phone),
      parentName: str(s.parentName),
      address: str(s.address),
    };
  });
}

function normUsers(raw, allowEmptyHashes) {
  const users = arr(raw, 'users').map((u) => {
    if (!isObj(u)) fail('Each user must be an object.');
    const username = reqStr(u.username, 'username');
    if (!ROLES.includes(u.role)) fail(`Invalid role for user "${username}".`);
    const hash = str(u.hash);
    if (!hash && !allowEmptyHashes) fail(`User "${username}" has no password hash.`);
    return {
      username,
      role: u.role,
      name: str(u.name) || username,
      refId: typeof u.refId === 'string' ? u.refId : null,
      hash,
    };
  });
  const seen = new Set();
  for (const u of users) {
    const k = u.username.toLowerCase();
    if (seen.has(k)) fail(`Duplicate username "${u.username}".`);
    seen.add(k);
  }
  return users;
}

function normTimetable(raw, classIds, subjectIds, teacherIds, strictRefs) {
  const rows = arr(raw, 'timetable').map((t) => {
    if (!isObj(t)) fail('Each timetable entry must be an object.');
    const day = reqStr(t.day, 'timetable day');
    if (!CLASS_DAYS.includes(day)) fail(`Invalid timetable day "${day}".`);
    const period = Number(t.period);
    if (!Number.isInteger(period) || period < 1 || period > PERIODS) fail(`Invalid timetable period "${t.period}".`);
    const classId = reqStr(t.classId, 'timetable classId');
    const subjectId = reqStr(t.subjectId, 'timetable subjectId');
    const teacherId = str(t.teacherId);
    if (strictRefs) {
      if (classIds && !classIds.has(classId)) fail(`Timetable references unknown class "${classId}".`);
      if (subjectIds && !subjectIds.has(subjectId)) fail(`Timetable references unknown subject "${subjectId}".`);
      if (teacherId && teacherIds && !teacherIds.has(teacherId)) fail(`Timetable references unknown teacher "${teacherId}".`);
    }
    return { classId, day, period, subjectId, teacherId };
  });
  const seen = new Set();
  for (const r of rows) {
    const k = `${r.classId}|${r.day}|${r.period}`;
    if (seen.has(k)) fail(`Duplicate timetable slot ${k}.`);
    seen.add(k);
  }
  return rows;
}

function normFees(raw, studentIds, strictRefs) {
  return arr(raw, 'fees').map((f) => {
    if (!isObj(f)) fail('Each fee must be an object.');
    const amount = Number(f.amount);
    if (!Number.isFinite(amount) || amount < 0) fail('Fee amount must be a number >= 0.');
    if (f.status !== 'paid' && f.status !== 'unpaid') fail(`Invalid fee status "${f.status}".`);
    const studentId = reqStr(f.studentId, 'fee studentId');
    if (strictRefs && studentIds && !studentIds.has(studentId)) fail(`Fee references unknown student "${studentId}".`);
    return {
      id: reqStr(f.id, 'fee id'),
      studentId,
      title: reqStr(f.title, 'fee title'),
      amount,
      dueDate: dateStr(f.dueDate, 'fee dueDate'),
      status: f.status,
      paidOn: f.paidOn ? dateStr(f.paidOn, 'fee paidOn') : null,
    };
  });
}

function normExams(raw, subjectIds, strictRefs) {
  return arr(raw, 'exams').map((e) => {
    if (!isObj(e)) fail('Each exam must be an object.');
    const sids = Array.isArray(e.subjectIds) ? e.subjectIds.filter((x) => typeof x === 'string') : [];
    if (strictRefs && subjectIds) {
      for (const sid of sids) if (!subjectIds.has(sid)) fail(`Exam references unknown subject "${sid}".`);
    }
    return {
      id: reqStr(e.id, 'exam id'),
      name: reqStr(e.name, 'exam name'),
      startDate: dateStr(e.startDate, 'exam startDate'),
      endDate: dateStr(e.endDate, 'exam endDate'),
      subjectIds: sids,
    };
  });
}

function normMarks(raw, examIds, studentIds, subjectIds, strictRefs) {
  const marks = arr(raw, 'marks').map((m) => {
    if (!isObj(m)) fail('Each mark must be an object.');
    const examId = reqStr(m.examId, 'mark examId');
    const studentId = reqStr(m.studentId, 'mark studentId');
    const subjectId = reqStr(m.subjectId, 'mark subjectId');
    if (strictRefs) {
      if (examIds && !examIds.has(examId)) fail(`Mark references unknown exam "${examId}".`);
      if (studentIds && !studentIds.has(studentId)) fail(`Mark references unknown student "${studentId}".`);
      if (subjectIds && !subjectIds.has(subjectId)) fail(`Mark references unknown subject "${subjectId}".`);
    }
    let score = m.score;
    if (score === '' || score == null) score = null;
    else {
      score = Number(score);
      if (!Number.isFinite(score) || score < 0 || score > 100) fail(`Mark score out of range for student "${studentId}".`);
    }
    return { examId, studentId, subjectId, score };
  });
  const seen = new Set();
  for (const m of marks) {
    const k = `${m.examId}|${m.studentId}|${m.subjectId}`;
    if (seen.has(k)) fail(`Duplicate mark ${k}.`);
    seen.add(k);
  }
  return marks;
}

function normAttendance(raw, classIds, studentIds, strictRefs) {
  return arr(raw, 'attendance').map((a) => {
    if (!isObj(a)) fail('Each attendance entry must be an object.');
    const classId = reqStr(a.classId, 'attendance classId');
    if (strictRefs && classIds && !classIds.has(classId)) fail(`Attendance references unknown class "${classId}".`);
    const recordsIn = isObj(a.records) ? a.records : {};
    const records = {};
    for (const [sid, v] of Object.entries(recordsIn)) {
      if (!['P', 'A', 'L'].includes(v)) fail(`Invalid attendance value "${v}" for student "${sid}".`);
      if (strictRefs && studentIds && !studentIds.has(sid)) continue; // drop stale keys leniently
      records[sid] = v;
    }
    return { date: dateStr(a.date, 'attendance date', false), classId, records };
  });
}

function normLeaves(raw, strictRefs) {
  return arr(raw, 'leaves').map((l) => {
    if (!isObj(l)) fail('Each leave must be an object.');
    if (!LEAF_TYPES.includes(l.type)) fail(`Invalid leave type "${l.type}".`);
    if (!LEAF_STATUSES.includes(l.status)) fail(`Invalid leave status "${l.status}".`);
    const from = dateStr(l.from, 'leave from', false);
    const to = dateStr(l.to, 'leave to', false);
    if (to < from) fail('Leave "to" date is before "from" date.');
    return {
      id: reqStr(l.id, 'leave id'),
      type: l.type,
      refId: typeof l.refId === 'string' ? l.refId : null,
      from,
      to,
      reason: str(l.reason),
      status: l.status,
      appliedOn: dateStr(l.appliedOn, 'leave appliedOn'),
    };
  });
}

function normNotices(raw) {
  return arr(raw, 'notices').map((n) => {
    if (!isObj(n)) fail('Each notice must be an object.');
    return {
      id: reqStr(n.id, 'notice id'),
      title: str(n.title),
      body: str(n.body),
      date: dateStr(n.date, 'notice date'),
    };
  });
}

/**
 * Validate + normalize a full app state. Throws Error with a readable
 * message on any problem. Unknown fields are dropped (whitelist).
 * opts: { allowEmptyHashes=false, strictRefs=true }
 *   - allowEmptyHashes: for role-filtered API responses where the server
 *     strips password hashes before sending them to the browser.
 *   - strictRefs=false: for those same filtered responses (a student view
 *     legitimately contains only their own records).
 */
export function validateAndNormalizeState(raw, opts = {}) {
  const allowEmptyHashes = !!opts.allowEmptyHashes;
  const strictRefs = opts.strictRefs !== false;
  if (!isObj(raw)) fail('Backup/state must be a JSON object.');
  if (raw.version !== 1) fail('Unsupported backup version (expected v1).');

  const settings = normSettings(raw.settings ?? {});
  const classes = normClasses(raw.classes);
  const subjects = normSubjects(raw.subjects);
  const classIds = uniqueIds(classes, 'classes');
  const subjectIds = uniqueIds(subjects, 'subjects');

  const teachers = normTeachers(raw.teachers, strictRefs ? classIds : null);
  const teacherIds = uniqueIds(teachers, 'teachers');
  const students = normStudents(raw.students, classIds, strictRefs);
  const studentIds = uniqueIds(students, 'students');
  const users = normUsers(raw.users, allowEmptyHashes);
  const timetable = normTimetable(raw.timetable, classIds, subjectIds, teacherIds, strictRefs);
  const fees = normFees(raw.fees, studentIds, strictRefs);
  uniqueIds(fees, 'fees');
  const exams = normExams(raw.exams, subjectIds, strictRefs);
  const examIds = uniqueIds(exams, 'exams');
  const marks = normMarks(raw.marks, examIds, studentIds, subjectIds, strictRefs);
  const attendance = normAttendance(raw.attendance, classIds, studentIds, strictRefs);
  {
    const seen = new Set();
    for (const a of attendance) {
      const k = `${a.date}|${a.classId}`;
      if (seen.has(k)) fail(`Duplicate attendance entry ${k}.`);
      seen.add(k);
    }
  }
  const leaves = normLeaves(raw.leaves, strictRefs);
  uniqueIds(leaves, 'leaves');
  const notices = normNotices(raw.notices);
  uniqueIds(notices, 'notices');

  return {
    version: 1,
    seededAt: str(raw.seededAt) || new Date().toISOString(),
    settings,
    classes,
    subjects,
    teachers,
    students,
    users,
    timetable,
    fees,
    exams,
    marks,
    attendance,
    leaves,
    notices,
  };
}

/** Non-throwing wrapper: { ok:true, state } | { ok:false, error } */
export function tryValidateState(raw, opts) {
  try {
    return { ok: true, state: validateAndNormalizeState(raw, opts) };
  } catch (e) {
    return { ok: false, error: e.message || 'Invalid state.' };
  }
}
