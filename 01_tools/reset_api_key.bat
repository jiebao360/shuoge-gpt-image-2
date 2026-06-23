@echo off
cd /d "%~dp0.."
if not exist config mkdir config
echo Paste your new AinaibaHub API Key, then press Enter.
set /p NEW_XAI_API_KEY=New API Key: 
echo %NEW_XAI_API_KEY%>config\api_key.txt
echo New API Key saved.
pause
