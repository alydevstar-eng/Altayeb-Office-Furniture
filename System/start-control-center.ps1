param(
  [Parameter(Mandatory = $true)][string]$Root,
  [Parameter(Mandatory = $true)][string]$NodeExe,
  [Parameter(Mandatory = $true)][string]$ServerFile,
  [Parameter(Mandatory = $true)][string]$Launcher,
  [Parameter(Mandatory = $true)][string]$ChromeExe,
  [Parameter(Mandatory = $true)][string]$Port,
  [Parameter(Mandatory = $true)][string]$Pin
)

$ErrorActionPreference = 'Stop'
$Root = $Root.TrimEnd('\')

$base = "http://127.0.0.1:$Port"
$controlUrls = @("$base/", "http://localhost:$Port/")
$frontendUrl = 'http://127.0.0.1:3000/'
$backendUrl = 'http://127.0.0.1:3001/api/health'
$logFile = Join-Path $Root 'System\.logs\control-server.log'

function Test-Url {
  param([string]$Url, [int]$TimeoutSec = 4)
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec $TimeoutSec
    $code = [int]$response.StatusCode
    return ($code -ge 200 -and $code -lt 400)
  } catch {
    return $false
  }
}

function Test-AnyUrl {
  param([string[]]$Urls, [int]$TimeoutSec = 4)
  foreach ($url in $Urls) {
    if (Test-Url -Url $url -TimeoutSec $TimeoutSec) { return $true }
  }
  return $false
}

function Get-PortPids {
  param([int]$PortNumber)
  $pids = @()
  try {
    $connections = Get-NetTCPConnection -LocalPort $PortNumber -State Listen -ErrorAction SilentlyContinue
    foreach ($connection in $connections) {
      if ($connection.OwningProcess -and $connection.OwningProcess -gt 4) {
        $pids += $connection.OwningProcess
      }
    }
  } catch {
    # A machine without the NetTCPConnection module simply has no listener info.
  }
  return @($pids | Select-Object -Unique)
}

function Repair-Port {
  param(
    [int]$PortNumber,
    [string[]]$Urls,
    [string]$Needle,
    [string]$Label
  )

  if (Test-AnyUrl -Urls $Urls -TimeoutSec 4) {
    Write-Host "[$Label] service is already healthy."
    return $true
  }

  $listeners = Get-PortPids -PortNumber $PortNumber
  if ($listeners.Count -eq 0) {
    Write-Host "[$Label] port $PortNumber is free."
    return $true
  }

  $stopped = $false
  $unknown = @()
  foreach ($processId in $listeners) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
    if (-not $process) { continue }
    $commandLine = [string]$process.CommandLine
    $isOurs = $commandLine.IndexOf($Needle, [StringComparison]::OrdinalIgnoreCase) -ge 0
    if ($isOurs) {
      Write-Host "[$Label] stopping stale process $processId on port $PortNumber..."
      & taskkill.exe /PID $processId /T /F > $null 2>&1
      $stopped = $true
    } else {
      $unknown += "$processId ($($process.Name))"
    }
  }

  if (-not $stopped -and $unknown.Count -gt 0) {
    Write-Host "[$Label] ERROR: port $PortNumber is used by another application: $($unknown -join ', ')"
    return $false
  }
  if ($unknown.Count -gt 0) {
    Write-Host "[$Label] warning: other processes on port $PortNumber were left untouched: $($unknown -join ', ')"
  }

  if ($stopped) {
    for ($i = 0; $i -lt 20; $i++) {
      Start-Sleep -Milliseconds 400
      if ((Get-PortPids -PortNumber $PortNumber).Count -eq 0) { break }
    }
  }
  return $true
}

