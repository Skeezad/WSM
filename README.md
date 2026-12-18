<div align="center">

<img src="assets/brand/wsm-256.png" width="88" alt="WSM logo" />

# WSM
### Windows Subsystem for macOS

**Your Mac apps. Your Windows workspace.**

Developed, redesigned and maintained by **[Skeezad](https://github.com/Skeezad)**.

[![Version](https://img.shields.io/badge/version-1.0.0-57dcd3?style=flat-square)](CHANGELOG.md)
[![Windows](https://img.shields.io/badge/Windows-x64-4488ee?style=flat-square)](#requirements)
[![License](https://img.shields.io/badge/license-Apache--2.0-8ca6c8?style=flat-square)](LICENSE)
[![Build](https://github.com/Skeezad/WSM/actions/workflows/ci.yml/badge.svg)](https://github.com/Skeezad/WSM/actions/workflows/ci.yml)

[**Downloads**](https://github.com/Skeezad/WSM/releases) · [**Getting started**](#getting-started) · [**فارسی**](README.fa.md) · [**Build from source**](BUILD-WINDOWS.md) · [**Report a bug**](https://github.com/Skeezad/WSM/issues/new/choose)

<img src="docs/images/hero.svg" alt="WSM — one workspace, two worlds" width="100%" />

</div>

WSM manages a macOS virtual machine and connects its desktop and applications to Windows. Open the full **Mac desktop** or work with individual Mac app windows, search your library, share files and manage the runtime from one launcher.

This edition is independently published and maintained by Skeezad. It incorporates existing open-source WSM and other upstream components; their authorship and licenses are preserved in [NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## A workspace that stays out of your way

![WSM application library](docs/images/library.png)

*Actual WSM interface with demonstration library data and illustrative icons. Screenshots do not expose a personal VM.*

| Feature | What you get |
| --- | --- |
| **Full Mac desktop** | Finder, Dock and menu bar in a native viewer. F11 or Alt+Enter enters fullscreen; Escape returns. |
| **Individual app windows** | Launch Mac apps from the library and integrate supported applications with Windows. |
| **Focused launcher** | Grid/list views, Ctrl+K search, running-app filter and system-app browser. |
| **Local package setup** | Reuse an original `InstallAssistant.pkg`; fetch Recovery and small setup components instead of the full package again. |
| **Guided installation** | Transfer sizes, percentages, stage guidance and a cached Recovery preview. |
| **Responsive streaming** | Partial framebuffer updates, native DPI handling and a foreground command connection dedicated to app launches. |
| **Desktop preferences** | Wallpaper, Dock and widget preferences are preserved by the current guest profile. |
| **Network control** | Pause optional system background downloads while ordinary user app networking remains available. |
| **Persian and more** | 13 interface languages, including Persian with RTL layout. Translation coverage varies by language. |
| **Opt-in updates** | New-version notification, release notes, download progress and SHA-256 verification before an installer runs. |

## Getting started

Windows packages are attached separately as they are published. If a release contains source only, use the [build guide](BUILD-WINDOWS.md); GitHub's automatic source ZIP is not an executable package.

1. Download the Windows x64 package from [Releases](https://github.com/Skeezad/WSM/releases). Extract the portable archive to a writable folder, or run the setup executable when provided.
2. Open `bin/WsmManager.exe`. Keep the package's folders together.
3. Follow setup. Download macOS through WSM, choose a local Apple `InstallAssistant.pkg`, or reuse a supported verified installer image.
4. Review the measured download/storage requirements and complete installation. Recovery and first boot can take time and restart several times.
5. Choose **Mac desktop**, or open an app from your library.

**Already have macOS in WSM?** Keep your existing installation folder and its runtime. Close WSM completely before manually replacing program files. Do not copy someone else's VM, passwords or SSH keys into your installation.

### Requirements

- **Windows 10/11 x64**, firmware virtualization and **Windows Hypervisor Platform** for hardware acceleration. Setup checks the host configuration.
- Microsoft **WebView2 Runtime** for the launcher.
- An **SSD** and sufficient free storage for the installer, VM and your apps. The setup review reports the selected installation's required bytes.
- Enough host memory for both Windows and the configured macOS guest. Leave memory and CPU capacity for Windows.
- Internet for Apple's metadata, Recovery and setup components, even when importing a local package. Download size depends on the selected source and cached files.

The published native package targets x64. Windows on ARM and the macOS 27 builder are experimental paths. Application compatibility and GPU features depend on the guest OS, drivers and upstream translation stack.

## Bring your own Apple package

![Local package setup](docs/images/setup.png)

*Setup review with demonstration metadata. Real download sizes and free space are measured on your PC.*

Choose **InstallAssistant.pkg or offline image** during setup. The bundled importer matches a supported Intel package against Apple's catalog, reads it without modifying it and verifies its chunks while preparing the installation. A failed integrity check stops the operation instead of silently downloading another full package.

A local package still needs Recovery and small components unless the supported complete image is already available. See [the build and setup guide](BUILD-WINDOWS.md).

## Updates with your permission

![Release notes and opt-in update dialog](docs/images/updates.png)

*The screenshot demonstrates a future version; it is not an announcement of a published 1.1.0 build.*

WSM checks the latest stable release in **Skeezad/WSM** after startup and then daily while running. A newer version shows its release notes. Choose **Later** to dismiss that version, or **Download & update** when ready. Reopen notes from the banner or **Settings → Updates**.

Save your work and shut down macOS in Settings first. WSM downloads the update in the background, checks its exact size and GitHub's published SHA-256 digest, then hands off to the installer. Installation replaces program files and reopens WSM; the existing macOS disk and settings are retained. Prereleases and draft releases are ignored. WSM never installs an update automatically.

Maintainers: publish an uploaded **`WSM-Setup-X.Y.Z.exe`** asset on a stable **`vX.Y.Z`** release. ZIP-only or checksum-missing releases can show notes but cannot be installed in-app. See [the release/update contract](docs/UPDATES.md).

## Under the hood

```mermaid
flowchart LR
    A[WSM Manager: library, setup, updates] --> B[Local host service]
    B --> C[Managed macOS runtime]
    C --> D[Guest integration]
    D --> E[Native Windows desktop or app viewer]
    E --> B
```

The launcher communicates with a loopback-only host service. QEMU and the graphics/runtime components run macOS; guest services provide window discovery, app commands and integration. The compositor maps frames and input into native Windows windows.

Recent foreground apps can have a bounded portion of their executable data warmed at background priority. Launch requests use a persistent foreground channel and asynchronous status reporting. Partial VNC damage is carried through conversion and GPU upload; idle desktops avoid periodic full-frame copies. These reduce host-side overhead; cold macOS app/framework/shader initialization can still take time.

| Directory | Purpose |
| --- | --- |
| `src/wsm-manager` | Launcher, setup, settings, localization and update UI |
| `src/wsm-runtime` | Host daemon, app launch pipeline, runtime control and updater |
| `src/wsm-compositor` | Native Windows windows, rendering and input |
| `src/wsm-core`, `src/wsm-services`, `src/wsm-proto` | Host checks, services and protocol |
| `src/wsm-guest`, `src/wsm-guest-agent` | Guest provisioning and integration |
| `vendor/reims-util` | Pinned local-package importer and its original licenses |
| `packaging` | Release staging, Inno Setup installer and runtime patches |
| `tests` | Native and JavaScript regression tests |

## Build and validate

Read [BUILD-WINDOWS.md](BUILD-WINDOWS.md) for SDK versions and runtime packaging inputs. Native components use **C++20, MSVC and CMake**; the bundled package importer uses **Rust**. Building the C++ targets alone does not produce a complete runtime distribution.

Maintainers can build and publish directly on GitHub through [**Actions → Build and publish WSM**](https://github.com/Skeezad/WSM/actions/workflows/release.yml). The runner compiles this edition, obtains pinned runtime dependencies and uploads the finished packages to Releases. No local binary upload is needed. See [the cloud release guide](docs/UPDATES.md#cloud-build-without-uploading-a-local-binary).

```powershell
cmake -S . -B build/native -G "Visual Studio 17 2022" -A x64 -DWSM_WEBVIEW2_DIR=C:/SDK/WebView2
cmake --build build/native --config Release --parallel 3
ctest --test-dir build/native -C Release --output-on-failure
node --test tests/*.test.cjs
cargo build --manifest-path vendor/reims-util/Cargo.toml --release --locked
cargo test --manifest-path vendor/reims-util/Cargo.toml --locked
```

Local validation covers 19 native suites and 48 JavaScript tests. The update dialog was also checked in an isolated real browser with demonstration responses. Previous package-import validation verified a real Apple package and Recovery; a clean install on a second PC and a full production self-update remain separate end-to-end checks. Details: [validation record](docs/VALIDATION-STUDIO.md).

The published **1.0.0** cloud build additionally passed 62 Windows Rust tests and actual installer fresh-install/upgrade tests on a disposable Windows runner, including a Unicode installation path, preservation of runtime markers and refusal of a locked runtime. [Build provenance](https://github.com/Skeezad/WSM/releases/download/v1.0.0/build-info.json) records the source commit and pinned dependencies.

## Contributing and support

Bug reports should include WSM version, Windows version, reproduction steps and a redacted diagnostic report. Do not attach VM disks, Apple packages, passwords or SSH keys.

- [Contributing](CONTRIBUTING.md) · [Support](SUPPORT.md) · [Security reports](SECURITY.md)
- [Changelog](CHANGELOG.md) · [Releases](https://github.com/Skeezad/WSM/releases) · [Issues](https://github.com/Skeezad/WSM/issues)

## Maintainer, source and licenses

**Skeezad** develops and maintains this WSM edition, including the redesigned launcher, Persian support, desktop/launch refinements, local package setup and the opt-in release updater.

WSM source is distributed under [Apache-2.0](LICENSE) unless a component says otherwise. Existing WSM source attribution is recorded in [NOTICE](NOTICE); bundled dependencies keep their own licenses. QEMU, reims-vgpu and the graphics translation components have separate source and redistribution requirements. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [LICENSES](LICENSES) and [runtime source/patch references](packaging/patches/QEMU-SOURCES.txt).

No Apple operating-system image or installer is included in this repository. macOS and Apple application interfaces belong to Apple; Windows belongs to Microsoft. WSM is an independent project with no affiliation or endorsement from Apple or Microsoft.
