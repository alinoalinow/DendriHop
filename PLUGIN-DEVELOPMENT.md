# DendriHop extensions · API 1

An extension is a JSON workflow template. Open **Automation → Extensions**, paste a manifest and choose **Validate and load**. Review the steps, choose targets and select **Preview run**. **Approve and run** starts the work. Save the template to reuse it. Deleting a saved template removes it from the local library. Loading a new one clears target selection and scheduled review.

```json
{
  "api": 1,
  "name": "Check a service",
  "capability": "system.read",
  "steps": [
    {"action": "Hostname", "when": "Always"},
    {"action": "Approval", "when": "Always"},
    {"action": "Service", "when": "Always"},
    {"action": "Uptime", "when": "After failure"}
  ],
  "timeout": 10,
  "retries": 1,
  "parallel": 1,
  "stop": false
}
```

All fields are required. The parser rejects extra properties, unknown actions, incompatible API versions, unknown capabilities, and manifests longer than 16,384 characters. Names contain 1–60 printable characters. Actions may be Hostname, Clock, Disk, Uptime, Service or Approval. Service takes a service name supplied separately at review time. It must start with an ASCII letter or digit and use at most 64 letters, digits, underscores, dots or hyphens.

Choose 1–12 steps. The first runs Always. Later steps may also use After success or After failure. Conditions use the previous executed step on that target. Approval prompts once per target and counts as success when granted. Denial prevents new work. A stop policy of true prevents scheduling more steps after exhausted retries, including failure branches. Already running actions may finish. Parallelism is 1 or 2 targets. Each attempt has 2–30 seconds and 0–2 retries. Retries also apply to transport failures. Cancellation stops new steps and requests termination of active checks. A remote server controls the lifetime of its own processes.

## Capability boundaries

Only system.read is available. The UI validates manifests in src/workflow.ts and the Rust dispatcher in src-tauri/src/ssh/workflow.rs independently selects commands. Targets, credentials, scripts, schedules and command strings are outside the manifest. No automatic discovery, installation, startup execution or native modules are supported.

| Extension area | Integration boundary |
|---|---|
| Workflow actions | Use the approved action list and reviewed execution described above. |
| Protocol adapters | Reserved for reviewed Rust modules that own session lifecycle and host verification. |
| AI providers | Reserved for explicit provider configuration and a reviewed, minimized prompt. |
| Monitoring | Reserved for typed read-only metrics with a source and availability state. |
| MCP | Reserved pending permission enforcement and tool isolation. |
| Themes | Reserved for validated color values without CSS or HTML. |
| Import formats | Reserved for size-limited parsers with a preview and no execution. |

Reserved areas cannot be loaded by this release. Adding actions requires validation, negative tests and review of the Rust command mapping. Breaking changes require a new API version.
