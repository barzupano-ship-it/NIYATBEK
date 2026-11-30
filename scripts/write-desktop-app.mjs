import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dest = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'desktop-app.ps1');
const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$nodeHome = Join-Path $root '.tools\node'
$node = Join-Path $nodeHome 'node.exe'
$backendScript = Join-Path $root 'scripts\desktop-backend.mjs'
$icon = Join-Path $root 'apps\desktop\icon.ico'
$profileDir = Join-Path $root 'data\app-profile'
$logFile = Join-Path $root 'data\desktop.log'
$appUrl = 'http://127.0.0.1:3000/login'

New-Item -ItemType Directory -Force -Path (Join-Path $root 'data') | Out-Null
$env:PATH = "$nodeHome;$env:PATH"

function Write-Log([string]$message) {
  Add-Content -Path $logFile -Value ("{0} {1}" -f (Get-Date -Format o), $message)
}

function Find-Browser {
  $candidates = @(
    (Join-Path ${'$'}{env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${'$'}{env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:LocalAppData 'Google\Chrome\Application\chrome.exe')
  )
  $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}

function Wait-Url([string]$url, [int]$timeoutMs) {
  $started = Get-Date
  while (((Get-Date) - $started).TotalMilliseconds -lt $timeoutMs) {
    try {
      $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
      if ($response.StatusCode -lt 500) { return }
    } catch {}
    [System.Windows.Forms.Application]::DoEvents()
    Start-Sleep -Milliseconds 400
  }
  throw 'TIMEOUT'
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'SmartPark'
$form.Size = New-Object System.Drawing.Size(420, 280)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'None'
$form.BackColor = [System.Drawing.Color]::FromArgb(30, 42, 50)
$form.TopMost = $true
try {
  if (Test-Path $icon) {
    $form.Icon = New-Object System.Drawing.Icon $icon
  }
} catch {}

$mark = New-Object System.Windows.Forms.Label
$mark.Text = 'SP'
$mark.ForeColor = [System.Drawing.Color]::White
$mark.BackColor = [System.Drawing.Color]::FromArgb(201, 106, 56)
$mark.Font = New-Object System.Drawing.Font -ArgumentList @('Segoe UI', 16, [System.Drawing.FontStyle]::Bold)
$mark.Size = New-Object System.Drawing.Size(64, 64)
$mark.Location = New-Object System.Drawing.Point(178, 48)
$mark.TextAlign = 'MiddleCenter'
$form.Controls.Add($mark)

$title = New-Object System.Windows.Forms.Label
$title.Text = 'SmartPark'
$title.ForeColor = [System.Drawing.Color]::White
$title.Font = New-Object System.Drawing.Font -ArgumentList @('Segoe UI', 18, [System.Drawing.FontStyle]::Bold)
$title.AutoSize = $true
$title.Location = New-Object System.Drawing.Point(148, 128)
$form.Controls.Add($title)

$status = New-Object System.Windows.Forms.Label
$status.Text = 'Starting...'
$status.ForeColor = [System.Drawing.Color]::FromArgb(183, 196, 188)
$status.Font = New-Object System.Drawing.Font -ArgumentList @('Segoe UI', 10)
$status.AutoSize = $false
$status.Size = New-Object System.Drawing.Size(380, 28)
$status.Location = New-Object System.Drawing.Point(20, 178)
$status.TextAlign = 'MiddleCenter'
$form.Controls.Add($status)

$form.Show()
[System.Windows.Forms.Application]::DoEvents()

$backend = $null
$browserProc = $null
try {
  if (-not (Test-Path $node)) { throw "Node not found: $node" }
  $status.Text = 'Starting server...'
  [System.Windows.Forms.Application]::DoEvents()
  Write-Log 'starting backend'
  $backend = Start-Process -FilePath $node -ArgumentList @($backendScript) -WorkingDirectory $root -WindowStyle Hidden -PassThru
  Wait-Url $appUrl 180000
  $status.Text = 'Opening window...'
  [System.Windows.Forms.Application]::DoEvents()

  $browser = Find-Browser
  if (-not $browser) { throw 'Microsoft Edge or Google Chrome not found' }
  if (Test-Path $profileDir) {
    Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue
  }
  New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
  $browserArgs = @(
    "--app=http://127.0.0.1:3000/login",
    "--user-data-dir=$profileDir",
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-session-crashed-bubble',
    '--new-window',
    '--window-size=1360,860'
  )
  $browserProc = Start-Process -FilePath $browser -ArgumentList $browserArgs -PassThru
  Write-Log ("browser pid {0} path {1}" -f $browserProc.Id, $browser)
  $form.Hide()
  Start-Sleep -Seconds 2
  if (-not $browserProc.HasExited) {
    $browserProc.WaitForExit()
  }
  do {
    Start-Sleep -Seconds 1
    $alive = @()
    try {
      $alive = @(Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe' or Name = 'chrome.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir) })
    } catch {}
  } while ($alive.Count -gt 0)
} catch {
  Write-Log $_
  [System.Windows.Forms.MessageBox]::Show("$_", 'SmartPark', 'OK', 'Error') | Out-Null
} finally {
  if ($backend -and -not $backend.HasExited) {
    Start-Process -FilePath 'taskkill.exe' -ArgumentList @('/PID', "$($backend.Id)", '/T', '/F') -WindowStyle Hidden -Wait | Out-Null
  }
  $form.Close()
}
`.trimStart();

fs.writeFileSync(dest, `\uFEFF${script}`, 'utf8');
console.log('Wrote', dest);
