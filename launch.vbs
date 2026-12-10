Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = appDir

' أوقف فقط عمليات node.js التي تستمع على port 8766 (لا تلمس عمليات أخرى)
WshShell.Run "powershell -NoProfile -ExecutionPolicy Bypass -Command ""Get-NetTCPConnection -LocalPort 8766 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }""", 0, True
WScript.Sleep 800

' شغّل السيرفر الجديد
WshShell.Run "node server.js", 0, False
WScript.Sleep 1800

' افتح المتصفح
WshShell.Run "cmd /c start http://127.0.0.1:8766/", 0, False
