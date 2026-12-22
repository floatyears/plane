<#
.SYNOPSIS
    Plane 多目标主机一键打包与远程部署脚本（参考 GameNexus deploy-remote.ps1 设计）。
.DESCRIPTION
    1. 支持在 scripts\deploy\targets.ps1 中维护多台目标主机（支持 windows-docker 与 linux-docker）。
    2. 不传 -Target 时进入交互式目标选择菜单；也可通过 -Target 115 / -Target 115,118 / -Target all 直接部署。
    3. 本地打包源码（默认包含工作区改动，传 -UseHead 仅打包 git HEAD），上传后在目标机按批次构建镜像并启动服务栈，
       保留目标机已有 .env（首次部署自动生成强随机密钥），并支持临时 SSH 反向代理隧道与自动清理。
.EXAMPLE
    .\deploy.cmd
    交互选择目标机器并完成全量部署。
.EXAMPLE
    .\deploy.cmd -Target 115
    全量部署到目标 115。
.EXAMPLE
    .\deploy.cmd -Target 115 -Services web,api -SkipPullInfra
    增量重新构建并部署 web 和 api 服务（跳过拉取基础镜像）。
.EXAMPLE
    .\deploy.cmd -Target 115 -DryRun
    预览部署步骤，不做实际变更。
.EXAMPLE
    .\deploy.cmd -ListTargets
    列出所有已配置的目标主机。
