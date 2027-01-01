# Relatch helper for Windows PowerShell 5.1.
# Installs official Parano1d Core v2.1.0 if no local node already answers on 127.0.0.1:9601.
# It never configures a public RPC listener and never creates/funds a wallet transaction.

$ErrorActionPreference = "Stop"

$Version = "2.1.0"
$AssetName = "parano1d-core-v2.1.0-windows-x86_64.zip"
$DownloadUrl = "https://github.com/ignotusnemo/parano1d/releases/download/v2.1.0/$AssetName"
$ExpectedSha256 = "5c6064842904990608680eae863ba7684e602d1c265e68fcc5d39bbf3aac0bc6"
$Root = Join-Path $env:LOCALAPPDATA "Relatch\Parano1d-Core-v$Version"
$ArchiveDir = Join-Path $Root "downloads"
$ExtractDir = Join-Path $Root "core"
$DataDir = Join-Path $Root "data"
$LogDir = Join-Path $Root "logs"
$PidPath = Join-Path $Root "parano1d.pid"

function Test-Parano1dRpc {
    try {
        $body = '{"jsonrpc":"2.0","id":1,"method":"paranoid_getNodeStatus","params":[]}'
        $result = Invoke-RestMethod -Uri "http://127.0.0.1:9601" -Method Post -ContentType "application/json" -Body $body -TimeoutSec 3
        return ($null -ne $result.result)
    } catch {
        return $false
    }
}

if (Test-Parano1dRpc) {
    Write-Host "A Parano1d node is already answering on 127.0.0.1:9601." -ForegroundColor Green
    Write-Host "No second node was started. Continue with: npm run integration:node"
    exit 0
}

New-Item -ItemType Directory -Force -Path $Root,$ArchiveDir,$ExtractDir,$DataDir,$LogDir | Out-Null
$ArchivePath = Join-Path $ArchiveDir $AssetName

if (-not (Test-Path $ArchivePath)) {
    Write-Host "Downloading official Parano1d Core v$Version (about 106 MB)..." -ForegroundColor Cyan
    Invoke-WebRequest -UseBasicParsing -Uri $DownloadUrl -OutFile $ArchivePath
}

$ActualSha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $ArchivePath).Hash.ToLowerInvariant()
if ($ActualSha256 -ne $ExpectedSha256) {
    Remove-Item -LiteralPath $ArchivePath -Force
    throw "Parano1d Core checksum mismatch. The downloaded file was deleted."
}
Write-Host "Official Core archive checksum verified." -ForegroundColor Green

$ExistingExe = Get-ChildItem -LiteralPath $ExtractDir -Filter "parano1d.exe" -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $ExistingExe) {
    Expand-Archive -LiteralPath $ArchivePath -DestinationPath $ExtractDir -Force
    $ExistingExe = Get-ChildItem -LiteralPath $ExtractDir -Filter "parano1d.exe" -File -Recurse | Select-Object -First 1
}
if (-not $ExistingExe) {
    throw "The verified Core archive did not contain parano1d.exe. No node was started."
}

Write-Host "Checking local hardware compatibility..."
& $ExistingExe.FullName --check-hardware
if ($LASTEXITCODE -ne 0) {
    throw "Parano1d hardware preflight failed. Review the output above."
}

$Stdout = Join-Path $LogDir "parano1d-node.stdout.log"
$Stderr = Join-Path $LogDir "parano1d-node.stderr.log"
$Arguments = '--mode node --data-dir "' + $DataDir + '" --rpc-listen "127.0.0.1:9601" --p2p-listen "127.0.0.1:9600" --log info'

Write-Host "Starting an ordinary node (no mining) with loopback-only RPC..." -ForegroundColor Cyan
$Process = Start-Process -FilePath $ExistingExe.FullName -ArgumentList $Arguments -WorkingDirectory $DataDir -WindowStyle Hidden -PassThru -RedirectStandardOutput $Stdout -RedirectStandardError $Stderr
Set-Content -LiteralPath $PidPath -Value $Process.Id -Encoding ASCII

$Deadline = (Get-Date).AddSeconds(60)
$Ready = $false
while ((Get-Date) -lt $Deadline) {
    Start-Sleep -Seconds 2
    if ($Process.HasExited) {
        throw "Parano1d stopped during startup. See $Stderr and $Stdout"
    }
    if (Test-Parano1dRpc) {
        $Ready = $true
        break
    }
}

if (-not $Ready) {
    Write-Warning "The daemon did not answer within 60 seconds. It may still be starting."
    Write-Host "Check logs: $Stdout and $Stderr"
    Write-Host "Do not expose port 9601. Keep RPC bound to 127.0.0.1."
    exit 1
}

Write-Host ""
Write-Host "Parano1d Core is running." -ForegroundColor Green
Write-Host "RPC:      http://127.0.0.1:9601 (loopback only)"
Write-Host "Data:     $DataDir"
Write-Host "Logs:     $LogDir"
Write-Host "PID:      $($Process.Id)"
Write-Host ""
Write-Host "The first synchronization may take time. This process does not mine or spend NOID."
Write-Host "When the node reports synced=true, run: npm run integration:node"
Write-Host "To stop only the node started by this helper, run: .\scripts\stop-parano1d-core.ps1"