function Start-WhatsAppDocker {
  param([string]$ProjectRoot)

  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $composeFile = Join-Path $ProjectRoot 'docker-compose.whatsapp.yml'
    if (-not (Test-Path $composeFile)) {
      return
    }

    $dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $dockerCmd) {
      Write-Host '[Docker] docker CLI not found. Skipping WhatsApp containers (WAHA + Redis + Chatwoot).'
      return
    }

    $dockerReady = $false
    & docker info > $null 2>&1
    if ($LASTEXITCODE -eq 0) { $dockerReady = $true }

    if (-not $dockerReady) {
      $binDir = Split-Path $dockerCmd.Source -Parent
      $resourcesDir = Split-Path $binDir -Parent
      $dockerRootDir = Split-Path $resourcesDir -Parent
      $dockerDesktopPaths = @(
        (Join-Path $dockerRootDir 'Docker Desktop.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'),
        (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Docker\Docker\Docker Desktop.exe')
      ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique

      if ($dockerDesktopPaths.Count -gt 0) {
        Write-Host "[Docker] Starting Docker Desktop ($($dockerDesktopPaths[0]))..."
        Start-Process -FilePath $dockerDesktopPaths[0] | Out-Null
        for ($i = 0; $i -lt 45; $i++) {
          Start-Sleep -Seconds 2
          & docker info > $null 2>&1
          if ($LASTEXITCODE -eq 0) {
            $dockerReady = $true
            break
          }
        }
      }
    }

    if (-not $dockerReady) {
      Write-Host '[Docker] WARNING: Docker daemon is not running. WhatsApp containers were not started.'
      return
    }

    Write-Host '[Docker] Starting WhatsApp stack (Redis + WAHA + Chatwoot)...'
    & docker compose -f $composeFile up -d
    if ($LASTEXITCODE -eq 0) {
      Write-Host '[Docker] WhatsApp stack is up (WAHA: 3005, Chatwoot: 3006, Redis: 6379).'
    } else {
      Write-Host '[Docker] WARNING: docker compose up returned a non-zero exit code.'
    }

    $jitsiCompose = Join-Path $ProjectRoot 'docker-compose.jitsi.yml'
    if (Test-Path $jitsiCompose) {
      $jitsiEnv = Join-Path $ProjectRoot 'docker\jitsi\.env'
      $jitsiEnvExample = Join-Path $ProjectRoot 'docker\jitsi\.env.example'
      if (-not (Test-Path $jitsiEnv) -and (Test-Path $jitsiEnvExample)) {
        Copy-Item $jitsiEnvExample $jitsiEnv -Force
      }
      Write-Host '[Docker] Starting Jitsi Meet stack (Meetings & Collaboration)...'
      if (Test-Path $jitsiEnv) {
        & docker compose -f $jitsiCompose --env-file $jitsiEnv up -d
      } else {
        & docker compose -f $jitsiCompose up -d
      }
      if ($LASTEXITCODE -eq 0) {
        Write-Host '[Docker] Jitsi Meet stack is up (Web: http://localhost:8440).'
      } else {
        Write-Host '[Docker] WARNING: Jitsi docker compose up returned a non-zero exit code.'
      }
    }
  } catch {
    Write-Host "[Docker] WARNING: Failed to start WhatsApp stack: $($_.Exception.Message)"
  } finally {
    $ErrorActionPreference = $prevPref
  }
}

function Start-TailscaleFunnel {
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $tsCmd = Get-Command tailscale -ErrorAction SilentlyContinue
    $tsExe = if ($tsCmd) { $tsCmd.Source } elseif (Test-Path 'C:\Program Files\Tailscale\tailscale.exe') { 'C:\Program Files\Tailscale\tailscale.exe' } else { $null }
    if (-not $tsExe) {
      Write-Host '[Tailscale] tailscale.exe not found. Skipping permanent HTTPS Funnel.'
      return
    }
    $statusJson = & $tsExe status --json 2>$null | Out-String
    if (-not $statusJson) {
      Write-Host '[Tailscale] Not connected yet. Sign in to Tailscale to enable permanent HTTPS Funnel.'
      return
    }
    $statusObj = $statusJson | ConvertFrom-Json -ErrorAction SilentlyContinue
    if (-not $statusObj -or $statusObj.BackendState -ne 'Running') {
      Write-Host '[Tailscale] Tailscale is not signed in/running yet. Skipping Funnel.'
      return
    }
    $dnsName = ([string]$statusObj.Self.DNSName).TrimEnd('.')
    Write-Host "[Tailscale] Enabling permanent HTTPS Funnel for Frontend (3000) & Jitsi (8443) on $dnsName..."
    & $tsExe funnel --bg --yes 3000 > $null 2>&1
    & $tsExe funnel --bg --https=8443 --yes https+insecure://127.0.0.1:8443 > $null 2>&1
    if ($dnsName) {
      Write-Host "[Tailscale] Permanent App URL : https://$dnsName/"
      Write-Host "[Tailscale] Permanent Jitsi URL: https://$dnsName`:8443/"
    }
  } catch {
    Write-Host "[Tailscale] WARNING: $($_.Exception.Message)"
  } finally {
    $ErrorActionPreference = $prevPref
  }
}

