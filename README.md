# School Management System

Full school management app — **works as a web app with a real backend database, as an offline browser app, and as a Windows/macOS/Linux desktop app (Electron)**.

Modules: Dashboard · Students · Teachers · Timetable (with double-booking protection) · Attendance · Fees · Exams & Results · Leaves · Settings with **encrypted** backup/restore.

## Architecture & security (v0.2.0)

```
Browser (React) ──relative /api──▶ Backend (server/server.mjs, Node)
                                      └─▶ SQLite database (data/school.db)
                                          • whole state stored AES-256-GCM encrypted
                                          • scrypt password hashes (per-user salt)
                                          • server-side sessions (HttpOnly cookie,
                                            token hashed in DB) + DB lockout
                                          • role-filtered reads + role-checked writes
```

- **Database-connected:** every section (students, teachers, timetable, attendance, fees, exams/marks, leaves, settings, notices) is read from and written to the server SQLite database. The server enforces who may change what — a student cannot edit fees, a teacher cannot touch users/fees, nobody can self-approve a leave, and password hashes never leave the server.
- **Encrypted at rest:** the `.db` file contains only AES-256-GCM ciphertext (key from `SCHOOL_SECRET_KEY` or a generated `data/.secret.key`, mode 0600). Passwords additionally use scrypt; session tokens are stored SHA-256-hashed.
- **Encrypted backups:** Settings → Backup exports an AES-256-GCM file protected by your passphrase (PBKDF2-SHA256, 210k iterations). **If you forget the passphrase, the backup cannot be recovered.**
- **Offline fallback:** if no backend is reachable (e.g. you open the static build directly), the app still works from browser storage with the same demo data — but the server is the security boundary. Prefer server mode for real data.
- HTTP security headers (CSP, nosniff, frame denial) are sent by the backend; mutating API calls require a custom client header (CSRF guard).

## Run it

Prerequisite: Node.js **22+** recommended (uses the built-in `node:sqlite`; on older Node the installed `better-sqlite3` is used automatically).

```bash
npm install
npm run build     # production frontend into dist/
npm start         # backend API + frontend on http://localhost:5174  ← main way to run
```

Development (hot reload, Vite proxies `/api` to the backend):

```bash
npm run dev       # backend :5174 + Vite :5173 together
```

Static/offline only: `npm run build && npm run preview` (local mode, no database server).

Configuration via environment (see `.env.example`): `HOST`, `PORT`, `SCHOOL_DB_PATH`, `SCHOOL_SECRET_KEY`, `COOKIE_SECURE`.

## Login (demo accounts — change them!)

| Role | Username | Password |
|------|----------|----------|
| Admin | `admin` | `admin123` |
| Teacher | `teacher1` … `teacher8` | `teach123` |
| Student | `student1` … `student18` | `stud123` |

Click a demo credential on the login screen to fill it automatically. New passwords must be at least 8 characters. Accounts created in the UI get the demo passwords above and are upgraded to scrypt automatically on first server login — change them from Settings.

## Get the Windows installer (.exe)

Option A (Windows PC): install Node.js LTS (nodejs.org), then double-click `build-installer.bat`. Installer appears in `release/`. The desktop app starts its own local backend and stores its (encrypted) database in the OS user-data folder.

Option B (no setup): upload this folder to a GitHub repository → Actions tab → "Build Windows Installer" → Run workflow → download the artifact.

Windows may show "Windows protected your PC" (app is not code-signed): click "More info" → "Run anyway".

## Data & backup

- Server mode: database at `data/school.db` (+ `data/.secret.key`). **Back up both files together** — the key is required to decrypt the database. Use Settings → Backup & restore for portable encrypted backups.
- Offline mode: data in browser storage (localStorage `schoolmgmt:v1`); export encrypted backups regularly.

## Tests

```bash
npm test   # unit tests (domain + validation) + backend HTTP integration tests
           # (auth/lockout, encryption-at-rest, RBAC writes, backup round-trip)
           # + browser smoke test rendering every route for every role
```

## Developer notes

- `npm run dev` = backend + Vite dev server. `npm run server`/`npm start` = backend only (serves `dist/` too). `npm run build` = frontend only. `npm run dist` = frontend + Electron installer.
- `npm run dev:electron` = Vite + Electron desktop in development.
- Pure logic: `src/lib/domain.mjs`; validation: `src/lib/validate.mjs`; seed: `src/lib/seed.mjs`; browser store: `src/lib/db.js` (hybrid server/local); auth: `src/lib/auth.js`; backend: `server/server.mjs` + `server/crypto.mjs`; desktop shell: `electron/main.js`.
- See `STRUCTURE.md` for the full folder map.
