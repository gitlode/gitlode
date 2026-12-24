---
"gitlode": minor
---

[Changed] Redesigned `--profile` around OpenTelemetry, grouping spans, counters, and histograms by instrumentation scope to help distinguish work volume from time spent per operation. The report now highlights incomplete or unavailable measurements alongside the affected results. Profiling remains local and leaves extraction behavior and JSONL output unchanged.
