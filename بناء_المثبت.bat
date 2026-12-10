@echo off
chcp 65001 >nul
cd /d "%~dp0"
for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do set "SAKINA_VERSION=%%v"
echo === بناء مثبّت سكينة %SAKINA_VERSION% ===
if not exist node_modules\electron-builder (call npm install)
call npm run dist:win
if exist "release\Sakina-Setup-%SAKINA_VERSION%.exe" (
  copy /y "release\Sakina-Setup-%SAKINA_VERSION%.exe*" "نسخة_ويندوز\" >nul
  echo تم: نسخة_ويندوز\Sakina-Setup-%SAKINA_VERSION%.exe
) else (echo فشل البناء - راجع الرسائل أعلاه)
pause
