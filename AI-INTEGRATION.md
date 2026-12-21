# AI integration

All AI features are optional. Open **Operations → Assistant → OpenAI · GPT**, provide an accessible model ID and a per-request API key, then type the exact prompt. Review the destination and request before approval. The Rust client sends an HTTPS POST to the OpenAI Responses endpoint with streaming enabled, store disabled and a 1,200-token output cap. See [OpenAI streaming documentation](https://developers.openai.com/api/docs/guides/streaming-responses/).

Only the typed prompt is sent as model input. The app supplies no tools, terminal buffer or hidden session context. Text deltas are displayed as text. No AI command execution is available. The app clears the key field and does not save that key. The key passes through WebView and IPC memory. A provider can bill the request and apply its own retention policy. The 60-second timeout and cancellation cannot undo an accepted request.

Use the separate Toolbox explanation option for reviewed diagnostic summaries via Ollama on loopback. Keep the model and service trusted. GPT streaming has synthetic local coverage only. Live credentials, billing, provider limits and model access remain unverified.
