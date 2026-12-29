@echo off
rem Closes the arcade without the panel. The installer runs this too. The Start
rem menu runs it with "show", which leaves the result up long enough to read.
if "%1"=="show" echo Closing the arcade...
set "DATA_DIR=%ProgramData%\BIG Little AR Arcade"
cd /d "%~dp0"
runtime\node.exe ops\dist\close.mjs
set RESULT=%errorlevel%
if "%1"=="show" "%SystemRoot%\System32\timeout.exe" /t 10
exit /b %RESULT%
