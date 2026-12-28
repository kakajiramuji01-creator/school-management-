import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENTS, AGENT_MAP, classifyTask, buildPlan, generateOutput, extractTopic, besideLead,
  buildDialogue, validateWork, applyFixes, injectDemoErrors, buildErrorDialogue, withFixAppendix,
} from '../src/lib/agents.mjs';

const fakeDb = {
  settings: { schoolName: 'Sunrise Public School', session: '2026-27', phone: '+91 123', email: 'office@x.in' },
  classes: [
    { id: 'c10a', name: 'Class 10', section: 'A', label: '10-A' },
    { id: 'c6a', name: 'Class 6', section: 'A', label: '6-A' },
  ],
  subjects: [
    { id: 'sub_math', name: 'Mathematics' },
    { id: 'sub_eng', name: 'English' },
  ],
  teachers: [
    { id: 'tch_1', name: 'Priya Sharma', subject: 'Mathematics' },
    { id: 'tch_2', name: 'Rahul Verma', subject: 'Science' },
  ],
  students: [
    { id: 'stu_1', name: 'Aarav Verma', classId: 'c10a' },
    { id: 'stu_2', name: 'Diya Patel', classId: 'c6a' },
  ],
  fees: [
    { studentId: 'stu_1', title: 'Tuition Fee (Q3)', amount: 7000, dueDate: '2026-11-30', status: 'unpaid' },
    { studentId: 'stu_2', title: 'Tuition Fee (Q3)', amount: 5000, dueDate: '2026-11-30', status: 'paid' },
  ],
  attendance: [
    { date: '2026-12-20', classId: 'c10a', records: { stu_1: 'P' } },
    { date: '2026-12-20', classId: 'c6a', records: { stu_2: 'A' } },
  ],
  exams: [{ id: 'ex_mid', name: 'Mid-Term Examination' }],
  marks: [
    { examId: 'ex_mid', studentId: 'stu_1', subjectId: 'sub_math', score: 95 },
    { examId: 'ex_mid', studentId: 'stu_1', subjectId: 'sub_eng', score: 85 },
    { examId: 'ex_mid', studentId: 'stu_2', subjectId: 'sub_math', score: 40 },
    { examId: 'ex_mid', studentId: 'stu_2', subjectId: 'sub_eng', score: 50 },
  ],
  timetable: [
    { classId: 'c10a', day: 'Mon', period: 1, subjectId: 'sub_math', teacherId: 'tch_1' },
  ],
  leaves: [
    { type: 'teacher', refId: 'tch_1', from: '2027-01-05', to: '2027-01-07', reason: 'Medical check-up.', status: 'pending' },
  ],
  notices: [],
};

test('team has manager, specialists and QA with desk positions', () => {
  assert.equal(AGENTS.length, 8);
  assert.ok(AGENT_MAP.manager && AGENT_MAP.data && AGENT_MAP.coder && AGENT_MAP.designer && AGENT_MAP.qa);
  for (const a of AGENTS) {
    assert.ok(a.home.x >= 0 && a.home.x <= 100 && a.home.y >= 0 && a.home.y <= 100, a.id);
    assert.ok(a.avatar && a.skills.length >= 2);
  }
});

test('classifies Hindi + English tasks to the right lead agent', () => {
  assert.equal(classifyTask('Pending fees ki class-wise report banao').leadId, 'data');
  assert.equal(classifyTask('Is hafte ki attendance ka summary do').leadId, 'data');
  assert.equal(classifyTask('Mid-term results ka analysis karo, topper kaun hai?').leadId, 'data');
  assert.equal(classifyTask('Winter vacation ka notice likho').leadId, 'writer');
  assert.equal(classifyTask('School annual day ke liye poster design karo').leadId, 'designer');
  assert.equal(classifyTask('Ek fee calculator website ka code banao').leadId, 'coder');
  assert.equal(classifyTask('Pending leave requests ki list do').leadId, 'ops');
  assert.equal(classifyTask('Aaj ka timetable batao').leadId, 'ops');
});

test('any random task still gets a lead + 2 supporters (general fallback)', () => {
  const cls = classifyTask('Kal school me khel ka din hai, uska plan banao');
  assert.equal(cls.leadId, 'manager');
  assert.equal(cls.supporterIds.length, 2);
});

