@echo off
setlocal EnableExtensions
title SG Typer Studio

rem Double-click for a menu, or use: start-sg.bat [start^|test^|test-full^|build]
set "MODE=%~1"
if not defined MODE goto menu
if /I "%MODE%"=="start" goto prepare
if /I "%MODE%"=="test" (
  set "MODE=unit"
  goto prepare
)
if /I "%MODE%"=="unit" goto prepare
if /I "%MODE%"=="test-full" (
  set "MODE=e2e"
  goto prepare
)
if /I "%MODE%"=="e2e" goto prepare
if /I "%MODE%"=="build" goto prepare
if /I "%MODE%"=="dist" (
  set "MODE=build"
  goto prepare
)
echo Usage: %~nx0 [start^|test^|test-full^|build]
exit /b 2

:menu
echo.
echo ========================================
echo          SG Typer Studio
echo ========================================
echo   1. Start the application (default)
echo   2. Quick offline tests (no Electron)
echo   3. Full application tests (E2E)
echo   4. Build Windows EXE (x64 NSIS installer)
echo   5. Exit
echo.
set "MODE="
set /p "MODE=Choose [1-5, Enter=1]: "
set "PAUSE=1"
if not defined MODE goto prepare
if "%MODE%"=="1" (
  set "MODE=start"
  goto prepare
)
if "%MODE%"=="2" (
  set "MODE=unit"
  goto prepare
)
if "%MODE%"=="3" (
  set "MODE=e2e"
  goto prepare
)
if "%MODE%"=="4" (
  set "MODE=build"
  goto prepare
)
if "%MODE%"=="5" exit /b 0
echo Unknown choice: %MODE%
goto fail

:prepare
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Install Node.js and reopen this window.
  set "CODE=1"
  goto fail
)
where npm >nul 2>&1
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm included.
  set "CODE=1"
  goto fail
)

pushd "%~dp0desktop"
if errorlevel 1 (
  echo The desktop folder was not found next to %~nx0.
  set "CODE=1"
  goto fail
)
set "PUSHED=1"

if /I "%MODE%"=="unit" goto unit

rem Unit tests need only Node. The other modes need the local npm dependencies.
if exist "node_modules\electron\dist\electron.exe" goto dependencies_ready
if exist "node_modules\electron\install.js" goto repair_electron
echo.
echo Installing application dependencies...
set "ELECTRON_SKIP_BINARY_DOWNLOAD="
call npm install --include=dev
if errorlevel 1 goto command_failed

:repair_electron
if exist "node_modules\electron\dist\electron.exe" goto dependencies_ready
if not exist "node_modules\electron\install.js" (
  echo The Electron package is missing. Check the npm install output above.
  set "CODE=1"
  goto fail
)
echo.
echo Electron's binary is missing. Downloading and unpacking it directly...
set "ELECTRON_SKIP_BINARY_DOWNLOAD="
call node node_modules\electron\install.js
if errorlevel 1 goto command_failed
if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron is still missing. Check the download error above, your network and antivirus.
  set "CODE=1"
  goto fail
)

:dependencies_ready
if /I "%MODE%"=="e2e" goto full
if /I "%MODE%"=="build" goto build
set "MODE=start"
goto start

:start
echo.
echo Starting SG Typer Studio...
call npm start
goto command_result

:unit
echo.
echo Running quick offline tests...
call npm run test:unit
goto command_result

:full
echo.
echo Running the full SG Typer Studio application tests...
call npm test
goto command_result

:build
set "DIST_DIR=%CD%\dist"
echo.
echo Building the Windows x64 NSIS installer...
echo Output folder: %DIST_DIR%
call npm run dist:win
goto command_result

:command_failed
set "CODE=%ERRORLEVEL%"
goto fail

:command_result
set "CODE=%ERRORLEVEL%"
popd
set "PUSHED="
if not "%CODE%"=="0" goto fail
echo.
echo Done.
if /I "%MODE%"=="build" echo Windows installer: %DIST_DIR%
if defined PAUSE pause
exit /b 0

:fail
if defined PUSHED popd
set "PUSHED="
if not defined CODE set "CODE=1"
echo.
echo SG Typer Studio stopped with an error (code %CODE%).
if defined PAUSE pause
exit /b %CODE%
