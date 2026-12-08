@echo off
chcp 65001 >nul
title Build OpenCut Desktop
cd /d "%~dp0"
set "ROOT=%CD%"
set "PATH=%USERPROFILE%\.bun\bin;%ProgramFiles%\nodejs;%PATH%"

echo [1/7] Checking Bun ...
where bun >nul 2>nul
if errorlevel 1 (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "irm bun.sh/install.ps1 | iex"
  set "PATH=%USERPROFILE%\.bun\bin;%PATH%"
)

echo [2/7] Checking Node.js ...
where node >nul 2>nul
if errorlevel 1 (
  echo Installing Node.js LTS ...
  winget install OpenJS.NodeJS.LTS --silent --accept-source-agreements --accept-package-agreements
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
)

echo [3/7] Installing project dependencies ...
call bun install || goto :fail

echo [4/7] Building the app (a few minutes) ...
cd /d "%ROOT%\apps\web"
if not exist ".env.local" copy ".env.example" ".env.local" >nul
powershell -NoProfile -Command "(Get-Content .env.local) | Where-Object { $_ -notmatch '^NODE_ENV=' } | Set-Content .env.local"
call bun run build || goto :fail

echo [5/7] Preparing the app engine ...
cd /d "%ROOT%\desktop"
if exist server rmdir /s /q server
xcopy /E /I /Y /Q "%ROOT%\apps\web\.next\standalone" server >nul
xcopy /E /I /Y /Q "%ROOT%\apps\web\.next\static" server\apps\web\.next\static >nul
xcopy /E /I /Y /Q "%ROOT%\apps\web\public" server\apps\web\public >nul
if not exist "server\apps\web\server.js" goto :fail

echo [6/7] Packaging the Windows installer ...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npm install || goto :fail
call npx electron-builder --win nsis --x64 || goto :fail

echo [7/7] Done. Opening the installer ...
for %%F in ("%ROOT%\desktop\dist\*Setup*.exe") do start "" "%%F"
pause
exit /b 0

:fail
echo.
echo *** Build failed. See the messages above. ***
pause
exit /b 1
