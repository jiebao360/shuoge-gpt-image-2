@echo off
cd /d "%~dp0.."
if not exist prompt_files mkdir prompt_files
start "" "%cd%\prompt_files"
