# Local Studio validation — 2026-12-18

- Native Release build: successful with Visual Studio 2022 Build Tools on Windows x64. Existing filesystem deprecation warnings remain.
- Native test coverage: 17 registered suites passed, including fullscreen input, per-monitor DPI, pixel alignment, hidden-service startup, desktop lifecycle and local-package selection. Related suites were rerun after the final viewer changes.
- JavaScript: 36 tests passed, including source selection, missing local packages, byte/percentage presentation, cached preview labels and setup outage recovery.
- Bundled installer utility: 62 Windows Rust tests passed. Two existing Unix shell/permissions tests are platform-gated; the added chunk-copy test covers corrupted local data and source preservation.
- A real macOS session reported both its framebuffer and display mode as 1920 × 1080. The viewer was inspected in fullscreen. Background system transfers remained paused, and the bounded Settings cache warm-up ran without opening Settings.
- The local 18,391,199,226-byte Apple package was imported into a 19,691,208,704-byte GPT/HFS+/FAT32 installer. A separate JavaScript verifier checked all package chunks and Recovery's RSA-signed chunklist. The imported package SHA-256 matched the earlier verified source backup: `0a41b45d312ba13ea9bc0face1d31af8161f55f86d78f189fbc1ff81c34df213`.
- Recovery was 960,530,321 bytes, SHA-256 `edddd0d5869caaa12e29e6996a04f11590280580976a119dbd42c24fa62fe18e`. The test reused the already verified Recovery backup instead of downloading it again.

A new end-to-end macOS installation on another PC has not been run. The existing user's installed VM was retained. Interactive application performance depends on the guest GPU translation stack and cold application/shader caches; the display fixes do not promise native Windows application speed.
