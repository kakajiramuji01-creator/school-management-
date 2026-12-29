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

## Run live (web)

```bash
npm install
npm run dev        # open http://localhost:5173
```

Production build: `npm run build` → `dist/` (static, can be hosted anywhere).
Preview the production build: `npm run preview` (http://localhost:4173).

## 🚗 Car Driving Game (`/game.html` — standalone, no login)

A browser 3D driving game with a "best graphics" setup: PBR materials, procedural sky with a sun
that moves, soft shadows, reflections from the sky, bloom, ACES tone mapping and 4× anti-aliasing.
Ten weather types cycle every 1.5 km (sunny, golden hour, green rain, fog, cherry blossom, sunset,
starry night, night rain, snowfall, snowy night), with leaves, petals, rain and snow.

- Open `http://localhost:5173/game.html` after `npm run dev` (or `dist/game.html` after `npm run build`).
- Controls: arrows / WASD steer and drive, Space brake, **R** repair after a crash, **C** camera, Esc pause.
  Phones and tablets get on-screen buttons.
- Garage: pick the paint colour. Settings: Low / Medium / High quality and chase / cockpit camera.
- Real 3D car: Khronos **ToyCar** model (`src/game/assets/ToyCar.glb`), public domain (CC0), by Guido Odendahl;
  materials adjusted by Eric Chadwick. Paint colour from the garage is applied to it. The box car is the fallback if loading fails.
- Sound (no audio files, made with the Web Audio API): engine pitch follows speed and throttle, wind, rain on wet weather,
  crash thump, repair chime. Toggle with **M** or in Settings.
- Open from the school app: the sidebar and login page both have a "Car Driving Game" link.
- Saved in this browser only (`localStorage` key `car-game:v1`): quality, colour, camera, sound, best distance.
- Code: `src/game/` (`logic.mjs` = pure physics and weather rules, `graphics.js` = renderer and post-processing,
  `world.js` = road, trees, lamps, traffic, `weather.js` = weather blending and particles, `car.js`, `ui.js`, `input.js`).
  Logic is unit-tested in `test/car-game.test.mjs`.

## 🗺️ Google 3D Drive (`/map.html`)

Drive on Google's Photorealistic 3D Maps (Maps JavaScript API, `maps3d` library), linked from the sidebar as "Google 3D Drive".

- You need your **own** Google Maps API key. Paste it on the page; it is saved only in this browser (`localStorage` key `maps3d:googleKey`) and never goes into the repo. Enable: Maps JavaScript API (with 3D Maps), Places API (New), Routes API, and turn on billing in Google Cloud.
- Search a **start** and a **destination** (Places API New). Then:
  - **Free drive**: W/A/S/D or arrows, Space = brake. Roam the map from the start point.
  - **Route drive**: Routes API gives a driving route, drawn as a blue line. The car follows it; you control only the throttle and brake.
- Coverage limit: in India, Google does **not** show extruded 3D buildings in the photorealistic mesh. You will see satellite or road imagery over 3D terrain instead. Other countries show full 3D buildings.
- Code: `src/maps/` (`main.js` = page and loop, `drive.mjs` = driving rules, `geo.mjs` = distance, bearing and polyline decoding, `api.mjs` = Places and Routes calls). Tests: `test/maps-geo.test.mjs`.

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
