# Shared helpers for Plane multi-target remote deployment scripts

$script:ComposeFileName = 'docker-compose.deploy.yml'

# 统一本地控制台与外部子进程为 UTF-8，避免中文在 CP936 下乱码
try {
    $utf8Console = New-Object System.Text.UTF8Encoding($false)
    [Console]::InputEncoding = $utf8Console
    [Console]::OutputEncoding = $utf8Console
    $OutputEncoding = $utf8Console
} catch {
    # 非交互或重定向控制台句柄时忽略
}

. (Join-Path $PSScriptRoot 'targets.ps1')

function Write-Section {
    param([string]$Message)
    Write-Host ''
    Write-Host "=== $Message ===" -ForegroundColor Cyan
}

function Format-TargetSummary {
    param($Entry)
    $userLabel = if ($Entry.User) { $Entry.User } else { '<未填写用户>' }
    $port = if ($Entry.Port) { $Entry.Port } else { 22 }
    $url = if ($Entry.HealthUrl) { $Entry.HealthUrl } else { "http://$($Entry.Host):$($Entry.HttpPort)" }
    return "$($Entry.Key) - $($Entry.Name) [$userLabel@$($Entry.Host):$port | $($Entry.Mode) | $url]"
}

function Show-ConfiguredTargets {
    param([array]$ConfiguredTargets = $script:Targets)
    Write-Host ''
    Write-Host '当前已配置的部署目标（可在 scripts\deploy\targets.ps1 中增删）：' -ForegroundColor Yellow
    for ($i = 0; $i -lt $ConfiguredTargets.Count; $i++) {
        Write-Host ("  [{0}] {1}" -f ($i + 1), (Format-TargetSummary -Entry $ConfiguredTargets[$i]))
    }
    Write-Host ''
}

function Resolve-RequestedTargets {
    param(
        [string[]]$RequestedKeys,
        [array]$ConfiguredTargets = $script:Targets
    )

    $flatKeys = @()
    foreach ($item in $RequestedKeys) {
        $flatKeys += ($item -split '[,\s]+' | Where-Object { $_ })
    }
    if ($flatKeys.Count -eq 1 -and $flatKeys[0] -ieq 'all') {
        return ,([object[]]$ConfiguredTargets)
    }

    $result = New-Object System.Collections.ArrayList
    $seen = @{}
    foreach ($key in $flatKeys) {
        $matched = $ConfiguredTargets | Where-Object { $_.Key -ieq $key } | Select-Object -First 1
        if (-not $matched) {
            $available = ($ConfiguredTargets | ForEach-Object { $_.Key }) -join ', '
            throw "未找到目标 '$key'。当前已配置目标：$available"
        }
        if (-not $seen.ContainsKey($matched.Key)) {
            $seen[$matched.Key] = $true
            [void]$result.Add($matched)
        }
    }
    return ,([object[]]$result.ToArray())
}

function Select-TargetsInteractive {
    param(
        [string]$ActionLabel = '操作',
        [array]$ConfiguredTargets = $script:Targets
    )

    Write-Host ''
    Write-Host "请选择要${ActionLabel}的目标机器：" -ForegroundColor Yellow
    for ($i = 0; $i -lt $ConfiguredTargets.Count; $i++) {
        Write-Host ("  [{0}] {1}" -f ($i + 1), (Format-TargetSummary -Entry $ConfiguredTargets[$i]))
    }
    Write-Host "  [A] 全部按顺序${ActionLabel}"
    Write-Host '  [Q] 退出'
    Write-Host ''

    while ($true) {
        $choice = (Read-Host '请输入编号或目标 Key（支持逗号分隔多选，例如 1,2）').Trim()
        if (-not $choice) { continue }
        if ($choice -match '^[Qq]$') {
            return ,([object[]]@())
        }
        if ($choice -match '^[Aa]$') {
            return ,([object[]]$ConfiguredTargets)
        }

        $tokens = $choice -split '[,\s]+' | Where-Object { $_ }
        $picked = New-Object System.Collections.ArrayList
        $seen = @{}
        $invalid = $false
        foreach ($token in $tokens) {
            $matched = $null
            $idx = 0
            if ([int]::TryParse($token, [ref]$idx) -and $idx -ge 1 -and $idx -le $ConfiguredTargets.Count) {
                $matched = $ConfiguredTargets[$idx - 1]
            } else {
                $matched = $ConfiguredTargets | Where-Object { $_.Key -ieq $token } | Select-Object -First 1
            }

            if (-not $matched) {
                Write-Host "未识别的目标：$token，请重新输入。" -ForegroundColor Red
                $invalid = $true
                break
            }
            if (-not $seen.ContainsKey($matched.Key)) {
                $seen[$matched.Key] = $true
                [void]$picked.Add($matched)
            }
        }
        if (-not $invalid -and $picked.Count -gt 0) {
            return ,([object[]]$picked.ToArray())
        }
    }
}

