@echo off
chcp 65001 >nul
title MengMa Local Proxy - DO NOT CLOSE THIS WINDOW
cd /d %~dp0
echo ==========================================
echo  MengMa local proxy starting...
echo  DO NOT CLOSE this window. Closing it stops the proxy.
echo  Base URL in the tool: http://127.0.0.1:8799/v1
echo ==========================================
if not exist mengma-proxy.py if not exist mengma-proxy.js (
  echo [ERROR] mengma-proxy.py / mengma-proxy.js not found.
  echo Download the script in the tool API settings, put it in the same folder as this file, then double-click this file again.
  goto end
)
if exist mengma-proxy.py (
  python -c "import sys" >nul 2>nul
  if not errorlevel 1 (
    python mengma-proxy.py
    goto end
  )
  py -c "import sys" >nul 2>nul
  if not errorlevel 1 (
    py mengma-proxy.py
    goto end
  )
)
if exist mengma-proxy.js (
  node --version >nul 2>nul
  if not errorlevel 1 (
    node mengma-proxy.js
    goto end
  )
)
echo [ERROR] Python or Node not found. Proxy did not start.
echo Install Python: https://www.python.org/downloads/
echo During install, tick "Add python.exe to PATH", then double-click this file again.
:end
echo.
echo Proxy stopped. Press any key to close this window.
pause >nul
