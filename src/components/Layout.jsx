import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { currentUser, logout, ROLE_LABEL } from '../lib/auth.js';
import { useDb } from '../lib/useDb.js';

// The car game is a standalone page (game.html), so it is a plain link, not a route.
const GAME_LINK = { href: 'game.html', label: 'Car Driving Game', icon: '🚗', external: true };
// Google Photorealistic 3D map driving (needs the user's own Google Maps API key).
const MAP_LINK = { href: 'map.html', label: 'Google 3D Drive', icon: '🗺️', external: true };

const NAV = {
  admin: [
    { to: '/', label: 'Dashboard', icon: '📊', end: true },
    { to: '/office', label: 'Virtual Office', icon: '🏢' },
    { to: '/students', label: 'Students', icon: '🎓' },
    { to: '/teachers', label: 'Teachers', icon: '👩‍🏫' },
    { to: '/timetable', label: 'Timetable', icon: '🗓️' },
    { to: '/attendance', label: 'Attendance', icon: '✅' },
    { to: '/fees', label: 'Fees', icon: '💰' },
    { to: '/exams', label: 'Exams & Results', icon: '📝' },
    { to: '/leaves', label: 'Leaves', icon: '🌴' },
    { to: '/settings', label: 'Settings', icon: '⚙️' },
    GAME_LINK,
    MAP_LINK,
  ],
  teacher: [
    { to: '/', label: 'Dashboard', icon: '📊', end: true },
    { to: '/office', label: 'Virtual Office', icon: '🏢' },
    { to: '/timetable', label: 'My Timetable', icon: '🗓️' },
    { to: '/attendance', label: 'Attendance', icon: '✅' },
    { to: '/exams', label: 'Marks Entry', icon: '📝' },
    { to: '/leaves', label: 'My Leaves', icon: '🌴' },
    GAME_LINK,
    MAP_LINK,
  ],
  student: [
    { to: '/', label: 'Dashboard', icon: '📊', end: true },
    { to: '/office', label: 'Virtual Office', icon: '🏢' },
    { to: '/timetable', label: 'My Timetable', icon: '🗓️' },
    { to: '/attendance', label: 'My Attendance', icon: '✅' },
    { to: '/fees', label: 'My Fees', icon: '💰' },
    { to: '/exams', label: 'My Results', icon: '📝' },
    { to: '/leaves', label: 'My Leaves', icon: '🌴' },
    GAME_LINK,
    MAP_LINK,
  ],
};

function NavList({ role, onNavigate }) {
  const items = NAV[role] || NAV.student;
  return (
    <nav className="flex flex-col gap-1 px-3">
      {items.map((it) =>
        it.external ? (
          <a
            key={it.href}
            href={it.href}
            target="_blank"
            rel="noopener"
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <span aria-hidden>{it.icon}</span>
            {it.label}
            <span aria-hidden className="ml-auto text-xs opacity-60">↗</span>
          </a>
        ) : (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              isActive
                ? 'bg-white/15 text-white'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`
          }
        >
          <span aria-hidden>{it.icon}</span>
          {it.label}
        </NavLink>
        ),
      )}
    </nav>
  );
}

export default function Layout() {
  const user = currentUser();
  const db = useDb();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);

  const schoolName = db.settings?.schoolName || 'School Management';

  const doLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen">
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-slate-900 py-5 md:flex">
        <div className="mb-6 px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-lg font-bold text-white">
              🏫
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{schoolName}</p>
              <p className="text-xs text-slate-400">Session {db.settings?.session}</p>
            </div>
          </div>
        </div>
        <NavList role={user?.role} />
        <div className="mt-auto border-t border-slate-800 px-5 pt-4">
          <p className="truncate text-sm font-medium text-white">{user?.name}</p>
          <p className="text-xs text-slate-400">{ROLE_LABEL[user?.role]}</p>
          <button
            type="button"
            onClick={doLogout}
            className="mt-3 w-full rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setDrawer(false)} />
          <div className="absolute left-0 top-0 flex h-full w-64 flex-col bg-slate-900 py-5">
            <div className="mb-6 px-5">
              <p className="truncate text-sm font-semibold text-white">{schoolName}</p>
              <p className="text-xs text-slate-400">Session {db.settings?.session}</p>
            </div>
            <NavList role={user?.role} onNavigate={() => setDrawer(false)} />
            <div className="mt-auto border-t border-slate-800 px-5 pt-4">
              <p className="truncate text-sm font-medium text-white">{user?.name}</p>
              <p className="text-xs text-slate-400">{ROLE_LABEL[user?.role]}</p>
              <button
                type="button"
                onClick={doLogout}
                className="mt-3 w-full rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur md:px-6">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setDrawer(true)}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 md:hidden"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800 md:hidden">{schoolName}</p>
            <p className="hidden text-sm text-slate-500 md:block">
              {new Date().toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          </div>
          <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 sm:inline">
            {ROLE_LABEL[user?.role]}
          </span>
          <button
            type="button"
            onClick={doLogout}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50 md:hidden"
          >
            Exit
          </button>
        </header>
        <main className="flex-1 px-4 py-5 md:px-6 md:py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
