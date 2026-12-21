# DendriHop 0.9.0 · Windows x64 preview

Choose DendriHop.exe for a standalone session or DendriHop-0.9.0-x64.msi for a per-user installation. Both require ConPTY and Microsoft Edge WebView2. Both are unsigned. Compare the SHA-256 digest with a trusted copy of SHA256SUMS.txt.

## Try a workflow

Open **Automation**, select **This PC**, then choose **Preview run**. Check the target and approve the system overview. The checks run independently of your terminal input. Use **Scripts** to save and copy snippets. Use **Extensions** to load API 1 workflow templates.

Workflow checks cover hostname, clock, uptime, disk and service status on local Windows and connected Linux hosts. Execution is limited to two targets concurrently. Scheduled reviews require the open panel and manual approval. Do not store credentials in scripts.

## Verification

The packaged executable passed local startup, workflow, restart, SSH, console and transfer tests. The installer passed installation and removal tests. See [measurements](PERFORMANCE-0.9.0.md) for startup time and memory limits and [security notes](SECURITY.md) for trust boundaries.
