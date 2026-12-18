# Releases and in-app updates

Owner and maintainer: **Skeezad**. Canonical repository: **https://github.com/Skeezad/WSM**.

## Cloud build without uploading a local binary

Open **Actions → Build and publish WSM → Run workflow**, select the source branch and enter its existing version, such as `1.0.0`. No ZIP needs to be uploaded from the maintainer's PC.

The Windows runner downloads the pinned WebView2 SDK, compiles WSM and the modified Rust importer, runs native/JavaScript/Rust tests, builds the portable ZIP and Inno Setup installer, and tests fresh installation and upgrade preservation on the disposable runner. It publishes only after all checks pass and GitHub confirms the uploaded asset sizes and SHA-256 digests. A failed upload leaves a draft; an existing release is never overwritten.

If the files reached a draft but final publication failed, **Actions → Finalize verified cloud draft** accepts the version and original build run ID. It verifies successful build/test steps, source commit, provenance and uploaded digests, then completes publication without downloading or uploading the large binaries again.

Unchanged QEMU/GPU/runtime dependencies are downloaded on the runner from a fixed upstream release. Both archives are SHA-256 pinned in `packaging/runtime-artifacts.lock.json`; the core runtime binaries are also compared with the dependency fingerprints used during local testing. This is a source build of this WSM edition and the modified importer, with pinned prebuilt third-party runtime components. The upstream source archive and original notices are retained, and `build-info.json` records exact inputs and the source commit.

Published assets: `WSM-Setup-X.Y.Z.exe`, `WSM-X.Y.Z-win64.zip`, this edition's source ZIP, the pinned runtime source snapshot, `SHA256SUMS.txt`, `build-info.json` and `wsm-update.json`. No Apple package or personal macOS disk is uploaded. The live macOS installation/performance checks remain separate from the cloud installer smoke tests.

## Publish a release

1. Change `src/wsm-runtime/include/wsm/version.hpp`, the root CMake project version, UI/setup version labels, installer default and packaging default together. Run `tests/version.test.cjs` and all relevant tests.
2. Build the native targets and bundled importer using [BUILD-WINDOWS.md](../BUILD-WINDOWS.md). Prepare the pinned runtime binaries and firmware with their source references and licenses.
3. Stage with `packaging/build-release.ps1 -Version X.Y.Z -BinDir <compiled-binaries>`. The stage must not include a personal runtime, config, keys or Apple software.
4. With Inno Setup 6.7+ installed, compile `packaging/wsm-setup.iss`, providing `StageDir` and `MyAppVersion`. The result must be named **`WSM-Setup-X.Y.Z.exe`**.
5. Test a new installation and an upgrade of a disposable installation, including an installation root containing spaces/Unicode. Confirm the VM disk and user settings survive, and that running-runtime upgrades are refused.
6. Publish a **stable** GitHub release with tag **`vX.Y.Z`** (or `X.Y.Z`), useful release notes and the installer asset. Add the portable ZIP, source and checksums as desired. GitHub must report the asset as `uploaded` and provide its `sha256:` digest.
7. Check `https://api.github.com/repos/Skeezad/WSM/releases/latest`. Use a previous WSM version's **Settings → Updates → Check now** to verify the notification, notes, download and upgrade.

Example compiler command:

```powershell
ISCC.exe /DStageDir="C:\build\WSM-X.Y.Z-win64" /DMyAppVersion="X.Y.Z" packaging/wsm-setup.iss
```

Alternatively, after publishing `vX.Y.Z` with `WSM-X.Y.Z-win64.zip` and `SHA256SUMS.txt`, run **Actions → Package release installer** with version `X.Y.Z`. It uses the Windows 2022 runner's preinstalled compiler, validates the portable checksum and binary versions, and attaches the installer, its checksum and `wsm-update.json` without overwriting existing assets. The ZIP root can be `WSM-Studio/` or the packager's `WSM-X.Y.Z-win64/`. This manual workflow has not yet been executed for this source change.

ZIP-only releases can announce a newer version but do not enable **Download & update**. Never rename a ZIP as an EXE. An asset with a missing digest or a mismatched version/name is not executable by the updater.

## Client behavior

- Metadata is fetched after startup and then daily while the host service runs. Manual checks are available in Settings. No GitHub token or account is required for public releases.
- If the public API is rate-limited or returns a server error, the client tries the release's `wsm-update.json` static asset and applies the same strict validation. The installer workflow generates it from published release metadata and the verified installer digest.
- Draft/prerelease releases and invalid stable version tags are rejected. Only a strictly newer numeric `X.Y.Z` version is offered.
- The dialog displays release notes as plain text; release text cannot inject HTML or scripts into the launcher.
- **Later** remembers the dismissed version locally. The banner and Settings can reopen it. A higher version can prompt again.
- Clicking **Download & update** is the only installation trigger. Old automatic-update markers are ignored.
- A running VM or active setup blocks installation. The updater does not shut down macOS or discard work.
- Download runs on a worker, not in the HTTP request loop. The UI polls bytes and phase while the service remains responsive.
- The exact release asset URL must belong to `github.com/Skeezad/WSM/releases/download/<tag>/WSM-Setup-<version>.exe`. HTTPS is required; transport redirects cannot downgrade to HTTP.
- The asset must have a positive size of at most 1 GiB and a valid SHA-256 digest. The complete file must match both before a `.partial` file is renamed to `.exe` and launched.
- The installer receives the existing installation root directly, without `cmd.exe` expansion. It rechecks active runtime files before replacing program files and reopens WSM only after successful installation.
- GitHub digests provide integrity within the GitHub/TLS trust boundary; they are not an independent publisher signature. Protect repository write access and signing/release credentials.

## Verification

`wsm_updater_tests` exercises stable version comparisons, malformed release JSON, draft/prerelease rejection, cross-repository/mismatched asset rejection, size/digest requirements and opt-in installation guards.

`node --test tests/updates.test.cjs` checks notification, persistence, no automatic POSTs, service errors and non-overlapping polls. The isolated browser validation additionally checks native dialog behavior and text-only rendering.

A production installer upgrade has not been executed against a published release as part of this source change. Record that result before declaring an end-to-end update validated.
