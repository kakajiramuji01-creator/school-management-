@echo off
title School Management - Build Installer
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download "LTS" from https://nodejs.org , install it, then double-click this file again.
  pause & exit /b 1
)
echo Step 1/2: installing (needs internet, takes a few minutes)...
call npm install || (echo FAILED at npm install & pause & exit /b 1)
echo Step 2/2: building installer...
call npm run dist || (echo FAILED at build. If you see "symbolic link" error, right-click this file and choose Run as administrator. & pause & exit /b 1)
echo.
echo DONE. Your installer is in the "release" folder.
explorer release
pause
