param(
    [Parameter(Position = 0)]
    [ValidateSet('both', 'web', 'phone', 'status', 'stop')]
    [string]$Mode = 'both',
    [string]$LanIp
)

$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$expoCli = Join-Path $workspace 'node_modules/expo/bin/cli'
$expoPorts = @(8081, 8083)

function Get-Listeners([int]$Port) {
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object { Get-CimInstance Win32_Process -Filter "ProcessId=$_" }
}

function Test-WorkspaceExpo($Process) {
    return $Process.Name -eq 'node.exe' -and
        $Process.CommandLine -like "*$workspace\node_modules*" -and
        $Process.CommandLine -match '[\\/]expo[\\/]bin[\\/]cli["\s]+start\b'
}

function Invoke-Compose {
    & docker compose --progress plain @args
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose exited with code $LASTEXITCODE." }
}

Push-Location $workspace
try {
    if ($Mode -eq 'status') {
        $ports = [ordered]@{
            '8081' = 'Metro for combined or desktop web'
            '8083' = 'Metro for Expo Go only'
            '8000' = 'FastAPI HTTP and multiplayer WebSocket'
            '54322' = 'PostgreSQL on Windows (container port 5432)'
        }
        foreach ($entry in $ports.GetEnumerator()) {
            $listeners = @(Get-Listeners ([int]$entry.Key))
            $state = if ($listeners) {
                ($listeners | ForEach-Object { "$($_.Name) [$($_.ProcessId)]" }) -join ', '
            } else { 'not listening' }
            Write-Host "$($entry.Key)  $($entry.Value)  $state"
        }
        Invoke-Compose ps
        return
    }

    if ($Mode -eq 'stop') {
        foreach ($port in $expoPorts) {
            foreach ($listener in Get-Listeners $port) {
                if (Test-WorkspaceExpo $listener) {
                    Stop-Process -Id $listener.ProcessId
                    Write-Host "Stopped CRICVERSE Metro on port $port."
                } else {
                    Write-Host "Port $port belongs to $($listener.Name) [$($listener.ProcessId)]. Left running."
                }
            }
        }
        Invoke-Compose stop api db
        return
    }

    if (!(Test-Path -LiteralPath $expoCli)) { throw 'Run npm.cmd ci to install the workspace dependencies.' }
    $lan = $Mode -ne 'web'
    $port = if ($Mode -eq 'phone') { 8083 } else { 8081 }
    if (Get-Listeners $port) { throw "Port $port is already in use. Run npm.cmd run dev:status to see its owner." }
    if ($LanIp) {
        $parsed = [System.Net.IPAddress]::Parse($LanIp)
        if (!$lan -or $parsed.AddressFamily -ne 'InterNetwork' -or [System.Net.IPAddress]::IsLoopback($parsed)) {
            throw 'Pass -LanIp with the Windows host Wi-Fi IPv4 address in both or phone mode.'
        }
        $env:REACT_NATIVE_PACKAGER_HOSTNAME = $LanIp
    } else {
        Remove-Item Env:REACT_NATIVE_PACKAGER_HOSTNAME -ErrorAction SilentlyContinue
    }

    $env:CRICVERSE_BIND = if ($lan) { '0.0.0.0' } else { '127.0.0.1' }
    if (!$env:CRICVERSE_DEV_POWER_GRANTS) { $env:CRICVERSE_DEV_POWER_GRANTS = '1' }
    $env:EXPO_NO_DOTENV = '1'
    Remove-Item Env:EXPO_PUBLIC_API_URL -ErrorAction SilentlyContinue
    Invoke-Compose up -d --wait db
    foreach ($migration in @('202612050002_room_games.sql', '202612060001_guest_avatar.sql', '202612060002_accounts.sql', '202612080001_account_email.sql', '202612090001_power_inventory.sql', '202612270001_economy.sql')) {
        Get-Content -Raw (Join-Path $workspace "supabase/migrations/$migration") |
            docker compose exec -T -e 'PGOPTIONS=-c client_min_messages=warning' db psql -q -v ON_ERROR_STOP=1 -U cricverse -d cricverse
        if ($LASTEXITCODE -ne 0) { throw "Database migration $migration failed." }
    }
    Invoke-Compose up --build -d --wait api

    if ($Mode -ne 'phone') { Write-Host 'Desktop web  http://localhost:8081' }
    if ($lan) { Write-Host "Expo Go  Scan the QR below on the same Wi-Fi. Metro port $port, API port 8000." }
    Write-Host 'Ctrl+C stops Metro. npm.cmd run dev:stop stops Metro and the Compose services.'
    $expoArgs = @('start', '--port', "$port")
    if ($lan) { $expoArgs += @('--go', '--lan') } else { $expoArgs += '--localhost' }
    if ($Mode -ne 'phone') { $expoArgs += '--web' }
    Push-Location (Join-Path $workspace 'apps/mobile')
    try { & node $expoCli @expoArgs } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
