import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENTS, AGENT_MAP, classifyTask, buildPlan, generateOutput, extractTopic, besideLead,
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
