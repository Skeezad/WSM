# Local Studio validation — 2026-12-18

## GitHub release update

- 19 native suites and 48 JavaScript tests passed. Release tests cover escaped notes, stable versions, prerelease/draft rejection, exact repository/asset matching, size/digest checks and user-triggered installation.
- An isolated headless Edge instance exercised notification, no install without a click, a stopped-VM error, persistent per-version dismissal, manual review, next-version notification, text-only untrusted notes and the missing-installer guard. No browser page errors remained after fixing desktop state initialization before the first status refresh.
- Documentation screenshots use demonstration responses and illustrative library icons. No personal guest window or file was captured for publication.
- The Inno Setup compiler installation was blocked by automatic tool approval, so no new installer executable or production end-to-end self-update is claimed. Installer source and the release contract are included; the portable ZIP remains usable.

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
