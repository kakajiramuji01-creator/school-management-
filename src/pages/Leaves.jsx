import React, { useState } from 'react';
import { currentUser } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';
import { updateDb, uid } from '../lib/db.js';
import { todayStr } from '../lib/domain.mjs';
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

const STATUS_TONE = { pending: 'amber', approved: 'green', rejected: 'red', cancelled: 'gray' };

function ApplyForm({ open, onClose, user, db }) {
  const [form, setForm] = useState({ from: todayStr(), to: todayStr(), reason: '' });
  const [error, setError] = useState('');

  const save = () => {
    if (!form.from || !form.to) return setError('Please choose both dates.');
    if (form.to < form.from) return setError('End date cannot be before start date.');
    if (!form.reason.trim()) return setError('Please give a reason.');
    updateDb((d) => {
      d.leaves.push({
        id: uid('lv'),
        type: user.role === 'teacher' ? 'teacher' : 'student',
        refId: user.refId,
        from: form.from,
        to: form.to,
        reason: form.reason.trim(),
        status: 'pending',
        appliedOn: todayStr(),
      });
    });
    setForm({ from: todayStr(), to: todayStr(), reason: '' });
    setError('');
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Apply for leave"
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn onClick={save}>Submit request</Btn>
        </>
      }
    >
      <div className="space-y-3">
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="From">
            <Input
              type="date"
              value={form.from}
              onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              value={form.to}
              onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))}
            />
          </Field>
        </div>
        <Field label="Reason">
          <Input
            value={form.reason}
            onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
            placeholder="Medical leave, family function…"
          />
        </Field>
      </div>
    </Modal>
  );
}

export default function Leaves() {
  const db = useDb();
  const user = currentUser();
  const isAdmin = user?.role === 'admin';
  const [applying, setApplying] = useState(false);
  const [filter, setFilter] = useState('');

  const nameOf = (l) => {
    const person =
      l.type === 'teacher'
        ? db.teachers.find((t) => t.id === l.refId)
        : db.students.find((s) => s.id === l.refId);
    if (person) return person.name;
    if (l.type === 'admin' || l.refId == null) return 'Administrator';
    return 'Unknown';
  };
  const rollOf = (l) => {
    if (l.type === 'student') return db.students.find((s) => s.id === l.refId)?.rollNo || '';
    if (l.type === 'teacher') return db.teachers.find((t) => t.id === l.refId)?.empId || '';
    return '';
  };

  const all = isAdmin
    ? db.leaves.filter((l) => !filter || l.status === filter)
    : db.leaves.filter((l) => l.refId === user.refId);

  const rows = [...all].sort((a, b) => b.appliedOn.localeCompare(a.appliedOn));

  const decide = (l, status) => {
    updateDb((d) => {
      const i = d.leaves.findIndex((x) => x.id === l.id);
      if (i >= 0) d.leaves[i] = { ...d.leaves[i], status };
    });
  };

  const withdraw = (l) => {
    updateDb((d) => {
      d.leaves = d.leaves.filter((x) => x.id !== l.id);
    });
  };

  const pendingCount = db.leaves.filter((l) => l.status === 'pending').length;

  return (
    <>
      <PageHead
        title={isAdmin ? 'Leaves' : 'My Leaves'}
        subtitle={
          isAdmin
            ? `${pendingCount} request(s) awaiting approval`
            : 'Apply for leave and track its status'
        }
        actions={
          <>
            {isAdmin && (
              <Select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                aria-label="Filter status"
                className="w-36"
              >
                <option value="">All status</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </Select>
            )}
            {!isAdmin && (
              <Btn onClick={() => setApplying(true)}>
                <span aria-hidden>＋</span> Apply leave
              </Btn>
            )}
          </>
        }
      />

      <Card>
        {rows.length === 0 ? (
          <Empty message={isAdmin ? 'No leave requests.' : 'You have not applied for any leave yet.'} />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                {isAdmin && <Th>Applicant</Th>}
                <Th>Dates</Th>
                <Th>Reason</Th>
                <Th>Applied on</Th>
                <Th>Status</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/60">
                  {isAdmin && (
                    <Td>
                      <span className="font-medium">{nameOf(l)}</span>
                      <span className="ml-1.5 font-mono text-[10px] text-slate-400">{rollOf(l)}</span>
                      <div className="mt-0.5">
                        <Badge tone={l.type === 'teacher' ? 'blue' : 'gray'}>{l.type}</Badge>
                      </div>
                    </Td>
                  )}
                  <Td className="whitespace-nowrap text-slate-600">
                    {l.from} → {l.to}
                  </Td>
                  <Td className="max-w-[240px] truncate text-slate-600" title={l.reason}>
                    {l.reason}
                  </Td>
                  <Td className="text-slate-500">{l.appliedOn}</Td>
                  <Td>
                    <Badge tone={STATUS_TONE[l.status]}>{l.status}</Badge>
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {isAdmin && l.status === 'pending' && (
                        <>
                          <Btn variant="success" onClick={() => decide(l, 'approved')}>
                            Approve
                          </Btn>
                          <Btn variant="danger" onClick={() => decide(l, 'rejected')}>
                            Reject
                          </Btn>
                        </>
                      )}
                      {!isAdmin && l.status === 'pending' && (
                        <Btn variant="ghost" onClick={() => withdraw(l)}>
                          Withdraw
                        </Btn>
                      )}
                      {!isAdmin && l.status !== 'pending' && (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <ApplyForm open={applying} onClose={() => setApplying(false)} user={user} db={db} />
    </>
  );
}
