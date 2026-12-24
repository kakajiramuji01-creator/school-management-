// Pure domain helpers — no DOM, no storage. Tested by test/domain.test.mjs

export const CLASS_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const PERIODS = 8;
export const WEEKDAY_NUMS = [1, 2, 3, 4, 5, 6]; // JS getDay() values (Mon..Sat)

/** "Class 6" + "A" -> "6-A" */
export function classLabel(cls) {
  if (!cls) return '';
  return `${String(cls.name).replace(/^Class\s*/i, '')}-${cls.section}`;
}

/** Percentage -> letter grade */
export function grade(pct) {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

/** marks: [{score: 0..100}] -> summary with grade */
export function resultSummary(marks) {
  const scored = (marks || []).filter((m) => m && typeof m.score === 'number');
  const total = scored.reduce((s, m) => s + m.score, 0);
  const max = scored.length * 100;
  const pct = max ? (total / max) * 100 : 0;
  return {
    count: scored.length,
    total,
    max,
    pct: Math.round(pct * 10) / 10,
    grade: scored.length ? grade(pct) : '-',
  };
}

/** fee items: [{amount, status}] -> {total, paid, due, pendingCount} */
export function feeSummary(items) {
  const list = items || [];
  const total = list.reduce((s, f) => s + Number(f.amount || 0), 0);
  const paid = list
    .filter((f) => f.status === 'paid')
    .reduce((s, f) => s + Number(f.amount || 0), 0);
  return {
    total,
    paid,
    due: total - paid,
    pendingCount: list.filter((f) => f.status !== 'paid').length,
  };
}

/** attendance records: {studentId: 'P'|'A'|'L'} -> counts + percentage */
export function attendanceSummary(records) {
  const vals = Object.values(records || {});
  const present = vals.filter((v) => v === 'P').length;
  const absent = vals.filter((v) => v === 'A').length;
  const leave = vals.filter((v) => v === 'L').length;
  const total = vals.length;
  const pct = total ? Math.round((present / total) * 1000) / 10 : 0;
  return { present, absent, leave, total, pct };
}

/** rows: [{day, period, ...}] -> 2D grid [dayIndex][periodIndex] (1-based periods) */
export function timetableGrid(rows, days = CLASS_DAYS, periods = PERIODS) {
  const grid = days.map(() => Array(periods).fill(null));
  for (const r of rows || []) {
    const di = days.indexOf(r.day);
    const pi = Number(r.period) - 1;
    if (di >= 0 && pi >= 0 && pi < periods) grid[di][pi] = r;
  }
  return grid;
}

/** Today as YYYY-MM-DD (local time) */
export function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** JS getDay() -> 'Mon'..'Sat' (Sunday returns 'Sun') */
export function dayName(d = new Date()) {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
}
