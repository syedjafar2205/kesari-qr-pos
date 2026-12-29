@echo off
cd /d "%~dp0"
echo Starting Kesari Cafe Restaurant QR POC...
start "" http://localhost:3000
node server.js
pause
