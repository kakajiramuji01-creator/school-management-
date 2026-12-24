import React, { useMemo, useState } from 'react';
import { currentUser } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';
import { updateDb, uid } from '../lib/db.js';
import { classLabel, grade, resultSummary, todayStr } from '../lib/domain.mjs';
import {
  Badge,
  Btn,
  Card,
  Empty,
  Field,
  Input,
  Modal,
  PageHead,
  Select,
  TableWrap,
  Td,
  Th,
} from '../components/ui.jsx';

function MarksEntry({ db, user }) {
  const canPickClass = user.role === 'admin';
  const myClassIds =
    user.role === 'teacher'
      ? db.teachers.find((t) => t.id === user.refId)?.classIds || []
      : db.classes.map((c) => c.id);
  const classes = db.classes.filter((c) => myClassIds.includes(c.id));

  const [examId, setExamId] = useState(db.exams[0]?.id || '');
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [draft, setDraft] = useState({}); // `${studentId}|${subjectId}` -> score
  const [initKey, setInitKey] = useState('');
  const [saved, setSaved] = useState(false);

  const exam = db.exams.find((e) => e.id === examId);
  const subjects = (exam?.subjectIds || [])
    .map((id) => db.subjects.find((s) => s.id === id))
    .filter(Boolean);
  const students = db.students
    .filter((s) => s.classId === classId)
    .sort((a, b) => a.rollNo.localeCompare(b.rollNo));

  const key = `${examId}|${classId}`;
  if (key !== initKey) {
    setInitKey(key);
    const base = {};
    students.forEach((s) => {
      subjects.forEach((sub) => {
        const m = db.marks.find(
          (x) => x.examId === examId && x.studentId === s.id && x.subjectId === sub.id
        );
        base[`${s.id}|${sub.id}`] = m ? String(m.score) : '';
      });
    });
    setDraft(base);
    setSaved(false);
  }

  const setScore = (k, v) => {
    if (v !== '' && (Number.isNaN(Number(v)) || Number(v) < 0 || Number(v) > 100)) return;
    setDraft((d) => ({ ...d, [k]: v }));
    setSaved(false);
  };

  const save = () => {
    updateDb((d) => {
      d.marks = d.marks.filter(
        (m) =>
          !(
            m.examId === examId &&
            students.some((s) => s.id === m.studentId) &&
            subjects.some((sub) => sub.id === m.subjectId)
          )
      );
      students.forEach((s) => {
        subjects.forEach((sub) => {
          const v = draft[`${s.id}|${sub.id}`];
          if (v !== '' && v !== undefined && !Number.isNaN(Number(v))) {
            d.marks.push({ examId, studentId: s.id, subjectId: sub.id, score: Number(v) });
          }
        });
      });
    });
    setSaved(true);
  };

  if (!exam) {
    return (
      <Card className="p-6">
        <Empty message="No exams created yet. An administrator can add one from the list below." />
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row">
        <Select value={examId} onChange={(e) => setExamId(e.target.value)} aria-label="Exam">
          {db.exams.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
        <Select
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
          aria-label="Class"
          disabled={!canPickClass && classes.length <= 1}
          className="sm:w-44"
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {classLabel(c)}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2 sm:ml-auto">
          {saved && <span className="text-xs text-emerald-600">✅ Saved</span>}
          <Btn onClick={save}>Save marks</Btn>
        </div>
      </div>

      {students.length === 0 || subjects.length === 0 ? (
        <Empty message="No students or subjects for this selection." />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th>Roll No</Th>
              <Th>Student</Th>
              {subjects.map((s) => (
                <Th key={s.id} className="text-center">
                  {s.code}
                </Th>
              ))}
              <Th className="text-center">Total</Th>
              <Th className="text-center">%</Th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const scores = subjects.map((sub) => draft[`${s.id}|${sub.id}`]);
              const nums = scores.filter((v) => v !== '' && !Number.isNaN(Number(v))).map(Number);
              const total = nums.reduce((a, b) => a + b, 0);
              const pct = nums.length ? Math.round((total / (nums.length * 100)) * 1000) / 10 : null;
              return (
                <tr key={s.id} className="hover:bg-slate-50/60">
                  <Td className="font-mono text-xs">{s.rollNo}</Td>
                  <Td className="font-medium">{s.name}</Td>
                  {subjects.map((sub) => (
                    <Td key={sub.id} className="text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={draft[`${s.id}|${sub.id}`] ?? ''}
                        onChange={(e) => setScore(`${s.id}|${sub.id}`, e.target.value)}
                        aria-label={`${sub.name} marks for ${s.name}`}
                        className="w-16 rounded-md border border-slate-200 px-2 py-1 text-center text-sm outline-none focus:border-slate-500"
                      />
                    </Td>
                  ))}
                  <Td className="text-center font-semibold">{nums.length ? total : '—'}</Td>
                  <Td className="text-center">
                    {pct === null ? (
                      '—'
                    ) : (
                      <Badge tone={pct >= 60 ? 'green' : pct >= 40 ? 'amber' : 'red'}>
                        {pct}% {grade(pct)}
                      </Badge>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}

function ExamList({ db }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', startDate: todayStr(), endDate: todayStr() });
  const [error, setError] = useState('');

  const save = () => {
    if (!form.name.trim()) return setError('Exam name is required.');
    updateDb((d) => {
      d.exams.push({
        id: uid('ex'),
        name: form.name.trim(),
        startDate: form.startDate,
        endDate: form.endDate,
        subjectIds: ['sub_math', 'sub_sci', 'sub_eng', 'sub_hin', 'sub_sst'],
      });
    });
    setAdding(false);
    setForm({ name: '', startDate: todayStr(), endDate: todayStr() });
  };

  const remove = (e) => {
    if (!window.confirm(`Delete "${e.name}" and all its marks?`)) return;
    updateDb((d) => {
      d.exams = d.exams.filter((x) => x.id !== e.id);
      d.marks = d.marks.filter((m) => m.examId !== e.id);
    });
  };

  return (
    <Card className="mt-5">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h2 className="font-semibold text-slate-900">Exams</h2>
        <Btn onClick={() => { setError(''); setAdding(true); }}>＋ New exam</Btn>
      </div>
      <TableWrap>
        <thead>
          <tr>
            <Th>Exam</Th>
            <Th>Dates</Th>
            <Th>Marks entered</Th>
            <Th className="text-right">Actions</Th>
          </tr>
        </thead>
        <tbody>
          {db.exams.map((e) => {
            const count = db.marks.filter((m) => m.examId === e.id).length;
            return (
              <tr key={e.id} className="hover:bg-slate-50/60">
                <Td className="font-medium">{e.name}</Td>
                <Td className="text-slate-500">
                  {e.startDate} → {e.endDate}
                </Td>
                <Td>
                  <Badge tone={count ? 'green' : 'gray'}>{count} records</Badge>
                </Td>
                <Td className="text-right">
                  <Btn variant="danger" onClick={() => remove(e)}>
                    Delete
                  </Btn>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>

      <Modal
        open={adding}
        title="Create exam"
        onClose={() => setAdding(false)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Btn>
            <Btn onClick={save}>Create</Btn>
          </>
        }
      >
        <div className="space-y-3">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Field label="Exam name">
            <Input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Annual Examination"
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Start date">
              <Input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              />
            </Field>
            <Field label="End date">
              <Input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
              />
            </Field>
          </div>
          <p className="text-xs text-slate-400">
            Core subjects (MATH, SCI, ENG, HIN, SST) are attached by default.
          </p>
        </div>
      </Modal>
    </Card>
  );
}

function StudentResults({ db, user }) {
  const [examId, setExamId] = useState(
    [...db.exams].reverse().find((e) => db.marks.some((m) => m.examId === e.id))?.id ||
      db.exams[0]?.id ||
      ''
  );
  const exam = db.exams.find((e) => e.id === examId);
  const subjects = (exam?.subjectIds || [])
    .map((id) => db.subjects.find((s) => s.id === id))
    .filter(Boolean);
  const marks = db.marks.filter((m) => m.examId === examId && m.studentId === user.refId);
  const summary = resultSummary(marks);
  const me = db.students.find((s) => s.id === user.refId);
  const cls = db.classes.find((c) => c.id === me?.classId);

  return (
    <>
      <PageHead
        title="My Results"
        subtitle={`${me?.rollNo} · ${classLabel(cls)}`}
        actions={
          <Select value={examId} onChange={(e) => setExamId(e.target.value)} aria-label="Exam" className="w-56">
            {db.exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </Select>
        }
      />

      {!marks.length ? (
        <Card className="p-6">
          <Empty message="Results for this exam are not published yet." />
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <p className="text-sm text-slate-500">Percentage</p>
              <p className="text-2xl font-semibold">{summary.pct}%</p>
            </div>
            <div>
              <p className="text-sm text-slate-500">Grade</p>
              <p className="text-2xl font-semibold">{summary.grade}</p>
            </div>
            <div>
              <p className="text-sm text-slate-500">Total</p>
              <p className="text-2xl font-semibold">
                {summary.total}/{summary.max}
              </p>
            </div>
            <Badge tone={summary.pct >= 60 ? 'green' : summary.pct >= 40 ? 'amber' : 'red'}>
              {summary.pct >= 75 ? 'Excellent' : summary.pct >= 60 ? 'Good' : summary.pct >= 40 ? 'Average' : 'Needs improvement'}
            </Badge>
          </div>

          <Card>
            <TableWrap>
              <thead>
                <tr>
                  <Th>Subject</Th>
                  <Th className="text-center">Marks (out of 100)</Th>
                  <Th className="text-center">Grade</Th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((sub) => {
                  const m = marks.find((x) => x.subjectId === sub.id);
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/60">
                      <Td className="font-medium">{sub.name}</Td>
                      <Td className="text-center font-semibold">{m ? m.score : '—'}</Td>
                      <Td className="text-center">
                        {m ? <Badge tone={m.score >= 60 ? 'green' : m.score >= 40 ? 'amber' : 'red'}>{grade(m.score)}</Badge> : '—'}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          </Card>
        </>
      )}
    </>
  );
}

export default function Exams() {
  const db = useDb();
  const user = currentUser();
  if (!user) return null;

  if (user.role === 'student') return <StudentResults db={db} user={user} />;

  const heading = user.role === 'teacher' ? 'Marks Entry' : 'Exams & Results';

  return (
    <>
      <PageHead
        title={heading}
        subtitle={
          user.role === 'teacher'
            ? 'Enter subject marks for your classes (0–100)'
            : 'Create exams and enter marks across classes'
        }
      />
      <MarksEntry db={db} user={user} />
      {user.role === 'admin' && <ExamList db={db} />}
    </>
  );
}
