<#
.SYNOPSIS
    Safely fetch upstream Plane releases and merge a target ref/tag into pro-main.
.DESCRIPTION
    1. Ensures working tree is clean and `upstream` remote exists.
    2. Fetches `upstream` branches and tags.
    3. Fast-forwards the local `preview` mirror branch without adding any Pro commits to it.
    4. Merges the selected upstream tag (recommended) or `upstream/preview` into `pro-main`.
.EXAMPLE
    .\pro\tools\sync-upstream.ps1 -TargetRef v1.5.2
.EXAMPLE
    .\pro\tools\sync-upstream.ps1 -TargetRef upstream/preview -DryRun
#>
[CmdletBinding()]
param(
    [string]$TargetRef = "upstream/preview",
    [string]$ProBranch = "pro-main",
    [string]$MirrorBranch = "preview",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$status = & git status --porcelain
if ($status) {
    throw "Working tree has uncommitted changes. Commit or stash them before syncing upstream."
}

$remotes = & git remote
if ($remotes -notcontains "upstream") {
    Write-Host "Adding upstream remote https://github.com/makeplane/plane.git..." -ForegroundColor Cyan
    if (-not $DryRun) {
        & git remote add upstream https://github.com/makeplane/plane.git
    }
}

Write-Host "==> Fetching upstream branches and tags..." -ForegroundColor Cyan
if (-not $DryRun) {
    & git fetch upstream --tags
    if ($LASTEXITCODE -ne 0) { throw "git fetch upstream failed." }
}

Write-Host "==> Fast-forwarding mirror branch '$MirrorBranch' -> upstream/preview..." -ForegroundColor Cyan
if (-not $DryRun) {
    & git checkout $MirrorBranch
    if ($LASTEXITCODE -ne 0) { throw "Failed to checkout $MirrorBranch." }
    & git merge --ff-only upstream/preview
    if ($LASTEXITCODE -ne 0) {
        throw "'$MirrorBranch' cannot be fast-forwarded. Keep '$MirrorBranch' strictly clean of Pro commits."
    }
}

Write-Host "==> Switching to '$ProBranch' and merging '$TargetRef'..." -ForegroundColor Cyan
if ($DryRun) {
    Write-Host "[DryRun] git checkout $ProBranch" -ForegroundColor Yellow
    Write-Host "[DryRun] git merge --no-ff $TargetRef" -ForegroundColor Yellow
    exit 0
}

& git checkout $ProBranch
if ($LASTEXITCODE -ne 0) { throw "Failed to checkout $ProBranch." }

& git merge --no-ff $TargetRef
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Merge paused with conflicts. Recommended conflict resolution tips:" -ForegroundColor Yellow
    Write-Host "  - pnpm-lock.yaml : git checkout --theirs pnpm-lock.yaml && pnpm install"
    Write-Host "  - apps/api/uv.lock : git checkout --theirs apps/api/uv.lock && (cd apps/api && uv lock)"
    Write-Host "  - Core glue files : keep the 1-3 line ProSlot / RootStore / extendedRoutes hooks"
    Write-Host "After resolving, run: .\pro\tools\audit-core-diff.ps1"
    exit 1
}

Write-Host "==> Merge succeeded! Running core diff audit..." -ForegroundColor Green
& (Join-Path $PSScriptRoot "audit-core-diff.ps1") -BaseRef $MirrorBranch
