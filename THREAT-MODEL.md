# Threat model

Protect credentials, machine access, trusted host keys, local files and the integrity of operator decisions. Assume the installed Windows account, OS and verified local tools are trusted. A compromised Windows session can access user resources.

| Boundary | Controls | Residual risk |
|---|---|---|
| Server to terminal | Host key review, bounded output, paste review and blocked OSC 52 | Escape sequences can mislead a human. Telnet and raw TCP have no transport encryption. |
| WebView to Rust | Bundled UI, navigation restrictions, specific commands and backend validation | Session input has the user's shell permissions. A compromised UI is serious. |
| Secrets at rest | DPAPI bindings and separate vault | Settings, snippets, exports and clipboard history can contain sensitive text. |
| Imported files | Bounded GNS3 reads, no ZIP extraction, strict extension schema | A parser defect remains possible. Use trusted sources. |
| Automation | Explicit targets, preview, fixed actions and two concurrent targets | Production labels are manual. Cancellation cannot reverse accepted actions. |
| External requests | Native approval, bounded responses, no HTTP redirects, per-request credentials | Remote services can retain data. A local MCP executable runs as the user. |
| Build and updates | Lockfiles, pinned WiX digest, release checksums and private draft | Unsigned files require a trusted channel. There is no automatic updater. |

Before public distribution, review third-party licenses, sign packages, test upgrades on a clean Windows desktop, review the assistant boundary and retest dependency advisories. See [reporting guidance](SECURITY.md).
