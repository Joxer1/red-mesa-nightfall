@echo off
cd /d "%~dp0"
if exist ".npc-venv\Scripts\python.exe" (
  ".npc-venv\Scripts\python.exe" son_cikis_npc_bridge.py --provider nvidia %*
  goto end
)
where python >nul 2>nul
if not errorlevel 1 (
  python -c "import sys;sys.exit(sys.version_info < (3,10))" >nul 2>nul
  if not errorlevel 1 (
    python son_cikis_npc_bridge.py --provider nvidia %*
    goto end
  )
)
py -3 -c "import sys;sys.exit(sys.version_info < (3,10))" >nul 2>nul
if not errorlevel 1 (
  py -3 son_cikis_npc_bridge.py --provider nvidia %*
  goto end
)
echo Python 3.10 veya daha yeni bir surum bulunamadi.
:end
pause
