# Telemetry Development

Use this document to find the implementation and verification routes for telemetry changes.
The [design overview](telemetry.md), [instrumentation contracts](telemetry-instrumentation.md), and
[runtime contracts](telemetry-runtime.md) explain the behavior those changes must preserve.

## Contributor implementation routes

[Domain recorder](telemetry.md#domain-recorders-connect-operations-to-metrics) changes start at the
operation owner and observation catalogs. Keep recording calls in the
owning control flow; update fake Meter/clock tests and actual owner-path tests under
[verification](telemetry-verification.md). Collection infrastructure changes start at execution's
session, SDK and report boundaries with real-provider, fault and transport tests. Internal checks
remain package-owned. Installed public-contract regression belongs to the private system workspace.
Empirical comparisons follow the [contributor guidance](../contributing/build-test-release.md#empirical-comparisons).

## Where to read next

Continue with [telemetry verification](telemetry-verification.md) for the evidence required by a change.
