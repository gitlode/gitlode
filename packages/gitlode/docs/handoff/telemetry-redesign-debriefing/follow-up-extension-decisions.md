# Extension decisions carried forward from telemetry redesign

## Purpose

This note preserves existing redesign decisions and conditional guidance moved out of the durable
design documents. Moving them here does not revoke those decisions or make them undecided. It also
does not schedule or authorize implementation of external export or new plugin capabilities.
This is material for output C of the debriefing.

Current behavior is described in [local profile mode](../../design/telemetry-runtime.md#local-profile-mode)
and [plugin instrumentation](../../design/telemetry-instrumentation.md#plugins).

## External export

The redesign established local profiling and a future external destination as mutually exclusive.
Carry that decision into any external-export work; changing it requires an explicit design decision.

Local tracing uses complete recording for profiling. An export-only destination may apply its own
sampler without a combined local/export sampling policy. That separation avoids making local
profiling requirements and external-export sampling share one policy.

The redesign deliberately did not introduce exporters, export configuration, export-specific
sampling or shutdown timeout policy, or a general destination abstraction. No extension interface
was added solely to reserve future export. The existing separation of OTel API recording contracts
from local SDK composition is the current design boundary, not a promise of a ready-made exporter
extension API. These export concerns belong to the work that implements an actual destination.

## Plugin workload identity

Instrumentation scope identifies the plugin package, rather than arbitrary workloads executed
through that package. If a general-purpose IPC or custom-script plugin needs workload-level
comparison, introduce and review a separate bounded semantic dimension. Do not preemptively encode
registration namespace, script identity, or configuration for that hypothetical use case.

This preserves the prior conditional guidance; it does not commit gitlode to implementing those
plugin types or workload dimensions.
