# Local Studio validation — 2026-12-18

## Published cloud release 1.0.0

- [Release 1.0.0](https://github.com/Skeezad/WSM/releases/tag/v1.0.0) is public. Installer, portable ZIP, this edition's source, pinned upstream runtime source, checksums, build provenance and the update manifest were uploaded from GitHub runners.
- The [build run](https://github.com/Skeezad/WSM/actions/runs/50333830651) compiled the native host and modified importer from source commit `8cebc7c39433193abfd608cd4ebe7f985ba1f584`. The two pinned core runtime binaries exactly matched the dependencies used in local testing.
- Native headless suites and 48 JavaScript tests passed. All 62 Windows Rust importer tests passed. QEMU and the new importer both loaded successfully on the Windows runner.
- The actual release installer compiled with the runner's Inno Setup. Fresh installation and an in-place upgrade succeeded in a path containing spaces and Persian characters. Settings and a disposable VM marker remained unchanged. A locked runtime executable caused the upgrade to refuse with exit code 7, preserving those markers.
- Initial publication reached a draft but its tag-based metadata lookup failed. The [successful finalizer](https://github.com/Skeezad/WSM/actions/runs/50335669029) verified the original successful test steps, source commit, provenance and uploaded digests, then published the same binaries without rebuilding or re-uploading them. Future builds use this corrected finalization path.
- The real Windows update client successfully parsed the published release metadata with no error. A complete user-approved upgrade initiated inside a running older WSM client and a fresh macOS installation on another physical PC have not been performed.

## GitHub release update

- 19 native suites and 48 JavaScript tests passed. Release tests cover escaped notes, stable versions, prerelease/draft rejection, exact repository/asset matching, size/digest checks and user-triggered installation.
- An isolated headless Edge instance exercised notification, no install without a click, a stopped-VM error, persistent per-version dismissal, manual review, next-version notification, text-only untrusted notes and the missing-installer guard. No browser page errors remained after fixing desktop state initialization before the first status refresh.
- Documentation screenshots use demonstration responses and illustrative library icons. No personal guest window or file was captured for publication.
- At this earlier local-validation stage, installing the Inno Setup compiler was blocked by automatic tool approval. The later cloud release above produced and smoke-tested the installer using the runner's preinstalled compiler.

## WSM 1.0.0 launch update

- All four WSM executables report ProductVersion `1.0.0` and CompanyName `Skeezad`; CLI and HTTP health use the same version constants. Installer defaults, main UI and setup footer match.
- 18 native suites passed. The new launch suite verifies persistent connection reuse, independence from a blocked background channel, cancellation, duplicate coalescing and concurrent failure reporting. Related suites were rerun after final channel changes.
- 42 JavaScript tests passed, including immediate launch failures, non-overlapping launch polling, window-ready feedback and branding consistency.
- On the existing macOS session, five warm foreground SSH round trips averaged 15.6 ms with an ordinary short Windows wait, then 3.2 ms with the high-resolution one-shot. An existing Calculator open dispatch took 47 ms in the latter measurement. These are command-path timings, not cold app startup times.
- Real guest zsh syntax validation passed for the generated bounded recent-app warm-up command. Existing application and macOS cold starts still depend on file, framework and shader initialization.

- Native Release build: successful with Visual Studio 2022 Build Tools on Windows x64. Existing filesystem deprecation warnings remain.
- Native test coverage: 17 registered suites passed, including fullscreen input, per-monitor DPI, pixel alignment, hidden-service startup, desktop lifecycle and local-package selection. Related suites were rerun after the final viewer changes.
- JavaScript: 36 tests passed, including source selection, missing local packages, byte/percentage presentation, cached preview labels and setup outage recovery.
- Bundled installer utility: 62 Windows Rust tests passed. Two existing Unix shell/permissions tests are platform-gated; the added chunk-copy test covers corrupted local data and source preservation.
- A real macOS session reported both its framebuffer and display mode as 1920 × 1080. The viewer was inspected in fullscreen. Background system transfers remained paused, and the bounded Settings cache warm-up ran without opening Settings.
- The local 18,391,199,226-byte Apple package was imported into a 19,691,208,704-byte GPT/HFS+/FAT32 installer. A separate JavaScript verifier checked all package chunks and Recovery's RSA-signed chunklist. The imported package SHA-256 matched the earlier verified source backup: `0a41b45d312ba13ea9bc0face1d31af8161f55f86d78f189fbc1ff81c34df213`.
- Recovery was 960,530,321 bytes, SHA-256 `edddd0d5869caaa12e29e6996a04f11590280580976a119dbd42c24fa62fe18e`. The test reused the already verified Recovery backup instead of downloading it again.

A new end-to-end macOS installation on another PC has not been run. The existing user's installed VM was retained. Interactive application performance depends on the guest GPU translation stack and cold application/shader caches; the display fixes do not promise native Windows application speed.
