@echo off
cd /d "%~dp0.."
powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0AinaibaHub_GPT_Image2_Launcher.ps1"
if errorlevel 1 pause
