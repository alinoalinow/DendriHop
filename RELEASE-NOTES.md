# DendriHop 1.3.0 · Private Windows x64 build

This build groups queued terminal output, defers loading the SSH editor and device tools, and avoids repeated terminal reconfiguration. It retains the 5,000-line local scrollback and honors per-profile SSH settings. Search starts on first use.

An idle terminal checks for unsolicited output less often. A visible pane waits up to 150 ms between scheduled polls and a detached tab up to 750 ms. Typing or returning to the tab resets this interval. Active output uses a separate schedule.

Run DendriHop.exe or use the per-user Windows installer with WebView2 and ConPTY. Back up saved profiles first. The EXE and MSI are unsigned and intended for private testing. Compare the provided SHA-256 hashes against a trusted copy.

See PERFORMANCE-1.3.0.md for startup measurements, sustained throughput and memory limits. The workload is opt-in and uses local Windows shells only. Live providers, physical serial equipment and long-running production deployments remain unverified.
