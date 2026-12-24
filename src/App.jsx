import React, { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { currentUser, initSession } from './lib/auth.js';
import { useDb } from './lib/useDb.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Students from './pages/Students.jsx';
import Teachers from './pages/Teachers.jsx';
import Timetable from './pages/Timetable.jsx';
import Attendance from './pages/Attendance.jsx';
import Fees from './pages/Fees.jsx';
import Exams from './pages/Exams.jsx';
import Leaves from './pages/Leaves.jsx';
import Settings from './pages/Settings.jsx';

function RequireAuth({ children }) {
  useDb(); // re-render (and re-check auth) whenever db/auth state changes
  const user = currentUser();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

function RoleGate({ roles, children }) {
  useDb();
  const user = currentUser();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  // Probe for the backend once on boot: in server mode this verifies the
  // HttpOnly session cookie with the server and loads the database.
  // (Effects don't run during SSR, so server-rendered tests stay in
  // local mode with the storage-backed session.)
  useEffect(() => {
    initSession();
  }, []);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route
          path="students"
          element={
            <RoleGate roles={['admin']}>
              <Students />
            </RoleGate>
          }
        />
        <Route
          path="teachers"
          element={
            <RoleGate roles={['admin']}>
              <Teachers />
            </RoleGate>
          }
        />
        <Route path="timetable" element={<Timetable />} />
        <Route path="attendance" element={<Attendance />} />
        <Route
          path="fees"
          element={
            <RoleGate roles={['admin', 'student']}>
              <Fees />
            </RoleGate>
          }
        />
        <Route path="exams" element={<Exams />} />
        <Route path="leaves" element={<Leaves />} />
        <Route
          path="settings"
          element={
            <RoleGate roles={['admin']}>
              <Settings />
            </RoleGate>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
