# 1.9.0 private candidate

| Scope | Verification and limits |
|---|---|
| Windows desktop | Local standalone and per-user MSI tested. Unsigned. No app account required. |
| Productivity | Multi-term search, dashboard sections, snippet favorites, saved tab labels and pins, JSON export and import with conflict checks. SSH profiles must already exist. |
| Network management | Offline inventory and route map, local GNS3 project links, manual configuration snapshots, session activity and in-window notifications. No automatic device collection or configuration changes. |
| Terminal experience | Grouped sessions, keyboard switching, adjustable spacing and cursor, reader mode and contrast. Physical multi-display transitions and assistive technology need manual checks. |
| Shells and workspaces | Quick Open, real Windows command sessions, PowerShell, split layout, restored sessions and safe paste tested. Maximum eight sessions. |
| SSH and vault | Loopback host verification, password, key, agent, interactive and routed connections. DPAPI and profile validation tests. Full PuTTY parity is outside this build. |
| File transfer and tunnels | Synthetic SFTP/SCP, cancellation, resume, integrity and forwarding tests. |
| Console and monitoring | Local network fixtures and Linux sampling CI. Physical serial devices and external labs unverified. |
| Infrastructure | CLI adapters require third-party installations and authorization. External accounts and mutations unverified. SQLite policy tested locally. |
| Automation | Reviewed system checks and JSON templates tested. No automatic arbitrary scripts or persistent scheduler. |
| GPT and MCP | Synthetic GPT stream and MCP replies over local HTTP, and a local stdio fixture. No live OpenAI test or external HTTPS server verification. No agent execution. |
| Release | MIT project license. Third-party notice review, signing and clean consumer-machine validation pending. |

The production gates in the master specification remain open. Check [the release checklist](RELEASE-CHECKLIST.md) before distribution.
