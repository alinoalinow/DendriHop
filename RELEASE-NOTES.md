# DendriHop v0.7.0 · Windows x64 preview

DendriHop brings local shells, SSH, network labs and serial consoles together in a tabbed Windows terminal. This first GitHub preview includes saved profiles, split panes, workspace restoration, SFTP and SCP, jump hosts and port forwarding.

## Choose a download

- **DendriHop-0.7.0-x64.msi** installs for the current Windows user with a Start menu shortcut.
- **DendriHop.exe** runs directly without the installer. Both versions use the same local preferences and SSH vault.
- **DendriHop-0.7.0-source.zip** contains the tagged source and build instructions.
- **SHA256SUMS.txt** lists SHA-256 hashes for all three downloads. Use PowerShell's Get-FileHash to compare your download with a trusted copy.

Requires Windows x64 with ConPTY and Microsoft Edge WebView2 Runtime. The Windows builds are unsigned. This preview is intended for evaluation.

## New in this version

- SHA-256 verification for complete SFTP, resumed SFTP and SCP transfers. Every byte of a partial file is checked before resuming.
- GNS3 portable project browsing, node filtering and bulk saving of local Telnet nodes.
- Serial port refresh, 8N1 presets, local echo, CRLF handling, signal status and a confirmed 250 ms break.
- Per-user Windows Installer package. Uninstall preserves profile data.

## Important limits

Read-back verification adds I/O and network traffic. Upload verification requires permission to read the remote file. Failed or cancelled uploads may leave remote data. Compare the displayed digest to a trusted checksum when authenticity matters.

GNS3 import reads saved topology data. Confirm the current console address before connecting. Telnet and Raw TCP are unencrypted. Live GNS3 nodes and physical serial adapters remain unverified. Test on a trusted lab before deployment.
