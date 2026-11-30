@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\open-rd918.ps1"
if errorlevel 1 pause
