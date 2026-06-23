@echo off
cd /d "%~dp0.."
node .\00_launcher\web_gui_server.mjs
if errorlevel 1 pause
