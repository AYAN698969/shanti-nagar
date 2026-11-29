@echo off
REM SHANTI NAGAR — start the local server (Windows).
REM Double-clicking index.html will NOT work; use this file instead,
REM then open http://localhost:8080 in a browser.
REM Phone on the same Wi-Fi: http://<this-PC-IP>:8080
cd /d "%~dp0"
node tools\serve.mjs
pause
