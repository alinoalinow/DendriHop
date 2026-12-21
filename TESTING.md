# Verification

Follow [the build guide](BUILD-WINDOWS.md). Use synthetic data, trusted local fixtures and a disposable Windows account. Avoid simultaneous test runs sharing the WebView2 profile.

| Check | Expected result |
|---|---|
| npm.cmd test | Eight frontend tests cover profile serialization, paste handling, workflow parsing and control flow. |
| scripts/release-binary.ps1 -Test | Thirty ordinary Rust tests. The PTY experiment runs separately. |
| DendriHop.exe --smoke-test | Exit zero after shell output, resize, paste, isolation, Quick Open, Automation, Assistant initial state, loopback ping and workspace tests. |
| tests/restart.ps1 | Distinct processes write and restore the test layout. |
| tests/ssh_loopback.py | Ten SSH scenarios, agent and proxy fixtures, SSH workflow, monitoring, transfers, tunnels and local simulated network consoles. |
| tests/installer.ps1 -Package release/1.9.0/DendriHop-1.9.0-x64.msi | Checks for existing installations, installs for the test user, verifies the binary hash, shortcut, registry and startup, then removes the test installation. |
| tests/performance.ps1 | Five starts and process-tree CPU and working-set statistics. Close other builds or set WEBVIEW2_USER_DATA_FOLDER to a separate test directory. |

The 1.9.0 executable checks Home and both themes at stage 56, numbered tab selection, keyboard cycling, group visibility, keyboard tab moves and synthetic drag-to-split at stage 57. The isolated SSH fixture checks the nonmodal file panel against a local SFTP directory. Manually check physical monitor changes, real drag gestures and screen reader behavior before distribution.

Packaging requires Python 3.11 or newer for scripts/inventory.py. The portable ZIP carries SBOM.json and the release guide.

Run ./tests/portable.ps1 after packaging. It verifies hashes, expands the portable archive and checks its executable using an isolated WebView2 profile. Test shared-profile compatibility separately by launching the 1.9.0 smoke test alongside a 1.0.0 or 0.9.0 desktop window. Do not edit saved data simultaneously.

Run the release Rust test executable with --ignored measure_pty --nocapture to measure four local command sessions. See [measurements](PERFORMANCE-1.3.0.md).

Before public use, manually verify a signed build on a clean Windows desktop, upgrades with backed-up profiles, external MCP interoperability, a billed GPT request using a test key, real serial devices and provider CLIs. Record observed versions and outcomes. Never paste API keys or session logs into issues.

## Journal and workflow review

The workflow tests cover retry exhaustion, eventual success, summary privacy and offline identity warnings. Rust tests use an in-memory database to exercise disabled storage, DPAPI round trips, conflict detection, expiry and clearing. The executable checks the local assistant input at stage 52 and drafts, enables, saves and reopens an example journal entry at stage 59. Smoke data does not touch the user's journal.

## Network tools

Run npm test for subnet arithmetic, both address families, invalid input, bounded subdivision, inventory privacy and configured path tests. The Windows smoke test checks an IPv6 /64, IPv4 /31 and navigation into filtered inventory at stage 58. Use synthetic records when capturing screenshots. The previous performance report describes 1.3.0.

## Sustained local output

Run ./tests/sustained.ps1 on Windows from the repository root after building the release package. Alternatively pass -Binary src-tauri/target/release/DendriHop.exe. Use a disposable test directory with write access. The script creates an isolated WebView2 data folder beside the EXE and writes workload.csv there. Running the test again replaces that CSV. Allow about two minutes.

The fixed --smoke-test sustained workload launches eight local cmd.exe shells with autorun disabled. It mounts eight terminal instances and sends batches of 2,000 numbered lines to each for at least 90 seconds. The test checks a terminal-specific last-line marker, isolation, scrollback bounds and lack of stalls. Stage 60 covers launch, 61 covers initial prompts, 62 covers sustained progress and 63 covers cleanup. The process exits on completion. No credentials, real profiles or remote hosts are required.

## Network management

The executable check at stage 57 also opens Health, explores a synthetic GNS3 link, saves a configuration to the isolated test database and compares a changed draft. tests/infrastructure.mjs covers limits, link validation, route grouping, line alignment and event retention. Rust configs tests check protected readback, metadata changes, deletion and input limits. Use disposable data to evaluate real device exports separately.

## Workspace productivity checks

Run npm test to exercise multi-term search beyond 100 results, widget migration, backup round trips, field filtering and conflict handling. Stage 54 of the executable test uses an isolated synthetic file to exercise import without launch. The restart test verifies a custom tab label and split restoration. Check the native Save dialog manually with a disposable layout and review the exported metadata before moving it to another account.
