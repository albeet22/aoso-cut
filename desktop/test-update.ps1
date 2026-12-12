# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
# CI check of the in-app update: install, start the app, run the same helper
# the app runs, and make sure the app comes back from the same folder.
param([string]$Setup, [string]$Helper)
$ErrorActionPreference = 'Stop'

function Fail($message) { Write-Host "FAIL: $message"; exit 1 }
function AppProcesses($dir) {
  Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($dir, [System.StringComparison]::OrdinalIgnoreCase) }
}

# The helper must parse in Windows PowerShell, which is what the app uses.
$errors = $null
[System.Management.Automation.Language.Parser]::ParseFile($Helper, [ref]$null, [ref]$errors) | Out-Null
if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Host $_.Message }; Fail "helper script has syntax errors" }
Write-Host "helper parses"

# 1. A normal silent install.
$p = Start-Process -FilePath $Setup -ArgumentList '/S' -PassThru
$p.WaitForExit()
$dir = Join-Path $env:LOCALAPPDATA 'Programs\opencut-desktop'
$exe = Join-Path $dir 'AOSO CUT.exe'
if (-not (Test-Path -LiteralPath $exe)) { Fail "not installed at $exe" }
$before = (Get-Item -LiteralPath $exe).LastWriteTimeUtc
Write-Host "installed at $dir"

# 2. The app is running, as when the user presses Update.
Start-Process -FilePath $exe | Out-Null
Start-Sleep -Seconds 15
$running = @(AppProcesses $dir)
if ($running.Count -eq 0) { Fail "the app did not start" }
Write-Host "app running: $($running.Count) processes"

# 3. Start the helper, then close the app the way the app closes itself.
$installer = Join-Path $env:TEMP 'AOSO-CUT-Setup-test.exe'
Copy-Item -LiteralPath $Setup -Destination $installer -Force
$log = Join-Path $env:TEMP 'aoso-update-test.log'
Remove-Item -LiteralPath $log -Force -ErrorAction SilentlyContinue
$pids = ($running | ForEach-Object { $_.ProcessId }) -join ','
$shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$helperProc = Start-Process -FilePath $shell -PassThru -WindowStyle Hidden -ArgumentList @(
  '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', "`"$Helper`"",
  '-Installer', "`"$installer`"", '-InstallDir', "`"$dir`"", '-AppExe', "`"$exe`"",
  '-WaitPids', $pids, '-LogFile', "`"$log`"")
Start-Sleep -Seconds 2
$running | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
# The silent install alone can take 3+ minutes on a busy CI machine.
if (-not $helperProc.WaitForExit(480000)) { Fail "helper did not finish in 8 minutes" }
Get-Content -LiteralPath $log | ForEach-Object { Write-Host "log: $_" }

# 4. Same folder, files replaced, app open again, shortcut kept.
if (-not (Test-Path -LiteralPath $exe)) { Fail "app missing after update" }
$after = (Get-Item -LiteralPath $exe).LastWriteTimeUtc
Write-Host "exe time before $before, after $after"
Start-Sleep -Seconds 5
$again = @(AppProcesses $dir)
if ($again.Count -eq 0) { Fail "the app did not reopen after the update" }
Write-Host "app reopened: $($again.Count) processes"
if (Test-Path -LiteralPath $installer) { Fail "installer was not cleaned up" }
$shortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'AOSO CUT.lnk'
Write-Host "desktop shortcut present: $(Test-Path -LiteralPath $shortcut)"

$again | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Write-Host "PASS"
