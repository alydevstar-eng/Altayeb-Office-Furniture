@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

title Altayeb Control Center
set "SYSTEM_DIR=%~dp0System"
set "SERVER_FILE=%SYSTEM_DIR%\control-server.cjs"
set "HIDDEN_LAUNCHER=%SYSTEM_DIR%\launch-hidden.vbs"
set "PS_SCRIPT=%SYSTEM_DIR%\start-control-center.ps1"
set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"
if not defined ALTAYEB_CONTROL_PORT set "ALTAYEB_CONTROL_PORT=3099"
if not defined ALTAYEB_CONTROL_PIN set "ALTAYEB_CONTROL_PIN=2004"
set "NODE_EXE="
set "CHROME_EXE="

where node.exe >nul 2>&1
if errorlevel 1 goto no_node
for /f "delims=" %%N in ('where node.exe 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%N"

if not exist "%SERVER_FILE%" goto missing_core
if not exist "%SYSTEM_DIR%\control-panel.html" goto missing_panel
if not exist "%HIDDEN_LAUNCHER%" goto missing_launcher
if not exist "%PS_SCRIPT%" goto missing_helper

rem Locate Google Chrome only. Do not silently fall back to Edge or another browser.
if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE for /f "delims=" %%C in ('where chrome.exe 2^>nul') do if not defined CHROME_EXE set "CHROME_EXE=%%C"
if not defined CHROME_EXE goto no_chrome

rem The PowerShell helper repairs stale services, starts the hidden server,
rem starts Backend + Frontend, and opens the dashboard in Chrome App Mode.
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS_SCRIPT%" -Root "%PROJECT_DIR%" -NodeExe "%NODE_EXE%" -ServerFile "%SERVER_FILE%" -Launcher "%HIDDEN_LAUNCHER%" -ChromeExe "%CHROME_EXE%" -Port "%ALTAYEB_CONTROL_PORT%" -Pin "%ALTAYEB_CONTROL_PIN%"
if errorlevel 1 goto startup_failed
exit /b 0

:no_node
echo [ERROR] Node.js is required to run Altayeb Control Center.
echo Install Node.js 20 or later, then run this file again.
pause
exit /b 1

:no_chrome
echo [ERROR] Google Chrome was not found.
echo Install Google Chrome to launch the control center as a standalone app window.
pause
exit /b 1

:missing_core
echo [ERROR] control-server.cjs was not found:
echo "%SERVER_FILE%"
pause
exit /b 1

:missing_panel
echo [ERROR] control-panel.html was not found:
echo "%SYSTEM_DIR%\control-panel.html"
pause
exit /b 1

:missing_launcher
echo [ERROR] launch-hidden.vbs was not found:
echo "%HIDDEN_LAUNCHER%"
pause
exit /b 1

:missing_helper
echo [ERROR] start-control-center.ps1 was not found:
echo "%PS_SCRIPT%"
pause
exit /b 1

:startup_failed
echo [ERROR] Altayeb Control Center could not start completely.
echo Review the messages above and System\.logs\.
pause
exit /b 1