#>
[CmdletBinding()]
param(
    [string[]]$Target,
    [string[]]$Services,
    [int]$LocalProxyPort = 0,
    [switch]$NoProxyTunnel,
    [switch]$SkipPullInfra,
    [switch]$SkipBuild,
    [switch]$UseHead,
    [switch]$SkipHealthCheck,
    [switch]$DryRun,
    [switch]$ListTargets
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

$validServices = @('api', 'proxy', 'web', 'live', 'admin', 'space', 'smartsheet-sync')
if ($Services -and $Services.Count -gt 0) {
    $parsedServices = @()
    foreach ($item in $Services) {
        $parsedServices += ($item -split '[,\s]+' | Where-Object { $_ })
    }
    foreach ($svc in $parsedServices) {
        if ($validServices -notcontains $svc) {
            throw "无效的服务名 '$svc'。可选服务：$($validServices -join ', ')"
        }
    }
    $Services = [string[]]($parsedServices | Select-Object -Unique)
}

if ($ListTargets) {
    Show-ConfiguredTargets
    exit 0
}

$selected = Resolve-TargetSelection -Target $Target -ActionLabel '部署'
if (-not $selected -or $selected.Count -eq 0) {
    Write-Host '已取消。' -ForegroundColor Yellow
    exit 0
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$localCompose = Join-Path $PSScriptRoot 'docker-compose.yml'
$localCaddyWeb = Join-Path $PSScriptRoot 'Caddyfile.web'
$localCaddyAdmin = Join-Path $PSScriptRoot 'Caddyfile.admin'
$localBootStart = Join-Path $PSScriptRoot 'boot-start.ps1'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# DryRun 预览
if ($DryRun) {
    Write-Section 'DryRun 部署计划预览'
    Write-Host "源码模式  : $(if ($UseHead) { 'git HEAD (git archive)' } else { '当前工作区（含未提交改动）' })" -ForegroundColor Yellow
    Write-Host "跳过构建  : $SkipBuild" -ForegroundColor Yellow
    Write-Host "跳过拉取  : $SkipPullInfra" -ForegroundColor Yellow
    foreach ($t in $selected) {
        $svcList = if ($Services -and $Services.Count -gt 0) { $Services } else { $t.Services }
        $useTunnel = (-not $NoProxyTunnel) -and [bool]$t.UseProxyTunnel
        $proxyPort = if ($LocalProxyPort -gt 0) { $LocalProxyPort } else { [int]$t.LocalProxyPort }
        Write-Host ''
        Write-Host "  目标     : $(Format-TargetSummary -Entry $t)" -ForegroundColor Cyan
        Write-Host "  远端目录 : $($t.RemoteDir)"
        Write-Host "  构建服务 : $($svcList -join ', ')"
        Write-Host "  代理隧道 : $(if ($useTunnel) { "启用 (127.0.0.1:$($t.RemoteTunnelPort) -> 127.0.0.1:$proxyPort)" } else { '关闭' })"
    }
    exit 0
}

# 1. 打包源码（多目标共享同一个归档包）
$tmpArchive = Join-Path ([IO.Path]::GetTempPath()) ("plane-src-" + [Guid]::NewGuid().ToString('N') + '.tar.gz')
$tmpFileList = Join-Path ([IO.Path]::GetTempPath()) ("plane-files-" + [Guid]::NewGuid().ToString('N') + '.txt')
$tmpEnv = Join-Path ([IO.Path]::GetTempPath()) ("plane-env-" + [Guid]::NewGuid().ToString('N') + '.env')

function Test-LocalProxyListening {
    param([int]$Port)
    $tcp = New-Object System.Net.Sockets.TcpClient
    try {
        $ar = $tcp.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne(1500, $false) -or -not $tcp.Connected) {
            throw "本机代理端口 127.0.0.1:$Port 无法连接。请启动本机代理、指定 -LocalProxyPort <端口>，或传入 -NoProxyTunnel。"
        }
        $tcp.EndConnect($ar)
    } finally {
        $tcp.Dispose()
    }
}

function Deploy-ToWindowsDocker {
    param($TargetConfig, [string[]]$TargetServices, [string]$ArchivePath)

    $remoteDir = $TargetConfig.RemoteDir
    $httpPort = [int]$TargetConfig.HttpPort
    $useTunnel = (-not $NoProxyTunnel) -and [bool]$TargetConfig.UseProxyTunnel
    $localProxy = if ($LocalProxyPort -gt 0) { $LocalProxyPort } else { [int]$TargetConfig.LocalProxyPort }
    $remoteTunnel = if ($TargetConfig.RemoteTunnelPort) { [int]$TargetConfig.RemoteTunnelPort } else { 17897 }

    if (-not $SkipBuild -and $useTunnel) {
        Test-LocalProxyListening -Port $localProxy
        Write-Host "==> 本机代理 127.0.0.1:$localProxy 可用。" -ForegroundColor Green
    }

    Invoke-RemotePowerShell -TargetConfig $TargetConfig -Script "New-Item -ItemType Directory -Force -Path `"$remoteDir`" | Out-Null" | Out-Null

    Write-Host "==> 上传源码包与编排配置到 $($TargetConfig.Key) ($remoteDir)..." -ForegroundColor Cyan
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $ArchivePath -RemotePath "$remoteDir\plane-src.tar.gz"
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $localCompose -RemotePath "$remoteDir\$($script:ComposeFileName)"
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $localCaddyWeb -RemotePath "$remoteDir\Caddyfile.web"
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $localCaddyAdmin -RemotePath "$remoteDir\Caddyfile.admin"
    if (Test-Path $localBootStart) {
        Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $localBootStart -RemotePath "$remoteDir\boot-start.ps1"
    }

    Invoke-RemotePowerShell -TargetConfig $TargetConfig -Script @"
`$ErrorActionPreference = "Stop"
Set-Location "$remoteDir"
& tar.exe -xzf plane-src.tar.gz
if (`$LASTEXITCODE -ne 0) { exit `$LASTEXITCODE }
Remove-Item plane-src.tar.gz -Force
Write-Host "源码已解压至 $remoteDir"
"@ | Out-Null

    # 首次部署自动生成 .env，已有 .env 则完整保留
    $envCheck = Invoke-RemotePowerShell -TargetConfig $TargetConfig -AllowFailure -Script "if (Test-Path `"$remoteDir\.env`") { exit 0 } else { exit 2 }"
    if ($envCheck -ne 0) {
        Write-Host "==> 远端尚无 .env，自动生成初始配置与强随机密钥..." -ForegroundColor Cyan
        $envText = New-InitialPlaneEnvContent -TargetConfig $TargetConfig
        [IO.File]::WriteAllText($tmpEnv, $envText.Replace("`r`n", "`n"), $utf8NoBom)
        Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $tmpEnv -RemotePath "$remoteDir\.env"
    } else {
        Write-Host "==> 保留远端已有 $remoteDir\.env。" -ForegroundColor Yellow
    }

    if (-not $SkipBuild) {
        $tunnelProc = $null
        try {
            if ($useTunnel) {
                Write-Host "==> 启动临时 SSH 反向代理隧道 (127.0.0.1:$remoteTunnel -> 127.0.0.1:$localProxy)..." -ForegroundColor Cyan
                $dest = Get-SshDestination -TargetConfig $TargetConfig
                $sshArgs = Get-SshBaseArgs -TargetConfig $TargetConfig
                $tunnelArgs = $sshArgs + @(
                    '-N',
                    '-o', 'ExitOnForwardFailure=yes',
                    '-o', 'ServerAliveInterval=30',
                    '-R', "127.0.0.1:${remoteTunnel}:127.0.0.1:${localProxy}",
                    $dest
                )
                $tunnelProc = Start-Process -FilePath 'ssh.exe' -ArgumentList $tunnelArgs -NoNewWindow -PassThru
                Start-Sleep -Seconds 2
                if ($tunnelProc.HasExited) {
                    throw "SSH 反向代理隧道意外退出 (exit=$($tunnelProc.ExitCode))"
                }
            }

            $svcListLiteral = ($TargetServices | ForEach-Object { "'$_'" }) -join ','
            $useProxyFlag = if ($useTunnel) { '$true' } else { '$false' }
            $skipPullFlag = if ($SkipPullInfra) { '$true' } else { '$false' }

            $remoteBuildScript = @"
`$ErrorActionPreference = "Continue"
Set-Location "$remoteDir"
`$useProxy = $useProxyFlag
`$skipPull = $skipPullFlag
`$selected = @($svcListLiteral)
`$utf8NoBom = New-Object System.Text.UTF8Encoding(`$false)

New-Item -ItemType Directory -Force -Path "$remoteDir\.docker-tmp" | Out-Null
`$anonJson = '{"auths":{"https://index.docker.io/v1/":{"auth":""},"ghcr.io":{"auth":""}},"credHelpers":{"https://index.docker.io/v1/":"","index.docker.io":"","docker.io":"","registry-1.docker.io":"","ghcr.io":""}}'
[IO.File]::WriteAllText("$remoteDir\.docker-tmp\config.json", `$anonJson, `$utf8NoBom)

`$env:DOCKER_CONFIG = "$remoteDir\.docker-tmp"
`$env:DOCKER_HOST = "npipe:////./pipe/dockerDesktopLinuxEngine"
`$env:DOCKER_BUILDKIT = "1"

if (`$useProxy) {
    `$code = & curl.exe -s -o NUL -w "%{http_code}" -m 8 -x "http://127.0.0.1:$remoteTunnel" https://registry-1.docker.io/v2/
    Write-Host "[`$(Get-Date -Format HH:mm:ss)] Tunnel test to Docker Hub: HTTP `$code"
    if (`$code -ne "401" -and `$code -ne "200") {
        Write-Error "Proxy tunnel test failed (HTTP `$code)"
        exit 1
    }

    Write-Host "[`$(Get-Date -Format HH:mm:ss)] Stopping Docker Desktop to apply temporary proxy config..."
    & docker desktop stop 2>`$null
    Start-Sleep -Seconds 2

    `$cfgPath = "`$env:APPDATA\Docker\settings-store.json"
    `$bakPath = "`$env:APPDATA\Docker\settings-store.json.plane-deploy-bak"
    if (-not (Test-Path `$bakPath)) { Copy-Item `$cfgPath `$bakPath -Force }
    `$cfg = Get-Content `$bakPath -Raw | ConvertFrom-Json
    `$cfg | Add-Member -NotePropertyName "ContainersProxyHTTPMode" -NotePropertyValue "manual" -Force
    `$cfg | Add-Member -NotePropertyName "ContainersOverrideProxyHTTP" -NotePropertyValue "http://127.0.0.1:$remoteTunnel" -Force
    `$cfg | Add-Member -NotePropertyName "ContainersOverrideProxyHTTPS" -NotePropertyValue "http://127.0.0.1:$remoteTunnel" -Force
    `$cfg | Add-Member -NotePropertyName "ContainersOverrideProxyExclude" -NotePropertyValue "localhost,127.0.0.1,192.168.*,10.*,172.16.*" -Force
    [IO.File]::WriteAllText(`$cfgPath, (`$cfg | ConvertTo-Json -Depth 10), `$utf8NoBom)

    `$env:HTTP_PROXY = "http://127.0.0.1:$remoteTunnel"
    `$env:HTTPS_PROXY = "http://127.0.0.1:$remoteTunnel"
    `$env:NO_PROXY = "localhost,127.0.0.1,192.168.*"

    Write-Host "[`$(Get-Date -Format HH:mm:ss)] Starting Docker Desktop for build..."
    & docker desktop start
    if (`$LASTEXITCODE -ne 0) { Write-Error "Failed to start Docker Desktop"; exit 1 }
} else {
    `$ok = & docker info --format "{{.ServerVersion}}" 2>`$null
    if (`$LASTEXITCODE -ne 0) {
        & docker desktop start
        if (`$LASTEXITCODE -ne 0) { Write-Error "Failed to start Docker Desktop"; exit 1 }
    }
}

if (-not `$skipPull) {
    `$pullList = @(
        "postgres:15.7-alpine",
        "valkey/valkey:7.2.11-alpine",
        "rabbitmq:3.13.6-management-alpine",
        "docker.io/pgsty/silo:RELEASE.2026-09-16T00-00-00Z",
        "python:3.12.12-alpine",
        "ghcr.io/astral-sh/uv:0.12.21@sha256:a7aed3216253ee804de3e2d8afa5073baa1a177335345d43845cd4165e43b711",
        "caddy:2.11.7-builder-alpine",
        "caddy:2.11.4-alpine",
        "node:22-alpine",
        "docker/dockerfile:1.7"
    )
    foreach (`$img in `$pullList) {
        Write-Host "[`$(Get-Date -Format HH:mm:ss)] Pulling `$img..."
        & docker pull `$img
        if (`$LASTEXITCODE -ne 0) { Write-Error "Failed to pull `$img"; exit 1 }
    }
}

New-Item -ItemType Directory -Force -Path "$remoteDir\build-logs" | Out-Null

`$allSpecs = @{
    "api"             = @{ Name="api";             Dockerfile="apps/api/Dockerfile.api";               Tag="plane-local/api:preview";             Context="apps/api" }
    "proxy"           = @{ Name="proxy";           Dockerfile="apps/proxy/Dockerfile.ce";              Tag="plane-local/proxy:preview";           Context="apps/proxy" }
    "web"             = @{ Name="web";             Dockerfile="apps/web/Dockerfile.web";               Tag="plane-local/web:preview";             Context="." }
    "live"            = @{ Name="live";            Dockerfile="apps/live/Dockerfile.live";             Tag="plane-local/live:preview";            Context="." }
    "admin"           = @{ Name="admin";           Dockerfile="apps/admin/Dockerfile.admin";           Tag="plane-local/admin:preview";           Context="." }
    "space"           = @{ Name="space";           Dockerfile="apps/space/Dockerfile.space";           Tag="plane-local/space:preview";           Context="." }
    "smartsheet-sync" = @{ Name="smartsheet-sync"; Dockerfile="services/smartsheet-sync/Dockerfile";   Tag="plane-local/smartsheet-sync:preview"; Context="services/smartsheet-sync" }
}

function Run-BuildBatch(`$batch) {
    if (`$batch.Count -eq 0) { return }
    `$procs = @()
    foreach (`$j in `$batch) {
        `$logOut = "$remoteDir\build-logs\`$(`$j.Name).out.log"
        `$logErr = "$remoteDir\build-logs\`$(`$j.Name).err.log"
        Write-Host "[`$(Get-Date -Format HH:mm:ss)] Building `$(`$j.Name) -> `$(`$j.Tag)..."
        `$buildArgs = @("build", "--progress=plain")
        if (`$useProxy) {
            `$buildArgs += @(
                "--build-arg", "HTTP_PROXY=http://http.docker.internal:3128",
                "--build-arg", "HTTPS_PROXY=http://http.docker.internal:3128",
                "--build-arg", "http_proxy=http://http.docker.internal:3128",
                "--build-arg", "https_proxy=http://http.docker.internal:3128",
                "--build-arg", "NO_PROXY=localhost,127.0.0.1"
            )
        }
        `$buildArgs += @("-f", `$j.Dockerfile, "-t", `$j.Tag, `$j.Context)
        `$p = Start-Process -FilePath "docker.exe" -ArgumentList `$buildArgs -WorkingDirectory "$remoteDir" -NoNewWindow -PassThru -RedirectStandardOutput `$logOut -RedirectStandardError `$logErr
        `$null = `$p.Handle
        `$procs += [PSCustomObject]@{ Name=`$j.Name; Tag=`$j.Tag; Proc=`$p; LogErr=`$logErr }
    }
    `$failed = @()
    foreach (`$item in `$procs) {
        `$item.Proc.WaitForExit()
        if (`$item.Proc.ExitCode -ne 0) {
            Write-Host "[`$(Get-Date -Format HH:mm:ss)] FAILED: `$(`$item.Name) (exit=`$(`$item.Proc.ExitCode))"
            Get-Content `$item.LogErr -Tail 50 -ErrorAction SilentlyContinue | Write-Host
            `$failed += `$item.Name
        } else {
            Write-Host "[`$(Get-Date -Format HH:mm:ss)] SUCCEEDED: `$(`$item.Name) (`$(`$item.Tag))"
        }
    }
    if (`$failed.Count -gt 0) {
        Write-Error "Builds failed: `$(`$failed -join ', ')"
        exit 1
    }
}

foreach (`$pair in @(@("api","proxy"), @("web","live"), @("admin","space"), @("smartsheet-sync"))) {
    `$batch = @()
    foreach (`$name in `$pair) {
        if (`$selected -contains `$name) { `$batch += `$allSpecs[`$name] }
    }
    Run-BuildBatch `$batch
}
Write-Host "[`$(Get-Date -Format HH:mm:ss)] Remote build completed!"
"@
            Write-Host "==> 正在目标 [$($TargetConfig.Key)] 上构建镜像 ($($TargetServices -join ', '))..." -ForegroundColor Cyan
            Invoke-RemotePowerShell -TargetConfig $TargetConfig -Script $remoteBuildScript | Out-Null
        } finally {
            if ($tunnelProc -and -not $tunnelProc.HasExited) {
                Write-Host "==> 关闭临时 SSH 反向代理隧道..." -ForegroundColor Cyan
                Stop-Process -Id $tunnelProc.Id -Force -ErrorAction SilentlyContinue
            }
            Write-Host "==> 清理远端临时代理配置与构建日志..." -ForegroundColor Cyan
            $cleanupScript = @"
`$ErrorActionPreference = "Continue"
if ($useProxyFlag) {
    & docker desktop stop 2>`$null
    Start-Sleep -Seconds 2
    `$cfgPath = "`$env:APPDATA\Docker\settings-store.json"
    `$bakPath = "`$env:APPDATA\Docker\settings-store.json.plane-deploy-bak"
    if (Test-Path `$bakPath) {
        Copy-Item `$bakPath `$cfgPath -Force
        Remove-Item `$bakPath -Force
    }
}
Remove-Item -Recurse -Force "$remoteDir\.docker-tmp" -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "$remoteDir\build-logs" -ErrorAction SilentlyContinue
"@
            Invoke-RemotePowerShell -TargetConfig $TargetConfig -Script $cleanupScript -AllowFailure | Out-Null
        }
    }

    # 放行防火墙端口
    Invoke-RemotePowerShell -TargetConfig $TargetConfig -Script @"
