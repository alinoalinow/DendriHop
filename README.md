# DendriHop 1.9.0 · Private test candidate

A Windows x64 SSH and local terminal built with Rust, russh, Tauri 2, React and xterm.js. This unsigned development build needs Microsoft Edge WebView2 and Windows ConPTY. Use a standard Windows account.

[Installation](INSTALLATION.md) · [User guide](USER-GUIDE.md) · [Settings](SETTINGS-REFERENCE.md) · [Feature status](FEATURE-STATUS.md) · [MIT](LICENSE)

[Architecture](ARCHITECTURE.md) · [Threat model](THREAT-MODEL.md) · [Build](BUILD-WINDOWS.md) · [Tests](TESTING.md) · [1.3.0 performance baseline](PERFORMANCE-1.3.0.md) · [Third-party notices](THIRD-PARTY-NOTICES.md) · [Release checklist](RELEASE-CHECKLIST.md)

**New in 1.9.0** — Save named and pinned tabs with your layouts, back up workspaces, customize the dashboard and organize snippets. See [Workspace backups](USER-GUIDE.md#workspace-backups) and the [interface audit](UI-AUDIT-1.9.0.md).

Run the local eight-session workload with ./tests/sustained.ps1 after packaging. See [measurements and limitations](PERFORMANCE-1.3.0.md). Screenshots show the earlier 1.2.0 interface.

![Dashboard with sample profiles](dashboard.png)

[Interface audit](UI-AUDIT.md) · [Connection editor](connection-editor.png)

Open **Automation → Journal** for optional Windows-protected incident notes and reviewed workflow summaries. Under **Operations → Assistant**, expand Offline troubleshooting to check a symptom locally. See the [journal guide](USER-GUIDE.md#troubleshooting-journal).

Use **Operations → Network** for offline IPv4 and IPv6 planning and a filterable inventory of saved routes. See the [network guide](USER-GUIDE.md#network-planning).

**Operations → Assistant** supports optional [GPT streaming](AI-INTEGRATION.md) and [MCP requests](MCP-INTEGRATION.md). Review every destination. No request is sent on startup. The assistant does not execute model output.

Press **Ctrl+Shift+P** for Quick Open. Search for a terminal, SSH profile, device, workspace or tool. Combine folder, address, port and protocol terms. Use the arrow keys to select a result, Enter to open it and Escape to dismiss. Profiles open for review.

![DendriHop connection editor in a desktop layout with example placeholders](connection-editor.png)

See the [security review guide](SECURITY-REVIEW-1.6.0.md) for privacy controls, dependency inventory and outstanding review work.

## Installing v1.9.0

Choose the per-user Windows x64 MSI for a Start menu shortcut or run the standalone executable. The MSI installs to the current user's `%LOCALAPPDATA%\DendriHop Desktop` folder. Remove it through Windows Installed apps. Uninstall preserves settings, trusted host keys and the vault. Install Microsoft Edge WebView2 Runtime separately if missing. The MSI and EXE are unsigned. Check release hashes against a trusted copy.

[Release notes](RELEASE-NOTES.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

## Automation

Open **Automation** in the header and choose **System overview** or **Service check**. Add, reorder or remove steps. Select this PC or live Linux SSH sessions, mark production targets manually and choose **Preview run**. Inspect the targets and policy before approving. Remote checks use their own SSH channels. Your interactive terminal stays separate.

Run up to two targets at once. Steps execute in order on each target. Choose **After failure** with **Stop on failure** turned off to add a fallback. Set a local review time up to 24 hours ahead and keep the panel open. When due, the app requests approval. Closing the panel discards the schedule and the in-memory event log. Cancel prevents new work and requests cancellation of current checks.

Under **Scripts**, save commands or multiline text with an optional `{{value}}` parameter and copy the result. Inspect the expanded text before using it. Script text is never run by the automation engine. Keep passwords and tokens out of this library. Saved templates and scripts are plain text in local WebView2 storage. Targets, service values, schedules and run history are excluded.

Under **Extensions**, paste a reviewed API 1 JSON template. See [Extension development](PLUGIN-DEVELOPMENT.md) for a sample, compatibility checks and limitations.

## Operations

Open **Operations** from the header. Each panel keeps its results in memory until you switch panels or close the dialog. Save reports as plain text in a trusted folder.

- **Monitor** starts only when requested. It opens a separate channel on each connected SSH server and runs a fixed Linux shell script. It needs a POSIX shell, awk and readable procfs. Service status needs systemctl. Each round measures CPU and network activity over roughly one second, then waits for the selected interval. The panel retains the latest 45 samples per session. The alert threshold highlights CPU, RAM, swap and root filesystem usage. Pausing stops new rounds. A pending sample can finish.
- **Toolbox** accepts one authorized host or IP. Choose TCP for a 15-second watch. SSH reads the initial banner, HTTP and HTTPS request headers, and TLS uses Windows curl certificate output. Check the actual output even if a command exits successfully. Local interface and route information needs no target. Only one tool runs at a time with a minimum one-second start interval. Tools time out after 30 seconds.
- **Explain with AI** needs a trusted local Ollama service on port 11434 and an installed local model. Review the diagnostic category and outcome before approving. The app excludes hostnames and raw output from the prompt. Verify the explanation independently. Your model server controls its own logging and routing.
- **Docker** uses docker.exe and your current endpoint. **Kubernetes** uses kubectl.exe. Run Contexts, then enter the context and namespace. Manifest compares consecutive snapshots of one deployment line by line. Interactive shells require /bin/sh and are excluded from saved layouts. Approve changes only after checking the active destination.
- **Cloud** lists virtual machines with aws.exe, az.cmd or gcloud.cmd using your signed-in environment. **Git** needs git.exe and asks for a trusted repository root. Commit uses staged changes. Pull requires fast-forward. Confirm push destinations in Git before approval.
- **SQLite** asks for an existing file each time. Schema includes table definitions. Query opens read-only. Write requires confirmation and is limited to data changes. Results are capped at 250 rows and long values are shortened. Back up the database before editing.

Install the relevant optional clients on PATH and sign in outside DendriHop. Keep PATH, provider plugins, Git repositories and kubeconfig files trusted. Cancellation cannot reverse changes already accepted by another process or server.

## Workspaces and splits

With a terminal active, select a second tab from the header and choose side by side or stacked. If only one tab is open, splitting starts PowerShell. Click a pane to direct typing, copy, search and SSH tools there. Drag the divider or use its arrow keys. Double-click to reset the divider. Single pane hides the other pane and leaves its tab open.

Choose **Workspaces** to save a named layout of open sessions. Save device and SSH profiles first. Restore adds fresh shells to the window and shows saved SSH and device profiles under **Review connections**. Confirm each connection separately. The saved split appears when both referenced sessions are open. Close unneeded tabs before restoring to stay within the eight-session limit. Layouts do not resume processes, commands, scrollback, tunnels or transfers.

Device names, connection settings and layout metadata are stored locally in WebView2 storage, separate from the SSH vault. They are readable by the Windows user. Clearing site data removes them. Avoid editing the library from multiple windows simultaneously.

## Device consoles

Choose **Device console** in the sidebar. Enter a device name and choose **Save** for reuse. Click the profile in the sidebar to review, update, connect or delete it. For **Serial**, select or enter a COM port and match the device's baud rate, data bits, stop bits, parity and flow control. Use **Refresh ports** after connecting an adapter. Presets select 8 data bits, no parity, one stop bit and no flow control. Adjust CRLF and local echo for the target. In a connected serial tab, **Signals** samples CTS, DSR, CD and RI. **Send break** requests a 250 ms break after confirmation. A break can interrupt the device.

For **Raw TCP** or **Telnet**, enter a host and port. Raw TCP is a text terminal with UTF-8 input. Telnet supports basic echo, suppress-go-ahead and terminal type negotiation. Network consoles are unencrypted. Use only on trusted networks. Local echo displays typed characters, including passwords.

**GNS3** uses a node's Telnet console port. For external launches, set a custom Telnet console command in GNS3 using your actual executable path. DendriHop opens a new window for review. Check the host and port before clicking **Connect**. The build leaves existing GNS3 settings untouched.

~~~text
"C:\Tools\DendriHop.exe" --gns3 "%h" "%p" "%d" "%P"
~~~

In **Device console → GNS3**, **Copy command** uses the running executable path. The launch dialog displays the node and project names. To browse saved Telnet nodes without contacting a controller, choose **Open GNS3 project** and select a node. The picker reads .gns3 files and portable .gns3project ZIPs up to 256 MiB with one topology, at most 10,000 entries, 8 MiB of topology JSON and 1,000 Telnet consoles. It reads topology data in memory. Filter by node or port and choose **Save matching local nodes** to add local devices after confirmation. Remote nodes and duplicate names are skipped. Enter the compute address for nonlocal nodes. Verify the current port before connecting. Reading a project never starts nodes or runs project commands.

## SSH files and tunnels

From a connected SSH tab, choose **Files**. Double-click a directory or enter a remote path and press Enter. Select a file to download, or enter a new remote filename and choose **Upload**. Use **New name** to make a directory or rename the selected entry. Delete removes one file or empty folder. Refresh after transfers. For active transfers the dialog shows transferred bytes and a percentage when a total is available. **Cancel transfer** stops the stream. Ordinary cancelled downloads discard the temporary file. Stopping an upload can leave a partial file on the server.

SFTP creates new remote files exclusively. Downloads require a new local filename. SCP transfers one file per operation, requires a POSIX-compatible remote command shell and scp, and can overwrite an existing remote file. Enter the absolute remote directory and filename manually if browsing is unavailable. SCP accepts letters, numbers, spaces, dots, underscores and hyphens in path components and has a one-hour data transfer limit. Check for partial uploads after errors.

### Integrity verification

The app hashes all bytes with SHA-256, including the complete validated prefix of a resumed transfer. Downloads are read back and checked before publication. Uploads require read permission and a second pass over the remote data. Ordinary SFTP and SCP files may remain at the target after a verification error. Resumable uploads are checked before rename. The completion message includes the digest. A matching digest confirms the transferred bytes. Verify against an independently trusted hash when source authenticity matters.

### Continuing a transfer

Choose **Resume SFTP** before starting. Select an unused final filename. On cancellation or disconnect the partial file remains beside the destination. Reconnect, select **Resume SFTP** again, and choose the same original paths. Do not select the partial itself. The app does not automatically reconnect. Ordinary SFTP and legacy SCP transfers use single-pass mode.

Uploads read back the existing remote prefix and compare it with the local source before sending the rest. The server must support read/write access, file attributes and rename. Downloads require size and modification time. The partial filename binds the transfer to the SSH login, host key, remote path, size and timestamp. Resumption reads and compares every existing byte before continuing. This can take as much network traffic as a fresh download. Avoid concurrent changes, use private folders and remove abandoned .dendrihop.part files when no longer needed.

### Port forwarding

Open **Tunnels** to start or stop a forward. Local forwarding listens on this PC and connects from the SSH server. Remote forwarding requests a listener on the server and connects from this PC. Dynamic forwarding provides a SOCKS5 CONNECT listener on this PC. Local listeners bind to 127.0.0.1 and can be used by other local programs without authentication. Remote requests specify 127.0.0.1 but server policy can affect exposure. Closing the SSH tab stops its tunnels. Tunnel rules are temporary.

## Connecting

Enter a hostname or IP address, port and username. Choose Password or Private key. For a key, enter its absolute Windows drive path and optional passphrase. Use **Connect** for a one-time connection. On first contact verify the displayed SHA256 fingerprint with the server administrator or another trusted source before choosing **Trust and connect**. A changed key blocks authentication. For a legitimate rotation, verify the replacement independently and use **Host keys** to forget the old entry. This clears remembered credentials for that host and port.

To keep a profile, give it a name and click **Save**. Choose **Remember credential** before saving to store the password or passphrase. Clearing this checkbox and saving removes the credential. Select a saved connection to edit it or click **Connect** to open it. Duplicate creates an unsaved copy without credentials. The search field matches names, folders, users and destinations. See [SSH settings](SETTINGS-REFERENCE.md) for per-profile behavior.

Choose PowerShell or Command Prompt in the sidebar for a local tab. Up to eight sessions can be active. Drag the sidebar divider to resize it. Appearance controls global terminal settings. Ended sessions retain scrollback until closed.

| Shortcut | Action |
| --- | --- |
| Ctrl + Shift + T | Open a local shell or reopen the active SSH profile for editing |
| Ctrl + Shift + W | Close the current tab |
| Ctrl + Shift + F | Search the current terminal |
| Enter / Shift + Enter in search | Next / previous match |
| Ctrl + Shift + C | Copy selected terminal text |
| Ctrl + V | Paste into the focused terminal |
| Escape | Dismiss search, settings or paste review |

Closing a shell can end jobs started from it. Save work before closing tabs or the app.

## PuTTY and routed sessions

Under **Import**, choose **Read PuTTY sessions**, review a supported SSH profile, then click **Save**. This creates a separate copy. Verify the destination, proxy and private key path before connecting. PuTTY passwords, startup commands and trusted keys are excluded.

The **Proxy** page supports unauthenticated HTTP CONNECT, SOCKS5 and one SSH jump host. For a jump connection, first save and verify the bastion as a direct SSH profile. Select that profile under **Proxy** on the destination. Both SSH servers have independent trust checks.

Select Windows OpenSSH agent or Pageant under **Session** to use an already running agent. Keyboard-interactive displays server prompts after host verification. Responses are temporary.

## Security boundary

Each local shell runs with the permissions of the launching account. Remote shells use the authenticated server account. The interface can send keystrokes to a shell. Treat the executable and bundled frontend as trusted code. Windows jobs control local process lifetime.

DendriHop starts Windows PowerShell with profiles disabled and cmd.exe with AutoRun disabled. The WebView uses local frontend assets, a content security policy and restricted navigation. Terminal output goes to xterm.js. The application consumes OSC 52 clipboard requests and intercepts pasted control characters for review.

DendriHop stores profile metadata, key file paths, trusted fingerprints and appearance settings in `%LOCALAPPDATA%\app.dendrihop.desktop\preferences.db`. Its separate `vault.db` holds Windows DPAPI ciphertext bound to the profile ID, endpoint, user, key path and pin. The backend decrypts saved values for authentication. Newly typed secrets pass through the WebView. DPAPI protects at-rest data within the Windows account boundary. Software running as that user can potentially access secrets. Protect private key files separately. Shell history, clipboard history and WebView2 data follow their own retention policies.

See the [0.5.0 security review](SECURITY-REVIEW-0.5.0.md) for scope and residual risks.

## Rebuild and test

Use Windows x64 with a recent stable Rust MSVC toolchain, Visual Studio C++ Build Tools, Windows SDK, WebView2 and Node.js 24 with npm. From the project directory in PowerShell run `./scripts/build.ps1`. Initial dependency downloads require network access. The script runs the paste tests, strict TypeScript check, frontend bundle, Rust tests, release build and executable smoke test.

Run ./scripts/installer.ps1 after building to generate the MSI with a pinned WiX package. On an account without DendriHop installed, ./tests/installer.ps1 -Package release/1.9.0/DendriHop-1.9.0-x64.msi installs, checks and removes the test package.

The executable is written to `src-tauri/target/release/DendriHop.exe`. Running it with `--smoke-test` uses an in-memory preference database and tests local shells with fixed arithmetic commands, then opens temporary shells to test splits and workspace restoration. It checks terminal output and exits with status zero on success. A normal launch opens Home or the configured SSH editor.

The build also runs `./tests/restart.ps1`. Two separate processes save and restore a test layout in a dedicated WebView2 storage key. Smoke tests use in-memory SSH databases and no personal profiles.

For the independent SSH test install Paramiko 5.1.0 into a Python virtual environment and run `python tests/ssh_loopback.py src-tauri/target/release/DendriHop.exe`. The test generates disposable keys, uses a local echo server and exercises ten connection scenarios including a nested SSH session, local proxy negotiation, a keyboard challenge and a disposable named-pipe agent. It also tests console selection, simulated Telnet and GNS3 negotiation, Raw TCP, SFTP directory changes, SFTP and SCP binary transfers and all three forwarding modes. The test server simulates SCP acknowledgements without running commands. It uses isolated in-memory application databases. Clean-machine compatibility, extended workloads and independent security review remain pending.
