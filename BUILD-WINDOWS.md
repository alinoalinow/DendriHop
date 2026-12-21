# Build on Windows x64

Use a clean checkout, a recent stable Rust MSVC toolchain, Visual Studio C++ Build Tools, a Windows SDK, Node.js 24 with npm, PowerShell 7, Python 3.14 and WebView2. Build as a normal user. The first run downloads dependencies and the installer step fetches a SHA-256-pinned WiX tool archive.

```powershell
rustup default stable
./scripts/build.ps1
python -m venv .test-deps
.test-deps/Scripts/python.exe -m pip install paramiko==5.1.0
.test-deps/Scripts/python.exe tests/ssh_loopback.py src-tauri/target/release/DendriHop.exe
./scripts/installer.ps1
```

The build script installs the locked frontend, tests it, compiles the bundled UI, runs locked Rust tests and checks the executable across restarts. Cargo path remapping limits build-machine details in the artifact. Use the same compiler flags for comparisons. See [testing](TESTING.md) for additional tests.

Regenerate the notice register after dependency changes.

```powershell
cargo metadata --format-version 1 --manifest-path src-tauri/Cargo.toml --filter-platform x86_64-pc-windows-msvc --locked | Set-Content release/cargo-metadata.json -Encoding utf8
python scripts/notices.py release/cargo-metadata.json
```

Run scripts/package-release.ps1 -Candidate from a clean commit for private testing. The normal packaging mode requires the version tag on HEAD, a matching timestamped Authenticode signer for the EXE and MSI, and a complete notice register. Sign the release executable before building the MSI. Sign the MSI next and package last. Keep signing keys outside the repository. Run scripts/verify-release.ps1 -RequireSignature on the result. The private candidate mode permits unsigned packages. The script creates an archive of tracked source, a portable ZIP and SHA-256 checksums. Run scripts/verify-release.ps1 and inspect the release notes before uploading anything. Compiler versions, caches and timestamps can affect binary hashes.
