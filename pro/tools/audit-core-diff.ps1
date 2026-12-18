<#
.SYNOPSIS
    Audit how many lines of upstream Plane core files have been modified by Pro glue.
.EXAMPLE
    .\pro\tools\audit-core-diff.ps1
.EXAMPLE
    .\pro\tools\audit-core-diff.ps1 -BaseRef preview -MaxCoreLines 100
#>
[CmdletBinding()]
param(
    [string]$BaseRef = "preview",
    [int]$MaxCoreLines = 120
)

$ErrorActionPreference = "Stop"

# Isolated Pro directories and local-only files excluded from the upstream invasion footprint.
$excludedPaths = @(
    ":!apps/api/plane_pro",
    ":!apps/web/pro",
    ":!apps/web/app/routes/pro",
    ":!pro",
    ":!docker-compose.pro.yml",
    ":!docker-compose-local.pro.yml",
    ":!scripts",
    ":!services",
    ":!deploy.cmd",
    ":!start.cmd",
    ":!stop.cmd",
    ":!.gitignore"
)

Write-Host "==> Auditing upstream core diff against '$BaseRef'..." -ForegroundColor Cyan

# Check committed + working tree changes against BaseRef
$statOutput = & git diff $BaseRef --stat -- . @excludedPaths
if ($LASTEXITCODE -ne 0) {
    throw "git diff failed for base ref '$BaseRef'."
}

if (-not $statOutput) {
    Write-Host "Zero upstream core files modified." -ForegroundColor Green
    exit 0
}

Write-Host ($statOutput -join "`n")

$numstat = & git diff $BaseRef --numstat -- . @excludedPaths
$totalChanged = 0
$forbiddenHits = @()

foreach ($line in $numstat) {
    if (-not $line) { continue }
    $parts = $line -split "`t"
    if ($parts.Length -lt 3) { continue }
    $added = if ($parts[0] -eq "-") { 0 } else { [int]$parts[0] }
    $deleted = if ($parts[1] -eq "-") { 0 } else { [int]$parts[1] }
    $file = $parts[2]
    $totalChanged += ($added + $deleted)

    if ($file -eq "apps/api/migrations_lockfile.txt" -or
        $file -like "apps/api/plane/db/migrations/*" -or
        $file -like "apps/api/plane/license/migrations/*" -or
        $file -like "packages/i18n/src/locales/*") {
        $forbiddenHits += $file
    }
}

Write-Host ""
Write-Host "Total upstream core lines changed (add+del): $totalChanged (budget: $MaxCoreLines)" -ForegroundColor Yellow

if ($forbiddenHits.Count -gt 0) {
    Write-Host "WARNING: High-conflict upstream files were modified:" -ForegroundColor Red
    foreach ($hit in $forbiddenHits) {
        Write-Host "  - $hit" -ForegroundColor Red
    }
    exit 2
}

if ($totalChanged -gt $MaxCoreLines) {
    Write-Host "WARNING: Core diff ($totalChanged lines) exceeded budget ($MaxCoreLines lines). Refactor logic into plane_pro / apps/web/pro." -ForegroundColor Red
    exit 1
}

Write-Host "Core invasion footprint is within budget." -ForegroundColor Green