Write-Host 'Preparing Altayeb Control Center...'

Start-WhatsAppDocker -ProjectRoot $Root
Start-TailscaleFunnel

if (-not (Repair-Port -PortNumber ([int]$Port) -Urls $controlUrls -Needle 'control-server.cjs' -Label 'Control')) { exit 2 }
if (-not (Repair-Port -PortNumber 3000 -Urls @($frontendUrl) -Needle (Join-Path $Root 'frontend') -Label 'Frontend')) { exit 3 }
if (-not (Repair-Port -PortNumber 3001 -Urls @($backendUrl) -Needle (Join-Path $Root 'backend') -Label 'Backend')) { exit 4 }

if (-not (Test-AnyUrl -Urls $controlUrls -TimeoutSec 3)) {
  Write-Host 'Starting the hidden control server...'
  & wscript.exe //B //Nologo $Launcher $NodeExe $ServerFile $logFile
  $controlReady = $false
  for ($i = 0; $i -lt 80; $i++) {
    Start-Sleep -Milliseconds 400
    if (Test-AnyUrl -Urls $controlUrls -TimeoutSec 2) { $controlReady = $true; break }
  }
  if (-not $controlReady) {
    Write-Host '[ERROR] The control server did not respond.'
    Write-Host "Check the log: $logFile"
    exit 5
  }
}

Write-Host 'Starting Backend and Frontend services...'
try {
  $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $loginBody = @{ pin = $Pin } | ConvertTo-Json -Compress
  $null = Invoke-WebRequest -UseBasicParsing -Uri "$base/api/login" -Method POST -Body $loginBody -ContentType 'application/json' -WebSession $session -TimeoutSec 10
  $null = Invoke-WebRequest -UseBasicParsing -Uri "$base/api/restart" -Method POST -WebSession $session -TimeoutSec 20
} catch {
  Write-Host "[ERROR] Could not start the services: $($_.Exception.Message)"
  exit 6
}

$localControlUrl = "http://127.0.0.1:$Port/"
$networkUrl = $localControlUrl
try {
  $snapshot = Invoke-RestMethod -UseBasicParsing -Uri "$base/api/status" -WebSession $session -TimeoutSec 10
  if ($snapshot.manager.networkUrls -and $snapshot.manager.networkUrls.Count -gt 0) {
    $networkUrl = [string]$snapshot.manager.networkUrls[0]
  }
} catch {
  # Fall back to localhost if the network address cannot be read.
}

$servicesReady = $false
for ($i = 0; $i -lt 75; $i++) {
  Start-Sleep -Seconds 1
  if ((Test-Url -Url $frontendUrl -TimeoutSec 3) -and (Test-Url -Url $backendUrl -TimeoutSec 3)) {
    $servicesReady = $true
    break
  }
}

if (-not $servicesReady) {
  Write-Host '[WARNING] One or more services are not ready yet. The Control Center will open anyway; check its Logs tab.'
}

Write-Host "Network URL for other devices: $networkUrl"
Write-Host 'Opening the Control Center in Google Chrome...'
try {
  Start-Process -FilePath $ChromeExe -ArgumentList @(
    "--app=$localControlUrl",
    '--start-maximized',
    '--no-first-run',
    '--disable-features=Translate'
  )
} catch {
  Write-Host "[ERROR] Could not open Google Chrome: $($_.Exception.Message)"
  exit 7
}

Write-Host 'Done.'
if (-not $servicesReady) { exit 8 }
exit 0
