@echo off
setlocal
cd /d "%~dp0"
if not exist "..\crates\larp-gpu\src\retired_shaders.rs" goto wrong
if not exist "..\shaders\replace\" goto wrong
if not exist "dist\main.js" goto wrong
set "CARGO_TARGET_DIR=%CD%\target"
echo Building CHACHA Launcher for Windows...
cargo build --locked --release --manifest-path src-tauri\Cargo.toml
if errorlevel 1 goto fail
if not exist "out" mkdir out
copy /y "target\release\larp-launcher.exe" "out\CHACHA-Launcher.exe" >nul
if errorlevel 1 goto fail
echo Ready: "%CD%\out\CHACHA-Launcher.exe"
echo Your game folder has not been changed.
pause
exit /b 0
:wrong
echo Extract chacha-launcher beside launcher, crates and shaders in the CHACHA source folder.
:fail
echo Build stopped. Read the message above.
pause
exit /b 1

