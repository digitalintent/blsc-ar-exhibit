# Installs the exhibit on a clean Windows computer and uses it like staff do:
# install, start, close, update over the top, close from the Start menu item,
# uninstall. CI runs it before anything is released.
#
#   powershell -File smoke-test.ps1 -Installer path\to\Setup.exe
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = "Stop"

$name = "BIG Little AR Arcade"
$app = Join-Path $env:ProgramFiles $name
$data = Join-Path $env:ProgramData $name
$password = 'smoke #1 "test"'
# There is no camera here. The variable overrides the settings file.
$env:VISION_ARGS = "--source simulated"

function Check([string]$what, [bool]$passed) {
  if (-not $passed) { throw "FAILED: $what" }
  Write-Host "$(Get-Date -Format HH:mm:ss) ok: $what"
}
# Run a program and return its exit code. Nothing here may wait for ever: say
# what hung, and what was running at the time.
function RunFor([int]$seconds, [string]$program, [string]$arguments = " ") {
  $process = Start-Process $program $arguments -NoNewWindow -PassThru
  $null = $process.Handle # or PowerShell forgets the exit code
  if (-not $process.WaitForExit($seconds * 1000)) {
    Get-CimInstance Win32_Process | Sort-Object CreationDate | Select-Object -Last 30 |
      ForEach-Object { Write-Host "running: $($_.ProcessId) (from $($_.ParentProcessId)) $($_.Name) $($_.CommandLine)" }
    throw "FAILED: still running after $seconds s: $program $arguments"
  }
  $process.ExitCode
}
function Install([string]$extra) {
  $log = Join-Path $env:TEMP "install.log"
  try { $code = RunFor 180 $Installer "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=`"$log`" $extra" }
  catch { Get-Content $log -Tail 40 | Write-Host; throw }
  if ($code -ne 0) { Get-Content $log -Tail 40 | Write-Host }
  Check "the installer finished" ($code -eq 0)
}
function Running { @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$app\*" -or $_.CommandLine -like "*$data\kiosk-profile*" }) }
function WaitUntilClosed([string]$what) {
  for ($i = 0; $i -lt 40 -and (Running).Count -gt 0; $i++) { Start-Sleep -Milliseconds 500 }
  Running | ForEach-Object { Write-Host "still running: $($_.CommandLine)" }
  Check $what ((Running).Count -eq 0)
}
function StartArcade { Start-Process (Join-Path $env:PUBLIC "Desktop\$name.lnk") }
function Use([string]$step) {
  # Quoted by hand: PowerShell drops the quote marks inside an argument.
  $quoted = $password.Replace('"', '\"')
  $code = RunFor 240 "$app\runtime\node.exe" "`"$PSScriptRoot\..\smoke-test.mjs`" `"$quoted`" $step"
  Check "the arcade works ($step)" ($code -eq 0)
}

try {
  Install "/PASSWORD=`"smoke #1 test`""
  # A command line can't carry quote marks reliably, so put the harder password in by hand.
  $settings = Join-Path $data "exhibit.env"
  Check "the installer saved the password" ((Get-Content $settings) -contains "PANEL_PASSWORD='smoke #1 test'")
  (Get-Content $settings) -replace "^PANEL_PASSWORD=.*", "PANEL_PASSWORD='$password'" | Set-Content $settings -Encoding ascii
  Check "there is a desktop shortcut" (Test-Path (Join-Path $env:PUBLIC "Desktop\$name.lnk"))
  Check "phones are let through the firewall" ((Get-NetFirewallRule -DisplayName $name).Enabled -eq "True")
  Check "OpenCV loads" ((RunFor 60 "$app\runtime\python\python.exe" "-c `"import cv2, numpy`"") -eq 0)

  # There is no camera here, so give the installer's camera page a list made by hand.
  $cameras = Join-Path $env:TEMP "cameras.txt"
  $listing = Start-Process "$app\runtime\python\python.exe" "-m vision --save-camera-list `"$cameras`"" -WorkingDirectory "$app\vision\src" -NoNewWindow -PassThru
  $null = $listing.Handle
  Check "listing the cameras works" ($listing.WaitForExit(60000) -and $listing.ExitCode -eq 0 -and (Test-Path $cameras))
  [IO.File]::WriteAllText($cameras, "0`tWebcam`r`n1`tCam~ra `"HD`"`r`n".Replace('~', [string][char]0xE9), (New-Object Text.UTF8Encoding $true))
  $code = RunFor 60 "$app\runtime\node.exe" "`"$app\server\dist\choose-camera.mjs`" `"$data`" `"$cameras`" 1"
  $saved = (Get-Content (Join-Path $data "config.json") -Raw -Encoding utf8 | ConvertFrom-Json).settings.camera
  Check "choosing a camera saves it" ($code -eq 0 -and $saved.index -eq 1 -and $saved.name -eq "Cam$([char]0xE9)ra `"HD`"")

  StartArcade
  Use "set"
  WaitUntilClosed "nothing is left running after closing from the panel"

  # Update while it's running: the installer has to close it first.
  StartArcade
  for ($i = 0; $i -lt 60 -and (Running).Count -lt 3; $i++) { Start-Sleep -Milliseconds 500 }
  Check "it started again" ((Running).Count -ge 3)
  Install ""
  WaitUntilClosed "updating closed it"
  Check "the update kept the settings file" ((Get-Content $settings) -contains "PANEL_PASSWORD='$password'")
  StartArcade
  Use "check"
  WaitUntilClosed "nothing is left running after the update"

  StartArcade
  for ($i = 0; $i -lt 60 -and (Running).Count -lt 3; $i++) { Start-Sleep -Milliseconds 500 }
  Check "the Start menu's Close works" ((RunFor 60 "$app\close.cmd") -eq 0)
  WaitUntilClosed "nothing is left running after the Start menu's Close"

  $null = RunFor 120 "$app\unins000.exe" "/VERYSILENT /SUPPRESSMSGBOXES"
  for ($i = 0; $i -lt 120 -and (Test-Path "$app\runtime"); $i++) { Start-Sleep -Milliseconds 500 }
  Get-ChildItem $app -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 20 | ForEach-Object { Write-Host "left behind: $($_.FullName)" }
  Check "uninstalling removed the program" (-not (Test-Path "$app\runtime"))
  Check "uninstalling kept the settings" (Test-Path $settings)
} catch {
  Get-ChildItem (Join-Path $data "logs") -Filter *.log -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Host "--- $($_.Name)"; Get-Content $_.FullName -Tail 40
  }
  throw
}