function Resolve-TargetSelection {
    param(
        [string[]]$Target,
        [string]$ActionLabel = '操作'
    )

    if ($Target -and $Target.Count -gt 0) {
        return ,(Resolve-RequestedTargets -RequestedKeys $Target)
    }
    return ,(Select-TargetsInteractive -ActionLabel $ActionLabel)
}

function Get-SshDestination {
    param($TargetConfig)
    $user = $TargetConfig.User
    if (-not $user) {
        $user = (Read-Host "目标 [$($TargetConfig.Key)] ($($TargetConfig.Host)) 未填写 SSH 用户名，请输入").Trim()
        if (-not $user) {
            throw "目标 [$($TargetConfig.Key)] 必须提供 SSH 用户名。"
        }
        $TargetConfig.User = $user
    }
    return "$user@$($TargetConfig.Host)"
}

function Get-SshBaseArgs {
    param($TargetConfig)
    $args = @('-o', 'BatchMode=yes')
    $port = if ($TargetConfig.Port) { [int]$TargetConfig.Port } else { 22 }
    if ($port -ne 22) {
        $args += @('-p', "$port")
    }
    if ($TargetConfig.IdentityFile) {
        $args += @('-i', $TargetConfig.IdentityFile)
    }
    return ,$args
}

function Get-ScpBaseArgs {
    param($TargetConfig)
    $args = @('-o', 'BatchMode=yes')
    $port = if ($TargetConfig.Port) { [int]$TargetConfig.Port } else { 22 }
    if ($port -ne 22) {
        $args += @('-P', "$port")
    }
    if ($TargetConfig.IdentityFile) {
        $args += @('-i', $TargetConfig.IdentityFile)
    }
    return ,$args
}

function Copy-FileToTarget {
    param(
        [Parameter(Mandatory = $true)]$TargetConfig,
        [Parameter(Mandatory = $true)][string]$LocalPath,
        [Parameter(Mandatory = $true)][string]$RemotePath
    )

    $dest = Get-SshDestination -TargetConfig $TargetConfig
    $scpArgs = Get-ScpBaseArgs -TargetConfig $TargetConfig
    $remoteNormalized = $RemotePath.Replace('\', '/')
    & scp @scpArgs $LocalPath "${dest}:${remoteNormalized}"
    if ($LASTEXITCODE -ne 0) {
        throw "SCP 上传失败：$LocalPath -> ${dest}:${remoteNormalized} (exit=$LASTEXITCODE)"
    }
}

function Invoke-RemotePowerShell {
    param(
        [Parameter(Mandatory = $true)]$TargetConfig,
        [Parameter(Mandatory = $true)][string]$Script,
        [switch]$AllowFailure
    )

    $dest = Get-SshDestination -TargetConfig $TargetConfig
    $sshArgs = Get-SshBaseArgs -TargetConfig $TargetConfig
    $wrapped = "`$ProgressPreference = 'SilentlyContinue'`n$Script"
    $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($wrapped))

    if ($enc.Length -lt 6000) {
        & ssh @sshArgs $dest "powershell -NoProfile -NonInteractive -OutputFormat Text -EncodedCommand $enc"
        $code = $LASTEXITCODE
    } else {
        $tmpLocal = Join-Path ([IO.Path]::GetTempPath()) ("plane-remote-" + [Guid]::NewGuid().ToString('N') + '.ps1')
        $tmpRemoteName = [IO.Path]::GetFileName($tmpLocal)
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        try {
            [IO.File]::WriteAllText($tmpLocal, $wrapped, $utf8NoBom)
            $scpArgs = Get-ScpBaseArgs -TargetConfig $TargetConfig
            & scp -q @scpArgs $tmpLocal "${dest}:C:/Windows/Temp/${tmpRemoteName}"
            if ($LASTEXITCODE -ne 0) {
                throw "上传临时远程脚本失败 (exit=$LASTEXITCODE)"
            }
            & ssh @sshArgs $dest "powershell -NoProfile -NonInteractive -OutputFormat Text -ExecutionPolicy Bypass -File C:\Windows\Temp\$tmpRemoteName"
            $code = $LASTEXITCODE
        } finally {
            Remove-Item -Force $tmpLocal -ErrorAction SilentlyContinue
            & ssh @sshArgs $dest "del /q C:\Windows\Temp\$tmpRemoteName 2>nul" | Out-Null
        }
    }

    if (-not $AllowFailure -and $code -ne 0) {
        throw "远端 PowerShell 执行失败 [$($TargetConfig.Key)] (exit=$code)"
    }
    return $code
}

