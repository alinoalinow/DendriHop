# Reporting security problems

Please use GitHub's private vulnerability reporting feature if available. Otherwise, contact the repository owner privately. Avoid posting secrets, private keys, live addresses or terminal logs in public issues.

Include the app version, Windows version, expected behavior, observed behavior and a minimal reproduction using synthetic data. Use a disposable lab, with permission, for testing.

## Development builds

Windows binaries are unsigned. Compare the SHA-256 checksum against a trusted copy. Protect the Windows account and verify SSH server fingerprints before connecting. Telnet, GNS3 Telnet consoles and raw TCP send plaintext. Use a trusted destination folder for transfers. Partial downloads and uploads are readable files.

See [the earlier review](SECURITY-REVIEW-0.5.0.md) for background. Version 0.6.0 adds local project parsing and resumable partial files. Version 0.7.0 adds complete SHA-256 transfer read-back checks, portable GNS3 project parsing and a per-user installer. These features have local regression tests and have not undergone independent security review. A digest reported by a transfer is not proof of the sender’s identity.
