// Data layer: localStorage-backed store with demo seed data.
import { hashPassword } from './hash.js';
import { CLASS_DAYS, PERIODS, todayStr } from './domain.mjs';

const KEY = 'schoolmgmt:v1';
let state = null;
const listeners = new Set();

export const uid = (p = 'id') =>
  `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- seed data

const SUBJECTS = [
  { id: 'sub_math', name: 'Mathematics', code: 'MATH' },
  { id: 'sub_sci', name: 'Science', code: 'SCI' },
  { id: 'sub_eng', name: 'English', code: 'ENG' },
  { id: 'sub_hin', name: 'Hindi', code: 'HIN' },
  { id: 'sub_sst', name: 'Social Science', code: 'SST' },
  { id: 'sub_cmp', name: 'Computer', code: 'CMP' },
  { id: 'sub_art', name: 'Art & Craft', code: 'ART' },
  { id: 'sub_pe', name: 'Physical Education', code: 'PE' },
];

const CORE_SUBJECT_IDS = ['sub_math', 'sub_sci', 'sub_eng', 'sub_hin', 'sub_sst'];

const TEACHER_DEFS = [
  { name: 'Priya Sharma', subject: 'Mathematics', email: 'priya.sharma@school.edu' },
  { name: 'Rahul Verma', subject: 'Science', email: 'rahul.verma@school.edu' },
  { name: 'Anita Desai', subject: 'English', email: 'anita.desai@school.edu' },
  { name: 'Vikram Singh', subject: 'Hindi', email: 'vikram.singh@school.edu' },
  { name: 'Neha Gupta', subject: 'Social Science', email: 'neha.gupta@school.edu' },
  { name: 'Arjun Rao', subject: 'Computer', email: 'arjun.rao@school.edu' },
  { name: 'Kavita Joshi', subject: 'Art & Craft', email: 'kavita.joshi@school.edu' },
  { name: 'Sandeep Kumar', subject: 'Physical Education', email: 'sandeep.kumar@school.edu' },
];

const CLASS_DEFS = [
  { id: 'c6a', name: 'Class 6', section: 'A' },
  { id: 'c6b', name: 'Class 6', section: 'B' },
  { id: 'c7a', name: 'Class 7', section: 'A' },
  { id: 'c8a', name: 'Class 8', section: 'A' },
  { id: 'c9a', name: 'Class 9', section: 'A' },
  { id: 'c10a', name: 'Class 10', section: 'A' },
];

const STUDENT_NAMES = [
  'Aarav Verma', 'Diya Patel', 'Rohan Mehta',
  'Ishita Rao', 'Kabir Joshi', 'Ananya Iyer',
  'Aditya Nair', 'Saanvi Kapoor', 'Vihaan Malhotra',
  'Myra Chatterjee', 'Arnav Banerjee', 'Riya Sinha',
  'Devansh Yadav', 'Pihu Mishra', 'Yash Thakur',
  'Naina Reddy', 'Krish Panchal', 'Tara Bhatt',
];

function buildSeed() {
  const rnd = mulberry32(42);

  const teachers = TEACHER_DEFS.map((t, i) => ({
    id: `tch_${i + 1}`,
    empId: `TCH-${String(i + 1).padStart(3, '0')}`,
    name: t.name,
    subject: t.subject,
    email: t.email,
    phone: `+91 98${String(76000000 + i * 111111).slice(0, 8)}`,
    classIds: [],
  }));

  const classes = CLASS_DEFS.map((c) => ({
    ...c,
    label: `${c.name.replace(/^Class\s*/i, '')}-${c.section}`,
  }));

  // spread classes across teachers (each class gets its core subject teachers
  // implicitly through the timetable; classIds here drive teacher dashboards)
  classes.forEach((c, i) => {
    teachers[i % teachers.length].classIds.push(c.id);
    teachers[(i + 3) % teachers.length].classIds.push(c.id);
  });

  const students = [];
  STUDENT_NAMES.forEach((name, i) => {
    const cls = classes[i % classes.length];
    const classNum = Number(cls.name.replace(/\D/g, ''));
    const seq = Math.floor(i / classes.length) + 1;
    students.push({
      id: `stu_${i + 1}`,
      rollNo: `${cls.label}-${String(seq).padStart(2, '0')}`,
      name,
      classId: cls.id,
      gender: i % 2 === 0 ? 'Male' : 'Female',
      dob: `${2026 - (11 + classNum - 6)}-0${(i % 9) + 1}-1${i % 9}`,
      phone: `+91 90${String(1234567 + i * 13579).slice(0, 8)}`,
      parentName: `${name.split(' ')[0]} ${name.split(' ')[1]} (Sr.)`,
      address: `${['Shastri Nagar', 'Vaishali Nagar', 'Ratanada', 'Paota', 'Bhati Bazaar'][i % 5]}, Jodhpur`,
    });
  });

  // users: one admin + a login per teacher and student
  const users = [
    {
      username: 'admin',
      role: 'admin',
      name: 'Administrator',
      refId: null,
      hash: hashPassword('admin123'),
    },
    ...teachers.map((t, i) => ({
      username: `teacher${i + 1}`,
      role: 'teacher',
      name: t.name,
      refId: t.id,
      hash: hashPassword('teach123'),
    })),
    ...students.map((s, i) => ({
      username: `student${i + 1}`,
      role: 'student',
      name: s.name,
      refId: s.id,
      hash: hashPassword('stud123'),
    })),
  ];

  // timetable: fill each (day, period) slot class-by-class, picking a subject
  // whose single teacher is still free at that slot -> conflict-free by design
  const subjTeacher = {};
  SUBJECTS.forEach((s) => {
    const t = teachers.find((x) => x.subject === s.name);
    if (t) subjTeacher[s.id] = t.id;
  });
  const timetable = [];
  CLASS_DAYS.forEach((day, di) => {
    for (let p = 1; p <= PERIODS; p++) {
      const busy = new Set();
      classes.forEach((cls, ci) => {
        for (let k = 0; k < SUBJECTS.length; k++) {
          const subj = SUBJECTS[(ci + di * 3 + p + k) % SUBJECTS.length];
          const tid = subjTeacher[subj.id];
          if (tid && !busy.has(tid)) {
            busy.add(tid);
            timetable.push({ classId: cls.id, day, period: p, subjectId: subj.id, teacherId: tid });
            break;
          }
        }
      });
    }
  });

  // fees
  const fees = [];
  students.forEach((s) => {
    const classNum = Number(classes.find((c) => c.id === s.classId).name.replace(/\D/g, ''));
    const items = [
      { title: 'Tuition Fee (Q3)', amount: 4000 + classNum * 300, due: '2026-11-30' },
      { title: 'Transport Fee', amount: 1800, due: '2026-11-30' },
    ];
    if (classNum >= 8) items.push({ title: 'Lab & Activity Fee', amount: 700, due: '2027-01-15' });
    items.forEach((it) => {
      const paid = rnd() < 0.62;
      fees.push({
        id: uid('fee'),
        studentId: s.id,
        title: it.title,
        amount: it.amount,
        dueDate: paid ? '2026-09-10' : it.due,
        status: paid ? 'paid' : 'unpaid',
        paidOn: paid ? '2026-09-05' : null,
      });
    });
  });

  // exam + marks
  const exams = [
    {
      id: 'ex_mid',
      name: 'Mid-Term Examination',
      startDate: '2026-09-21',
      endDate: '2026-10-03',
      subjectIds: CORE_SUBJECT_IDS,
    },
    {
      id: 'ex_half',
      name: 'Half-Yearly Examination',
      startDate: '2026-12-14',
      endDate: '2026-12-24',
      subjectIds: CORE_SUBJECT_IDS,
    },
  ];
  const marks = [];
  students.forEach((s) => {
    CORE_SUBJECT_IDS.forEach((sid) => {
      marks.push({
        examId: 'ex_mid',
        studentId: s.id,
        subjectId: sid,
        score: 55 + Math.floor(rnd() * 44),
      });
    });
  });

  // attendance: last ~3 weeks, Mon..Sat, ~93% present
  const attendance = [];
  const start = new Date();
  for (let back = 1; back <= 20; back++) {
    const d = new Date(start);
    d.setDate(start.getDate() - back);
    if (d.getDay() === 0) continue; // no school on Sunday
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    classes.forEach((cls) => {
      const records = {};
      students
        .filter((s) => s.classId === cls.id)
        .forEach((s) => {
          const r = rnd();
          records[s.id] = r < 0.93 ? 'P' : r < 0.97 ? 'A' : 'L';
        });
      attendance.push({ date, classId: cls.id, records });
    });
  }

  const leaves = [
    {
      id: uid('lv'),
      type: 'teacher',
      refId: 'tch_2',
      from: '2026-12-18',
      to: '2026-12-19',
      reason: 'Family function out of station.',
      status: 'approved',
      appliedOn: '2026-12-15',
    },
    {
      id: uid('lv'),
      type: 'student',
      refId: 'stu_1',
      from: '2026-12-22',
      to: '2026-12-22',
      reason: 'Fever, doctor advised rest.',
      status: 'approved',
      appliedOn: '2026-12-21',
    },
    {
      id: uid('lv'),
      type: 'teacher',
      refId: 'tch_5',
      from: '2027-01-05',
      to: '2027-01-07',
      reason: 'Medical check-up.',
      status: 'pending',
      appliedOn: '2026-12-23',
    },
    {
      id: uid('lv'),
      type: 'student',
      refId: 'stu_7',
      from: '2026-12-26',
      to: '2026-12-28',
      reason: 'Family wedding.',
      status: 'pending',
      appliedOn: '2026-12-24',
    },
  ];

  const notices = [
    {
      id: 'n1',
      title: 'Winter Break Announcement',
      body: 'School remains closed from 25 Dec to 1 Jan. Regular classes resume on 2 Jan.',
      date: '2026-12-20',
    },
    {
      id: 'n2',
      title: 'Half-Yearly Results',
      body: 'Half-yearly examination results will be declared on 30 Dec on the parent portal.',
      date: '2026-12-23',
    },
    {
      id: 'n3',
      title: 'Fee Reminder',
      body: 'Quarter 3 fees are due by 15 Jan 2027. Please pay at the school office.',
      date: '2026-12-24',
    },
  ];

  return {
    version: 1,
    seededAt: new Date().toISOString(),
    settings: {
      schoolName: 'Sunrise Public School',
      session: '2026-27',
      address: '12 Residency Road, Jodhpur, Rajasthan 342001',
      phone: '+91 291 245 6789',
      email: 'office@sunriseschool.edu.in',
    },
    classes,
    subjects: SUBJECTS,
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

// ---------------------------------------------------------------- store API

export function getDb() {
  if (!state) {
    let loaded = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) loaded = JSON.parse(raw);
    } catch {
      loaded = null;
    }
    state =
      loaded && loaded.version === 1 && Array.isArray(loaded.students)
        ? loaded
        : buildSeed();
    persist();
  }
  return state;
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage full / unavailable — keep running from memory
  }
}

export function subscribe(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function setDb(next) {
  state = next;
  persist();
  for (const cb of [...listeners]) cb();
}

/** Shallow-copy + mutate + save. React sees a new top-level reference. */
export function updateDb(fn) {
  const next = { ...getDb() };
  fn(next);
  setDb(next);
}

export function resetDb() {
  setDb(buildSeed());
}

export function exportJson() {
  return JSON.stringify(getDb(), null, 2);
}

export function importJson(text) {
  const data = JSON.parse(text);
  if (!data || data.version !== 1 || !Array.isArray(data.students) || !Array.isArray(data.users)) {
    throw new Error('Not a valid School Management backup file.');
  }
  setDb(data);
}
