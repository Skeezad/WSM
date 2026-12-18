# Changelog

## 1.0.0

Maintained and released by Skeezad.

### Interface

- Redesigned launcher, integrated window controls, custom lists, tab transitions and app search.
- Persian/RTL support among 13 interface languages.
- Full Mac desktop alongside individual application windows.

### Setup and runtime

- Verified local `InstallAssistant.pkg` import with Recovery-only downloading where supported.
- Download bytes, percentages, guided stages and cached Recovery preview.
- DPI-aware native desktop presentation and partial framebuffer uploads.
- Foreground persistent command channel and asynchronous app launch status.
- Bounded recent-app cache warming and preservation of desktop preferences.
- Optional system background-download pause.

### Updates

- Stable GitHub release detection, notes and per-version dismissal.
- Consent-based asynchronous installer download with byte progress, size and SHA-256 validation.
- Installer restricted to the configured repository and exact release/version asset.
- Refuse in-app installation while macOS is running; retain existing VM data.
- Fixed early desktop-state initialization during launcher startup.

See [NOTICE](NOTICE) for source provenance and [validation](docs/VALIDATION-STUDIO.md) for what has and has not been tested.
