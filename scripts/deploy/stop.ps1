<#
.SYNOPSIS
    远程停止 Plane 服务栈（支持交互式选择或通过 -Target 指定一台/多台目标机）。
.DESCRIPTION
    默认保留 PostgreSQL、Redis、RabbitMQ、MinIO 数据卷。
    传入 -RemoveVolumes 可同时删除数据卷；Windows 目标传入 -StopDockerDesktop 可同时关闭 Docker Desktop。
.EXAMPLE
    .\stop.cmd
.EXAMPLE
    .\stop.cmd -Target 115
.EXAMPLE
    .\stop.cmd -Target 115 -StopDockerDesktop
#>
[CmdletBinding()]
param(
    [string[]]$Target,
    [switch]$RemoveVolumes,
    [switch]$StopDockerDesktop,
    [switch]$DryRun,
    [switch]$ListTargets
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if ($ListTargets) {
    Show-ConfiguredTargets
    exit 0
}

$selected = Resolve-TargetSelection -Target $Target -ActionLabel '停止'
if (-not $selected -or $selected.Count -eq 0) {
    Write-Host '已取消。' -ForegroundColor Yellow
    exit 0
}

$downFlags = if ($RemoveVolumes) { 'down -v' } else { 'down' }
if ($RemoveVolumes) {
    Write-Warning '已启用 -RemoveVolumes：PostgreSQL、Redis、RabbitMQ、MinIO 数据卷将被删除！'
}

foreach ($t in $selected) {
    Write-Section "停止目标：$($t.Key) - $($t.Name)"
    $remoteDir = $t.RemoteDir

    if ($DryRun) {
        Write-Host "[DryRun] Target : $(Format-TargetSummary -Entry $t)" -ForegroundColor Yellow
        Write-Host "[DryRun] Action : docker compose -f $($script:ComposeFileName) $downFlags" -ForegroundColor Yellow
        if ($StopDockerDesktop -and $t.Mode -eq 'windows-docker') {
            Write-Host '[DryRun] Extra  : docker desktop stop' -ForegroundColor Yellow
        }
        continue
    }

    if ($t.Mode -eq 'windows-docker') {
        $stopScript = @"
`$ErrorActionPreference = "Continue"
`$v = & docker info --format "{{.ServerVersion}}" 2>`$null
if (`$LASTEXITCODE -ne 0 -or -not `$v) {
    Write-Host "Remote Docker Desktop is already stopped."
    exit 0
}
Set-Location "$remoteDir"
if (Test-Path "$($script:ComposeFileName)") {
    & docker compose -f "$($script:ComposeFileName)" $downFlags
    if (`$LASTEXITCODE -ne 0) { exit `$LASTEXITCODE }
} else {
    Write-Warning "未找到 $($script:ComposeFileName)：$remoteDir"
}
"@
        if ($StopDockerDesktop) {
            $stopScript += @'

Write-Host "Stopping remote Docker Desktop..."
& docker desktop stop
'@
        }
        Invoke-RemotePowerShell -TargetConfig $t -Script $stopScript | Out-Null
    } elseif ($t.Mode -eq 'linux-docker') {
        $sudoPrefix = if ($t.UseSudo) { 'sudo ' } else { '' }
        $stopBash = @"
set -e
cd "$remoteDir"
if [ -f "$($script:ComposeFileName)" ]; then
    ${sudoPrefix}docker compose -f "$($script:ComposeFileName)" $downFlags
else
    echo "Compose file not found in $remoteDir" >&2
fi
"@
        Invoke-RemoteBash -TargetConfig $t -Script $stopBash | Out-Null
    } else {
        throw "不支持的部署模式：$($t.Mode)"
    }

    Write-Host "[$($t.Key)] Plane 服务已停止。" -ForegroundColor Green
}
