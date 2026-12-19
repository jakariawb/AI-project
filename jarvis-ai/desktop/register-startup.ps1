param(
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$StartupDir = [Environment]::GetFolderPath('Startup')
$ShortcutPath = Join-Path $StartupDir 'NEXUS AI.lnk'
$DesktopDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ElectronExe = Join-Path $DesktopDir 'node_modules\electron\dist\electron.exe'

if ($Remove) {
  if (Test-Path $ShortcutPath) {
    Remove-Item $ShortcutPath -Force
    Write-Host "Removed NEXUS AI startup shortcut: $ShortcutPath"
  } else {
    Write-Host "No startup shortcut found at: $ShortcutPath"
  }
  exit 0
}

if (-not (Test-Path $ElectronExe)) {
  throw "Electron executable not found at $ElectronExe. Run 'npm install' inside desktop/ first."
}

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $ElectronExe
$Shortcut.Arguments = "`"$DesktopDir`""
$Shortcut.WorkingDirectory = $DesktopDir
$Shortcut.Description = 'NEXUS AI Personal Voice Assistant'
$Shortcut.WindowStyle = 1
$Shortcut.Save()

Write-Host "Registered NEXUS AI for Windows login startup at: $ShortcutPath"
