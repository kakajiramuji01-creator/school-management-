import React from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { currentUser } from './lib/auth.js';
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
import AgentOffice from './pages/AgentOffice.jsx';

function RequireAuth({ children }) {
  const user = currentUser();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

function RoleGate({ roles, children }) {
  const user = currentUser();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* Virtual Office standalone hai — school layout/login se alag, bina login khulta hai */}
      <Route path="/office" element={<AgentOffice />} />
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
