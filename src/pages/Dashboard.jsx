import React from 'react';
import { Link } from 'react-router-dom';
import { currentUser } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';
import { classLabel, dayName, feeSummary, resultSummary, todayStr } from '../lib/domain.mjs';
import { Badge, Card, Empty, PageHead, Stat, TableWrap, Td, Th } from '../components/ui.jsx';

function NoticeList({ notices }) {
  return (
    <Card className="p-4">
      <h2 className="mb-3 font-semibold text-slate-900">📢 Notices</h2>
      {notices.length === 0 ? (
        <Empty message="No notices right now." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {notices.map((n) => (
            <li key={n.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-slate-800">{n.title}</p>
                <span className="shrink-0 text-xs text-slate-400">{n.date}</span>
              </div>
              <p className="mt-1 text-sm text-slate-500">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AdminDashboard({ db }) {
  const students = db.students;
  const teachers = db.teachers;
  const today = todayStr();
  const todaysAttendance = db.attendance.filter((a) => a.date === today);
  const present = todaysAttendance.reduce(
    (s, a) => s + Object.values(a.records).filter((v) => v === 'P').length,
    0
  );
  const marked = todaysAttendance.reduce((s, a) => s + Object.keys(a.records).length, 0);
  const attPct = marked ? Math.round((present / marked) * 100) : null;
  const fees = feeSummary(db.fees);
  const pendingLeaves = db.leaves.filter((l) => l.status === 'pending');

  return (
    <>
      <PageHead
        title={`Welcome back 👋`}
        subtitle={`${db.settings.schoolName} · Session ${db.settings.session}`}
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Students" value={students.length} sub={`${db.classes.length} classes`} />
        <Stat label="Teachers" value={teachers.length} tone="blue" />
        <Stat
          label="Attendance Today"
          value={attPct === null ? '—' : `${attPct}%`}
          sub={attPct === null ? 'not marked yet' : `${present}/${marked} present`}
          tone={attPct !== null && attPct >= 90 ? 'green' : 'amber'}
        />
        <Stat
          label="Fees Collected"
          value={`₹${fees.paid.toLocaleString('en-IN')}`}
          sub={`₹${fees.due.toLocaleString('en-IN')} pending`}
          tone="green"
        />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">🌴 Pending leave requests</h2>
            <Link to="/leaves" className="text-sm font-medium text-sky-600 hover:underline">
              View all
            </Link>
          </div>
          {pendingLeaves.length === 0 ? (
            <Empty message="No pending requests." />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <Th>Applicant</Th>
                  <Th>Dates</Th>
                  <Th>Type</Th>
                </tr>
              </thead>
              <tbody>
                {pendingLeaves.map((l) => {
                  const person =
                    l.type === 'teacher'
                      ? db.teachers.find((t) => t.id === l.refId)
                      : db.students.find((s) => s.id === l.refId);
                  return (
                    <tr key={l.id}>
                      <Td className="font-medium">{person?.name || 'Unknown'}</Td>
                      <Td>
                        {l.from} → {l.to}
                      </Td>
                      <Td>
                        <Badge tone={l.type === 'teacher' ? 'blue' : 'gray'}>{l.type}</Badge>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          )}
        </Card>
        <NoticeList notices={db.notices} />
      </div>
    </>
  );
}

function TeacherDashboard({ db, user }) {
  const me = db.teachers.find((t) => t.id === user.refId);
  const myClasses = db.classes.filter((c) => me?.classIds.includes(c.id));
  const day = dayName();
  const todayPeriods =
    day === 'Sun'
      ? []
      : db.timetable
          .filter((t) => t.teacherId === user.refId && t.day === day)
          .sort((a, b) => a.period - b.period);
  const myLeaves = db.leaves.filter((l) => l.refId === user.refId);
  const pending = myLeaves.filter((l) => l.status === 'pending').length;

  return (
    <>
      <PageHead title={`Hello, ${user.name.split(' ')[0]} 👋`} subtitle={`${me?.subject} Teacher`} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="My Classes" value={myClasses.length} sub={myClasses.map(classLabel).join(', ') || '—'} />
        <Stat
          label="Periods Today"
          value={todayPeriods.length}
          sub={day === 'Sun' ? 'Sunday — holiday' : `${day} schedule`}
          tone="blue"
        />
        <Stat
          label="My Leave Requests"
          value={myLeaves.length}
          sub={pending ? `${pending} pending` : 'all processed'}
          tone={pending ? 'amber' : 'green'}
        />
        <Stat label="Students (all my classes)" value={db.students.filter((s) => me?.classIds.includes(s.classId)).length} tone="green" />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-semibold text-slate-900">🗓️ Today&apos;s periods</h2>
          {todayPeriods.length === 0 ? (
            <Empty message={day === 'Sun' ? 'Enjoy the holiday! 🌴' : 'No periods scheduled today.'} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {todayPeriods.map((p) => {
                const cls = db.classes.find((c) => c.id === p.classId);
                const subj = db.subjects.find((s) => s.id === p.subjectId);
                return (
                  <li key={`${p.classId}-${p.period}`} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        Period {p.period} · {subj?.name}
                      </p>
                      <p className="text-xs text-slate-500">{classLabel(cls)}</p>
                    </div>
                    <Badge tone="blue">{classLabel(cls)}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <NoticeList notices={db.notices} />
      </div>
    </>
  );
}

function StudentDashboard({ db, user }) {
  const me = db.students.find((s) => s.id === user.refId);
  const cls = db.classes.find((c) => c.id === me?.classId);

  // attendance across all marked days
  let present = 0;
  let total = 0;
  db.attendance.forEach((a) => {
    const v = a.records[user.refId];
    if (v) {
      total += 1;
      if (v === 'P') present += 1;
    }
  });
  const attPct = total ? Math.round((present / total) * 100) : 0;

  const myFees = db.fees.filter((f) => f.studentId === user.refId);
  const fees = feeSummary(myFees);

  // Latest exam that actually has marks for this student (not hard-coded).
  const latestExamId =
    [...db.exams]
      .reverse()
      .find((e) => db.marks.some((m) => m.examId === e.id && m.studentId === user.refId))?.id ||
    db.exams[0]?.id ||
    '';
  const myMarks = db.marks.filter((m) => m.examId === latestExamId && m.studentId === user.refId);
  const result = resultSummary(myMarks);

  return (
    <>
      <PageHead
        title={`Hello, ${user.name.split(' ')[0]} 👋`}
        subtitle={`${me?.rollNo} · ${classLabel(cls)}`}
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Attendance"
          value={`${attPct}%`}
          sub={`${present}/${total} days present`}
          tone={attPct >= 90 ? 'green' : attPct >= 75 ? 'amber' : 'red'}
        />
        <Stat
          label="Fees Due"
          value={`₹${fees.due.toLocaleString('en-IN')}`}
          sub={fees.due === 0 ? 'all cleared ✅' : `${fees.pendingCount} payment(s) pending`}
          tone={fees.due === 0 ? 'green' : 'amber'}
        />
        <Stat
          label="Latest Result"
          value={result.count ? `${result.pct}%` : '—'}
          sub={result.count ? `Grade ${result.grade}` : 'not published'}
          tone="blue"
        />
        <Stat label="Class" value={classLabel(cls) || '—'} sub={db.settings.schoolName} />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">💰 Fee status</h2>
            <Link to="/fees" className="text-sm font-medium text-sky-600 hover:underline">
              Details
            </Link>
          </div>
          {myFees.length === 0 ? (
            <Empty message="No fee records." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {myFees.slice(0, 4).map((f) => (
                <li key={f.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{f.title}</p>
                    <p className="text-xs text-slate-500">Due {f.dueDate}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold">₹{f.amount.toLocaleString('en-IN')}</p>
                    <Badge tone={f.status === 'paid' ? 'green' : 'amber'}>
                      {f.status === 'paid' ? 'Paid' : 'Unpaid'}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <NoticeList notices={db.notices} />
      </div>
    </>
  );
}

export default function Dashboard() {
  const db = useDb();
  const user = currentUser();
  if (!user) return null;

  if (user.role === 'admin') return <AdminDashboard db={db} />;
  if (user.role === 'teacher') return <TeacherDashboard db={db} user={user} />;
  return <StudentDashboard db={db} user={user} />;
}
