@echo off
rem Lists the cameras and their numbers, for VISION_ARGS in the settings file.
title Find cameras
cd /d "%~dp0"
set "PYTHONPATH=%~dp0vision\src"
echo Close the arcade first: a camera that's in use doesn't show up.
echo Looking for cameras. This can take a minute...
runtime\python\python.exe -m vision --list-cameras
pause
