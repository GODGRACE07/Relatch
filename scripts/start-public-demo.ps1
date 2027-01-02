#requires -Version 5.1
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$node = Get-Command node.exe -ErrorAction Stop
$tailscale = Get-Command tailscale.exe -ErrorAction SilentlyContinue

if (-not $tailscale) {
    $candidates = @(
        (Join-Path $env:ProgramFiles "Tailscale IPN\tailscale.exe"),
        (Join-Path $env:ProgramFiles "Tailscale\tailscale.exe")
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            $tailscale = [pscustomobject]@{ Source = $candidate }
            break
        }
    }
}
if (-not $tailscale) {
    throw "Tailscale CLI was not found. Install Tailscale for Windows, sign in, then run this script again: https://tailscale.com/download/windows"
}

$dependency = Join-Path $root "node_modules\lossless-json"
if (-not (Test-Path -LiteralPath $dependency)) {
    Write-Host "Installing Relatch dependencies..."
    Push-Location $root
    try {
        & npm.cmd install
        if ($LASTEXITCODE -ne 0) {
            throw "npm install failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }
}

$logDirectory = Join-Path $env:TEMP "Relatch-public-api"
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$stdoutPath = Join-Path $logDirectory "gateway.stdout.log"
$stderrPath = Join-Path $logDirectory "gateway.stderr.log"
Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue

$env:PARANO1D_RPC_URL = "http://127.0.0.1:9601"
$apiProcess = $null

try {
    Write-Host "Starting the private bridge and restricted public API gateway..."
    $startParameters = @{
        FilePath = $node.Source
        ArgumentList = @("bridge/public-server.mjs")
        WorkingDirectory = $root
        WindowStyle = "Hidden"
        RedirectStandardOutput = $stdoutPath
        RedirectStandardError = $stderrPath
        PassThru = $true
    }
    $apiProcess = Start-Process @startParameters

    $ready = $false
    $lastHealth = $null
    for ($attempt = 0; $attempt -lt 45; $attempt++) {
        Start-Sleep -Seconds 1
        if ($apiProcess.HasExited) {
            $details = ""
            if (Test-Path -LiteralPath $stderrPath) {
                $details = Get-Content -LiteralPath $stderrPath -Raw -ErrorAction SilentlyContinue
            }
            throw "Relatch public API exited during startup. $details"
        }
        try {
            $lastHealth = Invoke-RestMethod -Uri "http://127.0.0.1:8790/api/health" -Method Get -TimeoutSec 4
            if ($lastHealth.connected -eq $true -and $lastHealth.node.synced -eq $true -and $lastHealth.node.abiVersion -eq 3) {
                $ready = $true
                break
            }
        }
        catch {
            # The gateway may still be binding its loopback listeners.
        }
    }

    if (-not $ready) {
        $detail = "The Parano1d node must be online and report synced=true."
        if ($lastHealth -and $lastHealth.node) {
            $detail = "Node connected=$($lastHealth.connected), ABI=$($lastHealth.node.abiVersion), synced=$($lastHealth.node.synced), stage=$($lastHealth.node.syncStage). The public demo requires a synchronized ABI 3 node."
        }
        throw "Relatch public API did not become ready. $detail"
    }

    Write-Host "Relatch is connected to a synchronized Parano1d node."
    Write-Host "Starting Tailscale Funnel on public HTTPS port 443, forwarding to the private loopback gateway at 127.0.0.1:8790."
    Write-Host "Copy the exact HTTPS URL shown below for the Render VITE_RELATCH_BRIDGE_URL setting."
    Write-Host "Only the gateway at 127.0.0.1:8790 is exposed. The node RPC (9601) and private bridge (8787) remain private."
    & $tailscale.Source funnel --https=443 http://127.0.0.1:8790
    if ($LASTEXITCODE -ne 0) {
        throw "Tailscale Funnel exited with code $LASTEXITCODE."
    }
}
finally {
    if ($apiProcess -and -not $apiProcess.HasExited) {
        Stop-Process -Id $apiProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
