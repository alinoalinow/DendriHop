# DendriHop 1.1.0 Windows performance

Five isolated launches using tests/performance.ps1 on Windows 11 Pro N build 26300, Core i7-11800H with 16 logical processors and WebView2 159.0.4402.72. Each pair is median / p95. With five samples the upper percentile is the slowest or largest sample.

| Metric | 1.0.0 | 1.1.0 |
| --- | --- | --- |
| Ready (ms) | 508 / 641 | 387 / 430 |
| Working set (MiB) | 348.7 / 353.9 | 297.0 / 306.6 |
| Idle CPU (%) | 0.048 / 0.072 | 0.048 / 0.072 |

The working set dropped 14.8% but remains above the 150 MB goal. Summing seven processes including WebView2 can count shared pages more than once. Results cover startup and idle use with default settings. A running older version can change the rendering mode. Active terminals, hardware rendering and other machines may give different results.

The release-mode measure_pty test across four local sessions recorded 40 command round trips at 15.933 ms median and 17.281 ms p95. A batch of 100 resize calls took under 1 ms at whole-millisecond resolution. The output test read 1,030,239 bytes in 1,121 ms. These measurements exclude screen rendering and remote network delays.
