param([Parameter(Mandatory=$true)][string]$Version)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Installer smoke tests must run on a disposable GitHub runner.' }
$setup = (Resolve-Path "dist/WSM-Setup-$Version.exe").Path
$smoke = Join-Path $env:RUNNER_TEMP 'WSM smoke تست'
function Install-Smoke([string]$Name,[string[]]$Extra=@()) {
    $log = Join-Path $env:RUNNER_TEMP "wsm-$Name.log"
    $arguments = @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/NOICONS',('/DIR="'+$smoke+'"'),('/LOG="'+$log+'"')) + $Extra
    $process = Start-Process -FilePath $setup -ArgumentList $arguments -WindowStyle Hidden -PassThru -Wait
    Write-Host "$Name installer exit: $($process.ExitCode)"
    if ($process.ExitCode -ne 0) { Get-Content -LiteralPath $log -Tail 35 | Write-Host }
    return $process.ExitCode
}
if ((Install-Smoke 'fresh') -ne 0) { throw 'Fresh installation failed' }
if ((Get-Item (Join-Path $smoke 'bin/WsmManager.exe')).VersionInfo.ProductVersion -ne $Version) { throw 'Wrong installed version' }
$config = Join-Path $smoke 'runtime/config'
$vms = Join-Path $smoke 'runtime/reims-ctl/vms'
New-Item -ItemType Directory -Force $config,$vms | Out-Null
$configMarker = Join-Path $config 'smoke-preserve.txt'
$diskMarker = Join-Path $vms 'smoke-preserve.qcow2'
'disposable settings marker' | Set-Content -LiteralPath $configMarker
'disposable VM marker, not a VM' | Set-Content -LiteralPath $diskMarker
$configHash = (Get-FileHash -LiteralPath $configMarker).Hash
$diskHash = (Get-FileHash -LiteralPath $diskMarker).Hash
if ((Install-Smoke 'upgrade' @('/UPGRADE=1')) -ne 0) { throw 'Upgrade failed' }
if ((Get-FileHash -LiteralPath $configMarker).Hash -ne $configHash -or (Get-FileHash -LiteralPath $diskMarker).Hash -ne $diskHash) { throw 'Upgrade modified runtime data' }
$qemu = Join-Path $smoke 'runtime/reims-ctl/qemu/current/bin/qemu-system-x86_64.exe'
$handle = [IO.File]::Open($qemu,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
try { $refused = Install-Smoke 'locked-runtime' @('/UPGRADE=1') } finally { $handle.Dispose() }
if ($refused -eq 0) { throw 'Installer did not refuse a locked runtime' }
if ((Get-FileHash -LiteralPath $configMarker).Hash -ne $configHash -or (Get-FileHash -LiteralPath $diskMarker).Hash -ne $diskHash) { throw 'Refused upgrade modified runtime data' }
Write-Host 'Fresh install, Unicode path, upgrade preservation and locked-runtime refusal passed.'
