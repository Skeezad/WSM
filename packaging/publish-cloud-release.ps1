# Publish only a fully built and tested cloud stage. Never overwrite an existing release.
param([Parameter(Mandatory=$true)][string]$Version)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Run publication through the release workflow.' }
if ($Version -notmatch '^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$') { throw 'Invalid version' }
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$tag = "v$Version"
$repo = $env:GITHUB_REPOSITORY
$commit = (& git -C $root rev-parse HEAD).Trim()
foreach ($name in @("WSM-$Version-win64.zip", "WSM-Setup-$Version.exe", "WSM-$Version-source.zip", 'build-info.json')) {
    if (!(Test-Path -LiteralPath (Join-Path $dist $name))) { throw "Missing release artifact: $name" }
}
$assets = @(Get-ChildItem -LiteralPath $dist -File | Where-Object { $_.Extension -in @('.zip','.exe') -or $_.Name -eq 'build-info.json' })
$assets | ForEach-Object { (Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant() + '  ' + $_.Name } |
    Set-Content (Join-Path $dist 'SHA256SUMS.txt') -Encoding ascii
$notes = @"
WSM $Version — Windows Subsystem for macOS

Developed and maintained by Skeezad. Independently published WSM edition; upstream source attribution is retained in NOTICE.

### Downloads
- **WSM-Setup-$Version.exe**: Windows x64 installer and in-place updates. Save your Mac work and shut down macOS first.
- **WSM-$Version-win64.zip**: portable Windows x64 package. Extract it and open bin/WsmManager.exe.
- **WSM-$Version-source.zip**: this edition's source at commit $commit.
- **WSM-runtime-source-0.2.8.zip**: the pinned upstream source distribution for the unchanged runtime dependencies. See build-info.json and packaging/patches/QEMU-SOURCES.txt for provenance.
- **SHA256SUMS.txt**: artifact checksums.

### Included
- Redesigned launcher, Persian/RTL support and custom window controls.
- Full Mac desktop, app windows, foreground launch connection and partial-frame streaming.
- Verified local InstallAssistant.pkg import, Recovery preview and transfer progress.
- Opt-in GitHub update notifications with release notes and SHA-256 verification.

Built and packaged on GitHub Actions, without uploading a binary package from the maintainer's PC. Native host components and the modified importer are compiled from this commit; unchanged QEMU/GPU/runtime dependencies are downloaded from the SHA-256-pinned 0.2.8 distribution. No macOS image, personal VM, password or SSH key is included.

The cloud build runs native, JavaScript and Rust tests plus a fresh-install/upgrade smoke test. These are not a fresh macOS installation test on another physical PC. The installer is not publisher-signed. macOS is downloaded separately during setup; compatibility and graphics performance vary by system.

راهنمای فارسی: https://github.com/$repo/blob/$tag/README.fa.md
"@
$notesPath = Join-Path $dist 'release-notes.md'
$notes | Set-Content -LiteralPath $notesPath -Encoding utf8
& gh release view $tag --repo $repo *> $null
if ($LASTEXITCODE -eq 0) { throw 'This release already exists; no assets were overwritten.' }
& gh release create $tag --repo $repo --target $commit --draft --title "WSM $Version" --notes-file $notesPath
if ($LASTEXITCODE) { throw 'Could not create the draft release.' }
foreach ($asset in $assets) {
    & gh release upload $tag $asset.FullName --repo $repo
    if ($LASTEXITCODE) { throw "Upload failed: $($asset.Name). Release remains a draft." }
}
& gh release upload $tag (Join-Path $dist 'SHA256SUMS.txt') --repo $repo
if ($LASTEXITCODE) { throw 'Checksum upload failed. Release remains a draft.' }
$release = & gh api "repos/$repo/releases/tags/$tag" | ConvertFrom-Json
if ($LASTEXITCODE) { throw 'Could not verify uploaded release metadata.' }
foreach ($asset in $assets) {
    $remote = @($release.assets | Where-Object name -eq $asset.Name)
    $digest = 'sha256:' + (Get-FileHash -LiteralPath $asset.FullName).Hash.ToLowerInvariant()
    if ($remote.Count -ne 1 -or $remote[0].digest -ne $digest -or $remote[0].size -ne $asset.Length) {
        throw "GitHub digest/size mismatch: $($asset.Name). Release remains a draft."
    }
}
$installer = @($release.assets | Where-Object name -eq "WSM-Setup-$Version.exe")
$manifest = @{
    tag_name=$tag;name=$release.name;body=$notes;html_url=$release.html_url
    published_at=[DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    draft=$false;prerelease=$false;assets=@($installer[0])
}
$manifest | ConvertTo-Json -Depth 12 | Set-Content (Join-Path $dist 'wsm-update.json') -Encoding utf8
& gh release upload $tag (Join-Path $dist 'wsm-update.json') --repo $repo
if ($LASTEXITCODE) { throw 'Update manifest upload failed. Release remains a draft.' }
& gh release edit $tag --repo $repo --draft=false --latest
if ($LASTEXITCODE) { throw 'Could not publish the verified draft release.' }
"## Published WSM $Version`n`nhttps://github.com/$repo/releases/tag/$tag`n`nSource commit: $commit" >> $env:GITHUB_STEP_SUMMARY
