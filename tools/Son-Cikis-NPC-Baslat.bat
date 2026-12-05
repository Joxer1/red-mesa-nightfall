@echo off
cd /d "%~dp0"
where ollama >nul 2>nul || (
  echo Ollama bulunamadi. Once Ollama uygulamasini ac veya kur.
  pause
  exit /b 1
)
if not exist ".npc-venv\Scripts\python.exe" (
  py -3.11 -m venv .npc-venv || python -m venv .npc-venv || goto fail
)
".npc-venv\Scripts\python.exe" -c "import onnxruntime, numpy" >nul 2>nul || (
  ".npc-venv\Scripts\python.exe" -m pip install "onnxruntime==1.23.2" "numpy<3" || goto fail
)
".npc-venv\Scripts\python.exe" son_cikis_npc_bridge.py --voice %*
goto end
:fail
echo Kurulum tamamlanamadi. Python 3.11 ve internet baglantisini kontrol et.
:end
pause
