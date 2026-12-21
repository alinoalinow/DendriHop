# DendriHop 0.5.0 security review

This internal review covers the Windows source, dependency snapshots and local regression fixtures. Independent assessment, production servers, physical devices, a live GNS3 lab and clean-machine distribution testing remain open.

## Findings and changes

| Area | Finding and response |
| --- | --- |
| Workspace data | Persisting full session objects would expose unnecessary data. The serializer selects tab type, saved profile ID, layout and display name. It excludes commands, credentials, history and terminal output. Invalid shell names, missing references and invalid pane indices are rejected. |
| Restoring sessions | Restore starts fresh local shells only on request. Remote and serial sessions require review. The shell launcher selects fixed Windows system binaries with PowerShell profiles or Command Prompt AutoRun disabled. |
| Device profiles | Connection settings are validated before saving. There is no password field. The library stores readable metadata in WebView2 local storage. A comparison before writing detects stale data from another window. This check is not a transaction. |
| Remote filenames | Reject separators in individual names, control characters and bidirectional overrides. Unsafe Windows filename suggestions fall back to download.bin. The user chooses local files. Downloads use a temporary file and publication fails if the destination exists. |
| Transfer integrity | The copy loop checks advertised sizes when available. It tracks bytes and accepts cancellation during copying. A size check cannot establish content authenticity. An interrupted upload may leave a partial remote file. SCP can overwrite a destination after confirmation. |
| SSH and vault | The host key is checked before target authentication. A mismatched key blocks login. Saved credentials use Windows DPAPI with login-specific binding. The same Windows account can access its own secrets. Passwords typed into the UI pass through WebView2. |
| WebView and console | The navigation filter restricts the main window to local app pages. The content policy restricts scripts and network connections. Terminal paste requires review for control characters. OSC 52 clipboard requests are consumed. The frontend and Rust commands remain trusted components. |

## Dependency snapshot

The npm audit returned zero reported vulnerabilities. A custom comparison of 528 Cargo lockfile entries against the RustSec advisory database screened published version ranges, excluding withdrawn and unmaintained notices. Two candidates were checked manually. The locked hashbrown 0.14.5 falls in the unaffected range for [RUSTSEC-2024-0402](https://rustsec.org/advisories/RUSTSEC-2024-0402.html). The locked ml-dsa 0.1.3 falls in the patched range for [RUSTSEC-2025-0144](https://rustsec.org/advisories/RUSTSEC-2025-0144.html). The screen used a simplified version comparison. Run cargo audit with a fresh advisory database in release CI before public distribution.

## Residual risks

- The executable is unsigned. Publish signed builds and authenticate checksums separately before public distribution.
- Telnet, Raw TCP and GNS3 Telnet consoles send plaintext. Keep them on trusted lab networks. Local echo can reveal passwords.
- Loopback listeners can be accessed by other local applications. Remote server policy can affect listener exposure. Stop unused tunnels.
- A malicious or stalled peer can consume resources. There is no global download quota, and directory operations can stall. Check available disk space and verify downloaded files before opening them.
- Use only trusted executables and servers. Never enter production credentials in a test instance. The synthetic SSH test uses disposable keys, loopback services and an in-memory database.

## Reproduction

Run npm test and npm audit, build the frontend, then run the locked Rust release tests and the packaged executable tests described in the README. Check that the release hash matches the accompanying SHA256SUMS.txt. Test profile persistence and the Windows file chooser on a disposable account before deploying broadly.
