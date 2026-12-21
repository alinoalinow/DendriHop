# DendriHop 1.3.0 · Windows performance

## Four local terminals for 90 seconds

| Measure | 1.2.0 with benchmark added | 1.3.0 final |
| --- | ---: | ---: |
| Completed batches | 209 | 239 |
| Generated lines | 1,672,000 | 1,912,000 |
| Bytes delivered to xterm | 232,494,856 | 266,140,984 |
| Writes to xterm | 55,902 | 41,367 |
| Average working set (MiB) | 625.6 | 560.7 |
| Highest sampled working set (MiB) | 652.9 | 580.7 |
| Average private committed memory (MiB) | 390.0 | 318.6 |
| Highest sampled private commit (MiB) | 413.4 | 334.8 |
| Working set after closing terminals (MiB) | 300.4 | 320.3 |
| Private commit after closing terminals (MiB) | 403.3 | 330.7 |
| Approximate cumulative process CPU time (s) | 284.0 | 236.8 |
| 95th percentile timer overshoot (ms) | 13 | 12 |

Throughput increased 14.4% with 26.0% fewer writes. Average working set fell 10.4% and average private commit fell 18.3%. An earlier optimization trial completed 242 batches with a 550.8 MiB mean working set. The table uses the final executable. Initial browser JavaScript decreased from 291.0 to 265.9 kB before compression.

Working set increased from 567.2 MiB during seconds 30–59 to 577.4 MiB during the last 30 seconds. After the sessions closed the final working set remained 19.9 MiB higher than the baseline. These short runs cannot establish a steady state or rule out leaks. Recheck with multi-hour use before production.

### Method and limits

Windows 11 Pro N build 26300, Core i7-11800H, 16 logical processors, WebView2 159.0.4402.72. The comparison build used commit ec579ec with the opt-in measurement harness added. The original 1.2.0 release EXE was preserved. See tests/sustained.ps1 and TESTING.md. A fresh hidden WebView2 profile per run used software rendering with background throttling disabled. Four local cmd.exe sessions each generated 2,000 numbered lines per batch with 5,000 lines of scrollback. The test required all final markers before submitting another batch. It sampled isolation and scrollback limits without verifying every intermediate line. Counts describe generated output, not individual screen paints.

Samples cover DendriHop and WebView2 descendants only. Shell and console host costs are excluded. Summed working sets can count shared pages multiple times. Private commit includes nonresident memory. Polling about every 1.8 seconds produced 45 and 46 live samples. Post-close values are the last sample during seven seconds of cleanup. CPU is summed process time including startup and can exceed elapsed time. Timer overshoot measures delay beyond a scheduled 40 ms check. It does not measure keyboard-to-screen latency.

The separate release-mode PTY test measured 40 local command round trips at 15.659 ms median and 17.110 ms p95. One hundred resize calls completed in under 1 ms at millisecond resolution. A single output test read 1,030,374 bytes in 1,304 ms. This excludes WebView rendering.

## Idle dashboard

The first set of five launches per version measured median readiness of 380 vs 421 ms, working set of 306.6 vs 305.7 MiB and idle CPU of 0.096% vs 0.072%. Each version reused its own initially clean browser profile. The dashboard remained well above the 150 MB goal.

For a second check, five pairs alternated which version ran first. Each used the original 1.2.0 or final 1.3.0 executable with separate profiles and tests/performance.ps1. The 1.2.0 readiness times were 406, 380, 402, 362 and 389 ms. The 1.3.0 times were 439, 392, 426, 412 and 409 ms. Median startup was 23 ms slower (389 to 412 ms). Median working set was essentially flat (311.4 to 312.6 MiB) and median measured idle CPU increased from 0.024% to 0.143%. Small samples and short CPU windows make these estimates noisy. Both runs suggest slower startup. The measured benefit is concentrated in sustained terminal output.
