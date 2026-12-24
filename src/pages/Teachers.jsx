import React, { useMemo, useState } from 'react';
import { classLabel } from '../lib/domain.mjs';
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
  TableWrap,
  Td,
  Th,
} from '../components/ui.jsx';

const EMPTY = { name: '', subject: '', phone: '', email: '', classIds: [] };

export default function Teachers() {
  const db = useDb();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return db.teachers
      .filter(
        (t) =>
          !term ||
          t.name.toLowerCase().includes(term) ||
          t.subject.toLowerCase().includes(term) ||
          t.empId.toLowerCase().includes(term)
      )
      .map((t) => ({
        ...t,
        classes: db.classes.filter((c) => t.classIds.includes(c.id)),
        studentCount: db.students.filter((s) => t.classIds.includes(s.classId)).length,
      }));
  }, [db, q]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const toggleClass = (id) =>
    setForm((f) => ({
      ...f,
      classIds: f.classIds.includes(id) ? f.classIds.filter((x) => x !== id) : [...f.classIds, id],
    }));

  const openNew = () => {
    setForm({ ...EMPTY });
    setError('');
    setEditing('new');
  };

  const openEdit = (t) => {
    setForm({
      name: t.name,
      subject: t.subject,
      phone: t.phone,
      email: t.email,
      classIds: [...t.classIds],
    });
    setError('');
    setEditing(t);
  };

  const save = () => {
    if (!form.name.trim()) return setError('Teacher name is required.');
    if (!form.subject.trim()) return setError('Subject is required.');
    updateDb((d) => {
      if (editing === 'new') {
        let n = d.teachers.length + 1;
        while (d.teachers.some((t) => t.empId === `TCH-${String(n).padStart(3, '0')}`)) n += 1;
        const id = uid('tch');
        d.teachers.push({
          id,
          empId: `TCH-${String(n).padStart(3, '0')}`,
          ...form,
          name: form.name.trim(),
        });
        let un = d.teachers.length;
        while (d.users.some((u) => u.username === `teacher${un}`)) un += 1;
        d.users.push({
          username: `teacher${un}`,
          role: 'teacher',
          name: form.name.trim(),
          refId: id,
          hash: hashPassword('teach123'),
        });
      } else {
        const i = d.teachers.findIndex((t) => t.id === editing.id);
        if (i >= 0) d.teachers[i] = { ...d.teachers[i], ...form, name: form.name.trim() };
        const u = d.users.find((x) => x.refId === editing.id && x.role === 'teacher');
        if (u) u.name = form.name.trim();
      }
    });
    setEditing(null);
  };

  const remove = (t) => {
    if (
      !window.confirm(
        `Delete ${t.name}? Their timetable periods will be cleared (other data is kept).`
      )
    )
      return;
    updateDb((d) => {
      d.teachers = d.teachers.filter((x) => x.id !== t.id);
      d.users = d.users.filter((u) => !(u.role === 'teacher' && u.refId === t.id));
      d.timetable = d.timetable.filter((p) => p.teacherId !== t.id);
      d.leaves = d.leaves.filter((l) => !(l.type === 'teacher' && l.refId === t.id));
    });
  };

  return (
    <>
      <PageHead
        title="Teachers"
        subtitle={`${db.teachers.length} on staff`}
        actions={
          <Btn onClick={openNew}>
            <span aria-hidden>＋</span> Add teacher
          </Btn>
        }
      />

      <Card className="mb-4 p-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search by name, subject, emp id…" />
      </Card>

      <Card>
        {rows.length === 0 ? (
          <Empty message="No teachers match your search." />
        ) : (
          <TableWrap>
            <thead>
              <tr>
                <Th>Emp ID</Th>
                <Th>Name</Th>
                <Th>Subject</Th>
                <Th>Classes</Th>
                <Th>Contact</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60">
                  <Td className="font-mono text-xs">{t.empId}</Td>
                  <Td className="font-medium">{t.name}</Td>
                  <Td>
                    <Badge tone="blue">{t.subject}</Badge>
                  </Td>
                  <Td className="text-slate-600">
                    {t.classes.length
                      ? t.classes.map(classLabel).join(', ')
                      : <span className="text-slate-400">—</span>}
                  </Td>
                  <Td className="text-xs text-slate-500">
                    {t.phone}
                    <br />
                    {t.email}
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Btn variant="ghost" onClick={() => openEdit(t)}>
                        Edit
                      </Btn>
                      <Btn variant="danger" onClick={() => remove(t)}>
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
        title={editing === 'new' ? 'Add teacher' : 'Edit teacher'}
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
              <Input value={form.name} onChange={set('name')} placeholder="Priya Sharma" />
            </Field>
            <Field label="Subject">
              <Input value={form.subject} onChange={set('subject')} placeholder="Mathematics" />
            </Field>
            <Field label="Phone">
              <Input value={form.phone} onChange={set('phone')} placeholder="+91 98765 43210" />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email} onChange={set('email')} placeholder="name@school.edu" />
            </Field>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Assigned classes
            </span>
            <div className="flex flex-wrap gap-2">
              {db.classes.map((c) => {
                const on = form.classIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleClass(c.id)}
                    className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                      on
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-600 hover:border-slate-500'
                    }`}
                  >
                    {classLabel(c)}
                  </button>
                );
              })}
            </div>
          </div>
          {editing === 'new' && (
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-700">
              A staff login is created automatically: <b>teacherN / teach123</b>
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
