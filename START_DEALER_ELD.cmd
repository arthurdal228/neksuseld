@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 or newer is needed. Install from https://nodejs.org/
  pause
  exit /b 1
)
set "NEKSUS_OPEN_BROWSER=1"
node run-local.cjs
if errorlevel 1 pause
