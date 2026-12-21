# Development

Use Windows x64, the stable Rust MSVC toolchain, Visual Studio C++ Build Tools, a Windows SDK, Node.js 24 and WebView2. Build from the repository root with `./scripts/build.ps1`. The README covers the additional Python loopback test.

Keep fixtures synthetic. Include a regression test with fixes, commit both dependency lockfiles when dependencies change and document visible changes. Keep profiles, project files, keys, logs and compiled artifacts out of commits.

## Before publishing

The project uses MIT. Review third-party licenses and notices, and enable private vulnerability reporting. Run the Windows workflow on a clean runner, inspect the source archive, and verify version numbers and hashes. Sign the executable before packaging the MSI and sign the installer before packaging the public release. The normal packaging path requires matching timestamped signatures. The workflow performs checks only and has read-only repository access.

## Release packaging

1. Build on Windows with ./scripts/build.ps1. The release step remaps local compiler paths. Run the Python loopback test described in README.md.
2. Run ./scripts/installer.ps1. This verifies a pinned WiX tool archive, then compiles and validates a per-user MSI.
3. On a clean account run ./tests/installer.ps1 with the MSI path. This script checks the installed executable against the standalone copy, runs its smoke test and uninstalls only the package it installed.
4. From a clean checkout with the version tag on HEAD, run ./scripts/package-release.ps1. Verify the source archive, SHA256SUMS.txt and release notes.
5. For a GitHub preview, use the matching tag, mark the release as a pre-release and review RELEASE-NOTES.md. Attach only the MSI, EXE, portable ZIP, source ZIP and SHA256SUMS.txt. Never upload build logs or the entire working folder.
