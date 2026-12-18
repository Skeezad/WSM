# Complete a cloud draft using only small metadata files; never re-upload its binaries.
param([Parameter(Mandatory=$true)][string]$Version,[Parameter(Mandatory=$true)][long]$BuildRunId)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Finalize on a GitHub runner.' }
if ($Version -notmatch '^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$' -or $BuildRunId -le 0) { throw 'Invalid release inputs' }
$repo = $env:GITHUB_REPOSITORY
$base = "https://api.github.com/repos/$repo"
$headers = @{Authorization="Bearer $env:GH_TOKEN";Accept='application/vnd.github+json';'User-Agent'='WSM-cloud-finalizer';'X-GitHub-Api-Version'='2022-11-28'}
try {
    $run = Invoke-RestMethod "$base/actions/runs/$BuildRunId" -Headers $headers
    $workflow = Invoke-RestMethod "$base/actions/workflows/release.yml" -Headers $headers
    if ($run.workflow_id -ne $workflow.id) { throw 'The supplied run is not the WSM release builder.' }
    $jobs = Invoke-RestMethod "$base/actions/runs/$BuildRunId/jobs?per_page=100" -Headers $headers
    $job = @($jobs.jobs | Where-Object name -eq 'Windows x64 build, tests and release')
    if ($job.Count -ne 1) { throw 'Expected one release build job.' }
    foreach ($name in @('Check out source','Validate release version','Fetch and verify pinned runtime dependencies on the runner',
        'Build native WSM from this source','Test native WSM and launcher behavior','Build and test the modified local-package importer',
        'Stage a clean portable release','Compile the Windows installer on the runner',
        'Test fresh install, upgrade and running-runtime refusal','Record build provenance')) {
        $step = @($job[0].steps | Where-Object name -eq $name)
        if ($step.Count -ne 1 -or $step[0].conclusion -ne 'success') { throw "Build validation did not pass: $name" }
    }
    $releases = Invoke-RestMethod "$base/releases?per_page=100" -Headers $headers
    $matchingReleases = @($releases | Where-Object tag_name -eq "v$Version")
    if ($matchingReleases.Count -ne 1) { throw 'Expected one matching release.' }
    $release = $matchingReleases[0]
    # Drafts do not resolve through /releases/tags and have temporary asset URLs.
    if (!$release.draft) { throw 'The release is already public; nothing was overwritten.' }
    if ($release.target_commitish -ne $run.head_sha) { throw 'Draft and tested source commits differ.' }
    $required = @("WSM-$Version-win64.zip","WSM-Setup-$Version.exe","WSM-$Version-source.zip",'WSM-runtime-source-0.2.8.zip','build-info.json','SHA256SUMS.txt')
    foreach ($name in $required) {
        $asset = @($release.assets | Where-Object name -eq $name)
        if ($asset.Count -ne 1 -or $asset[0].state -ne 'uploaded' -or $asset[0].size -le 0 -or $asset[0].digest -notmatch '^sha256:[a-f0-9]{64}$') { throw "Missing or invalid asset: $name" }
    }
    $temporary = Join-Path $env:RUNNER_TEMP "wsm-finalize-$BuildRunId"
    New-Item -ItemType Directory -Force $temporary | Out-Null
    $binaryHeaders = $headers.Clone();$binaryHeaders.Accept = 'application/octet-stream'
    foreach ($name in @('SHA256SUMS.txt','build-info.json')) {
        $asset = @($release.assets | Where-Object name -eq $name)[0]
        $destination = Join-Path $temporary $name
        Invoke-WebRequest "$base/releases/assets/$($asset.id)" -Headers $binaryHeaders -OutFile $destination
        if (('sha256:'+(Get-FileHash -LiteralPath $destination).Hash.ToLowerInvariant()) -ne $asset.digest) { throw "Downloaded metadata checksum mismatch: $name" }
    }
    $checksums = @{}
    foreach ($line in Get-Content (Join-Path $temporary 'SHA256SUMS.txt')) {
        if ($line -notmatch '^([a-f0-9]{64})  ([A-Za-z0-9._-]+)$') { throw 'Invalid checksum manifest line.' }
        $checksum=$Matches[1];$name=$Matches[2]
        if ($checksums.ContainsKey($name)) { throw 'Duplicate checksum entry.' }
        $checksums[$name]=$checksum
    }
    foreach ($name in $required | Where-Object { $_ -ne 'SHA256SUMS.txt' }) {
        $asset = @($release.assets | Where-Object name -eq $name)[0]
        if (!$checksums.ContainsKey($name) -or $asset.digest -ne ('sha256:'+$checksums[$name])) { throw "Published checksum mismatch: $name" }
    }
    $info = Get-Content (Join-Path $temporary 'build-info.json') -Raw | ConvertFrom-Json
    $lock = Get-Content (Join-Path $PSScriptRoot 'runtime-artifacts.lock.json') -Raw | ConvertFrom-Json
    if ($info.source_commit -ne $run.head_sha -or $info.version -ne $Version -or $info.creator -ne 'Skeezad' -or
        $info.run_url -ne "https://github.com/$repo/actions/runs/$BuildRunId" -or $info.runtime_inputs.portable.sha256 -ne $lock.portable.sha256 -or
        $checksums['WSM-runtime-source-0.2.8.zip'] -ne $lock.source.sha256) { throw 'Build provenance does not match the tested/pinned inputs.' }
    $installer = @($release.assets | Where-Object name -eq "WSM-Setup-$Version.exe")[0]
    $installer.browser_download_url = "https://github.com/$repo/releases/download/v$Version/WSM-Setup-$Version.exe"
    $manifest = @{
        tag_name="v$Version";name=$release.name;body=$release.body
        html_url="https://github.com/$repo/releases/tag/v$Version"
        published_at=[DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
        draft=$false;prerelease=$false;assets=@($installer)
    }
    $manifestPath = Join-Path $temporary 'wsm-update.json'
    $manifest | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $manifestPath -Encoding utf8
    if (@($release.assets | Where-Object name -eq 'wsm-update.json').Count) { throw 'Update manifest already exists; inspect before replacing it.' }
    & gh release upload "v$Version" $manifestPath --repo $repo
    if ($LASTEXITCODE) { throw 'Update manifest upload failed; release stays private.' }
    $verified = Invoke-RestMethod "$base/releases/$($release.id)" -Headers $headers
    $remoteManifest = @($verified.assets | Where-Object name -eq 'wsm-update.json')
    if ($remoteManifest.Count -ne 1 -or $remoteManifest[0].digest -ne ('sha256:'+(Get-FileHash $manifestPath).Hash.ToLowerInvariant())) { throw 'Manifest verification failed; release stays private.' }
    $body = @{draft=$false;make_latest='true'} | ConvertTo-Json
    $published = Invoke-RestMethod "$base/releases/$($release.id)" -Method Patch -Headers $headers -ContentType 'application/json' -Body $body
    if ($published.draft -or $published.tag_name -ne "v$Version" -or $published.html_url -ne $manifest.html_url) { throw 'Unexpected publication result.' }
    "## Published WSM $Version`n`n$($published.html_url)`n`nTested source commit: $($run.head_sha)" >> $env:GITHUB_STEP_SUMMARY
    Write-Host "Published and verified: $($published.html_url)"
} finally { $headers.Clear() }
