# School Management System (offline desktop app)

## Get the installer (.exe)
Option A (Windows PC): install Node.js LTS (nodejs.org), then double-click `build-installer.bat`. Installer appears in `release/`.
Option B (no setup): upload this folder to a GitHub repository -> Actions tab -> "Build Windows Installer" -> Run workflow -> download the artifact.

## Install & use
Double-click `SchoolManagement-Setup-x.y.z.exe` (one click installs, adds a desktop shortcut). Open from the shortcut.
First login: admin / admin123 (change it). Dashboard -> "Add demo data" for sample teachers (teacher1..5 / teach123).
Data is stored on that computer; use Settings & Backup to export/restore.
Windows may show "Windows protected your PC" (app is not code-signed): click "More info" -> "Run anyway".

## Developer
npm install && npm run dev   |   tests: node --no-warnings test/modules.js (also run.js, ipc.js, people.js, lookups.js)