test('plan starts with manager, has lead work step, QA review and delivery', () => {
  const cls = classifyTask('Pending fees ki report banao');
  const plan = buildPlan('Pending fees ki report banao', cls);
  assert.equal(plan[0].agentId, 'manager');
  assert.equal(plan[0].kind, 'plan');
  assert.ok(plan.some((s) => s.kind === 'work' && s.agentId === 'data'));
  assert.ok(plan.some((s) => s.kind === 'support' && cls.supporterIds.includes(s.agentId)));
  assert.equal(plan.at(-2).agentId, 'qa');
  assert.equal(plan.at(-1).kind, 'deliver');
});

test('fees output is computed from the real school data', () => {
  const out = generateOutput('Pending fees ki report banao', classifyTask('fees report'), fakeDb);
  assert.match(out.text, /₹7,000/); // pending total = 7000
  assert.match(out.text, /Aarav Verma/);
  assert.match(out.text, /Class 10-A/);
  assert.doesNotMatch(out.text, /Diya Patel \(/); // paid student not in pending list
});

test('exam output ranks toppers from marks', () => {
  const out = generateOutput('Mid-term result analysis karo', null, fakeDb);
  assert.match(out.text, /Aarav Verma \(10-A\) — 90%/);
  assert.match(out.text, /Mathematics: ausat/);
});

test('attendance output uses latest marked date', () => {
  const out = generateOutput('Attendance summary do', null, fakeDb);
  assert.match(out.text, /2026-12-20/);
  assert.match(out.text, /Present: 1/);
});

test('notice output is a ready draft with a notice-board title', () => {
  const out = generateOutput('Winter vacation ka notice likho', null, fakeDb);
  assert.equal(out.category, 'notice');
  assert.ok(out.noticeTitle.includes('Winter'));
  assert.match(out.text, /Principal/);
});

test('code and design tasks produce usable starter output', () => {
  const code = generateOutput('Fee calculator website ka code banao', null, fakeDb);
  assert.match(code.text, /Starter Code/);
  assert.match(code.text, /<html|<!doctype html>/i);
  const design = generateOutput('Annual day poster design karo', null, fakeDb);
  assert.match(design.text, /Poster Design/);
  assert.match(design.text, /Sunrise Public School/);
});

test('random task produces a non-empty team report mentioning the task', () => {
  const out = generateOutput('Kal picnic ka plan banao', null, fakeDb);
  assert.match(out.text, /Kal picnic ka plan banao/);
  assert.ok(out.text.length > 200);
});

test('extractTopic strips command words', () => {
  assert.match(extractTopic('Winter vacation ka notice likho'), /Winter vacation/i);
  assert.ok(extractTopic('likho').length > 0);
});

test('supporters stand beside the lead desk, inside the floor', () => {
  const p1 = besideLead('data', 0);
  const p2 = besideLead('data', 1);
  assert.notDeepEqual(p1, p2);
  for (const p of [p1, p2]) assert.ok(p.x >= 6 && p.x <= 94 && p.y <= 94);
});

test('agents talk to each other before starting: dialogue has manager, lead and supporters', () => {
  const cls = classifyTask('Pending fees ki report banao');
  const lines = buildDialogue('Pending fees ki report banao', cls);
  assert.ok(lines.length >= 4);
  assert.equal(lines[0].fromId, 'manager');
  assert.ok(lines.some((l) => l.fromId === 'data'));
  assert.ok(lines.some((l) => l.fromId === 'ops'));
  for (const l of lines) {
    assert.notEqual(l.fromId, l.toId, 'agent must not talk to itself');
    assert.ok(AGENT_MAP[l.fromId] && AGENT_MAP[l.toId], 'both speakers are real agents');
  }
});

test('general task dialogue: manager talks to supporters, nobody talks to themselves', () => {
  const cls = classifyTask('Kal school me khel ka din hai, uska plan banao');
  const lines = buildDialogue('Kal school me khel ka din hai, uska plan banao', cls);
  assert.ok(lines.length >= 3);
  for (const l of lines) assert.notEqual(l.fromId, l.toId);
});

test('clean school data passes QA validation with no issues', () => {
  const { checks, issues } = validateWork({
    db: fakeDb, output: generateOutput('Pending fees ki report banao', null, fakeDb).text,
    classification: classifyTask('Pending fees ki report banao'),
  });
  assert.equal(issues.length, 0);
  assert.ok(checks.length >= 6);
  assert.ok(checks.every((c) => c.status === 'pass'));
});

test('QA detects realistic errors and assigns the right owner agent', () => {
  const dirty = JSON.parse(JSON.stringify(fakeDb));
  dirty.marks[0].score = 125;                       // out of range
  dirty.marks.push({ examId: 'ex_mid', studentId: 'stu_ghost', subjectId: 'sub_math', score: 80 });
  dirty.attendance[0].records.stu_1 = 'X';          // invalid value
  dirty.fees[0].amount = -500;                      // negative amount
  dirty.timetable.push({ ...dirty.timetable[0], classId: 'c6a' }); // double booking
  dirty.leaves[0].from = '2027-02-10'; dirty.leaves[0].to = '2027-02-01'; // reversed

  const { issues } = validateWork({ db: dirty });
  const codes = issues.map((i) => i.code);
  assert.ok(codes.includes('marks-out-of-range'));
  assert.ok(codes.includes('marks-unknown-student'));
  assert.ok(codes.includes('attendance-invalid-value'));
  assert.ok(codes.includes('fees-invalid-amount'));
  assert.ok(codes.includes('timetable-conflict'));
  assert.ok(codes.includes('leave-invalid-range'));
  assert.equal(issues.find((i) => i.code === 'marks-out-of-range').ownerId, 'data');
  assert.equal(issues.find((i) => i.code === 'timetable-conflict').ownerId, 'ops');
});

test('applyFixes repairs a dirty copy and re-validation is clean', () => {
  const dirty = JSON.parse(JSON.stringify(fakeDb));
  dirty.marks[0].score = 125;
  dirty.attendance[0].records.stu_1 = 'X';
  dirty.fees[0].amount = -500;
  dirty.timetable.push({ ...dirty.timetable[0], classId: 'c6a' });
  dirty.leaves[0].from = '2027-02-10'; dirty.leaves[0].to = '2027-02-01';

  const { issues } = validateWork({ db: dirty });
  const { db: fixed, appliedIssues, remainingIssues } = applyFixes(dirty, issues);

  assert.equal(remainingIssues.length, 0);
  assert.equal(appliedIssues.length, issues.length);
  assert.equal(fixed.marks.find((m) => m.studentId === 'stu_1' && m.subjectId === 'sub_math').score, 100);
  assert.ok(!Object.values(fixed.attendance[0].records).includes('X'));
  assert.ok(fixed.fees.every((f) => f.amount > 0));
  assert.equal(fixed.timetable.filter((r) => r.teacherId === 'tch_1' && r.day === 'Mon' && r.period === 1).length, 1);
  assert.ok(fixed.leaves[0].from < fixed.leaves[0].to);
  // original untouched
  assert.equal(dirty.marks[0].score, 125);
});

test('demo error injection creates detectable errors without touching the original', () => {
  const { db: dirty, injected } = injectDemoErrors(fakeDb);
  assert.ok(injected.length >= 3);
  const { issues } = validateWork({ db: dirty });
  assert.ok(issues.length >= 3);
  assert.equal(fakeDb.marks[0].score, 95, 'original data must stay safe');
  const { remainingIssues } = applyFixes(dirty, issues);
  assert.equal(remainingIssues.length, 0);
});

test('error dialogue: QA alerts the owner, owner promises the fix, QA passes at the end', () => {
  const issues = [
    { code: 'marks-out-of-range', ownerId: 'data', title: 'Marks 0–100 se bahar mile', fixLabel: 'Marks clamp kar diye' },
    { code: 'attendance-invalid-value', ownerId: 'ops', title: 'Attendance me galat value mili', fixLabel: 'Galat values hata di' },
  ];
  const lines = buildErrorDialogue(issues);
  assert.equal(lines[0].fromId, 'qa');
  assert.equal(lines[0].toId, 'data');
  assert.ok(lines.some((l) => l.fromId === 'data' && l.toId === 'qa'));
  assert.ok(lines.some((l) => l.fromId === 'ops' && l.toId === 'qa'));
  assert.match(lines.at(-1).text, /pass/);
  assert.equal(lines.at(-1).fromId, 'qa');
  assert.equal(lines.at(-1).toId, 'manager');
  assert.deepEqual(buildErrorDialogue([]), []);
});

test('fix appendix lists every applied fix', () => {
  const out = withFixAppendix('Report text', [
    { title: 'Marks 0–100 se bahar mile', fixLabel: 'Marks clamp kar diye' },
  ]);
  assert.match(out, /Errors Mile/);
  assert.match(out, /Marks 0–100 se bahar mile/);
  assert.equal(withFixAppendix('Report text', []), 'Report text');
});
