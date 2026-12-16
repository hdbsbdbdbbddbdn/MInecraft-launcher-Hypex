@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Hypex Launcher - Windows Build

echo ============================================
echo       HYPEX LAUNCHER - WINDOWS BUILD
echo ============================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js ist auf diesem PC nicht installiert.
  echo Du kannst den Installer stattdessen ohne Node.js mit GitHub Actions bauen.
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

echo [1/3] Installiere Programmpakete ...
call npm install --no-audit --no-fund
if errorlevel 1 goto failed

echo.
echo [2/3] Pruefe den Quellcode ...
call npm run check
if errorlevel 1 goto failed

echo.
echo [3/3] Erstelle Hypex-Setup.exe ...
call npm run dist
if errorlevel 1 goto failed

echo.
echo Fertig! Der Installer liegt im Ordner release.
if exist "release" start "" explorer "%~dp0release"
pause
exit /b 0

:failed
echo.
echo Der Build ist fehlgeschlagen. Bitte sichere die Fehlermeldung.
pause
exit /b 1
