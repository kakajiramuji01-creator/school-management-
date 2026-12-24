import React, { useMemo, useState } from 'react';
import { currentUser } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';
import { updateDb } from '../lib/db.js';
import { classLabel, todayStr } from '../lib/domain.mjs';
import {
  Badge,
  Btn,
  Card,
  Empty,
  PageHead,
  Select,
  Stat,
  TableWrap,
  Td,
  Th,
} from '../components/ui.jsx';

const STATUS = [
  { v: 'P', label: 'Present', cls: 'bg-emerald-600 text-white ring-emerald-600' },
  { v: 'A', label: 'Absent', cls: 'bg-rose-600 text-white ring-rose-600' },
  { v: 'L', label: 'Leave', cls: 'bg-amber-500 text-white ring-amber-500' },
];

function MarkingView({ db, user }) {
  const allowed =
    user.role === 'admin'
      ? db.classes
      : db.classes.filter((c) =>
          (db.teachers.find((t) => t.id === user.refId)?.classIds || []).includes(c.id)
        );
  const [classId, setClassId] = useState(allowed[0]?.id || '');
  const [date, setDate] = useState(todayStr());
  const [saved, setSaved] = useState(false);

  const students = db.students
    .filter((s) => s.classId === classId)
    .sort((a, b) => a.rollNo.localeCompare(b.rollNo));

  const record = db.attendance.find((a) => a.date === date && a.classId === classId);
  // local editable copy, re-initialised when class/date changes
  const [marks, setMarks] = useState({});
  const [initKey, setInitKey] = useState('');
  const key = `${classId}|${date}`;
  if (key !== initKey) {
    setInitKey(key);
    const base = {};
    students.forEach((s) => {
      base[s.id] = record?.records?.[s.id] || 'P';
    });
    setMarks(base);
    setSaved(false);
  }

  const counts = useMemo(() => {
    const vals = Object.values(marks);
    return {
      P: vals.filter((v) => v === 'P').length,
      A: vals.filter((v) => v === 'A').length,
      L: vals.filter((v) => v === 'L').length,
    };
  }, [marks]);

  const setMark = (id, v) => {
    setMarks((m) => ({ ...m, [id]: v }));
    setSaved(false);
  };

  const markAll = (v) => {
    const next = {};
    students.forEach((s) => {
      next[s.id] = v;
    });
    setMarks(next);
    setSaved(false);
  };

  const save = () => {
    updateDb((d) => {
      const i = d.attendance.findIndex((a) => a.date === date && a.classId === classId);
      const entry = { date, classId, records: { ...marks } };
      if (i >= 0) d.attendance[i] = entry;
      else d.attendance.push(entry);
    });
    setSaved(true);
  };

  if (allowed.length === 0) {
    return (
      <Card className="p-6">
        <Empty message="No classes assigned to you yet." />
      </Card>
    );
  }

  return (
    <>
      <Card className="mb-4 p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            aria-label="Class"
            className="sm:w-44"
          >
            {allowed.map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(c)}
              </option>
            ))}
          </Select>
          <input
            type="date"
            className="input sm:w-44"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Date"
          />
          <div className="flex flex-wrap gap-1.5 sm:ml-auto">
            <Badge tone="green">P {counts.P}</Badge>
            <Badge tone="red">A {counts.A}</Badge>
            <Badge tone="amber">L {counts.L}</Badge>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <p className="text-sm font-medium text-slate-600">
            {students.length} students · {classLabel(db.classes.find((c) => c.id === classId))}
          </p>
          <div className="flex gap-1.5">
            <Btn variant="ghost" onClick={() => markAll('P')}>
              All present
            </Btn>
            <Btn variant="soft" onClick={() => markAll('A')}>
              All absent
            </Btn>
          </div>
        </div>
        {students.length === 0 ? (
          <Empty message="No students in this class." />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Roll No</Th>
                <Th>Student</Th>
                <Th className="text-right">Status</Th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/60">
                  <Td className="font-mono text-xs">{s.rollNo}</Td>
                  <Td className="font-medium">{s.name}</Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      {STATUS.map((st) => (
                        <button
                          key={st.v}
                          type="button"
                          onClick={() => setMark(s.id, st.v)}
                          aria-label={`${st.label} — ${s.name}`}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ring-1 transition ${
                            marks[s.id] === st.v
                              ? st.cls
                              : 'bg-white text-slate-400 ring-slate-200 hover:ring-slate-400'
                          }`}
                        >
                          {st.v}
                        </button>
                      ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <p className="text-xs text-slate-400">
            {saved ? '✅ Saved just now' : 'Changes are not saved yet.'}
          </p>
          <Btn onClick={save} disabled={!students.length}>
            Save attendance
          </Btn>
        </div>
      </Card>
    </>
  );
}

function StudentView({ db, user }) {
  const me = db.students.find((s) => s.id === user.refId);
  const cls = db.classes.find((c) => c.id === me?.classId);

  const days = db.attendance
    .filter((a) => a.records[user.refId])
    .sort((a, b) => b.date.localeCompare(a.date));

  let present = 0;
  days.forEach((a) => {
    if (a.records[user.refId] === 'P') present += 1;
  });
  const pct = days.length ? Math.round((present / days.length) * 100) : 0;

  const tone = { P: 'green', A: 'red', L: 'amber' };
  const label = { P: 'Present', A: 'Absent', L: 'Leave' };

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Overall Attendance"
          value={`${pct}%`}
          sub={`${present}/${days.length} days`}
          tone={pct >= 90 ? 'green' : pct >= 75 ? 'amber' : 'red'}
        />
        <Stat label="Class" value={classLabel(cls) || '—'} sub={me?.rollNo} tone="blue" />
        <Stat
          label="Absent"
          value={days.filter((a) => a.records[user.refId] === 'A').length}
          tone="red"
        />
        <Stat
          label="On Leave"
          value={days.filter((a) => a.records[user.refId] === 'L').length}
          tone="amber"
        />
      </div>

      <Card className="mt-5">
        <div className="border-b border-slate-100 px-4 py-3 text-sm font-medium text-slate-600">
          Day-by-day record
        </div>
        {days.length === 0 ? (
          <Empty message="No attendance marked yet." />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Status</Th>
                <Th>Class</Th>
              </tr>
            </thead>
            <tbody>
              {days.slice(0, 30).map((a) => {
                const v = a.records[user.refId];
                return (
                  <tr key={a.date} className="hover:bg-slate-50/60">
                    <Td className="font-medium">{a.date}</Td>
                    <Td>
                      <Badge tone={tone[v]}>{label[v]}</Badge>
                    </Td>
                    <Td className="text-slate-500">{classLabel(db.classes.find((c) => c.id === a.classId))}</Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </>
  );
}

export default function Attendance() {
  const db = useDb();
  const user = currentUser();
  if (!user) return null;

  return (
    <>
      <PageHead
        title={user.role === 'student' ? 'My Attendance' : 'Attendance'}
        subtitle={
          user.role === 'student'
            ? 'Your daily attendance record'
            : 'Mark daily attendance — P / A / L per student'
        }
      />
      {user.role === 'student' ? <StudentView db={db} user={user} /> : <MarkingView db={db} user={user} />}
    </>
  );
}
