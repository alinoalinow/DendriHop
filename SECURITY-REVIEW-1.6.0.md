# DendriHop 1.6.0 security review guide

This private Windows x64 candidate awaits independent review. Use disposable local fixtures. Keep real credentials and production systems out of tests.

## Checks for reviewers

| Boundary | Expected behavior | Evidence to inspect |
| --- | --- | --- |
| Saved SSH credentials | Unchecking Remember prevents reuse in the current editor. Saving with it off removes the entry. Changing the login identity prevents reuse. | src/Connections.tsx, src/sshSmoke.ts and src-tauri/src/profiles.rs |
| Local storage | Profile and vault connections enable SQLite secure deletion and disable trusted schema. Windows DPAPI protects saved credentials. | Rust storage and credential tests |
| Clipboard | Hidden formatting requires review. Likely secrets hide the preview. Cancel sends nothing. Approval sends the original. Paste above 64 KiB is blocked. | src/terminal.ts, src/security.ts and tests/paste.mjs |
| Scripts | History defaults off. Turning it off clears the window list. Parameterized copies skip history. | src/Automation.tsx, src/main.tsx and tests/desk.mjs |
| Distribution | Compare all four SHA-256 digests, the embedded EXE and the inventory. Check archive names and source scope. Require a timestamped signature before public release. | scripts/verify-release.ps1 and SHA256SUMS.txt |

## Dependency evidence

The npm audit and Cargo audit for Windows x86_64 reported zero known vulnerabilities for these lockfile dependencies. RustSec database revision 068bac9e95e91bee1954a626d600301380d8cbe2 contained 1,673 advisories. Repeat both audits before release because coverage changes.

Run python scripts/inventory.py with Python 3.11 or later to regenerate SBOM.json. It lists 546 Cargo and 76 npm components including optional, build and other-platform entries. Digests come from lockfiles. This inventory does not establish which components were linked or verify installed tools, WebView2 or Windows.

## Remaining work

- Obtain independent review of the WebView command boundary, host trust, credential handling, transfer paths and automation permissions.
- Check behavior on a clean Windows machine and with real hardware after approval. Integration checks here use local fixtures.
- Arrange trusted signing and verify publisher identity before distribution. A checksum stored beside a binary cannot authenticate its publisher.
- Treat script text, profile metadata, clipboard history and shell logs as sensitive. Pattern matching has false positives and misses. SQLite deletion cannot purge backups or guarantee physical erasure. Software running as the same Windows user can access that user's data.
