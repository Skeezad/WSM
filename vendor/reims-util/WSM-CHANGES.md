# Local WSM changes

Based on steelbrain/reims-util commit `92ec95fa5cb351613c4505627c5076e0163a9884`. Original licenses are retained in LICENSE and LICENSES.

Adds `local-installer InstallAssistant.pkg --inspect --json` and `local-installer InstallAssistant.pkg --output DIR --json`. The package is matched to Apple's Intel catalog by length and TOC digest, opened read-only, and copied into the existing GPT/HFS+ installer layout while verifying every chunk. There is no full-package network fallback on import failure. Recovery uses the upstream Apple signature/chunk checks. `--recovery-image PATH` optionally imports an already cached Recovery after checking it against Apple's current signed chunklist.

Two shell/Unix permissions tests run only on Unix; Windows still runs the filesystem, chunklist, image layout, CLI and local-file corruption tests. No production platform checks were removed.
