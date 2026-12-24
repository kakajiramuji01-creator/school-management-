import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLASS_DAYS,
  PERIODS,
  attendanceSummary,
  classLabel,
  dayName,
  feeSummary,
  grade,
  resultSummary,
  timetableGrid,
  todayStr,
} from '../src/lib/domain.mjs';

test('classLabel formats short labels', () => {
  assert.equal(classLabel({ name: 'Class 6', section: 'A' }), '6-A');
  assert.equal(classLabel({ name: 'Class 10', section: 'B' }), '10-B');
  assert.equal(classLabel(null), '');
});

test('grade boundaries', () => {
  assert.equal(grade(95), 'A+');
  assert.equal(grade(90), 'A+');
  assert.equal(grade(89.9), 'A');
  assert.equal(grade(75), 'B+');
  assert.equal(grade(65), 'B');
  assert.equal(grade(55), 'C');
  assert.equal(grade(45), 'D');
  assert.equal(grade(39), 'F');
});

test('resultSummary averages scores and grades them', () => {
  const s = resultSummary([
    { score: 80 },
    { score: 90 },
    { score: null },
    { score: 70 },
  ]);
  assert.equal(s.count, 3);
  assert.equal(s.total, 240);
  assert.equal(s.max, 300);
  assert.equal(s.pct, 80);
  assert.equal(s.grade, 'A');

  const empty = resultSummary([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.pct, 0);
  assert.equal(empty.grade, '-');
});

test('feeSummary splits paid vs unpaid', () => {
  const s = feeSummary([
    { amount: 1000, status: 'paid' },
    { amount: 500, status: 'unpaid' },
    { amount: 250, status: 'unpaid' },
  ]);
  assert.equal(s.total, 1750);
  assert.equal(s.paid, 1000);
  assert.equal(s.due, 750);
  assert.equal(s.pendingCount, 2);
  assert.deepEqual(feeSummary([]), { total: 0, paid: 0, due: 0, pendingCount: 0 });
});

test('attendanceSummary counts P/A/L and percentage', () => {
  const s = attendanceSummary({ a: 'P', b: 'P', c: 'A', d: 'L', e: 'P' });
  assert.equal(s.present, 3);
  assert.equal(s.absent, 1);
  assert.equal(s.leave, 1);
  assert.equal(s.total, 5);
  assert.equal(s.pct, 60);
});

test('timetableGrid places rows and ignores invalid slots', () => {
  const rows = [
    { day: 'Mon', period: 1, subjectId: 'x' },
    { day: 'Sat', period: 8, subjectId: 'y' },
    { day: 'Sun', period: 1, subjectId: 'bad-day' },
    { day: 'Mon', period: 99, subjectId: 'bad-period' },
  ];
  const g = timetableGrid(rows);
  assert.equal(g.length, CLASS_DAYS.length);
  assert.equal(g[0].length, PERIODS);
  assert.equal(g[0][0].subjectId, 'x');
  assert.equal(g[5][7].subjectId, 'y');
  assert.equal(g[0][7], null);
});

test('todayStr and dayName produce sane values', () => {
  const t = todayStr();
  assert.match(t, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(CLASS_DAYS.includes(dayName(new Date('2026-12-24')))); // Thursday
  assert.equal(dayName(new Date('2026-12-27')), 'Sun');
});
