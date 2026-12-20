@echo off
title NeuroGuard 360 Launcher
cd /d "%~dp0"

echo Starting NeuroGuard 360 Backend (FastAPI on http://127.0.0.1:8000)...
start "NeuroGuard 360 Backend" cmd /k ""%~dp0.venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000"

timeout /t 3 /nobreak >nul

echo Starting NeuroGuard 360 Frontend (Vite on http://localhost:5173)...
start "NeuroGuard 360 Frontend" cmd /k "set PATH=%~dp0.tools\node;%PATH% && cd /d "%~dp0frontend" && "%~dp0.tools\node\npm.cmd" run dev"

echo.
echo NeuroGuard 360 is launching!
echo Open your browser at: http://localhost:5173
echo.
