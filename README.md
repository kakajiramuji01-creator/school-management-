# School Management System

Full school management app — **works in the browser (web) and as an offline desktop app (Electron)**.

Modules: Dashboard · Students · Teachers · Timetable (with double-booking protection) · Attendance · Fees · Exams & Results · Leaves · Settings with backup/restore.

## 🏢 Mera Virtual Office (`/office` — standalone, no login)

Your own personal virtual office — completely separate from the school system. Open it from the
login screen ("🏢 Mera Virtual Office Kholo") or the sidebar link; it does not need a school login
and uses none of the school data. Type **any office task** (Hindi/English mixed) and watch the team
work live on the animated office floor:

- **Aarav Boss (Manager)** reads the task, assigns a lead + supporters, and the team **talks among
  themselves** at the meeting table (agent-to-agent dialogue) to confirm who does what.
- **Lead agent** does the main work at their desk, supporters walk over to help: Kabir Writer for
  emails/documents, Tara Data for reports and budget/excel maths (numbers in your task are parsed
  and calculated), Dev Coder for code, Sana Design for posters/social posts/presentations, Meera
  Research for research, Rohit Coordinator for plans, meetings and files.
- **Inspector QA** then checks the deliverable and your office files. If it finds an error (missing
  email Subject, leftover TODO/placeholders, broken code brackets, missing slides/sections, duplicate
  or empty library files), QA alerts the owning agent, they discuss and **fix it**, and QA re-checks
  until everything passes. The fix conversation is three-way (QA alerts the owner, the owner asks a
  helper agent, the helper suggests the fix), the lead can call a mid-work huddle with QA when trouble
  appears during the work itself, and the whole check→discuss→fix→re-check loop runs for up to 3 rounds
  (honestly reporting anything still unresolved instead of faking a pass). You can also just type your
  own error (e.g. "website me button click nahi ho raha, error solve karo") — the team routes it to the
  right specialist, discusses the likely causes, and delivers a step-by-step fix report. The 🐛 "demo error test" toggle injects errors into a *copy* of the work
  so you can watch detect → discuss → fix → re-check live; only the clean final file is saved.
- The final deliverable is streamed in, can be copied/downloaded, and is **auto-saved to your office
  library** (`localStorage` key `virtual-office:v1`, renameable office name included). Everything
  runs locally/offline — no API key or internet needed. Engine: `src/lib/agents.mjs`
  (classify → dialogue → plan → generate → validate → fix), UI: `src/pages/AgentOffice.jsx`.

## 🚗 Maple Drive — 3D Car Game (front page `/`, standalone, no login; school app at `/school.html`)

A full 3D autumn-bridge highway driving game (screenshots-style): endless bridge road with median
bushes, guardrails, cable-stayed towers, mountains and traffic, built with Three.js in `src/game/`.

- **Main menu → Drive / Garage / Settings / How to play**, `Esc` pause menu with Resume / Garage /
  Settings / Main menu cards, and the `Baaz 82 • 0.0 km` vehicle-distance pill — just like the reference.
- **Garage**: 5 vehicles (Kestrel 6S, Shikra R, **Baaz 82**, Tsubame RR, Komorebi bikes) with real
  power/weight/top-speed stats, 8 paints (Maple, Sunset, Teal…), and Customise (spoiler, racing
  stripes, neon underglow). `←`/`→` paint, `C` rotate, `Esc` done.
- **Settings**: Drive (road traffic, camera Chase/Near/Hood/Far/Top, km/h–mph), Sound (engine +
  synthesized music, volumes, mute), Picture (graphics Auto/High/Low, rain-on-lens, instruments
  Full/Minimal/Off, fullscreen), Touch (on-screen controls, size, steering sensitivity), Help.
  `Q`/`E` category, `←`/`→` less/more, `Esc` back. Everything saves to `localStorage`.
- Controls: `WASD`/arrows drive, `Space` handbrake, `C` camera, `H` horn, `Esc`/`P` pause.
  Crash into traffic and your speed drops — drive safe! Engine/music/horn sounds are synthesized
  with WebAudio (no audio files). Open it from the login screen button, or directly at `/car-game.html`.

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