function Invoke-RemoteBash {
    param(
        [Parameter(Mandatory = $true)]$TargetConfig,
        [Parameter(Mandatory = $true)][string]$Script,
        [switch]$AllowFailure
    )

    $dest = Get-SshDestination -TargetConfig $TargetConfig
    $sshArgs = Get-SshBaseArgs -TargetConfig $TargetConfig
    $lfScript = $Script.Replace("`r`n", "`n")
    $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($lfScript))
    & ssh @sshArgs $dest "printf '%s' '$b64' | base64 -d | bash -s"
    $code = $LASTEXITCODE

    if (-not $AllowFailure -and $code -ne 0) {
        throw "远端 Bash 执行失败 [$($TargetConfig.Key)] (exit=$code)"
    }
    return $code
}

function Ensure-RemoteWindowsDockerDetached {
    param([Parameter(Mandatory = $true)]$TargetConfig)

    Write-Host "==> 检查远端 Docker Desktop [$($TargetConfig.Key)]..." -ForegroundColor Cyan
    $script = @'
$ErrorActionPreference = "Continue"
$v = & docker info --format "{{.ServerVersion}}" 2>$null
if ($LASTEXITCODE -eq 0 -and $v) {
    Write-Host "Remote Docker Desktop is running (v$v)."
    exit 0
}
Write-Host "Remote Docker Desktop is not running. Starting detached via Win32_Process.Create..."
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine = 'C:\Program Files\Docker\Docker\resources\bin\docker.exe desktop start'
} | Out-Null
for ($i = 0; $i -lt 60; $i++) {
    $v = & docker info --format "{{.ServerVersion}}" 2>$null
    if ($LASTEXITCODE -eq 0 -and $v) {
        Write-Host "Remote Docker Desktop ready (v$v)."
        exit 0
    }
    Start-Sleep -Seconds 2
}
Write-Error "Timed out waiting for remote Docker Desktop to become ready."
exit 1
'@
    Invoke-RemotePowerShell -TargetConfig $TargetConfig -Script $script | Out-Null
}

function Wait-PlaneHealth {
    param(
        [Parameter(Mandatory = $true)]$TargetConfig,
        [int]$TimeoutSeconds = 90
    )

    $baseUrl = if ($TargetConfig.HealthUrl) {
        $TargetConfig.HealthUrl.TrimEnd('/')
    } else {
        "http://$($TargetConfig.Host):$($TargetConfig.HttpPort)"
    }

    Write-Host "==> 等待 Plane API 就绪：$baseUrl/api/instances/ ..." -ForegroundColor Cyan
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $apiReady = $false
    while ((Get-Date) -lt $deadline) {
        $code = & curl.exe -s -o NUL -w "%{http_code}" -m 5 "$baseUrl/api/instances/"
        if ($code -eq '200') {
            $apiReady = $true
            break
        }
        Start-Sleep -Seconds 3
    }

    $endpoints = @(
        '/',
        '/god-mode/',
        '/spaces/',
        '/api/instances/',
        '/live/health'
    )

    $allOk = $true
    Write-Host "==> 校验 Plane 端点 ($baseUrl)：" -ForegroundColor Cyan
    foreach ($ep in $endpoints) {
        $url = "$baseUrl$ep"
        $code = & curl.exe -s -o NUL -w "%{http_code}" -m 8 $url
        if ($code -eq '200') {
            Write-Host "  [OK]   $url -> HTTP $code" -ForegroundColor Green
        } else {
            Write-Host "  [FAIL] $url -> HTTP $code" -ForegroundColor Red
            $allOk = $false
        }
    }

    if (-not $apiReady -or -not $allOk) {
        throw "Plane 健康检查失败：$baseUrl"
    }
}

function New-RandomAlnum {
    param([int]$Length = 32)
    $chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.ToCharArray()
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] $Length
    $rng.GetBytes($bytes)
    return -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

