# Start the disposable ResQksd synthetic environment. No database is installed on Windows.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$private = Join-Path $root 'portable/private'
$envFile = Join-Path $private 'stack.env'
$accountsFile = Join-Path $private 'accounts.json'
$pgpassFile = Join-Path $private 'backend.pgpass'
$composeFile = Join-Path $root 'compose.synthetic.yml'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw 'Docker CLI not found. Install and start Docker Desktop with the WSL 2 backend.'
}
if ($env:DOCKER_HOST -and $env:DOCKER_HOST -notmatch '^npipe://') {
    throw 'Unset DOCKER_HOST or select a local Docker Desktop Windows named pipe; remote engines are not supported.'
}
$context = & docker context inspect --format '{{.Endpoints.docker.Host}}' 2>$null
if ($LASTEXITCODE -ne 0 -or $context -notmatch '^npipe://') {
    throw 'Use a local Docker Desktop Windows named-pipe context. Remote Docker contexts are not supported by this script.'
}
$osType = & docker info --format '{{.OSType}}' 2>$null
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is not running or cannot be reached.' }
if ($osType -ne 'linux') { throw 'Switch Docker Desktop to Linux containers and enable its WSL 2 backend.' }
& docker compose version *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose v2 is required.' }

$paths = @($envFile, $accountsFile, $pgpassFile)
$present = @($paths | Where-Object { Test-Path -LiteralPath $_ }).Count
if ($present -gt 0 -and $present -ne $paths.Count) {
    throw 'Synthetic credentials are incomplete. Do not overwrite them; see the reset instructions in docs/teammate-testing-setup.md.'
}
if ($present -eq 0) {
    New-Item -ItemType Directory -Path $private -Force | Out-Null
    function New-RandomValue([int]$length = 32) {
        $bytes = New-Object byte[] $length
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
    }
    $dbAdmin = New-RandomValue
    $dbBackend = New-RandomValue
    $jwtAccess = New-RandomValue 48
    $jwtRefresh = New-RandomValue 48
    $roles = @(
        @{ role='ADMIN'; department=$null },
        @{ role='CITIZEN'; department=$null },
        @{ role='DEOC_COORDINATOR'; department=$null },
        @{ role='DISTRICT_COLLECTOR'; department=$null },
        @{ role='FIRE_RESCUE'; department='FIRE_RESCUE' },
        @{ role='POLICE'; department='POLICE' },
        @{ role='HEALTH'; department='HEALTH' },
        @{ role='LOCAL_AUTHORITY'; department='LOCAL_AUTHORITY' }
    )
    $accounts = @($roles | ForEach-Object {
        [ordered]@{role=$_.role; department=$_.department; email=($_.role.ToLowerInvariant() + '@example.invalid'); password=(New-RandomValue 24)}
    })
    $values = @{}
    $values[$envFile] = "SYNTHETIC_DB_ADMIN_PASSWORD=$dbAdmin`nBACKEND_DB_PASSWORD=$dbBackend`nJWT_ACCESS_SECRET=$jwtAccess`nJWT_REFRESH_SECRET=$jwtRefresh`n"
    $values[$pgpassFile] = "db:5432:resqksd_synthetic:resqksd_backend_login:$dbBackend`n"
    $values[$accountsFile] = ($accounts | ConvertTo-Json -Depth 4) + "`n"
    $encoding = [System.Text.UTF8Encoding]::new($false)
    foreach ($path in $paths) {
        $file = [System.IO.File]::Open($path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
        try {
            $writer = [System.IO.StreamWriter]::new($file, $encoding)
            try { $writer.Write($values[$path]) } finally { $writer.Dispose() }
        } finally { $file.Dispose() }
    }
    Write-Host 'Generated private, local synthetic credentials. Do not share portable/private/.'
}
Push-Location $root
try {
    & docker compose --env-file $envFile -f $composeFile up --build -d
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose did not start successfully. See the troubleshooting guide.' }
    & docker compose --env-file $envFile -f $composeFile ps -a
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the Compose service status.' }
} finally { Pop-Location }
Write-Host 'Containers started. Database setup may still be in progress; see the testing guide for readiness checks.'
Write-Host 'Frontend: http://127.0.0.1:5174/'
Write-Host 'Readiness: http://127.0.0.1:3001/api/v1/health/ready'
Write-Host 'Swagger: http://127.0.0.1:3001/api/docs'
Write-Host 'Open portable/private/accounts.json privately for the test accounts.'
