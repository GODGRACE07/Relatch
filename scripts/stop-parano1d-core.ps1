# Stop only the Parano1d Core process created by setup-parano1d-core.ps1.
$ErrorActionPreference = "Stop"
$Version = "2.1.0"
$PidPath = Join-Path $env:LOCALAPPDATA "Relatch\Parano1d-Core-v$Version\parano1d.pid"
if (-not (Test-Path $PidPath)) {
    Write-Host "No Relatch-managed Parano1d PID file was found."
    exit 0
}
$SavedPid = 0
[int]::TryParse((Get-Content -Raw -LiteralPath $PidPath).Trim(), [ref]$SavedPid) | Out-Null
if ($SavedPid -le 0) {
    Remove-Item -LiteralPath $PidPath -Force
    Write-Host "Invalid PID file removed."
    exit 0
}
$Process = Get-Process -Id $SavedPid -ErrorAction SilentlyContinue
if ($Process) {
    if ($Process.ProcessName -ne "parano1d") {
        throw "PID $SavedPid is not a parano1d process. Refusing to stop it."
    }
    Stop-Process -Id $SavedPid
    Write-Host "Stopped Relatch-managed Parano1d Core (PID $SavedPid)." -ForegroundColor Green
} else {
    Write-Host "The recorded Parano1d process is already stopped."
}
Remove-Item -LiteralPath $PidPath -Force -ErrorAction SilentlyContinue
