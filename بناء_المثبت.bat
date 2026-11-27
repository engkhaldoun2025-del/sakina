@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === بناء مثبّت سكينة 3.9.5 ===
if not exist node_modules\electron-builder (call npm install)
call npm run dist:win
if exist release\Sakina-Setup-3.9.5.exe (
  copy /y release\Sakina-Setup-3.9.5.exe* "نسخة_ويندوز\" >nul
  echo تم: نسخة_ويندوز\Sakina-Setup-3.9.5.exe
) else (echo فشل البناء - راجع الرسائل أعلاه)
pause
