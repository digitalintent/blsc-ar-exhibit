@echo off
rem Closes the arcade without the panel. The installer runs this too.
set "DATA_DIR=%ProgramData%\BIG Little AR Arcade"
cd /d "%~dp0"
runtime\node.exe ops\dist\close.mjs
