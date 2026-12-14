@echo off
setlocal enabledelayedexpansion
title QResto / SmartServe AI Launcher

echo ==================================================
echo   QResto (SmartServe AI) - Local Startup Script
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Please install Node.js 18+ from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm is not installed or not in PATH.
  pause
  exit /b 1
)

cd /d "%~dp0"

if not exist "backend\.env" (
  if exist "backend\.env.example" (
    echo [INFO] Creating backend\.env from backend\.env.example...
    copy /Y "backend\.env.example" "backend\.env" >nul
    for /f "delims=" %%S in ('node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"') do set "RAND_JWT=%%S"
    powershell -NoProfile -Command "(Get-Content 'backend\.env') -replace 'change_this_to_a_long_random_secret_in_production', '!RAND_JWT!' | Set-Content 'backend\.env'" >nul 2>nul
  )
)

if not exist "frontend\.env" (
  if exist "frontend\.env.example" (
    echo [INFO] Creating frontend\.env from frontend\.env.example...
    copy /Y "frontend\.env.example" "frontend\.env" >nul
  )
)

if not exist "backend\node_modules" (
  echo [INFO] Installing backend dependencies...
  call npm --prefix backend install
  if errorlevel 1 (
    echo [ERROR] Backend dependency installation failed.
    pause
    exit /b 1
  )
)

if not exist "backend\node_modules\.prisma\client" (
  echo [INFO] Generating Prisma Client...
  call npm --prefix backend run prisma:generate
  if errorlevel 1 (
    echo [ERROR] Prisma Client generation failed.
    pause
    exit /b 1
  )
)

if not exist "frontend\node_modules" (
  echo [INFO] Installing frontend dependencies...
  call npm --prefix frontend install
  if errorlevel 1 (
    echo [ERROR] Frontend dependency installation failed.
    pause
    exit /b 1
  )
)

echo.
echo [INFO] Starting Backend API on http://localhost:5000 ...
start "QResto Backend (Port 5000)" /D "%~dp0backend" cmd /k "npm run dev"

echo [INFO] Waiting for Backend API to finish booting...
set "API_READY=0"
for /l %%I in (1,1,20) do (
  node -e "fetch('http://localhost:5000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >nul 2>nul
  if not errorlevel 1 (
    set "API_READY=1"
    goto :after_wait
  )
  timeout /t 1 /nobreak >nul
)

:after_wait
if "!API_READY!"=="1" (
  echo [OK] Backend API is ready on http://localhost:5000
) else (
  echo [WARN] Backend is still starting up. Check the Backend terminal window if menus fail to load.
)

echo [INFO] Starting Frontend App on http://localhost:5173 ...
start "QResto Frontend (Port 5173)" /D "%~dp0frontend" cmd /k "npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo ==================================================
echo   QResto is running in two terminal windows!
echo   Frontend : http://localhost:5173
echo   Backend  : http://localhost:5000/api/health
echo   Table QR : http://localhost:5173/menu/REST001/TABLE05
echo   Any-Network QR (4G/5G): Starting automatic HTTPS tunnel...
echo   Check the Backend window or Admin QR tab for the https://*.trycloudflare.com link!
echo ==================================================
echo.
pause
