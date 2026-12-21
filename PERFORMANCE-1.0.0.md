# Windows performance report

Windows 11 Pro N build 26300, Intel Core i7-11800H, 16 logical processors and WebView2 159.0.4402.72. Five launches of the x64 release binary with isolated WebView2 storage, no open sessions, two seconds settling time and about four seconds of idle CPU sampling. The app signalled readiness two animation frames after preferences loaded. This is not a cold boot.

| Measure | Median | p95 | 0.9 median |
|---|---:|---:|---:|
| Ready signal | 508 ms | 641 ms | 429 ms |
| Combined working set | 348.7 MiB | 353.9 MiB | 351.8 MiB |
| Idle CPU | 0.048% | 0.072% | 0.072% |

The seven-process working set can double-count shared pages. It exceeds the 150 MB target. Idle CPU was below 1%. The prior build had a faster median ready signal by 79 ms. The profiles differed and five samples are insufficient to establish a trend. The earlier baseline is in PERFORMANCE-0.9.0.md.

The release PTY test kept four Windows command sessions open. Forty command round trips had a median of 15.653 ms and p95 of 16.970 ms. One hundred resize calls completed in less than one reported millisecond. A single burst produced 1,030,914 bytes in 1.237 seconds. These measure the backend, excluding display latency. Neither sustained rendering rate nor the 20 ms end-to-end input target was verified.

The new terminal path transfers binary frames in place of JSON byte arrays. No throughput speedup is claimed without comparable measurements. The MSI is 5,288,324 bytes. It does not include WebView2. Later testing should flag p95 readiness over one second or backend p95 over 25 ms on this machine. Fifty-session tests exceed the current eight-session limit.
