# Installing the Windows candidate

Use Windows x64 with ConPTY and the Microsoft Edge WebView2 Runtime. No DendriHop login is required. This private build is unsigned. Use a standard account and compare the files against the trusted SHA256SUMS.txt before running them.

- **Installer**. Run DendriHop-1.2.0-x64.msi for the current Windows user. It registers a Start menu shortcut and installs under %LOCALAPPDATA%\DendriHop Desktop.
- **Portable ZIP**. Extract the complete archive to a trusted directory before opening DendriHop.exe. This option bundles the program and documentation. WebView2 remains a prerequisite. Settings are still stored in the user's Windows profile.
- **Standalone**. Use DendriHop.exe directly. Keep licenses and notices alongside it.

Software rendering is the default when no explicit WebView2 browser arguments are configured. For graphics-intensive work, close all app instances and launch DendriHop.exe with --hardware-rendering to let WebView2 choose acceleration. When another window owns the shared profile, the app may restart once to match its rendering mode. Explicit WebView2 environment overrides take precedence.

Close older builds before testing with real profiles. The versions share application storage. Back up %LOCALAPPDATA%\app.dendrihop.desktop while the app is closed, including its WebView data. Saved credentials are tied to the Windows account. Treat backups as sensitive.

Use Windows Installed apps to uninstall the MSI. Remove an extracted copy by deleting its own folder after closing the program. Uninstall preserves settings. For rollback, reinstall the prior trusted build and use a matching backup. Downgrading an existing database has not been tested.
