<#
.SYNOPSIS
    远程启动 Plane 服务栈（支持交互式选择或通过 -Target 指定一台/多台目标机）。
.EXAMPLE
    .\start.cmd
    交互选择目标机器并启动。
.EXAMPLE
    .\start.cmd -Target 115
.EXAMPLE
    .\start.cmd -ListTargets
#>
[CmdletBinding()]
param(
    [string[]]$Target,
    [switch]$SkipHealthCheck,
    [switch]$DryRun,
    [switch]$ListTargets
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if ($ListTargets) {
    Show-ConfiguredTargets
    exit 0
}

$selected = Resolve-TargetSelection -Target $Target -ActionLabel '启动'
if (-not $selected -or $selected.Count -eq 0) {
    Write-Host '已取消。' -ForegroundColor Yellow
    exit 0
}

foreach ($t in $selected) {
    Write-Section "启动目标：$($t.Key) - $($t.Name)"
    $remoteDir = $t.RemoteDir

    if ($DryRun) {
        Write-Host "[DryRun] Target : $(Format-TargetSummary -Entry $t)" -ForegroundColor Yellow
        Write-Host "[DryRun] Mode   : $($t.Mode)" -ForegroundColor Yellow
        Write-Host "[DryRun] Dir    : $remoteDir" -ForegroundColor Yellow
        Write-Host "[DryRun] Action : docker compose -f $($script:ComposeFileName) --env-file .env up -d --pull never" -ForegroundColor Yellow
        continue
    }

    if ($t.Mode -eq 'windows-docker') {
        Ensure-RemoteWindowsDockerDetached -TargetConfig $t
        $startScript = @"
`$ErrorActionPreference = "Continue"
Set-Location "$remoteDir"
if (-not (Test-Path "$($script:ComposeFileName)") -or -not (Test-Path ".env")) {
    Write-Error "缺少 $($script:ComposeFileName) 或 .env，请先执行 deploy.cmd -Target $($t.Key)"
    exit 1
}
& docker compose -f "$($script:ComposeFileName)" --env-file .env up -d --pull never
if (`$LASTEXITCODE -ne 0) { exit `$LASTEXITCODE }
& docker compose -f "$($script:ComposeFileName)" ps -a
"@
        Invoke-RemotePowerShell -TargetConfig $t -Script $startScript | Out-Null
    } elseif ($t.Mode -eq 'linux-docker') {
        $sudoPrefix = if ($t.UseSudo) { 'sudo ' } else { '' }
        $startBash = @"
set -e
cd "$remoteDir"
if [ ! -f "$($script:ComposeFileName)" ] || [ ! -f ".env" ]; then
    echo "Missing $($script:ComposeFileName) or .env in $remoteDir. Run deploy first." >&2
    exit 1
fi
${sudoPrefix}docker compose -f "$($script:ComposeFileName)" --env-file .env up -d --pull never
${sudoPrefix}docker compose -f "$($script:ComposeFileName)" ps -a
"@
        Invoke-RemoteBash -TargetConfig $t -Script $startBash | Out-Null
    } else {
        throw "不支持的部署模式：$($t.Mode)"
    }

    if (-not $SkipHealthCheck) {
        Wait-PlaneHealth -TargetConfig $t
    }

    $url = if ($t.HealthUrl) { $t.HealthUrl } else { "http://$($t.Host):$($t.HttpPort)" }
    Write-Host "`n[$($t.Key)] Plane 已启动：$url/" -ForegroundColor Green
}
