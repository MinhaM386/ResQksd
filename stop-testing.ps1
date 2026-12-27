# Stop only the synthetic Compose project; preserve its database volume and credentials.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$envFile = Join-Path $root 'portable/private/stack.env'
$composeFile = Join-Path $root 'compose.synthetic.yml'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI not found.' }
if ($env:DOCKER_HOST -and $env:DOCKER_HOST -notmatch '^npipe://') {
    throw 'Unset DOCKER_HOST or select a local Docker Desktop Windows named pipe; remote engines are not supported.'
}
$context = & docker context inspect --format '{{.Endpoints.docker.Host}}' 2>$null
if ($LASTEXITCODE -ne 0 -or $context -notmatch '^npipe://') { throw 'Select the local Docker Desktop Windows named-pipe context.' }
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Synthetic environment file not found; nothing was stopped.' }
Push-Location $root
try {
    & docker compose --env-file $envFile -f $composeFile down
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose did not stop successfully.' }
} finally { Pop-Location }
Write-Host 'Synthetic containers stopped. The synthetic database volume and local credentials were preserved.'
