<#
.SYNOPSIS
    Boot-time startup script that runs on 192.168.0.115 via Windows Task Scheduler (PlaneAutoStart).
.DESCRIPTION
    Ensures com.docker.service and Docker Desktop are started, verifies the Plane image store is mounted,
    and brings up the Plane Docker Compose stack in C:\Projects\plane without pulling from remote registries.
#>
$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"

$planeDir = "C:\Projects\plane"
$composeFile = Join-Path $planeDir "docker-compose.deploy.yml"
$envFile = Join-Path $planeDir ".env"
$logFile = Join-Path $planeDir "boot-start.log"
$dockerExe = "C:\Program Files\Docker\Docker\resources\bin\docker.exe"

# Keep log file bounded (< 512 KB)
if ((Test-Path $logFile) -and (Get-Item $logFile).Length -gt 524288) {
    Move-Item -Path $logFile -Destination "$logFile.old" -Force -ErrorAction SilentlyContinue
}

function Write-BootLog {
    param([string]$Message)
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
    Add-Content -Path $logFile -Value $line -Encoding UTF8
}

$sessionId = (Get-Process -Id $PID).SessionId
Write-BootLog "=== PlaneAutoStart triggered (User=$env:USERNAME Session=$sessionId) ==="

if (-not (Test-Path $composeFile) -or -not (Test-Path $envFile)) {
    Write-BootLog "ERROR: Missing $composeFile or $envFile."
    exit 1
}

# 1. Ensure Docker Windows service is running
try {
    $svc = Get-Service -Name "com.docker.service" -ErrorAction SilentlyContinue
    if ($svc -and $svc.Status -ne "Running") {
        Write-BootLog "Starting com.docker.service..."
        Start-Service -Name "com.docker.service" -ErrorAction Stop
    }
} catch {
    Write-BootLog "Warning: could not start com.docker.service directly: $_"
}

# 2. Ensure Docker Desktop engine is running
$v = & $dockerExe info --format "{{.ServerVersion}}" 2>$null
if ($LASTEXITCODE -ne 0 -or -not $v) {
    Write-BootLog "Docker Desktop not ready; launching via 'docker desktop start'..."
    $startOut = & $dockerExe desktop start 2>&1 | Out-String
    Write-BootLog "docker desktop start exit=$LASTEXITCODE out=$($startOut.Trim())"
}

$ready = $false
for ($i = 0; $i -lt 90; $i++) {
    $v = & $dockerExe info --format "{{.ServerVersion}}" 2>$null
    if ($LASTEXITCODE -eq 0 -and $v) {
        Write-BootLog "Docker Desktop engine ready (v$v)."
        $ready = $true
        break
    }
    Start-Sleep -Seconds 2
}

if (-not $ready) {
    Write-BootLog "ERROR: Timed out waiting for Docker Desktop engine."
    exit 1
}

# 3. Verify Plane image store is mounted
$imgs = & $dockerExe images --format "{{.Repository}}:{{.Tag}}" 2>&1
$hasPlane = ($imgs | Select-String -SimpleMatch "plane-local/web:preview") -ne $null
Write-BootLog "Image count=$(@($imgs).Count) hasPlaneWeb=$hasPlane"
if (-not $hasPlane) {
    Write-BootLog "ERROR: plane-local/web:preview not found in image store!"
    exit 1
}

# 4. Bring up Plane stack
Set-Location $planeDir
Write-BootLog "Running docker compose up -d --pull never..."
$upOut = & $dockerExe compose -f $composeFile --env-file $envFile up -d --pull never 2>&1 | Out-String
$upExit = $LASTEXITCODE
Write-BootLog "docker compose up exit=$upExit"
if ($upExit -ne 0) {
    Write-BootLog "compose error output:`n$upOut"
    exit $upExit
}

$psOut = & $dockerExe compose -f $composeFile ps --format "table {{.Name}}`t{{.Status}}" 2>&1 | Out-String
Write-BootLog "Containers:`n$psOut"
Write-BootLog "=== PlaneAutoStart completed successfully ==="
exit 0
