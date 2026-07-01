@echo off
cd /d "%~dp0"
echo Folder aktif: %cd%
echo.
echo Isi folder:
dir
echo.
if exist package.json (
  echo OK: package.json ditemukan.
) else (
  echo ERROR: package.json tidak ditemukan di folder ini.
)
pause
