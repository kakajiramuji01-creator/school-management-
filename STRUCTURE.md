# Project folder structure

```
school-management-/
├── package.json              # scripts: dev / build / preview / dist / test
├── index.html                # Vite entry
├── vite.config.mjs           # React plugin, base './', dev server on 0.0.0.0:5173
├── tailwind.config.js / postcss.config.js
├── build-installer.bat       # Windows one-click installer build
├── .github/workflows/main.yml  # CI: build Windows installer (manual dispatch)
├── test/
│   ├── domain.test.mjs       # unit tests for pure domain logic
│   ├── game.test.mjs         # unit tests for the racing game logic (levels, track, score)
│   └── smoke.mjs             # end-to-end smoke test (seed, auth, CRUD, backup)
├── public/
│   └── game/                 # APEX RUSH — standalone canvas racing game (copied to dist/game)
│       └── assets/           # 6 photographic car sprites (WebP, alpha-keyed)
│       ├── index.html        # menus, HUD overlays, touch controls
│       ├── style.css         # arcade UI styling (responsive, portrait + landscape)
│       └── js/
│           ├── logic.js      # pure logic: level curve, track generation, scoring (unit-tested)
│           ├── sprites.js    # procedural art: cars, trees, buildings, skyline, backdrop
│           ├── audio.js      # WebAudio engine + effects (no audio files)
│           ├── render.js     # pseudo-3D road renderer, weather, post FX, HUD
│           └── game.js       # state machine, physics, traffic, input, menus
├── src/
│   ├── main.jsx              # React root (HashRouter)
│   ├── App.jsx               # routes + auth/role guards
│   ├── index.css             # Tailwind base + shared .input styles
│   ├── lib/
│   │   ├── domain.mjs        # pure logic: grades, fees, attendance, timetable grid (tested)
│   │   ├── db.js             # localStorage store, demo seed data, import/export/reset
│   │   ├── auth.js           # login, lockout, session, change password, RBAC roles
│   │   ├── hash.js           # demo-grade password hashing
│   │   └── useDb.js          # useSyncExternalStore hook
│   ├── components/
│   │   ├── ui.jsx            # Btn, Card, Modal, Badge, Table, Stat, Field, …
│   │   └── Layout.jsx        # sidebar/nav (role-based), topbar, mobile drawer
│   └── pages/
│       ├── Login.jsx         # sign-in + demo credentials
│       ├── Dashboard.jsx     # admin / teacher / student dashboards
│       ├── Students.jsx      # admin CRUD + search/filter + cascade delete
│       ├── Teachers.jsx      # admin CRUD + class assignment
│       ├── Timetable.jsx     # class grid, editable for admin, conflict-checked
│       ├── Attendance.jsx    # mark P/A/L (teacher/admin) or own record (student)
│       ├── Fees.jsx          # admin billing + student view
│       ├── Exams.jsx         # exam list, marks entry, student results
│       ├── Leaves.jsx        # apply / approve / withdraw
│       └── Settings.jsx      # profile, backup export/import, reset, password
└── dist/                     # production web build (gitignored)
```

# Racing game
- Served at `/game/index.html` (dev, build and Electron alike) and linked from the sidebar.
- Saves best run, car paint and sound preference in `localStorage` (`apexrush:*`).

# Runtime data
- Web build: localStorage key `schoolmgmt:v1`
- Desktop build (planned): `<userData>/school-data/{school.db, uploads/, backups/}`

# Roles & demo logins
- admin / admin123 — full access
- teacher1..8 / teach123 — timetable, attendance, marks, own leaves
- student1..18 / stud123 — timetable, attendance, fees, results, own leaves
