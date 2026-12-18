# WSM 1.0.0

Windows Subsystem for macOS · Local development edition by Skeezad

Application launches use a dedicated reusable SSH channel and a coalescing worker queue. Slow guest startup and Xcode component preparation no longer occupy the HTTP request loop. The UI observes guest windows at 250 ms intervals while launching, reports worker errors and keeps status polls from overlapping. A verified GUI session can open a known app path directly with the GUI-bootstrap command as a fallback. Recent foreground apps are recorded locally and their executable pages can be warmed at background priority with a 64 MiB total cap; no app is started hidden.

The interactive channel uses a one-shot high-resolution wait while a command is pending, avoiding the roughly 15.6 ms rounding measured with an ordinary short Windows wait. `wsm_launch_pipeline_tests --guest <WSM folder>` measures the warm channel and an existing Calculator dispatch; this is a command-delivery measurement, not a cold application-start guarantee.

Modified from the 0.2.8 source snapshot (24395b0). See [NOTICE](NOTICE) for attribution. This source tree contains no Apple installer. No builds have been released. WSM self-updates are disabled for local development.

## Mac desktop

Use **Mac desktop** in the launcher to open the full macOS display, including Finder, the Dock and the menu bar. The same installed macOS session is used. App windows are hidden on Windows while the desktop is open. **Back to app windows**, or closing the desktop viewer, restores the separate app windows without shutting down macOS.

The desktop viewer has native minimize, maximize and close controls. Resize it freely. F11 or Alt+Enter toggles fullscreen, and Escape leaves fullscreen. Input follows the aspect-fitted image. The viewer keeps macOS active while open.

Complete macOS setup first. Opening the desktop starts or resumes the existing runtime. The viewer uses the existing local VNC/framebuffer and QMP input paths, with no external VNC client or network exposure.

Validation includes native synthetic 4K capture/presentation, native controls, fullscreen, input mapping and launcher recovery tests. The local macOS session has also been checked over QMP/SSH, including the actual VNC protocol, network policy and desktop profile migration. A complete interactive macOS performance and reboot-persistence test remains pending.

Desktop streaming preserves VNC damage through CPU conversion and GPU upload, including at 4K. Unchanged desktops do not trigger periodic full-frame uploads, and the VNC receiver is unlocked before GPU presentation. First frames, resolution changes, mode switches and failed presentations rebuild the full opaque framebuffer. RGB screendumps remain a full-frame fallback. `/api/stream/latency` reports cumulative `desktop_copy_bytes` and `desktop_partial_frames` for diagnosis. Native desktop tests exercise a synthetic 4K framebuffer, partial updates, fullscreen controls and input mapping; timing reports are benchmarks, not macOS FPS guarantees.

QMP-delivered input now also wakes VNC's adaptive refresh. A rate-limited QEMU extended release for reserved scancode zero is filtered as an unmatched key-up by QEMU's VNC keyboard state, without guest input. Active frame updates keep the refresh interval responsive; idle screens generate no periodic activity packets. `wsm_vnc_activity_tests --live` tests the real localhost server and compares idle refresh scheduling with and without the wake. Its timings describe refresh scheduling, not application rendering speed.

The session observer no longer changes the wallpaper. Profile v11 migrates the old hidden Dock/widget settings once per user, keeps widget services available and leaves appearance and login-restoration preferences alone afterwards. Disk compaction preserves downloaded wallpapers, voices and models instead of deleting assets that would be downloaded again. The isolated zsh regression test is `tests/wsm-preserve-desktop-tests.sh src/wsm-guest/agent/wsm-trim.sh`.

**Settings > Performance > Pause system downloads** persists per installation and applies as soon as the existing guest answers over SSH. It suspends the system-owned background URL session and disables Siri asset subscription scheduling while paused. User sessions and ordinary app networking remain available. System-managed assets, including optional speech models and downloadable fonts, wait until this control is turned off. Resume restores only subscription state changed by WSM, and no asset, queue or download database is erased.

## Local installer package

Setup accepts an original `InstallAssistant.pkg` as well as a WSM image. The bundled `vendor/reims-util` importer matches the package to Apple's Intel catalog and imports it read-only with full chunk verification; it downloads Recovery and small setup components, never silently falls back to another full package. The review shows Recovery's measured size. Setup displays file bytes, file percentage and a cached read-only Recovery preview with stage-specific guidance. Existing complete images can still be reused with no macOS download.

Native viewer processes now declare PerMonitorV2 DPI awareness before creating windows, align image origins to physical pixels and bypass linear filtering at 1:1 resolution. F11 gives the guest framebuffer the full monitor; fitting a 1080p desktop into a smaller window still requires resampling. The windowless VM opts out of Windows background power/timer throttling where supported. Settings icon pages are warmed at background I/O priority, capped at 64 MiB per guest boot and deferred while the guest is busy.

