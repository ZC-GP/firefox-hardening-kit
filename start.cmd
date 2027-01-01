@echo off
setlocal
set "MODE=%~1"
set "IDENT=%~2"
if "%MODE%"=="" set "MODE=standard"
if "%IDENT%"=="" set "IDENT=default"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch.ps1" -Mode %MODE% -Identity %IDENT%
if errorlevel 1 pause
endlocal
