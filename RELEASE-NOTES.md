# DendriHop 1.1.0 · Windows x64 release candidate

Open **Quick Open** with Ctrl+Shift+P to switch sessions, find saved profiles or open tools. The redesigned SSH editor previews the destination and keeps the connection actions visible in compact windows.

## Changes

- Load the terminal engine on demand, reduce idle GPU memory and combine rapid resizes. Use --hardware-rendering for the system renderer.
- Roll back newly opened shells when a workspace restore fails. Display large saved-profile libraries incrementally.
- Upgrade the SFTP library to 4.0.0. Directory listings above 10,000 valid entries now require opening a smaller folder.
- Require HTTPS for MCP tokens. Show local server SHA-256 fingerprints before launch and block writes to the selected file during execution.
- Add the outstanding dependency notices and verify signatures in the public packaging path.

## Install and test

Use DendriHop-1.1.0-x64.msi for per-user installation, extract the portable ZIP, or run DendriHop.exe. Windows ConPTY and the Edge WebView2 Runtime are required. Back up profiles first and avoid simultaneous edits across versions. Compare SHA256SUMS.txt against a trusted copy.

These candidate files are unsigned. The MIT license covers original DendriHop code. See THIRD-PARTY-NOTICES.md for dependencies, SECURITY.md for reporting guidance and PERFORMANCE-1.1.0.md for measurements. The memory target remains open. Live AI, external infrastructure, hardware and upgrades need further testing.

In five isolated Windows launches, median readiness improved from 508 to 387 ms and median working set fell from 348.7 to 297 MiB. The 150 MB memory goal remains open.
