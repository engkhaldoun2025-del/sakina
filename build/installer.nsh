; منذ 3.9.2: لم يعد المثبّت يضيف شهادة "Sakina App" إلى مخزن الشهادات الجذرية الموثوقة،
; لأن ذلك يمنح حامل المفتاح الخاص ثقة واسعة على جهاز المستخدم. ويزيلها إن أضافتها نسخة سابقة.
!macro customInstall
  DetailPrint "Removing legacy Sakina root certificate (if present)..."
  nsExec::ExecToLog 'certutil.exe -delstore "Root" "Sakina App"'
  nsExec::ExecToLog 'certutil.exe -user -delstore "Root" "Sakina App"'
!macroend
