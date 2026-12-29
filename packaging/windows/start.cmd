@echo off
rem What the desktop shortcut runs. If the supervisor crashes, it is started
rem again after 10 seconds. If staff close the arcade, or it's already
rem running, it ends with code 0 and so does this script.
title BIG Little AR Arcade
set "DATA_DIR=%ProgramData%\BIG Little AR Arcade"
cd /d "%~dp0"
:loop
runtime\node.exe ops\dist\main.mjs
if %errorlevel% equ 0 exit /b 0
rem 3 means another copy is running. This window is minimised, so open one that isn't.
if %errorlevel% equ 3 (
  start "BIG Little AR Arcade" cmd /c "echo The arcade can't start: another copy is already running on this computer.& echo Close the other copy, or restart the computer. Then try again.& echo.& pause"
  exit /b 3
)
echo The arcade stopped. Starting it again in 10 seconds...
timeout /t 10 /nobreak >nul
goto loop
