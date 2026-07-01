@echo off
cd /d "%~dp0"
echo ==========================================
echo  Asset Barcode Inventory - Pemerintah
echo ==========================================
echo.
echo Folder aktif:
echo %cd%
echo.
if not exist package.json (
  echo ERROR: package.json tidak ditemukan di folder ini.
  echo Pastikan file BAT ini berada satu folder dengan package.json dan server.js.
  pause
  exit /b 1
)
echo Menjalankan website...
echo Buka browser: http://localhost:3000
echo.
node server.js
pause
