param([Parameter(Mandatory=$true)][string]$Stage)
$ErrorActionPreference = 'Stop'
$resolved = (Resolve-Path -LiteralPath $Stage).Path
$leaks = @(Get-ChildItem -LiteralPath $resolved -Recurse -Force | Where-Object {
    $_.FullName -match '\\(EBWebView|vms|installers|snapshots)(\\|$)' -or
    $_.FullName -match '\\runtime\\config(\\|$)' -or
    $_.Name -in @('apps.json','id_ed25519','id_ed25519.pub','password','runtime-ready.json','license-acceptance.json','recent-apps.txt') -or
    $_.Extension -in @('.qcow2','.img','.dmg','.pkg','.iso','.vmdk','.vhdx')
})
if ($leaks.Count) { throw "Private/runtime data found in stage: $($leaks[0].Name)" }
foreach ($required in @('bin/wsmd.exe','bin/WsmManager.exe','bin/wsm.exe','bin/wsmlaunch.exe','ui/index.html',
    'cache/cargo/bin/reims-util.exe','cache/cargo/bin/reims-ctl.exe','runtime/reims-ctl/qemu/current/share/kvmvapic.bin',
    'runtime/reims-ctl/qemu/current/share/efi-virtio.rom','NOTICE','LICENSE','THIRD_PARTY_NOTICES.md')) {
    if (!(Test-Path -LiteralPath (Join-Path $resolved $required) -PathType Leaf)) { throw "Missing release file: $required" }
}
Write-Host 'Clean release stage verified.'
