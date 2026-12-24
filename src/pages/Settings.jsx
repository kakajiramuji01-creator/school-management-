import React, { useRef, useState } from 'react';
import { changePassword } from '../lib/auth.js';
import { exportBackup, importBackup, isServerMode, resetDb, updateDb } from '../lib/db.js';
import { useDb } from '../lib/useDb.js';
import { todayStr } from '../lib/domain.mjs';
import { Btn, Card, Field, Input, PageHead } from '../components/ui.jsx';

export default function Settings() {
  const db = useDb();
  const [profile, setProfile] = useState({ ...db.settings });
  const [savedProfile, setSavedProfile] = useState(false);
  const [pw, setPw] = useState({ old: '', neu: '' });
  const [pwMsg, setPwMsg] = useState(null); // {ok, error}
  const [importMsg, setImportMsg] = useState(null);
  const [backupPass, setBackupPass] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const fileRef = useRef(null);

  const setP = (k) => (e) => setProfile((p) => ({ ...p, [k]: e.target.value }));

  const saveProfile = () => {
    if (!profile.schoolName.trim()) return;
    updateDb((d) => {
      d.settings = { ...d.settings, ...profile, schoolName: profile.schoolName.trim() };
    });
    setSavedProfile(true);
    setTimeout(() => setSavedProfile(false), 2500);
  };

  const doExport = async () => {
    setBusyAction('export');
    setImportMsg(null);
    try {
      const envelope = await exportBackup(backupPass);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `school-backup-encrypted-${todayStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setImportMsg({
        ok: true,
        text: 'Encrypted backup downloaded. Keep the passphrase safe — without it the backup cannot be restored.',
      });
    } catch (err) {
      setImportMsg({ ok: false, text: err.message || 'Backup export failed.' });
    } finally {
      setBusyAction('');
    }
  };

  const doImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        if (!window.confirm('Importing replaces ALL current data. Continue?')) return;
        setBusyAction('import');
        await importBackup(String(reader.result), backupPass);
        setImportMsg({ ok: true, text: 'Backup restored successfully.' });
        setTimeout(() => window.location.reload(), 400);
      } catch (err) {
        setImportMsg({ ok: false, text: err.message || 'Invalid backup file.' });
      } finally {
        setBusyAction('');
        if (fileRef.current) fileRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const doReset = async () => {
    if (!window.confirm('Reset everything back to the demo data? Your changes will be lost.'))
      return;
    setBusyAction('reset');
    try {
      await resetDb();
      window.location.reload();
    } catch (err) {
      setImportMsg({ ok: false, text: err.message || 'Reset failed.' });
      setBusyAction('');
    }
  };

  const doChangePw = async () => {
    const res = await changePassword(pw.old, pw.neu);
    setPwMsg(res);
    if (res.ok) setPw({ old: '', neu: '' });
  };

  return (
    <>
      <PageHead title="Settings" subtitle="School profile, backup and account" />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold text-slate-900">🏫 School profile</h2>
          <div className="space-y-3">
            <Field label="School name">
              <Input value={profile.schoolName} onChange={setP('schoolName')} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Session">
                <Input value={profile.session} onChange={setP('session')} placeholder="2026-27" />
              </Field>
              <Field label="Phone">
                <Input value={profile.phone} onChange={setP('phone')} />
              </Field>
            </div>
            <Field label="Email">
              <Input type="email" value={profile.email} onChange={setP('email')} />
            </Field>
            <Field label="Address">
              <Input value={profile.address} onChange={setP('address')} />
            </Field>
            <div className="flex items-center gap-3">
              <Btn onClick={saveProfile}>Save profile</Btn>
              {savedProfile && <span className="text-sm text-emerald-600">✅ Saved</span>}
            </div>
          </div>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="mb-1 font-semibold text-slate-900">💾 Backup & restore</h2>
            <p className="mb-3 text-sm text-slate-500">
              {isServerMode()
                ? 'Data is stored in the server database (encrypted at rest). Export an encrypted backup file — you will need the same passphrase to restore it.'
                : 'You are in offline mode: data lives in this browser. Export an encrypted backup file before clearing browser data.'}
            </p>
            <div className="mb-4">
              <Field
                label="Backup passphrase"
                hint="Minimum 8 characters. Required to export AND to restore. If forgotten, the backup cannot be recovered."
              >
                <Input
                  type="password"
                  value={backupPass}
                  onChange={(e) => setBackupPass(e.target.value)}
                  placeholder="Enter backup passphrase"
                  autoComplete="new-password"
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn onClick={doExport} disabled={busyAction === 'export'}>
                {busyAction === 'export' ? 'Encrypting…' : '⬇ Export encrypted backup'}
              </Btn>
              <Btn variant="ghost" onClick={() => fileRef.current?.click()} disabled={busyAction === 'import'}>
                {busyAction === 'import' ? 'Restoring…' : '⬆ Restore backup'}
              </Btn>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                onChange={doImport}
                className="hidden"
                aria-label="Restore backup file"
              />
              <Btn variant="danger" onClick={doReset} disabled={busyAction === 'reset'}>
                {busyAction === 'reset' ? 'Resetting…' : 'Reset demo data'}
              </Btn>
            </div>
            {importMsg && (
              <p
                className={`mt-3 rounded-lg px-3 py-2 text-sm ${
                  importMsg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {importMsg.text}
              </p>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 font-semibold text-slate-900">🔒 Change password</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Current password">
                  <Input
                    type="password"
                    value={pw.old}
                    onChange={(e) => setPw((p) => ({ ...p, old: e.target.value }))}
                  />
                </Field>
                <Field label="New password" hint="At least 8 characters">
                  <Input
                    type="password"
                    value={pw.neu}
                    onChange={(e) => setPw((p) => ({ ...p, neu: e.target.value }))}
                  />
                </Field>
              </div>
              <div className="flex items-center gap-3">
                <Btn onClick={doChangePw}>Update password</Btn>
                {pwMsg && (
                  <span className={`text-sm ${pwMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {pwMsg.ok ? '✅ Password updated.' : pwMsg.error}
                  </span>
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-slate-400">
        School Management System v0.2.0 ·{' '}
        {isServerMode()
          ? 'data stored in the encrypted server database'
          : 'offline mode — data stored in this browser'}
      </p>
    </>
  );
}
