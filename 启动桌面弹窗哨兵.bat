@echo off
chcp 65001 >nul
start "" /B powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File "D:\freqtrade-gate\alert_watcher.ps1"
echo 大号加仓哨兵已在你的桌面会话中启动！
timeout /t 3 >nul
