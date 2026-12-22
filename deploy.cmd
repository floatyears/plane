@echo off
setlocal EnableExtensions
chcp 65001 >nul
set "SCRIPT=%~dp0scripts\deploy\deploy.ps1"
pwsh.exe -NoProfile -Command "exit 0" >nul 2>&1
if not errorlevel 1 (
    pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
    exit /b %errorlevel%
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
exit /b %errorlevel%
