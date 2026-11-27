# Project folder structure

school-mgmt/
├── package.json
├── vite.config.js / tailwind.config.js / postcss.config.js
├── electron/                      # Main process (all DB + business rules live here)
│   ├── main.js                    # window, startup
│   ├── preload.js                 # whitelisted IPC bridge (contextIsolation on)
│   ├── db/
│   │   ├── schema.sql             # full schema (this delivery)
│   │   └── database.js            # open, migrate, backup, restore
│   ├── services/
│   │   ├── auth.js                # login, scrypt hashing, lockout, RBAC (this delivery)
│   │   ├── timetable.js           # grid, conflicts, daily view (this delivery)
│   │   ├── leave-arrangement.js   # leave + substitution engine (this delivery)
│   │   ├── student-leave.js       # (next) auto "excused" attendance
│   │   ├── fees.js  exams.js  payroll.js  idcards.js  liveclass.js  notifications.js   # (next)
│   └── ipc/handlers.js            # role-guarded channels
├── src/                           # Renderer (React + Tailwind)
│   ├── main.jsx  App.jsx  router.jsx
│   ├── lib/api.js                 # window.api.invoke wrapper
│   ├── components/                # Sidebar, TopSearch, KpiCard, NotificationBell, DataTable, PrintFrame
│   ├── layouts/DashboardLayout.jsx
│   └── pages/
│       ├── Login.jsx
│       ├── admin/    (Dashboard, Timetable, Leaves, Arrangements, Fees, Exams, Payroll, IdCards, Settings, Backup)
│       ├── teacher/  (Dashboard, MyTimetable, Attendance, ApplyLeave, Duties, Marks, Syllabus, LiveClass)
│       ├── student/  (Dashboard, Timetable, Attendance, Leave, DateSheet, Fees, IdCard, LiveClass)
│       └── parent/   (Dashboard, Children, Leave, Fees, Results, Messages)
└── resources/                     # icons, default ID card templates
# Runtime data (not in repo): <userData>/school-data/{school.db, uploads/, photos/, id-templates/, backups/}
