# Registers a Task Scheduler task that starts the exhibit whenever this
# Windows user logs on (docs/exhibit-setup.md). Run it once, in PowerShell,
# logged in as the exhibit user:
#
#   powershell -ExecutionPolicy Bypass -File ops\windows\install-task.ps1
#
# To remove the task: Unregister-ScheduledTask -TaskName "BLSC exhibit"
param([string]$TaskName = "BLSC exhibit")

$script = Join-Path $PSScriptRoot "start-exhibit.cmd"
# "start /min" opens the exhibit's console window minimised, behind the kiosk browser.
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c start `"BLSC exhibit`" /min `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
# No time limit, and keep running on battery (a laptop used as the workstation).
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger `
  -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "Task '$TaskName' registered: the exhibit starts when $env:USERNAME logs on."
