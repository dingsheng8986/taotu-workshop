@echo off
chcp 65001 >nul
title MengMa 本地代理（不要关这个窗口）
cd /d %~dp0
echo ==========================================
echo  MengMa 本地代理启动中...
echo  启动后不要关这个黑窗口，关了代理就停了。
echo  工具里 Base URL 填 http://127.0.0.1:8799/v1
echo ==========================================
if not exist mengma-proxy.py if not exist mengma-proxy.js (
  echo [提示] 没找到 mengma-proxy.py / mengma-proxy.js。
  echo 请在套图工坊 API 设置里下载脚本，和本文件放在同一个文件夹，再双击本文件。
  goto end
)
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
node --version >nul 2>nul
if not errorlevel 1 (
  node mengma-proxy.js
  goto end
)
echo [提示] 没找到 Python 或 Node，代理没能启动。
echo 请安装 Python：https://www.python.org/downloads/
echo 安装时记得勾选 Add python.exe to PATH，装好后再双击本文件。
:end
echo.
echo 代理已停止。按任意键关闭窗口。
pause >nul