See [BUILD-WINDOWS.md](BUILD-WINDOWS.md) for the tested source/build layout and dependencies.

A manually downloaded InstallAssistant.pkg can be combined with a cached partial WSM offline image using scripts/import-local-installer.cjs. This developer helper requires the matching Apple catalog manifest, the package integrity chunklist and the pinned Apple Recovery public key. It checks the signed Recovery chunklist and every package chunk before publishing a completed offline-installer.img. It leaves both inputs untouched.

The helper requires the original partial image layout and a complete Recovery in that image. It cannot build a fresh image from the package alone. The finished image must also pass reims-util offline-installer verification before use. Setup then discovers it in runtime/reims-ctl/installers and reports zero download bytes.

## Studio interface

Use Ctrl+K to search library tiles. Switch between grid and list using the icon above the library. Running filters the library by open app windows. The System Apps shortcut opens the full system folder. The source icon and Windows variants live in assets/brand.

## Setup review changes

- Choose a connection speed to estimate transfer time before installing. The calculation uses decimal Mbps at constant throughput. Installation and network overhead take extra time.
- Retry unavailable setup checks or refresh free space after clearing a drive. Incomplete plans no longer enable installation.
- Cancelling a storage or installer selection leaves its button usable.

## Recovery and runtime changes

- Setup checks the active job after a lost response and keeps retry controls available if the request fails.
- The library keeps the most recent valid list during outages. Slow status requests no longer compete with every timer tick.
- Runtime removal requires a stopped VM and delegates cleanup to reims-ctl. It no longer stops unrelated QEMU processes or erases files after a failed command.

Run the local tests with Node.js 22+ using `node --test tests/*.test.cjs`. They simulate service responses and DOM events and statically check the removal handler. Native Windows and macOS validation is still pending.

## How it works

WSM prepares and starts macOS in the background, then connects its applications to the Windows desktop. The background service tracks Mac windows and delivers their contents and input to individual Windows windows. WSM Manager provides setup, the app library and settings; services inside macOS handle application integration and shared resources. QEMU and the graphics stack provide the underlying runtime, with Windows Hypervisor Platform acceleration on supported x64 PCs and software CPU emulation on Windows on ARM.

```text
Windows desktop & WSM Manager
        ↓
Host service & window compositor
        ↓
Managed macOS runtime & integration services
        ↓
macOS applications
```

## Project structure

- `src/wsm-core` — host checks and runtime management.
- `src/wsm-runtime` — background service, app management, setup and streaming.
- `src/wsm-compositor` — Windows window composition.
- `src/wsm-manager` — setup wizard and app library interface.
- `src/wsm-guest` and `src/wsm-guest-agent` — guest-side scripts and integration.
- `src/wsm-services` and `src/wsm-proto` — services and shared protocol definitions.
- `tests` — core tests; `packaging` — release packaging.

## Building from source

The native components use C++20, CMake, MSVC and WebView2. Extract the Microsoft.Web.WebView2 SDK into `third_party/webview2`, or configure `-DWSM_WEBVIEW2_DIR=<SDK directory>`. The Windows CI workflow documents a pinned SDK version and builds the native targets with selected headless tests. Release packaging additionally needs the prepared runtime binaries and firmware; CI does not prove that real macOS installation or app/device workflows work.

What you need:

- Visual Studio 2022 or later (or its Build Tools) with **Desktop development with C++** (MSVC v143 or later and a Windows 10/11 SDK);
- CMake 3.25 or later;
- the Microsoft.Web.WebView2 NuGet package, at the version `.github/workflows/ci.yml` pins, extracted into `third_party/webview2`.

```powershell
cmake -S . -B build/native -G "Visual Studio 17 2022" -A x64
cmake --build build/native --config Release --parallel
ctest --test-dir build/native -C Release --output-on-failure -E wsm_runtime_storage_tests
```

The tests use `%TEMP%`, so they run from any folder and drive. `wsm_runtime_storage_tests` makes junctions on other drives and is left out above. `scripts/build-reims-vgpu.ps1` builds the GPU runtime in `<WSM folder>\upstream\reims-vgpu` with the portable MSYS2 toolchain in `<WSM folder>\toolchains\msys64`; it takes the WSM folder from its own location, or from `%WSM_ROOT%`.

## License and attribution

Original WSM code and documentation are licensed under [Apache-2.0](LICENSE), unless otherwise stated. Preserve applicable copyright, license and attribution notices, including [NOTICE](NOTICE), and identify modifications as required by the license. Third-party components retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Media, third-party application interfaces and trademarks are not relicensed as WSM source code.

## Acknowledgments

WSM builds on work from QEMU, reims-vgpu, OpenCore, EDK2 and other upstream projects. macOS and related marks belong to Apple Inc.; Windows belongs to Microsoft Corporation. WSM is an independent project and is not affiliated with either company.