`$ruleName = "Plane HTTP (TCP $httpPort)"
if (-not (Get-NetFirewallRule -DisplayName `$ruleName -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName `$ruleName -Direction Inbound -Protocol TCP -LocalPort $httpPort -Action Allow -Profile Any | Out-Null
    Write-Host "已放行防火墙端口：`$ruleName"
}
`$syncRuleName = "Plane SmartSheet Sync HTTP (TCP 8082)"
if (-not (Get-NetFirewallRule -DisplayName `$syncRuleName -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName `$syncRuleName -Direction Inbound -Protocol TCP -LocalPort 8082 -Action Allow -Profile Any | Out-Null
    Write-Host "已放行防火墙端口：`$syncRuleName"
}
"@ | Out-Null

    Ensure-RemoteWindowsDockerDetached -TargetConfig $TargetConfig

    Write-Host "==> 启动/更新 Plane 容器栈 [$($TargetConfig.Key)]..." -ForegroundColor Cyan
    Invoke-RemotePowerShell -TargetConfig $TargetConfig -Script @"
`$ErrorActionPreference = "Continue"
Set-Location "$remoteDir"
& docker compose -f "$($script:ComposeFileName)" --env-file .env up -d --pull never
if (`$LASTEXITCODE -ne 0) { exit `$LASTEXITCODE }
& docker compose -f "$($script:ComposeFileName)" ps -a
"@ | Out-Null
}

function Deploy-ToLinuxDocker {
    param($TargetConfig, [string[]]$TargetServices, [string]$ArchivePath)

    $remoteDir = $TargetConfig.RemoteDir
    $sudoPrefix = if ($TargetConfig.UseSudo) { 'sudo ' } else { '' }
    $useTunnel = (-not $NoProxyTunnel) -and [bool]$TargetConfig.UseProxyTunnel
    $localProxy = if ($LocalProxyPort -gt 0) { $LocalProxyPort } else { [int]$TargetConfig.LocalProxyPort }
    $remoteTunnel = if ($TargetConfig.RemoteTunnelPort) { [int]$TargetConfig.RemoteTunnelPort } else { 17897 }

    if (-not $SkipBuild -and $useTunnel) {
        Test-LocalProxyListening -Port $localProxy
        Write-Host "==> 本机代理 127.0.0.1:$localProxy 可用。" -ForegroundColor Green
    }

    Invoke-RemoteBash -TargetConfig $TargetConfig -Script "mkdir -p `"$remoteDir`"" | Out-Null

    Write-Host "==> 上传源码包与编排配置到 $($TargetConfig.Key) ($remoteDir)..." -ForegroundColor Cyan
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $ArchivePath -RemotePath "$remoteDir/plane-src.tar.gz"
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $localCompose -RemotePath "$remoteDir/$($script:ComposeFileName)"
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $localCaddyWeb -RemotePath "$remoteDir/Caddyfile.web"
    Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $localCaddyAdmin -RemotePath "$remoteDir/Caddyfile.admin"

    Invoke-RemoteBash -TargetConfig $TargetConfig -Script @"
set -e
cd "$remoteDir"
tar -xzf plane-src.tar.gz
rm -f plane-src.tar.gz
if [ -f packages/i18n/locales ] && [ ! -L packages/i18n/locales ]; then
    rm -f packages/i18n/locales
    ln -s src/locales packages/i18n/locales
fi
"@ | Out-Null

    $envCheck = Invoke-RemoteBash -TargetConfig $TargetConfig -AllowFailure -Script "test -f `"$remoteDir/.env`""
    if ($envCheck -ne 0) {
        Write-Host "==> 远端尚无 .env，自动生成初始配置与强随机密钥..." -ForegroundColor Cyan
        $envText = New-InitialPlaneEnvContent -TargetConfig $TargetConfig
        [IO.File]::WriteAllText($tmpEnv, $envText.Replace("`r`n", "`n"), $utf8NoBom)
        Copy-FileToTarget -TargetConfig $TargetConfig -LocalPath $tmpEnv -RemotePath "$remoteDir/.env"
    } else {
        Write-Host "==> 保留远端已有 $remoteDir/.env。" -ForegroundColor Yellow
    }

    if (-not $SkipBuild) {
        $tunnelProc = $null
        try {
            if ($useTunnel) {
                Write-Host "==> 启动临时 SSH 反向代理隧道 (127.0.0.1:$remoteTunnel -> 127.0.0.1:$localProxy)..." -ForegroundColor Cyan
                $dest = Get-SshDestination -TargetConfig $TargetConfig
                $sshArgs = Get-SshBaseArgs -TargetConfig $TargetConfig
                $tunnelArgs = $sshArgs + @(
                    '-N',
                    '-o', 'ExitOnForwardFailure=yes',
                    '-o', 'ServerAliveInterval=30',
                    '-R', "127.0.0.1:${remoteTunnel}:127.0.0.1:${localProxy}",
                    $dest
                )
                $tunnelProc = Start-Process -FilePath 'ssh.exe' -ArgumentList $tunnelArgs -NoNewWindow -PassThru
                Start-Sleep -Seconds 2
                if ($tunnelProc.HasExited) {
                    throw "SSH 反向代理隧道意外退出 (exit=$($tunnelProc.ExitCode))"
                }
            }

            $svcBashList = ($TargetServices -join ' ')
            $proxyArgs = if ($useTunnel) {
                "--network=host --build-arg HTTP_PROXY=http://127.0.0.1:$remoteTunnel --build-arg HTTPS_PROXY=http://127.0.0.1:$remoteTunnel --build-arg http_proxy=http://127.0.0.1:$remoteTunnel --build-arg https_proxy=http://127.0.0.1:$remoteTunnel --build-arg NO_PROXY=localhost,127.0.0.1"
            } else { '' }
            $pullBlock = if (-not $SkipPullInfra) {
                @"
for img in postgres:15.7-alpine valkey/valkey:7.2.11-alpine rabbitmq:3.13.6-management-alpine docker.io/pgsty/silo:RELEASE.2026-09-16T00-00-00Z; do
    echo "Pulling `$img..."
    ${sudoPrefix}docker pull "`$img"
done
"@
            } else { '' }

            $buildBash = @"
set -e
cd "$remoteDir"
export DOCKER_BUILDKIT=1
$pullBlock
for svc in $svcBashList; do
    case "`$svc" in
        api)             df="apps/api/Dockerfile.api";             tag="plane-local/api:preview";             ctx="apps/api" ;;
        proxy)           df="apps/proxy/Dockerfile.ce";            tag="plane-local/proxy:preview";           ctx="apps/proxy" ;;
        web)             df="apps/web/Dockerfile.web";             tag="plane-local/web:preview";             ctx="." ;;
        live)            df="apps/live/Dockerfile.live";           tag="plane-local/live:preview";            ctx="." ;;
        admin)           df="apps/admin/Dockerfile.admin";         tag="plane-local/admin:preview";           ctx="." ;;
        space)           df="apps/space/Dockerfile.space";         tag="plane-local/space:preview";           ctx="." ;;
        smartsheet-sync) df="services/smartsheet-sync/Dockerfile"; tag="plane-local/smartsheet-sync:preview"; ctx="services/smartsheet-sync" ;;
    esac
    echo "Building `$svc -> `$tag..."
    ${sudoPrefix}docker build --progress=plain $proxyArgs -f "`$df" -t "`$tag" "`$ctx"
