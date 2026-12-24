import React, { useMemo, useState } from 'react';
import { currentUser } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';
import { updateDb } from '../lib/db.js';
import { CLASS_DAYS, PERIODS, classLabel, dayName, timetableGrid } from '../lib/domain.mjs';
import { Btn, Card, Field, Modal, PageHead, Select } from '../components/ui.jsx';

export default function Timetable() {
  const db = useDb();
  const user = currentUser();
  const isAdmin = user.role === 'admin';

  const myClassIds =
    user.role === 'teacher'
      ? db.teachers.find((t) => t.id === user.refId)?.classIds || []
      : user.role === 'student'
        ? [db.students.find((s) => s.id === user.refId)?.classId].filter(Boolean)
        : db.classes.map((c) => c.id);

  const defaultClass = myClassIds[0] || db.classes[0]?.id || '';
  const [classId, setClassId] = useState(defaultClass);
  const [cell, setCell] = useState(null); // {day, period}
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [error, setError] = useState('');

  const cls = db.classes.find((c) => c.id === classId);
  const rows = useMemo(
    () => db.timetable.filter((t) => t.classId === classId),
    [db.timetable, classId]
  );
  const grid = timetableGrid(rows);

  const subjectTeacher = (sid) =>
    db.teachers.find((t) => t.subject === db.subjects.find((s) => s.id === sid)?.name)?.id || '';

  const openCell = (day, period) => {
    const existing = grid[CLASS_DAYS.indexOf(day)][period - 1];
    setCell({ day, period });
    setSubjectId(existing?.subjectId || db.subjects[0]?.id || '');
    setTeacherId(existing?.teacherId || '');
    setError('');
  };

  const saveCell = () => {
    if (!subjectId) return setError('Choose a subject.');
    // conflict check: same teacher, same slot, another class
    const clash = db.timetable.find(
      (t) =>
        t.day === cell.day &&
        t.period === cell.period &&
        t.teacherId === teacherId &&
        t.classId !== classId
    );
    if (clash && teacherId) {
      const other = db.classes.find((c) => c.id === clash.classId);
      const subj = db.subjects.find((s) => s.id === clash.subjectId);
      return setError(
        `Conflict: this teacher already teaches ${subj?.name} to ${classLabel(other)} at ${cell.day} period ${cell.period}.`
      );
    }
    updateDb((d) => {
      const i = d.timetable.findIndex(
        (t) => t.classId === classId && t.day === cell.day && t.period === cell.period
      );
      const entry = { classId, day: cell.day, period: cell.period, subjectId, teacherId };
      if (i >= 0) d.timetable[i] = entry;
      else d.timetable.push(entry);
    });
    setCell(null);
  };

  const clearCell = () => {
    updateDb((d) => {
      d.timetable = d.timetable.filter(
        (t) => !(t.classId === classId && t.day === cell.day && t.period === cell.period)
      );
    });
    setCell(null);
  };

  const today = dayName();
  const mine = (r) =>
    (user.role === 'teacher' && r.teacherId === user.refId) ||
    (user.role === 'student' && r.classId === classId);

  const selectable = db.classes.filter((c) => myClassIds.includes(c.id));

  return (
    <>
      <PageHead
        title={user.role === 'teacher' ? 'My Timetable' : 'Timetable'}
        subtitle={
          isAdmin
            ? 'Click any period to assign a subject and teacher (double-booking is blocked).'
            : `${classLabel(cls)} · Mon–Sat, ${PERIODS} periods`
        }
        actions={
          <Select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            aria-label="Select class"
            className="w-40"
          >
            {(isAdmin ? db.classes : selectable).map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(c)}
              </option>
            ))}
          </Select>
        }
      />

      {today === 'Sun' && (
        <div className="mb-4 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-700">
          🌴 Today is Sunday — no classes scheduled.
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr>
                <th className="border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Day
                </th>
                {Array.from({ length: PERIODS }, (_, i) => (
                  <th
                    key={i}
                    className="border-b border-slate-200 bg-slate-50 px-2 py-2.5 text-center text-xs font-semibold uppercase tracking-wide text-slate-500"
                  >
                    P{i + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CLASS_DAYS.map((day, di) => (
                <tr key={day} className={day === today ? 'bg-sky-50/60' : ''}>
                  <td className="border-b border-slate-100 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-600">
                    {day}
                    {day === today && <span className="ml-1.5 text-sky-500">•</span>}
                  </td>
                  {Array.from({ length: PERIODS }, (_, pi) => {
                    const r = grid[di][pi];
                    const subj = r && db.subjects.find((s) => s.id === r.subjectId);
                    const tea = r && db.teachers.find((t) => t.id === r.teacherId);
                    const highlight = r && mine(r);
                    return (
                      <td key={pi} className="border border-slate-100 p-1">
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => openCell(day, pi + 1)}
                            className={`flex h-full w-full min-h-[52px] flex-col items-center justify-center rounded-lg px-1 py-1.5 text-center transition ${
                              r
                                ? 'bg-white hover:bg-slate-100'
                                : 'bg-slate-50 text-slate-300 hover:bg-slate-100'
                            }`}
                            title={r ? `Edit ${day} period ${pi + 1}` : `Add ${day} period ${pi + 1}`}
                          >
                            {r ? (
                              <>
                                <span className="text-xs font-semibold text-slate-800">
                                  {subj?.code || '—'}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {tea?.name.split(' ')[0]}
                                </span>
                              </>
                            ) : (
                              <span className="text-xs">＋</span>
                            )}
                          </button>
                        ) : (
                          <div
                            className={`flex min-h-[52px] flex-col items-center justify-center rounded-lg px-1 py-1.5 text-center ${
                              highlight ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'bg-white'
                            }`}
                          >
                            {r ? (
                              <>
                                <span className="text-xs font-semibold text-slate-800">
                                  {subj?.code || '—'}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {tea?.name.split(' ')[0]}
                                </span>
                              </>
                            ) : (
                              <span className="text-xs text-slate-300">—</span>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-slate-900" /> Subject code (P1–P8)
        </span>
        {user.role === 'teacher' && (
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-emerald-400 ring-1 ring-emerald-300" /> Your periods
          </span>
        )}
        <span className="rounded bg-slate-100 px-2 py-1 font-mono">MATH SCI ENG HIN SST CMP ART PE</span>
      </div>

      <Modal
        open={cell !== null}
        title={`Set ${cell?.day} · Period ${cell?.period}`}
        onClose={() => setCell(null)}
        footer={
          <>
            {rows.some((r) => r.day === cell?.day && r.period === cell?.period) && (
              <Btn variant="danger" onClick={clearCell}>
                Clear period
              </Btn>
            )}
            <Btn variant="ghost" onClick={() => setCell(null)}>
              Cancel
            </Btn>
            <Btn onClick={saveCell}>Save</Btn>
          </>
        }
      >
        <div className="space-y-3">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              ⚠️ {error}
            </div>
          )}
          <Field label="Subject">
            <Select
              value={subjectId}
              onChange={(e) => {
                const v = e.target.value;
                setSubjectId(v);
                const tid = subjectTeacher(v);
                if (tid) setTeacherId(tid);
                setError('');
              }}
            >
              {db.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Teacher" hint="Teachers already busy in this slot are blocked automatically.">
            <Select
              value={teacherId}
              onChange={(e) => {
                setTeacherId(e.target.value);
                setError('');
              }}
            >
              <option value="">— select teacher —</option>
              {db.teachers.map((t) => {
                const busyElsewhere = db.timetable.some(
                  (r) =>
                    r.day === cell?.day &&
                    r.period === cell?.period &&
                    r.teacherId === t.id &&
                    r.classId !== classId
                );
                return (
                  <option key={t.id} value={t.id} disabled={busyElsewhere}>
                    {t.name} — {t.subject}
                    {busyElsewhere ? ' (busy)' : ''}
                  </option>
                );
              })}
            </Select>
          </Field>
          {teacherId && (
            <p className="text-xs text-slate-400">
              The subject teacher is pre-selected automatically; change it only if you need a
              substitute.
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
