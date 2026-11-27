Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = appDir

' أوقف فقط عمليات node.js التي تستمع على port 8766 (لا تلمس عمليات أخرى)
WshShell.Run "cmd /c for /f ""tokens=5"" %a in ('netstat -aon -p tcp ^| findstr /r /c:"":8766.*LISTENING""') do taskkill /f /pid %a", 0, True
WScript.Sleep 800

' شغّل السيرفر الجديد
WshShell.Run "node server.js", 0, False
WScript.Sleep 1800

' افتح المتصفح
WshShell.Run "cmd /c start http://127.0.0.1:8766/", 0, False
