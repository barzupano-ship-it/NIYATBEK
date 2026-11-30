param(
  [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$vbs = Join-Path $Root 'SmartPark.vbs'
$icon = Join-Path $Root 'apps\desktop\icon.ico'
if (-not (Test-Path $icon)) {
  $icon = Join-Path $env:SystemRoot 'System32\wscript.exe'
}
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
if (-not (Test-Path $vbs)) { throw "Не найден $vbs" }

$WshShell = New-Object -ComObject WScript.Shell
$targets = @(
  [Environment]::GetFolderPath('Desktop'),
  (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs')
)

foreach ($dir in $targets) {
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $shortcut = $WshShell.CreateShortcut((Join-Path $dir 'SmartPark.lnk'))
  $shortcut.TargetPath = $wscript
  $shortcut.Arguments = '"' + $vbs + '"'
  $shortcut.WorkingDirectory = $Root
  $shortcut.WindowStyle = 7
  $shortcut.Description = 'SmartPark — касса билетов'
  if (Test-Path $icon) {
    $shortcut.IconLocation = $icon
  }
  $shortcut.Save()
}

Write-Output 'Ярлык SmartPark создан на рабочем столе и в меню Пуск.'
