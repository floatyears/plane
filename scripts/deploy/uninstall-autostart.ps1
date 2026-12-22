<#
.SYNOPSIS
    移除目标机器上的 Plane 开机自启配置（Windows 计划任务或 Linux systemd 服务）。
.EXAMPLE
    .\scripts\deploy\uninstall-autostart.ps1 -Target 115
#>
[CmdletBinding()]
param(
    [string[]]$Target,
    [switch]$DryRun,
    [switch]$ListTargets
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if ($ListTargets) {
    Show-ConfiguredTargets
    exit 0
}

$selected = Resolve-TargetSelection -Target $Target -ActionLabel '取消开机自启'
if (-not $selected -or $selected.Count -eq 0) {
    Write-Host '已取消。' -ForegroundColor Yellow
    exit 0
}

foreach ($t in $selected) {
    Write-Section "取消开机自启：$($t.Key) - $($t.Name)"
    $taskName = if ($t.AutoStartName) { $t.AutoStartName } else { 'PlaneAutoStart' }

    if ($DryRun) {
        Write-Host "[DryRun] Target : $(Format-TargetSummary -Entry $t)" -ForegroundColor Yellow
        Write-Host "[DryRun] Remove : $taskName" -ForegroundColor Yellow
        continue
    }

    if ($t.Mode -eq 'windows-docker') {
        $uninstallScript = @"
`$ErrorActionPreference = "Continue"
`$existing = Get-ScheduledTask -TaskName "$taskName" -ErrorAction SilentlyContinue
if (`$existing) {
    Unregister-ScheduledTask -TaskName "$taskName" -Confirm:`$false
    Write-Host "Removed Scheduled Task: $taskName"
} else {
    Write-Host "Scheduled Task '$taskName' does not exist."
}
"@
        Invoke-RemotePowerShell -TargetConfig $t -Script $uninstallScript | Out-Null
    } elseif ($t.Mode -eq 'linux-docker') {
        $sudoPrefix = if ($t.UseSudo) { 'sudo ' } else { '' }
        $unitName = "$taskName.service"
        $uninstallBash = @"
set -e
${sudoPrefix}systemctl disable "$unitName" 2>/dev/null || true
${sudoPrefix}rm -f "/etc/systemd/system/$unitName"
${sudoPrefix}systemctl daemon-reload
echo "Removed systemd service: $unitName"
"@
        Invoke-RemoteBash -TargetConfig $t -Script $uninstallBash | Out-Null
    } else {
        throw "不支持的部署模式：$($t.Mode)"
    }

    Write-Host "[$($t.Key)] 已移除开机自启配置。" -ForegroundColor Green
}
