# Fetch only pinned, unchanged runtime dependencies on a GitHub runner.
# WSM binaries, UI, guest scripts and the modified importer are built from this repository.
param([Parameter(Mandatory=$true)][string]$DownloadDir)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Run this dependency fetch through the cloud release workflow.' }
$root = Split-Path -Parent $PSScriptRoot
$lock = Get-Content (Join-Path $PSScriptRoot 'runtime-artifacts.lock.json') -Raw | ConvertFrom-Json
New-Item -ItemType Directory -Force $DownloadDir | Out-Null
foreach ($kind in @('portable','source')) {
    $item = $lock.$kind
    $destination = Join-Path $DownloadDir "$kind.zip"
    Invoke-WebRequest -Uri $item.url -OutFile $destination -MaximumRetryCount 3
    if ((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash -ne $item.sha256) { throw "Pinned $kind archive checksum mismatch" }
}
$unpack = Join-Path $DownloadDir 'portable'
Expand-Archive -LiteralPath (Join-Path $DownloadDir 'portable.zip') -DestinationPath $unpack
$candidates = @($unpack) + @(Get-ChildItem -LiteralPath $unpack -Directory | Select-Object -ExpandProperty FullName)
$roots = @($candidates | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'cache/cargo/bin/reims-ctl.exe') })
if ($roots.Count -ne 1) { throw 'Expected one pinned upstream runtime root' }
$upstream = $roots[0]
foreach ($entry in $lock.testedRuntimeFiles) {
    $file = Join-Path $upstream $entry.path
    if (!(Test-Path -LiteralPath $file)) { throw "Missing runtime: $($entry.path)" }
    $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host "$($entry.path): $actual"
    if ($actual -ne $entry.sha256) { throw "Runtime differs from the locally tested dependency: $($entry.path)" }
}
function Copy-CloudDirectory([string]$Relative) {
    $destination = Join-Path $root $Relative
    New-Item -ItemType Directory -Force $destination | Out-Null
    & robocopy (Join-Path $upstream $Relative) $destination /E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Could not prepare $Relative" }
}
Copy-CloudDirectory 'runtime/reims-ctl/qemu/current'
Copy-CloudDirectory 'runtime/reims-ctl/prebuilt'
$cargo = Join-Path $root 'cache/cargo/bin'
New-Item -ItemType Directory -Force $cargo | Out-Null
Copy-Item -LiteralPath (Join-Path $upstream 'cache/cargo/bin/reims-ctl.exe') -Destination $cargo
# Published source and notices travel with the unchanged dependency distribution.
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
Copy-Item -LiteralPath (Join-Path $DownloadDir 'source.zip') -Destination (Join-Path $dist "WSM-runtime-source-$($lock.version).zip")
Add-Type -AssemblyName System.IO.Compression.FileSystem
$source = [IO.Compression.ZipFile]::OpenRead((Join-Path $DownloadDir 'source.zip'))
try {
    Write-Host "Upstream source entries: $($source.Entries.Count)"
    $source.Entries | Where-Object { $_.FullName -match 'QEMU-SOURCES|COPYING|LICENSE|install-ctl|qemu.*patch' } |
        Select-Object -First 24 -ExpandProperty FullName | Write-Host
} finally { $source.Dispose() }
"WSM_UPSTREAM_ROOT=$upstream" >> $env:GITHUB_ENV
# robocopy's 1..7 codes mean success; do not let the runner treat one as a failure.
$global:LASTEXITCODE = 0
