@echo off
setlocal
cd /d "%~dp0"

echo Red Mesa guncellemeleri kontrol ediliyor...
git pull --ff-only
if errorlevel 1 (
  echo.
  echo Git guncellemesi basarisiz. Git kurulumunu ve depo baglantisini kontrol et.
  pause
  exit /b 1
)

echo.
echo Paketler kontrol ediliyor...
call npm install
if errorlevel 1 (
  echo.
  echo npm install basarisiz.
  pause
  exit /b 1
)

echo.
echo Oyun baslatiliyor...
call npm run dev
pause
