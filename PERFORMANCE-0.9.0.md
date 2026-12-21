# DendriHop 0.9.0 measurements

Run `./tests/performance.ps1` from the project directory with other DendriHop windows closed. The test starts five new Windows release processes sequentially, with the existing OS and WebView2 caches. It uses the empty session view, no terminal tabs, and no active tools. It measures elapsed time from process start until the app signals two animation frames after preferences load. This is a startup proxy, not a cold boot or end-to-end keyboard test.

The test waits two seconds and measures CPU over approximately four seconds. It sums the working sets of the app and six descendant WebView2 processes. Shared pages may count more than once. CPU is normalized across 16 logical processors. The p95 is the nearest-rank value, which is the maximum of five observations.

Reference machine ran Windows 11 Pro N build 26300, Intel Core i7-11800H at 2.30 GHz, WebView2 159.0.4402.72.

| Metric | Initial 0.9 median | Initial p95 | Final 0.9 median | Final p95 |
|---|---:|---:|---:|---:|
| Ready signal | 401 ms | 454 ms | 429 ms | 474 ms |
| Combined working set | 381.1 MiB | 385.4 MiB | 351.8 MiB | 359.1 MiB |
| Idle CPU | 0.024% | 0.096% | 0.072% | 0.072% |

The final build requests low memory usage from WebView2 when no terminals or tools are active. Median working set fell by 29.3 MiB between the two runs. It remains above the provisional 150 MB target. The sample is too small to attribute all differences to this change. The final MSI is 4,895,108 bytes, below 40 MB. The executable is 17,688,576 bytes. WebView2 is a separate dependency.

Cold start, input latency, frame rate, large libraries and sustained remote workloads remain unmeasured. The current eight-session limit precludes a 50-session benchmark.
