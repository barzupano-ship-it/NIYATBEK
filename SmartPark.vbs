Option Explicit
Dim fso, root, shell, script
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
script = root & "\scripts\desktop-app.ps1"
If Not fso.FileExists(script) Then
  MsgBox "Не найден файл запуска SmartPark.", 16, "SmartPark"
  WScript.Quit 1
End If
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = root
shell.Run "powershell.exe -STA -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & script & """", 0, False
