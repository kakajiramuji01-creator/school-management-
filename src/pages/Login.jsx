import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { currentUser, login } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';
import { Btn, Field, Input } from '../components/ui.jsx';

export default function Login() {
  const db = useDb();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (currentUser()) return <Navigate to="/" replace />;

  const submit = (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = login(username, password);
    setBusy(false);
    if (res.ok) navigate('/', { replace: true });
    else setError(res.error);
  };

  const fill = (u, p) => {
    setUsername(u);
    setPassword(p);
    setError('');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-3xl">
            🏫
          </span>
          <h1 className="text-2xl font-semibold text-white">{db.settings?.schoolName}</h1>
          <p className="mt-1 text-sm text-slate-400">
            School Management System · Session {db.settings?.session}
          </p>
        </div>

        <form onSubmit={submit} className="rounded-2xl bg-white p-6 shadow-xl">
          <h2 className="mb-4 text-lg font-semibold text-slate-900">Sign in</h2>
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            >
              {error}
            </div>
          )}
          <div className="space-y-4">
            <Field label="Username">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                autoComplete="username"
                required
              />
            </Field>
            <Field label="Password">
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                required
              />
            </Field>
            <Btn type="submit" disabled={busy} className="w-full">
              {busy ? 'Signing in…' : 'Sign in'}
            </Btn>
          </div>

          <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            <p className="mb-1.5 font-semibold uppercase tracking-wide text-slate-400">
              Demo accounts
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => fill('admin', 'admin123')}
                className="rounded bg-white px-2 py-1 font-mono ring-1 ring-slate-200 hover:ring-slate-400"
              >
                admin / admin123
              </button>
              <button
                type="button"
                onClick={() => fill('teacher1', 'teach123')}
                className="rounded bg-white px-2 py-1 font-mono ring-1 ring-slate-200 hover:ring-slate-400"
              >
                teacher1 / teach123
              </button>
              <button
                type="button"
                onClick={() => fill('student1', 'stud123')}
                className="rounded bg-white px-2 py-1 font-mono ring-1 ring-slate-200 hover:ring-slate-400"
              >
                student1 / stud123
              </button>
            </div>
          </div>
        </form>

        <div className="mt-4 text-center">
          <Link
            to="/office"
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-violet-500"
          >
            🏢 Mera Virtual Office Kholo →
          </Link>
          <p className="mt-1.5 text-xs text-slate-400">Bina login ke apna virtual office chalao — agents, files aur library ke saath</p>
        </div>

        <div className="mt-3 text-center">
          <a
            href="./car-game.html"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-500 to-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow transition hover:brightness-110"
          >
            🚗 Maple Drive Car Game Khelo →
          </a>
          <p className="mt-1.5 text-xs text-slate-400">Autumn bridge highway par 3D car driving — Garage, paints aur settings ke saath</p>
        </div>
      </div>
    </div>
  );
}
