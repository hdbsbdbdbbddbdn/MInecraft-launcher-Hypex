@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Hypex Launcher - Entwicklungsstart

echo ============================================
echo             HYPEX LAUNCHER
echo ============================================
echo.
echo Diese Datei startet die Entwicklerversion.
echo Fuer den normalen Gebrauch wird spaeter Hypex-Setup.exe verwendet.
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden.
  echo Du kannst den fertigen Installer ohne Node.js ueber GitHub Actions bauen.
  echo Lies dazu BUILD_WITH_GITHUB.md.
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm wurde nicht gefunden. Bitte Node.js erneut installieren.
  pause
  exit /b 1
)

echo [1/3] Pruefe Quellcode ...
call npm run check
if errorlevel 1 goto failed

echo.
echo [2/3] Installiere Programmpakete. Beim ersten Mal kann dies dauern ...
call npm install --no-audit --no-fund
if errorlevel 1 goto failed

echo.
echo [3/3] Starte Hypex ...
call npm run dev
if errorlevel 1 goto failed
pause
exit /b 0

:failed
echo.
echo Start fehlgeschlagen. Kopiere die Fehlermeldung zur Fehlersuche.
pause
exit /b 1
