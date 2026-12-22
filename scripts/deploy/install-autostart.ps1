<#
.SYNOPSIS
    为目标机器安装或更新 Plane 开机自启（Windows 使用 AtStartup+S4U 计划任务，Linux 使用 systemd 服务）。
.EXAMPLE
    .\scripts\deploy\install-autostart.ps1 -Target 115
.EXAMPLE
    .\scripts\deploy\install-autostart.ps1 -Target 115 -TestNow
#>
[CmdletBinding()]
param(
    [string[]]$Target,
    [int]$DelaySeconds = 30,
    [switch]$TestNow,
    [switch]$DryRun,
    [switch]$ListTargets
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if ($ListTargets) {
    Show-ConfiguredTargets
    exit 0
}

$selected = Resolve-TargetSelection -Target $Target -ActionLabel '配置开机自启'
if (-not $selected -or $selected.Count -eq 0) {
    Write-Host '已取消。' -ForegroundColor Yellow
    exit 0
}

foreach ($t in $selected) {
    Write-Section "配置开机自启：$($t.Key) - $($t.Name)"
    $remoteDir = $t.RemoteDir
    $taskName = if ($t.AutoStartName) { $t.AutoStartName } else { 'PlaneAutoStart' }

    if ($DryRun) {
        Write-Host "[DryRun] Target : $(Format-TargetSummary -Entry $t)" -ForegroundColor Yellow
        Write-Host "[DryRun] Name   : $taskName (Delay=${DelaySeconds}s)" -ForegroundColor Yellow
        continue
    }

    if ($t.Mode -eq 'windows-docker') {
        $bootScriptLocal = Join-Path $PSScriptRoot 'boot-start.ps1'
        Write-Host "==> 上传 boot-start.ps1 -> ${remoteDir}\boot-start.ps1..." -ForegroundColor Cyan
        Copy-FileToTarget -TargetConfig $t -LocalPath $bootScriptLocal -RemotePath "$remoteDir\boot-start.ps1"

        $userName = $t.User
        $installScript = @"
`$ErrorActionPreference = "Stop"
Set-Service -Name com.docker.service -StartupType Automatic
`$taskName = "$taskName"
Unregister-ScheduledTask -TaskName `$taskName -Confirm:`$false -ErrorAction SilentlyContinue
`$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File $remoteDir\boot-start.ps1" -WorkingDirectory "$remoteDir"
`$trigger = New-ScheduledTaskTrigger -AtStartup
`$trigger.Delay = "PT${DelaySeconds}S"
`$principal = New-ScheduledTaskPrincipal -UserId "`$env:COMPUTERNAME\$userName" -LogonType S4U -RunLevel Highest
`$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName `$taskName -Action `$action -Trigger `$trigger -Principal `$principal -Settings `$settings -Description "Automatically start Docker Desktop and Plane stack on Windows boot" -Force | Out-Null
`$task = Get-ScheduledTask -TaskName `$taskName
Write-Host "Installed Scheduled Task: `$(`$task.TaskName) State=`$(`$task.State) User=`$(`$task.Principal.UserId) LogonType=`$(`$task.Principal.LogonType)"
"@
        Invoke-RemotePowerShell -TargetConfig $t -Script $installScript | Out-Null

        if ($TestNow) {
            Write-Host "==> 立即触发 '$taskName' 进行验证..." -ForegroundColor Cyan
            $testScript = @"
`$ErrorActionPreference = "Continue"
Start-ScheduledTask -TaskName "$taskName"
for (`$i = 0; `$i -lt 90; `$i++) {
    Start-Sleep -Seconds 2
    `$task = Get-ScheduledTask -TaskName "$taskName"
    if (`$task.State -ne "Running") {
        `$info = Get-ScheduledTaskInfo -TaskName "$taskName"
        Write-Host "Task finished: State=`$(`$task.State) LastTaskResult=`$(`$info.LastTaskResult)"
        if (`$info.LastTaskResult -ne 0) {
            Get-Content "$remoteDir\boot-start.log" -Tail 30 -ErrorAction SilentlyContinue
            exit 1
        }
        break
    }
}
Get-Content "$remoteDir\boot-start.log" -Tail 25 -ErrorAction SilentlyContinue
"@
            Invoke-RemotePowerShell -TargetConfig $t -Script $testScript | Out-Null
            Wait-PlaneHealth -TargetConfig $t
        }
    } elseif ($t.Mode -eq 'linux-docker') {
        $sudoPrefix = if ($t.UseSudo) { 'sudo ' } else { '' }
        $unitName = "$taskName.service"
        $installBash = @"
set -e
${sudoPrefix}systemctl enable docker
${sudoPrefix}tee "/etc/systemd/system/$unitName" >/dev/null <<'EOF'
[Unit]
Description=Plane Docker Compose Stack
Requires=docker.service
After=docker.service network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=$remoteDir
ExecStart=/usr/bin/docker compose -f $($script:ComposeFileName) --env-file .env up -d --pull never
ExecStop=/usr/bin/docker compose -f $($script:ComposeFileName) down

[Install]
WantedBy=multi-user.target
EOF
${sudoPrefix}systemctl daemon-reload
${sudoPrefix}systemctl enable "$unitName"
echo "Installed systemd service: $unitName"
"@
        Invoke-RemoteBash -TargetConfig $t -Script $installBash | Out-Null

        if ($TestNow) {
            Invoke-RemoteBash -TargetConfig $t -Script "${sudoPrefix}systemctl start $unitName && ${sudoPrefix}systemctl status $unitName --no-pager" | Out-Null
            Wait-PlaneHealth -TargetConfig $t
        }
    } else {
        throw "不支持的部署模式：$($t.Mode)"
    }

    Write-Host "[$($t.Key)] 开机自启配置完成 ($taskName)。" -ForegroundColor Green
}
