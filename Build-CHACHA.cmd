@echo off
setlocal
cd /d "%~dp0"
set /p CHACHA_VER=<CHACHA_VERSION
if "%CHACHA_VER%"=="0.9.3" if not exist ".version-synced" goto compile
powershell.exe -NoProfile -File "%CD%\Version.ps1"
if errorlevel 1 goto failed
echo synced>.version-synced
:compile
set "CARGO_TARGET_DIR=%CD%\target"
cargo build --release --locked -j 3 -p larp --bin chacha
if errorlevel 1 goto failed
if not exist out mkdir out
copy /y "target\release\chacha.exe" "out\chacha.exe" || goto failed
xcopy /I /E /H /Y "target\release\shader-replace" "out\shader-replace" >nul
if errorlevel 1 goto failed
set "CARGO_TARGET_DIR=%CD%\chacha-launcher\target"
cargo build --release --locked -j 3 --manifest-path chacha-launcher\src-tauri\Cargo.toml
if errorlevel 1 goto failed
copy /y "chacha-launcher\target\release\larp-launcher.exe" "out\CHACHA-Launcher.exe" || goto failed
echo Ready in "%CD%\out". No game files changed.
pause
exit /b 0
:failed
echo Build stopped. Review the error above.
pause
exit /b 1

