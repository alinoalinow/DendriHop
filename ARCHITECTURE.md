# Architecture

The Tauri host serves a bundled React interface to one WebView2 window. src/main.tsx owns workspace selection, splits and layout restoration. src/terminal.ts connects xterm.js to Rust through named IPC commands. Rust stores up to eight live terminals under increasing IDs. A binary output frame ends in a live marker, with an empty frame reserved for EOF. The terminal module and smoke harness are separate chunks loaded only when needed. Resize events are coalesced per animation frame. The frontend polls less often when idle and waits for xterm to consume output before reading again.

| Rust component | Responsibility |
|---|---|
| main.rs, session.rs | Window navigation, session registry, ConPTY, bounded queues and Windows jobs |
| profiles.rs, putty.rs | SQLite profile data, host pins, Windows DPAPI vault and PuTTY import |
| ssh.rs and ssh/ | russh transport, authentication, proxy routes, SFTP, SCP, forwarding, metrics and workflow checks |
| console.rs, gns3.rs | Serial and network consoles, project parsing and reviewed console launch |
| ops.rs | Named local tools, approved mutations, SQLite authorizer and local AI summaries |
| assistant.rs | Separate GPT and MCP requests, explicit approval, response limits and cancellation |

Workflow templates and device/workspace metadata use WebView2 storage. The vault is separate from the preferences database. Runtime processes and live connection handles stay in Rust. Remote text can influence the display and user decisions. It is never registered as an executable action. See [trust boundaries](THREAT-MODEL.md).
