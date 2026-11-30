@echo off
set PATH=%~dp0.tools\node;%PATH%
cd /d "%~dp0"
node scripts\desktop.mjs
pause
