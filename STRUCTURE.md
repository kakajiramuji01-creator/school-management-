# Project folder structure

```
school-management-/
├── package.json               # scripts: dev (backend+vite) / server / start / build / preview / dist / test
├── .env.example               # HOST, PORT, SCHOOL_DB_PATH, SCHOOL_SECRET_KEY, COOKIE_SECURE
├── index.html                 # Vite entry
├── vite.config.mjs            # React plugin, base './', host 0.0.0.0:5173, /api proxy → :5174
├── tailwind.config.js / postcss.config.js
├── build-installer.bat        # Windows one-click installer build
├── .github/workflows/main.yml # CI: build Windows installer (manual dispatch)
├── server/                    # ── backend (Node, no framework) ──────────────────
│   ├── server.mjs             # HTTP API + static dist serving; SQLite store;
│   │                          #   sessions/lockout in DB; role-filtered GET /api/db;
│   │                          #   role-checked section merges on PUT /api/db;
│   │                          #   encrypted backup export/import; security headers
│   └── crypto.mjs             # scrypt (+pbkdf2/legacy verify), AES-256-GCM,
│                              #   backup envelopes, session-token hashing
├── electron/
│   └── main.js                # secure desktop shell: starts backend on a local
│                              #   port (DB in OS user-data), contextIsolation on,
│                              #   nodeIntegration off, sandbox on
├── test/
│   ├── domain.test.mjs        # unit tests: grades, fees, attendance, timetable grid
│   ├── validate.test.mjs      # unit tests: state validation/normalization rejects bad data
│   ├── server.test.mjs        # integration tests: real HTTP + SQLite file —
│   │                          #   lockout, encryption-at-rest, RBAC reads/writes,
│   │                          #   password upgrade, encrypted backup round-trip
│   └── smoke.mjs              # browser-simulated smoke: seed, local auth, CRUD,
│                              #   encrypted backup, SSR render of every route/role
├── src/
│   ├── main.jsx               # React root (HashRouter)
│   ├── App.jsx                # routes + auth/role guards; boots server session
│   ├── index.css              # Tailwind base + shared .input styles
│   ├── lib/
│   │   ├── domain.mjs         # pure logic: grades, fees, attendance, timetable grid
│   │   ├── validate.mjs       # shared state validation + normalization (browser & server)
│   │   ├── seed.mjs           # demo seed builder (hashFn injected: browser/server)
│   │   ├── db.js              # hybrid store: server API mode (diff-section PUTs,
│   │   │                      #   encrypted backups) + offline localStorage fallback
│   │   ├── auth.js            # server login/session (HttpOnly cookie) + local fallback
│   │   ├── hash.js            # browser hashing: PBKDF2 (strong) + legacy demo verify
│   │   └── useDb.js           # useSyncExternalStore hook
│   ├── components/
│   │   ├── ui.jsx             # Btn, Card, Modal, Badge, Table, Stat, Field, …
│   │   └── Layout.jsx         # sidebar/nav (role-based), topbar, sync-error banner
│   └── pages/
│       ├── Login.jsx          # sign-in + demo credentials
│       ├── Dashboard.jsx      # admin / teacher / student dashboards
│       ├── Students.jsx       # admin CRUD + search/filter + cascade delete
│       ├── Teachers.jsx       # admin CRUD + class assignment
│       ├── Timetable.jsx      # class grid, editable for admin, conflict-checked
│       ├── Attendance.jsx     # mark P/A/L (teacher/admin) or own record (student)
│       ├── Fees.jsx           # admin billing + student view
│       ├── Exams.jsx          # exam list, marks entry, student results
│       ├── Leaves.jsx         # apply / approve / withdraw
│       └── Settings.jsx       # profile, encrypted backup/restore, reset, password
└── dist/                      # production web build (gitignored)
```

# Runtime data
- Server mode (default): SQLite `data/school.db` — application state stored as an
  AES-256-GCM ciphertext row; key in `data/.secret.key` (0600) or `SCHOOL_SECRET_KEY`.
  Sessions and login attempts also live in the same DB.
- Desktop (Electron): same backend, database in the OS user-data folder.
- Offline/static fallback: localStorage key `schoolmgmt:v1` (validated on load).

# Roles & demo logins
- admin / admin123 — full access
- teacher1..8 / teach123 — timetable, attendance (own classes), marks (own classes), own leaves
- student1..18 / stud123 — timetable, own attendance/fees/results, own leaves
- Enforcement is server-side in server mode (`PUT /api/db` section rules);
  the UI role gates are only a convenience.
