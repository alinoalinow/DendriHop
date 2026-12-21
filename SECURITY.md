# Reporting security problems

Please use GitHub's private vulnerability reporting feature if available. Otherwise, contact the repository owner privately. Avoid posting secrets, private keys, live addresses or terminal logs in public issues.

Include the app version, Windows version, expected behavior, observed behavior and a minimal reproduction using synthetic data. Use a disposable lab, with permission, for testing.

## Development builds

Windows binaries are unsigned. Compare the SHA-256 checksum against a trusted copy. Protect the Windows account and verify SSH server fingerprints before connecting. Telnet, GNS3 Telnet consoles and raw TCP send plaintext. Use a trusted destination folder for transfers. Partial downloads and uploads are readable files.

## 1.6.0 privacy

Unchecking Remember credential stops saved login in the open editor. Save the same profile to delete its vault entry. Closing without saving preserves the old profile. SQLite secure deletion is enabled on the profile connection for preferences and the attached vault. It cannot erase backups, filesystem snapshots, previous journal files or memory copies.

Credential detection is a convenience check for common patterns. It can miss real secrets and flag harmless commands. See the [review guide](SECURITY-REVIEW-1.6.0.md).

## 1.5.0 journal

Journal storage defaults to off. The title, type and body are protected using current-user Windows DPAPI bound to the entry ID and update timestamp in preferences.db. IDs, update times, retention choices and revision numbers remain visible. Other programs running as the same Windows user may read the data. Deletion does not securely erase database free space or backups.

The app blocks some common credential patterns, control characters and directional overrides. Detection is incomplete. Never enter secrets. Typed notes and local symptom text are excluded from provider requests. Workflow drafts omit raw output, target labels, workflow names and service values. Drafts require explicit saving. Detailed workflow logs remain transient.

## 1.2.0 interface

Dashboard status uses existing connections only. If enabled, the history list tracks explicit copies of non-parameterized scripts in memory. It never logs terminal keys. Windows clipboard history is separate. The Files panel stays pinned to its original session. Check the target before transferring.

## 1.1.0 release candidate

The updated SFTP client removes the previous chrono dependency. npm audit and the Windows RustSec scan found no reported vulnerabilities or maintenance warnings in this build. This is a point-in-time result. See THREAT-MODEL.md for residual risk.

MCP tokens require HTTPS. Direction controls are checked after parsing JSON. Local server review includes a SHA-256 fingerprint and a file lock. A permitted program still has your user privileges. Use trusted executable locations and dependencies.

The release packaging script checks for matching, timestamped Authenticode signatures on both binaries unless invoked in private candidate mode. The draft artifacts are unsigned. Always verify signatures and hashes independently before broad distribution.

## 1.0.0 private candidate

The Assistant requires explicit review in Rust before transmitting a request or launching a chosen executable. A local MCP server runs with your user rights. Use trusted software only. Bearer credentials are entered per request, pass through WebView memory and are excluded from saved settings. The client disables redirects and imposes size and time limits. No model output is dispatched to a terminal.

The Windows dependency audit flagged six advisories on ZIP 2.6.1. This candidate upgrades to 9.10.0. The repeated scan reported no known vulnerabilities and one unmaintained transitive dependency, chrono 0.4.46 via russh-sftp. See THREAT-MODEL.md and FEATURE-STATUS.md for remaining risks. Audit results are point-in-time checks.

## Automation review for 0.9.0

Treat all manifests, snippets and remote output as untrusted. The workflow parser rejects extra capabilities, embedded commands and unsupported settings. The Rust execution boundary independently checks the action, target session, service name, timeout and concurrent target limit. Local checks use fixed PowerShell expressions without loading profiles. SSH checks use separate exec channels and require a compatible Linux host. The server controls its command environment and output.

Approval, scheduling, production labels and retry policy are UI controls. They assume an intact local application. They do not defend against a compromised WebView or another program running as the same Windows user. No native extensions are accepted. Copy-only scripts remain capable of causing damage when pasted into a shell. Review them first. Clipboard history and local storage can persist sensitive data. Event output is displayed as text, bounded and kept in memory while the panel is open. It can contain private server information.

Windows system tools are now resolved using the Windows system directory. Third-party CLI programs still rely on a trusted PATH. The application remains unsigned and has no independent security audit.

## Operations

Version 0.8.0 introduces local tool execution, SSH monitoring and report exports. Use only trusted executables and configurations. Credential helpers, plugins and repository hooks may execute code as your user. Review the selected context, account and destination before approving changes. Read operations may return secrets in logs, headers, manifests, queries or command output. Reports are unencrypted. Keep these out of issues and source control. The optional AI helper submits a reviewed category summary to loopback. Use a trusted local model and service.

See [the earlier review](SECURITY-REVIEW-0.5.0.md) for background. Version 0.6.0 adds local project parsing and resumable partial files. Version 0.7.0 adds complete SHA-256 transfer read-back checks, portable GNS3 project parsing and a per-user installer. These features have local regression tests and have not undergone independent security review. A digest reported by a transfer is not proof of the sender’s identity.

## Configuration versions and network data

Configuration text is encrypted using Windows DPAPI in preferences.db. The version number, device label and timestamp are visible and bound to the protected text. This is account-local storage. It does not protect against processes running as the same user, and copying the database alone is insufficient for disaster recovery. Plain text passes through the editor and Windows clipboard if pasted. Remove secrets before import. Pattern detection is incomplete.

The map reads selected project data locally. It shows saved routes or project links. Review endpoints before connecting. Health tracks output metadata and session lifecycle events without recording terminal contents in the notifications list.

## Workspace backups

The optional JSON file contains plain-text infrastructure metadata, including hosts, names, groups and SSH reference IDs. The export selects explicit fields. Keep credentials out of user-entered labels. Store the file privately and import only trusted backups. Confirm each endpoint before reconnecting. Device and layout imports do not execute commands or initiate sessions.