function New-InitialPlaneEnvContent {
    param([Parameter(Mandatory = $true)]$TargetConfig)

    $serverHost = $TargetConfig.Host
    $httpPort = [int]$TargetConfig.HttpPort
    $baseUrl = if ($TargetConfig.HealthUrl) {
        $TargetConfig.HealthUrl.TrimEnd('/')
    } elseif ($httpPort -eq 80) {
        "http://$serverHost"
    } else {
        "http://${serverHost}:${httpPort}"
    }
    $domain = if ($httpPort -eq 80) { $serverHost } else { "${serverHost}:${httpPort}" }

    $pgPass = New-RandomAlnum 24
    $mqPass = New-RandomAlnum 24
    $secretKey = New-RandomAlnum 50
    $liveKey = New-RandomAlnum 48
    $s3Key = New-RandomAlnum 20
    $s3Secret = New-RandomAlnum 40

    return @"
APP_DOMAIN=$domain
LISTEN_HTTP_PORT=$httpPort
SITE_ADDRESS=:80

WEB_URL=$baseUrl
CORS_ALLOWED_ORIGINS=$baseUrl
API_BASE_URL=http://api:8000
DEBUG=0
GUNICORN_WORKERS=2

# Database
PGHOST=plane-db
PGDATABASE=plane
POSTGRES_USER=plane
POSTGRES_PASSWORD=$pgPass
POSTGRES_DB=plane
POSTGRES_PORT=5432
PGDATA=/var/lib/postgresql/data
DATABASE_URL=postgresql://plane:$pgPass@plane-db:5432/plane

# Redis / Valkey
REDIS_HOST=plane-redis
REDIS_PORT=6379
REDIS_URL=redis://plane-redis:6379/
REDIS_SSL_CERT_REQS=required
REDIS_SSL_CA_CERTS=

# RabbitMQ
RABBITMQ_HOST=plane-mq
RABBITMQ_PORT=5672
RABBITMQ_USER=plane
RABBITMQ_PASSWORD=$mqPass
RABBITMQ_VHOST=plane
AMQP_URL=amqp://plane:$mqPass@plane-mq:5672/plane

# Proxy / TLS
CERT_ACME_CA=https://acme-v02.api.letsencrypt.org/directory
TRUSTED_PROXIES=0.0.0.0/0
CERT_EMAIL=
CERT_ACME_DNS=
NUM_PROXIES=1

# Secrets
SECRET_KEY=$secretKey
LIVE_SERVER_SECRET_KEY=$liveKey

# Object Storage (MinIO / Silo)
USE_MINIO=1
MINIO_ENDPOINT_SSL=0
AWS_REGION=
AWS_ACCESS_KEY_ID=$s3Key
AWS_SECRET_ACCESS_KEY=$s3Secret
AWS_S3_ENDPOINT_URL=http://plane-minio:9000
AWS_S3_BUCKET_NAME=uploads
FILE_SIZE_LIMIT=5242880

# Rate limits & Webhooks
API_KEY_RATE_LIMIT=60/minute
AUTHENTICATION_RATE_LIMIT=10/minute
WEBHOOK_ALLOWED_IPS=
WEBHOOK_ALLOWED_HOSTS=smartsheet-sync

# SmartSheet <-> Plane 双向同步服务（按需填写，留空时容器会待机启动不会报错退出）
SMARTSHEET_SYNC_PORT=8082
SMARTSHEET_ADAPTER=wecom
SYNC_DIRECTION=bidirectional
SYNC_POLL_INTERVAL_SECONDS=60
SYNC_SOURCE_DOC_URL=
SYNC_ADMIN_TOKEN=
PLANE_API_KEY=
PLANE_WORKSPACE_SLUG=
PLANE_PROJECT_ID=
PLANE_WEBHOOK_SECRET=
# 企业微信智能表格（纯内网免公网回调推荐）
WECOM_CORP_ID=
WECOM_CORP_SECRET=
WECOM_DOC_ID=
WECOM_SHEET_ID=
WECOM_SHEET_TITLE=
# 腾讯文档智能表格 / 腾讯云 HiFlow Webhook 模式（SMARTSHEET_ADAPTER=tencent-webhook 时填写）
TENCENT_SMARTSHEET_WEBHOOK_URL=
TENCENT_SMARTSHEET_WEBHOOK_FORMAT=smartsheet
SMARTSHEET_WEBHOOK_SECRET=
"@
}
