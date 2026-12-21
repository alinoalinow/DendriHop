# DendriHop 1.1.0 usability review

Baseline 86acbc6. Rendered the React client in isolated Edge with simulated Tauri responses and synthetic devices. Inspected 1160 × 740 and 720 × 460 layouts and reviewed component code for keyboard handling, state transitions and safety prompts. Local contact sheets are in release/audit. This covers the primary screens and controls. Native dialogs, physical monitors, assistive technology, live server failures and real user studies remain unverified.

| Area | Finding | Design response |
| --- | --- | --- |
| Startup | A password form greets every user. Local shells sit below all saved connections. | Start with a launch dashboard and give shells equal prominence. Keep direct access to SSH. |
| Explorer | Devices, profiles and sessions repeat names without connecting their states. A long list pushes the next group off screen. | Collapse groups independently. Show session-backed status by saved ID. Never probe hosts. |
| Session, Network, SSH, Terminal | Compact actions cover part of the scroll area and details wrap into tall forms. | Preserve sticky actions, add focus clearance and reflow controls. Keep the destination visible and the verification step explicit. |
| Proxy, Host keys, Import | Sparse pages share an editor with busy pages. Trust and import are sensitive operations. | Keep one navigation order, improve contrast, never auto-connect from Home. |
| Quick Open, Settings | Keyboard search works, but shortcuts are fixed and settings only style the terminal. | Group interface, terminal and shortcut preferences. Retain keyboard search. |
| Tabs, search, split views | Session order is fixed. At minimum width SSH actions leave little room for names. Split targets are far from panes. | Reorder tabs, drop onto a terminal to split, support keyboard moves and separate compact tools. |
| Files, tunnels | File navigation blocks terminal use and hides the associated session. | Dock files with a fixed session identity, keep forwarding confirmation separate. |
| Telnet, Raw TCP, Serial, GNS3 | Compact serial and GNS3 forms scroll beyond the first view. | Keep close controls reachable and preserve protocol warnings. |
| Workspaces | Restore review and device selection are separated. | Surface saved layouts on Home and keep remote review explicit. |
| Monitor, Toolbox, Docker, Kubernetes, Cloud, Git, SQLite, Assistant | Large empty panels waste space. Compact Monitor hides its guidance. | Reduce empty padding, keep tool navigation accessible, preserve operation review. |
| Workflow, Scripts, Extensions | Reusable scripts are buried in Automation. Capturing shell input could expose credentials. | Give snippets a direct entry, with bounded in-memory history of deliberately copied commands only. |
| Accessibility | Some controls rely on tiny icons. No light interface. | Add names, focus indicators, theme choice and responsive spacing. Check at scaled sizes. |
