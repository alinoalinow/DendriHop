# MCP operator guide

Use **Operations → Assistant**. The client implements a subset of the [2026-07-28 MCP transport specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports). Each request carries the protocol revision, client information and capabilities. There is no persistent session.

- **Local executable**. Choose a method and review request. Select a trusted standalone Windows .exe that accepts newline-delimited JSON-RPC on standard input without arguments. Approve the executable and exact request in the native prompt. The working directory is the system directory. Only SystemRoot, TEMP and TMP are inherited. The job bounds process lifetime, not permissions.
- **HTTP**. Enter a trusted HTTPS endpoint or literal loopback URL. Supply a bearer token only if required. URL credentials, queries, fragments and redirects are blocked. Only use a trusted loopback service. The server sees all approved arguments.
- Start with tools/list. Review the server's schema before tools/call. Supply an exact tool name and a JSON object. Resource reads require an ASCII URI. Each operation requires independent approval. There is no model-driven invocation.

The implementation accepts JSON and single-line JSON data events. Output is bounded at 512 KiB. Cancellation stops waiting and closes the local job or HTTP request. Tool effects can persist. Local server timeout is 30 seconds, HTTP timeout is 60 seconds.

The test suite uses a disposable stdio responder and local HTTP responses. External interoperability, OAuth, support for older initialization handshakes, persistent server profiles, complex streaming, client callbacks and pagination remain open.
