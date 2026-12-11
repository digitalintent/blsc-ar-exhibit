@echo off
rem Starts the exhibit (docs/exhibit-setup.md). Task Scheduler runs this when
rem the exhibit user logs on. If the supervisor itself ever stops, it is
rem started again after 10 seconds. Close this window to stop the exhibit.
title BLSC exhibit
cd /d "%~dp0..\.."
:loop
node ops\src\main.ts
echo The exhibit stopped. Starting it again in 10 seconds...
timeout /t 10 /nobreak >nul
goto loop
