#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$WebsiteOrigin
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

try {
    $originUri = [Uri]$WebsiteOrigin.TrimEnd("/")
}
catch {
    throw "WebsiteOrigin must be the exact HTTPS origin of your deployed Relatch site."
}

if (-not $originUri.IsAbsoluteUri -or $originUri.Scheme -ne "https" -or
    $originUri.GetLeftPart([System.UriPartial]::Authority) -ne $WebsiteOrigin.TrimEnd("/")) {
    throw "WebsiteOrigin must be an HTTPS origin only, for example https://relatch.pages.dev. Do not include a path."
}

$nodeCommand = Get-Command node.exe -ErrorAction Stop
$npmCommand = Get-Command npm.cmd -ErrorAction Stop
$rpcUrl = "http://127.0.0.1:9601"

Write-Host "Checking the local Parano1d contract protocol..."
$protocolBody = '{"jsonrpc":"2.0","id":1,"method":"paranoid_getContractProtocol","params":[]}'
$protocolResponse = Invoke-RestMethod -Uri $rpcUrl -Method Post -ContentType "application/json" -Body $protocolBody -TimeoutSec 10
$abiVersion = [int]$protocolResponse.result.abi_version
if ($abiVersion -ne 3) {
    throw "This Companion requires contract ABI 3. The local node reports ABI $abiVersion."
}

$statusBody = '{"jsonrpc":"2.0","id":2,"method":"paranoid_getNodeStatus","params":[]}'
$statusResponse = Invoke-RestMethod -Uri $rpcUrl -Method Post -ContentType "application/json" -Body $statusBody -TimeoutSec 10
if ($statusResponse.error) {
    throw "The local Parano1d node status check failed: $($statusResponse.error.message)"
}

if ($statusResponse.result.synced -eq $true) {
    Write-Host "Parano1d ABI 3 node is synchronized." -ForegroundColor Green
}
else {
    Write-Warning "The node is connected but not synchronized. Current State and canonical receipt checks will remain unavailable until it syncs."
}

$dependency = Join-Path $root "node_modules\lossless-json"
if (-not (Test-Path -LiteralPath $dependency)) {
    Write-Host "Installing Relatch dependencies..."
    Push-Location $root
    try {
        & $npmCommand.Source install
        if ($LASTEXITCODE -ne 0) {
            throw "npm install failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }
}

$env:PARANO1D_RPC_URL = $rpcUrl
$env:RELATCH_ALLOWED_ORIGINS = $originUri.GetLeftPart([System.UriPartial]::Authority)

Write-Host ""
Write-Host "Starting the Relatch local Companion..." -ForegroundColor Cyan
Write-Host "Website origin: $($env:RELATCH_ALLOWED_ORIGINS)"
Write-Host "Bridge: http://127.0.0.1:8787"
Write-Host "Node RPC remains private at http://127.0.0.1:9601."
Write-Host "In Relatch Settings, select Use this device or test http://127.0.0.1:8787."
Write-Host "Allow the browser's local-network permission for your Relatch website if prompted."
Write-Host "Keep this terminal and the Parano1d node running. Press Ctrl+C to stop the Companion."
Write-Host ""

Push-Location $root
try {
    & $npmCommand.Source run bridge
    if ($LASTEXITCODE -ne 0) {
        throw "Relatch Companion exited with code $LASTEXITCODE."
    }
}
finally {
    Pop-Location
}
