# School Management System

Full school management app — **works in the browser (web) and as an offline desktop app (Electron)**.

Modules: Dashboard · Students · Teachers · Timetable (with double-booking protection) · Attendance · Fees · Exams & Results · Leaves · Settings with backup/restore.

## Run live (web)

```bash
npm install
npm run dev        # open http://localhost:5173
```

Production build: `npm run build` → `dist/` (static, can be hosted anywhere).
Preview the production build: `npm run preview` (http://localhost:4173).

## Login (demo accounts)

| Role | Username | Password |
|------|----------|----------|
| Admin | `admin` | `admin123` |
| Teacher | `teacher1` … `teacher8` | `teach123` |
| Student | `student1` … `student18` | `stud123` |

Click a demo credential on the login screen to fill it automatically. Passwords are demo-grade hashed locally; a networked production deployment should use server-side salted hashing.

## Get the Windows installer (.exe)

Option A (Windows PC): install Node.js LTS (nodejs.org), then double-click `build-installer.bat`. Installer appears in `release/`.

Option B (no setup): upload this folder to a GitHub repository → Actions tab → "Build Windows Installer" → Run workflow → download the artifact.

Windows may show "Windows protected your PC" (app is not code-signed): click "More info" → "Run anyway".

## Data & backup

Data is stored in the browser (localStorage) for the web build and in the app's user-data folder for the desktop build. Use **Settings → Backup & restore** to export/restore a JSON backup, or to reset the demo data.

## Tests

```bash
npm test           # node --test (domain logic: grades, fees, attendance, timetable grid)
```

## Developer notes

- `npm run dev` = Vite dev server (web). `npm run dev:electron` = Vite + Electron desktop.
- `npm run build` = web build only. `npm run dist` = web build + Electron installer.
- Pure logic lives in `src/lib/domain.mjs` (unit-tested); storage in `src/lib/db.js`; auth in `src/lib/auth.js`.
