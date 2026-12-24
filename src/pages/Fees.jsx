import React, { useMemo, useState } from 'react';
import { currentUser } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';
import { updateDb, uid } from '../lib/db.js';
import { classLabel, feeSummary, todayStr } from '../lib/domain.mjs';
import {
  Badge,
  Btn,
  Card,
  Empty,
  Field,
  Input,
  Modal,
  PageHead,
  SearchInput,
  Select,
  Stat,
  TableWrap,
  Td,
  Th,
} from '../components/ui.jsx';

const EMPTY = { studentId: '', title: 'Tuition Fee (Q4)', amount: '', dueDate: '2027-01-15' };

function AdminFees({ db }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const summary = feeSummary(db.fees);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return db.fees
      .map((f) => {
        const s = db.students.find((x) => x.id === f.studentId);
        return { ...f, student: s, cls: db.classes.find((c) => c.id === s?.classId) };
      })
      .filter((f) => f.student)
      .filter((f) => !status || f.status === status)
      .filter(
        (f) =>
          !term ||
          f.student.name.toLowerCase().includes(term) ||
          f.student.rollNo.toLowerCase().includes(term) ||
          f.title.toLowerCase().includes(term)
      )
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'unpaid' ? -1 : 1;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [db, q, status]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = () => {
    if (!form.studentId) return setError('Choose a student.');
    if (!form.title.trim()) return setError('Title is required.');
    const amt = Number(form.amount);
    if (!amt || amt <= 0) return setError('Enter a valid amount.');
    updateDb((d) => {
      d.fees.push({
        id: uid('fee'),
        studentId: form.studentId,
        title: form.title.trim(),
        amount: amt,
        dueDate: form.dueDate,
        status: 'unpaid',
        paidOn: null,
      });
    });
    setAdding(null);
  };

  const markPaid = (f) => {
    updateDb((d) => {
      const i = d.fees.findIndex((x) => x.id === f.id);
      if (i >= 0) d.fees[i] = { ...d.fees[i], status: 'paid', paidOn: todayStr() };
    });
  };

  const remove = (f) => {
    if (!window.confirm(`Delete "${f.title}" (₹${f.amount})?`)) return;
    updateDb((d) => {
      d.fees = d.fees.filter((x) => x.id !== f.id);
    });
  };

  return (
    <>
      <PageHead
        title="Fees"
        subtitle={`${db.fees.length} fee records`}
        actions={
          <Btn onClick={() => { setForm({ ...EMPTY, studentId: db.students[0]?.id || '' }); setError(''); setAdding('new'); }}>
            <span aria-hidden>＋</span> Add fee
          </Btn>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Total Billed" value={`₹${summary.total.toLocaleString('en-IN')}`} />
        <Stat
          label="Collected"
          value={`₹${summary.paid.toLocaleString('en-IN')}`}
          tone="green"
          sub={`${summary.total ? Math.round((summary.paid / summary.total) * 100) : 0}% of total`}
        />
        <Stat label="Pending" value={`₹${summary.due.toLocaleString('en-IN')}`} tone="amber" />
        <Stat label="Unpaid Items" value={summary.pendingCount} tone="red" />
      </div>

      <Card className="mb-4 p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="flex-1">
            <SearchInput value={q} onChange={setQ} placeholder="Search student or fee title…" />
          </div>
          <Select
            className="sm:w-40"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter status"
          >
            <option value="">All status</option>
            <option value="unpaid">Unpaid</option>
            <option value="paid">Paid</option>
          </Select>
        </div>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <Empty message="No fee records found." />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>Class</Th>
                <Th>Fee</Th>
                <Th>Amount</Th>
                <Th>Due date</Th>
                <Th>Status</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50/60">
                  <Td className="font-medium">
                    {f.student.name}
                    <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                      {f.student.rollNo}
                    </span>
                  </Td>
                  <Td>{classLabel(f.cls)}</Td>
                  <Td className="text-slate-600">{f.title}</Td>
                  <Td className="font-semibold">₹{f.amount.toLocaleString('en-IN')}</Td>
                  <Td className="text-slate-500">{f.dueDate}</Td>
                  <Td>
                    <Badge tone={f.status === 'paid' ? 'green' : 'amber'}>
                      {f.status === 'paid' ? `Paid ${f.paidOn || ''}` : 'Unpaid'}
                    </Badge>
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {f.status !== 'paid' && (
                        <Btn variant="success" onClick={() => markPaid(f)}>
                          Mark paid
                        </Btn>
                      )}
                      <Btn variant="danger" onClick={() => remove(f)}>
                        Delete
                      </Btn>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={adding !== null}
        title="Add fee record"
        onClose={() => setAdding(null)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setAdding(null)}>
              Cancel
            </Btn>
            <Btn onClick={save}>Save</Btn>
          </>
        }
      >
        <div className="space-y-3">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Field label="Student">
            <Select value={form.studentId} onChange={set('studentId')}>
              {db.students
                .slice()
                .sort((a, b) => a.rollNo.localeCompare(b.rollNo))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.rollNo} — {s.name}
                  </option>
                ))}
            </Select>
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Fee title">
              <Input value={form.title} onChange={set('title')} />
            </Field>
            <Field label="Amount (₹)">
              <Input type="number" min="1" value={form.amount} onChange={set('amount')} placeholder="4500" />
            </Field>
          </div>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={set('dueDate')} />
          </Field>
        </div>
      </Modal>
    </>
  );
}

function StudentFees({ db, user }) {
  const items = db.fees
    .filter((f) => f.studentId === user.refId)
    .sort((a, b) => (a.status === b.status ? a.dueDate.localeCompare(b.dueDate) : a.status === 'unpaid' ? -1 : 1));
  const summary = feeSummary(items);

  return (
    <>
      <PageHead title="My Fees" subtitle="Pay at the school office or online portal" />
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Total Billed" value={`₹${summary.total.toLocaleString('en-IN')}`} />
        <Stat label="Paid" value={`₹${summary.paid.toLocaleString('en-IN')}`} tone="green" />
        <Stat label="Due" value={`₹${summary.due.toLocaleString('en-IN')}`} tone={summary.due ? 'amber' : 'green'} />
        <Stat label="Pending Items" value={summary.pendingCount} tone={summary.pendingCount ? 'red' : 'green'} />
      </div>

      <Card>
        {items.length === 0 ? (
          <Empty message="No fee records." />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Fee</Th>
                <Th>Amount</Th>
                <Th>Due date</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50/60">
                  <Td className="font-medium">{f.title}</Td>
                  <Td className="font-semibold">₹{f.amount.toLocaleString('en-IN')}</Td>
                  <Td className="text-slate-500">{f.dueDate}</Td>
                  <Td>
                    <Badge tone={f.status === 'paid' ? 'green' : 'amber'}>
                      {f.status === 'paid' ? `Paid ${f.paidOn || ''}` : 'Unpaid'}
                    </Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </>
  );
}

export default function Fees() {
  const db = useDb();
  const user = currentUser();
  if (!user) return null;
  return user.role === 'student' ? (
    <StudentFees db={db} user={user} />
  ) : (
    <AdminFees db={db} />
  );
}
