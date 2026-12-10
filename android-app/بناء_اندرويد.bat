@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === بناء سكينة لأندرويد ===
if not exist "node_modules\@capacitor\android" (call npm install)
call npm run build:apk
if errorlevel 1 (echo فشل البناء - راجع الرسائل أعلاه) else (echo تم: نسخة_اندرويد)
pause
