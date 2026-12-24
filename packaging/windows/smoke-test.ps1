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
  Write-Host "ok: $what"
}
function Install([string]$extra) {
  $log = Join-Path $env:TEMP "install.log"
  $setup = Start-Process $Installer "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=`"$log`" $extra" -Wait -PassThru
  if ($setup.ExitCode -ne 0) { Get-Content $log -Tail 40 }
  Check "the installer finished" ($setup.ExitCode -eq 0)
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
  $test = Start-Process "$app\runtime\node.exe" "`"$PSScriptRoot\..\smoke-test.mjs`" `"$quoted`" $step" -NoNewWindow -Wait -PassThru
  Check "the arcade works ($step)" ($test.ExitCode -eq 0)
}

try {
  Install "/PASSWORD=`"smoke #1 test`""
  # A command line can't carry quote marks reliably, so put the harder password in by hand.
  $settings = Join-Path $data "exhibit.env"
  Check "the installer saved the password" ((Get-Content $settings) -contains "PANEL_PASSWORD='smoke #1 test'")
  (Get-Content $settings) -replace "^PANEL_PASSWORD=.*", "PANEL_PASSWORD='$password'" | Set-Content $settings -Encoding ascii
  Check "there is a desktop shortcut" (Test-Path (Join-Path $env:PUBLIC "Desktop\$name.lnk"))
  Check "phones are let through the firewall" ((Get-NetFirewallRule -DisplayName $name).Enabled -eq "True")
  & "$app\runtime\python\python.exe" -c "import cv2, numpy; print('OpenCV', cv2.__version__)"
  Check "OpenCV loads" ($LASTEXITCODE -eq 0)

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
  $close = Start-Process "$app\close.cmd" -Wait -PassThru -WindowStyle Hidden
  Check "the Start menu's Close works" ($close.ExitCode -eq 0)
  WaitUntilClosed "nothing is left running after the Start menu's Close"

  Start-Process "$app\unins000.exe" "/VERYSILENT /SUPPRESSMSGBOXES" -Wait
  for ($i = 0; $i -lt 40 -and (Test-Path "$app\runtime"); $i++) { Start-Sleep -Milliseconds 500 }
  Get-ChildItem $app -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 20 | ForEach-Object { Write-Host "left behind: $($_.FullName)" }
  Check "uninstalling removed the program" (-not (Test-Path "$app\runtime"))
  Check "uninstalling kept the settings" (Test-Path $settings)
} catch {
  Get-ChildItem (Join-Path $data "logs") -Filter *.log -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Host "--- $($_.Name)"; Get-Content $_.FullName -Tail 40
  }
  throw
}
