@echo off
cd /d "%~dp0"
python lab.py %*
if errorlevel 1 (
  echo Run failed. Check runs for run.log.
  pause
  exit /b 1
)
start "" "%~dp0latest.html"
