# Extension decisions carried forward from telemetry redesign

These notes preserve a design decision and conditional guidance from the redesign at
`90512564d76490088ecc99da7596128df1c45a2c`. Consult them if a concrete extension is proposed.
Neither extension is scheduled. Recheck the linked implementation and tests when work begins.

## External export

**J1 · Agreed design constraint.** Local profiling and external telemetry export are mutually
exclusive within a run. Supporting both in the same run would require an explicit change to
that decision.

The [current runtime](../../design/telemetry-runtime.md#local-profile-mode) supports disabled
and local profiling modes. With profiling enabled, [`--quiet`](../../profiling.md#cli-behavior)
suppresses profile display while local collection continues.

Local tracing uses complete recording for profiling. The collector still applies
[aggregation and retention limits](../../design/telemetry-runtime.md#local-collection).
An export-only destination could choose its own sampler without having to satisfy the local
recording policy.

**If a destination is proposed**, identify what it needs to receive, what is safe to send
and how a user would select it. Exporter choice, configuration, sampling, shutdown timeouts
and the need for any destination abstraction remain open. The redesign deliberately left out
an extension API for hypothetical destinations. The separation between OTel API recording and
[worker-owned SDK composition](../../design/telemetry-runtime.md#source-and-dependency-boundaries)
provides a place to investigate those choices.

Trace [session selection](../../../src/execution/telemetry/worker-telemetry-session.ts) through
[enabled initialization and finalization](../../../src/execution/telemetry/enabled-worker-telemetry.ts).
For a proposed change, check that only the selected destination is active and that a telemetry
failure leaves the [application outcome](../../design/telemetry.md#behavioral-invariants)
intact. Start with [session tests](../../../test/telemetry/worker-telemetry-session.test.ts)
and [disabled execution](../../../test/telemetry/worker-telemetry-boundary.test.ts).
Changes to composition or dependencies also need the
[release boundary checks](../../contributing/build-test-release.md#lazy-telemetry-release-boundary).

## Plugin workload identity

**J2 · Conditional guidance.** Revisit this if a developer needs to compare work performed
through the same plugin package, for example two jobs handled by a general-purpose IPC or
custom-script plugin. These are hypothetical uses. No new plugin type or workload dimension
has been chosen.

The [instrumentation scope](../../design/telemetry.md#instrumentation-scopes) identifies the
package providing instrumentation. Two registrations resolving to the same scope share the
[tracer, meter and host projection recorder](../../../src/execution/plugin-bootstrap.ts).
The namespace-based fallback in [scope resolution](../../../src/plugin-runtime/compatibility-checker.ts)
applies when the package name cannot be resolved. It gives no general way to identify jobs.

For example, the [plugin telemetry test](../../../test/execution/plugin-telemetry-owner.test.ts)
registers one package as `alpha` and `beta`. The output keeps both namespaces. For one commit,
the two successful callbacks increment the same operation counter with the same attributes.
The [host projection metrics](../../design/telemetry-instrumentation.md#plugins) also include
callback duration.
With the same scope, instrument and attributes, both durations contribute to
[one histogram point](../../design/telemetry-runtime.md#retained-measurements).
The profile cannot tell you whether `alpha` or `beta` was slower.

**If attribution would change a decision**, first check whether existing outcomes or
[comparable runs](../../profiling.md#comparing-runs) with one workload at a time answer the
question. If a distinction within one run is necessary, review a separate semantic dimension
with a bounded set of values. Keep package scope intact. Avoid encoding registration namespaces,
script identities or configuration in anticipation of that need.

Check that the proposed distinction survives [local collection](../../../test/telemetry/local-collection.test.ts)
and presentation, including when metadata is missing or two registrations share a scope.
Weigh the extra metric combinations and exposure of workload details against the decision
the new information would support.