done
"@
            Write-Host "==> 正在目标 [$($TargetConfig.Key)] 上构建镜像 ($($TargetServices -join ', '))..." -ForegroundColor Cyan
            Invoke-RemoteBash -TargetConfig $TargetConfig -Script $buildBash | Out-Null
        } finally {
            if ($tunnelProc -and -not $tunnelProc.HasExited) {
                Write-Host "==> 关闭临时 SSH 反向代理隧道..." -ForegroundColor Cyan
                Stop-Process -Id $tunnelProc.Id -Force -ErrorAction SilentlyContinue
            }
        }
    }

    Write-Host "==> 启动/更新 Plane 容器栈 [$($TargetConfig.Key)]..." -ForegroundColor Cyan
    Invoke-RemoteBash -TargetConfig $TargetConfig -Script @"
set -e
cd "$remoteDir"
${sudoPrefix}docker compose -f "$($script:ComposeFileName)" --env-file .env up -d --pull never
${sudoPrefix}docker compose -f "$($script:ComposeFileName)" ps -a
"@ | Out-Null
}

try {
    Write-Section '打包项目源码'
    Push-Location $repoRoot
    try {
        if ($UseHead) {
            Write-Host '==> 使用 git archive 打包 HEAD...' -ForegroundColor Cyan
            & git archive --format=tar.gz -o $tmpArchive HEAD
            if ($LASTEXITCODE -ne 0) { throw "git archive 失败 (exit=$LASTEXITCODE)" }
        } else {
            Write-Host '==> 打包当前工作区（已跟踪 + 未忽略文件，含未提交改动）...' -ForegroundColor Cyan
            $files = & git ls-files --cached --others --exclude-standard | Where-Object {
                $_ -and (Test-Path -LiteralPath $_ -PathType Leaf)
            }
            if ($LASTEXITCODE -ne 0) { throw "git ls-files 失败 (exit=$LASTEXITCODE)" }
            [IO.File]::WriteAllLines($tmpFileList, $files, $utf8NoBom)
            & tar.exe -czf $tmpArchive -T $tmpFileList
            if ($LASTEXITCODE -ne 0) { throw "tar.exe 打包失败 (exit=$LASTEXITCODE)" }
        }
    } finally {
        Pop-Location
    }

    $sizeMB = [Math]::Round((Get-Item $tmpArchive).Length / 1MB, 1)
    Write-Host "==> 源码归档就绪：$sizeMB MB" -ForegroundColor Green

    foreach ($t in $selected) {
        Write-Section "部署目标：$($t.Key) - $($t.Name)"
        $targetServices = if ($Services -and $Services.Count -gt 0) { $Services } else { $t.Services }

        if ($t.Mode -eq 'windows-docker') {
            Deploy-ToWindowsDocker -TargetConfig $t -TargetServices $targetServices -ArchivePath $tmpArchive
        } elseif ($t.Mode -eq 'linux-docker') {
            Deploy-ToLinuxDocker -TargetConfig $t -TargetServices $targetServices -ArchivePath $tmpArchive
        } else {
            throw "不支持的部署模式：$($t.Mode)"
        }

        if (-not $SkipHealthCheck) {
            Wait-PlaneHealth -TargetConfig $t
        }

        $url = if ($t.HealthUrl) { $t.HealthUrl } else { "http://$($t.Host):$($t.HttpPort)" }
        Write-Host "`n[$($t.Key)] 部署成功：$url/" -ForegroundColor Green
    }
} finally {
    Remove-Item -Force $tmpArchive, $tmpFileList, $tmpEnv -ErrorAction SilentlyContinue
}
