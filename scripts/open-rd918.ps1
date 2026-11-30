$ErrorActionPreference = 'Stop'
$dest = Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..')).Path 'tools\rd918'
$exe = Join-Path $dest 'UHF-setup.exe'
$dll = Join-Path $dest 'usb.dll'
if (-not (Test-Path $exe) -or -not (Test-Path $dll)) {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show("Не найдены UHF-setup.exe и usb.dll в $dest", 'SmartPark') | Out-Null
  exit 1
}
Start-Process -FilePath $exe -WorkingDirectory $dest
