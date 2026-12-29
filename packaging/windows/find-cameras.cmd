@echo off
rem Tries every camera and says which work, for when one doesn't show a picture.
title Find cameras
cd /d "%~dp0"
set "PYTHONPATH=%~dp0vision\src"
echo Close the arcade first: a camera that's in use doesn't show up.
echo Looking for cameras. This can take a minute...
runtime\python\python.exe -m vision --list-cameras
echo To change the camera, open the control panel and look under Setup.
pause
