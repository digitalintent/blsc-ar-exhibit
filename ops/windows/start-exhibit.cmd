@echo off
rem Starts the exhibit (docs/exhibit-setup.md). If the supervisor crashes, it
rem is started again after 10 seconds. If staff close the exhibit (from the
rem panel, or with close.ts), it ends with code 0 and so does this script.
title BIG Little AR Arcade
cd /d "%~dp0..\.."
:loop
node ops\src\main.ts
if not errorlevel 1 if errorlevel 0 exit /b 0
echo The exhibit stopped. Starting it again in 10 seconds...
timeout /t 10 /nobreak >nul
goto loop
