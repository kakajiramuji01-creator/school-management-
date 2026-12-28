# School Management System

Full school management app — **works in the browser (web) and as an offline desktop app (Electron)**.

Modules: Dashboard · Students · Teachers · Timetable (with double-booking protection) · Attendance · Fees · Exams & Results · Leaves · Settings with backup/restore.

## 🏢 AI Agent Office (`/office`)

A live, animated virtual office inside the app. Type **any task** (Hindi/English mixed) and watch
the agent team work on the office floor:

- **Aarav Boss (Manager)** reads the task, makes a plan at the meeting table and assigns a lead + supporters.
- **Lead agent** does the main work at their desk (typing animation) — Tara Data for fees/attendance/exam
  reports, Kabir Writer for notices/letters, Dev Coder for code, Sana Design for posters, Meera Research
  for research, Rohit School Ops for timetable/leaves.
- **Supporting agents walk over** to the lead's desk to help, then **Inspector QA** reviews the work.
- The manager returns to the centre and delivers the final report (streamed live) — copy or download it,
  and (admin only) pin a notice draft straight onto the notice board.
- **Error detection & self-fix:** after the work, Inspector QA runs real checks (fees amounts/unknown
  students, attendance values/duplicates, marks out of 0–100, timetable double-booking, leave dates,
  missing subjects, report sanity). If anything fails, QA alerts the owning agent, they discuss and fix
  it (`applyFixes` on a working copy), the report is regenerated with a 🛠️ appendix, and QA re-checks
  until everything passes. An admin can then **apply those fixes to the real school data** with one click.
  The 🐛 "demo error test" toggle injects realistic errors into a *copy* of the data so you can watch
  the detect → discuss → fix → re-check loop live without touching real data.

School tasks (fees, attendance, exams, timetable, leaves) are computed from the **real school data**;
any other task gets a ready-to-use draft/plan. Everything runs locally in the browser — no API key or
internet needed. Task history is kept in `localStorage` (`agent-office:v1`). Engine: `src/lib/agents.mjs`
(classify → plan → generate), UI: `src/pages/AgentOffice.jsx`.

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
