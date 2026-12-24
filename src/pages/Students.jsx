import React, { useMemo, useState } from 'react';
import { classLabel, feeSummary } from '../lib/domain.mjs';
import { updateDb, uid } from '../lib/db.js';
import { hashPassword } from '../lib/hash.js';
import { useDb } from '../lib/useDb.js';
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
  TableWrap,
  Td,
  Th,
} from '../components/ui.jsx';

const EMPTY = {
  name: '',
  classId: '',
  gender: 'Male',
  dob: '',
  phone: '',
  parentName: '',
  address: '',
};

export default function Students() {
  const db = useDb();
  const [q, setQ] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [editing, setEditing] = useState(null); // {...student} | 'new' | null
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return db.students
      .filter((s) => !classFilter || s.classId === classFilter)
      .filter(
        (s) =>
          !term ||
          s.name.toLowerCase().includes(term) ||
          s.rollNo.toLowerCase().includes(term) ||
          (s.parentName || '').toLowerCase().includes(term)
      )
      .map((s) => ({
        ...s,
        cls: db.classes.find((c) => c.id === s.classId),
        fees: feeSummary(db.fees.filter((f) => f.studentId === s.id)),
      }))
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo));
  }, [db, q, classFilter]);

  const openNew = () => {
    setForm({ ...EMPTY, classId: db.classes[0]?.id || '' });
    setError('');
    setEditing('new');
  };

  const openEdit = (s) => {
    setForm({
      name: s.name,
      classId: s.classId,
      gender: s.gender,
      dob: s.dob,
      phone: s.phone,
      parentName: s.parentName,
      address: s.address,
    });
    setError('');
    setEditing(s);
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = () => {
    if (!form.name.trim()) return setError('Student name is required.');
    if (!form.classId) return setError('Please choose a class.');
    updateDb((d) => {
      if (editing === 'new') {
        const cls = d.classes.find((c) => c.id === form.classId);
        const inClass = d.students.filter((s) => s.classId === form.classId);
        let maxSeq = 0;
        inClass.forEach((s) => {
          const m = Number(String(s.rollNo).split('-').pop());
          if (!Number.isNaN(m) && m > maxSeq) maxSeq = m;
        });
        const label = classLabel(cls);
        d.students.push({
          id: uid('stu'),
          rollNo: `${label}-${String(maxSeq + 1).padStart(2, '0')}`,
          ...form,
          name: form.name.trim(),
        });
        // auto-login account for the new student
        const newId = d.students[d.students.length - 1].id;
        let n = d.students.length;
        while (d.users.some((u) => u.username === `student${n}`)) n += 1;
        d.users.push({
          username: `student${n}`,
          role: 'student',
          name: form.name.trim(),
          refId: newId,
          hash: hashPassword('stud123'),
        });
      } else {
        const i = d.students.findIndex((s) => s.id === editing.id);
        if (i >= 0) d.students[i] = { ...d.students[i], ...form, name: form.name.trim() };
        const u = d.users.find((x) => x.refId === editing.id && x.role === 'student');
        if (u) u.name = form.name.trim();
      }
    });
    setEditing(null);
  };

  const remove = (s) => {
    if (!window.confirm(`Delete ${s.name} (${s.rollNo})? Attendance, fees and marks will also be removed.`)) return;
    updateDb((d) => {
      d.students = d.students.filter((x) => x.id !== s.id);
      d.users = d.users.filter((u) => !(u.role === 'student' && u.refId === s.id));
      d.fees = d.fees.filter((f) => f.studentId !== s.id);
      d.marks = d.marks.filter((m) => m.studentId !== s.id);
      d.leaves = d.leaves.filter((l) => !(l.type === 'student' && l.refId === s.id));
      d.attendance.forEach((a) => delete a.records[s.id]);
      d.attendance = d.attendance.filter((a) => Object.keys(a.records).length > 0);
    });
  };

  return (
    <>
      <PageHead
        title="Students"
        subtitle={`${db.students.length} enrolled · ${db.classes.length} classes`}
        actions={
          <Btn onClick={openNew}>
            <span aria-hidden>＋</span> Add student
          </Btn>
        }
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="flex-1">
            <SearchInput value={q} onChange={setQ} placeholder="Search by name, roll no, parent…" />
          </div>
          <Select
            className="sm:w-48"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
          >
            <option value="">All classes</option>
            {db.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(c)}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <Empty message="No students match your search." />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Roll No</Th>
                <Th>Name</Th>
                <Th>Class</Th>
                <Th>Parent</Th>
                <Th>Fees</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/60">
                  <Td className="font-mono text-xs">{s.rollNo}</Td>
                  <Td className="font-medium">{s.name}</Td>
                  <Td>{classLabel(s.cls)}</Td>
                  <Td className="text-slate-500">{s.parentName}</Td>
                  <Td>
                    {s.fees.due === 0 ? (
                      <Badge tone="green">Clear</Badge>
                    ) : (
                      <Badge tone="amber">₹{s.fees.due.toLocaleString('en-IN')} due</Badge>
                    )}
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Btn variant="ghost" onClick={() => openEdit(s)}>
                        Edit
                      </Btn>
                      <Btn variant="danger" onClick={() => remove(s)}>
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
        open={editing !== null}
        title={editing === 'new' ? 'Add student' : 'Edit student'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Btn>
            <Btn onClick={save}>Save</Btn>
          </>
        }
      >
        <div className="space-y-3">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Full name">
              <Input value={form.name} onChange={set('name')} placeholder="Aarav Verma" />
            </Field>
            <Field label="Class">
              <Select value={form.classId} onChange={set('classId')}>
                {db.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {classLabel(c)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Gender">
              <Select value={form.gender} onChange={set('gender')}>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </Select>
            </Field>
            <Field label="Date of birth">
              <Input type="date" value={form.dob} onChange={set('dob')} />
            </Field>
            <Field label="Parent phone">
              <Input value={form.phone} onChange={set('phone')} placeholder="+91 98765 43210" />
            </Field>
            <Field label="Parent name">
              <Input value={form.parentName} onChange={set('parentName')} placeholder="Ramesh Verma" />
            </Field>
          </div>
          <Field label="Address">
            <Input value={form.address} onChange={set('address')} placeholder="Locality, City" />
          </Field>
          {editing === 'new' && (
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-700">
              A student login is created automatically: <b>studentN / stud123</b>
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
