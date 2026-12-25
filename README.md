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

## 🏎️ Apex Rush — the built-in racing game

A full Need-for-Speed-style arcade racer that ships with the app. Pure HTML5 canvas, **no
dependencies and no audio files** — the engine note is synthesised live and every tree, skyline
and billboard is generated at runtime, so it also works offline and from `file://` inside the
desktop build. The only art files are the six photographic car renders in `public/game/assets/`
(≈390 KB of WebP); if they can't be loaded the game falls back to the drawn cars and keeps going.

Open it from the sidebar (**Apex Rush → Play**) or directly:

- dev server: <http://localhost:5173/game/index.html>
- production build: `dist/game/index.html`
- GitHub Pages / any static host: `…/game/index.html`

### What's in it

- **Pseudo-3D road engine** — curve/hill segments projected in perspective, 4 hand-tuned themes
  (Sunset Strip → Neon Dusk → Midnight City → Storm Run) with matching sky, haze, lighting,
  street lamps, city blocks, palms and rain.
- **Photoreal cars** — the hero car and five traffic bodies (sedan, SUV, hatch, sports coupe,
  box truck) are studio-style photo renders shot from directly behind, chroma-keyed to
  transparency and shipped as compressed WebP. At runtime they are *re-lit* on an offscreen
  canvas: your paint choice tints the body, each theme grades it for day/dusk/night, tail-light
  clusters are detected and restored so they stay red on any paint, and brake/nitro glow is
  composited on top of the lenses and exhaust tips.
- **Gameplay** — automatic throttle, nitro boost, brake, traffic that changes lanes, near-miss
  bonuses, combo multiplier up to ×8, damage model, and distance targets that get longer, traffic
  that gets denser, roads that get tighter and cars that get faster every level.
- **Score & progression** — points for distance, overtakes, near misses and level clears; best
  run (score, level, km) saved to `localStorage`.
- **Controls** — keyboard (`←`/`→` or `A`/`D` steer, `Space` brake, `Shift`/`↑` nitro, `P`/`Esc`
  pause, `M` mute) and touch (on-screen steer/brake/nitro buttons plus drag-to-steer), with a
  portrait layout and an adaptive quality mode that keeps phones smooth.
- **Presentation** — motion smear, film grain, speed lines, screen shake, sparks, tyre smoke,
  camera-follow, WebAudio engine/wind/impact sound synthesised live, and a full menu/pause/level
  complete/game-over flow.

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | `←` `→` / `A` `D` | on-screen ◀ ▶ or drag |
| Brake | `Space` / `↓` | BRAKE button |
| Nitro | `Shift` / `↑` | NITRO button |
| Pause | `P` / `Esc` | ⏸ button (top right) |
| Mute | `M` | 🔊 button (top right) |

## Get the Windows installer (.exe)

Option A (Windows PC): install Node.js LTS (nodejs.org), then double-click `build-installer.bat`. Installer appears in `release/`.

Option B (no setup): upload this folder to a GitHub repository → Actions tab → "Build Windows Installer" → Run workflow → download the artifact.

Windows may show "Windows protected your PC" (app is not code-signed): click "More info" → "Run anyway".

## Data & backup

Data is stored in the browser (localStorage) for the web build and in the app's user-data folder for the desktop build. Use **Settings → Backup & restore** to export/restore a JSON backup, or to reset the demo data.

## Tests

```bash
npm test           # node --test (domain logic + game logic: levels, track, scoring)
```

`test/game.test.mjs` loads the pure game-logic module (`public/game/js/logic.js`) in a VM sandbox
and checks the difficulty curve, track continuity/determinism, scenery placement and scoring.

## Developer notes

- `npm run dev` = Vite dev server (web). `npm run dev:electron` = Vite + Electron desktop.
- `npm run build` = web build only. `npm run dist` = web build + Electron installer.
- Pure logic lives in `src/lib/domain.mjs` (unit-tested); storage in `src/lib/db.js`; auth in `src/lib/auth.js`.
