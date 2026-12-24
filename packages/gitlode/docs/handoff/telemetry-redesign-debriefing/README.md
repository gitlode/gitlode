# Telemetry follow-up guide

For current behavior, see [how to enable profiling](../../usage.md#profiling), the
[investigation workflow](../../profiling.md#investigation-workflow) and the
[telemetry design](../../design/telemetry.md). Use the handoffs below when a question remains.
Recheck the evidence against the revision you plan to change.
The investigations are independent. No implementation order or release is implied.

## Diagnose a run

| When to investigate                                                                                                 | Start here                                                                 |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| A span has a high total, but the profile cannot tell you which caller or combination of conditions accounts for it. | [C1 · Span context and aggregation](follow-up-span-aggregation.md)         |
| A commit walk is slow. You need to separate the cost of reads, graph traversal and waiting for the consumer.        | [C2 · Commit reads and traversal time](follow-up-commit-traversal-cost.md) |
| A run failed and the error leaves a question about work completed before the failure.                               | [C3 · Profiles from failed runs](follow-up-failed-run-profiles.md)         |

For a slow commit walk, use C1 to ask whether walks with exclusions took longer. Use C2 to
ask how much time went to reading commits. Regrouping spans cannot recover a duration that
was never measured.

If a Git or DAG count looks wrong, [check the existing observations](follow-up-commit-traversal-cost.md#checking-existing-observations)
before considering new measurements.

## Maintain the instrumentation

If a change is hard to reason about, open the relevant section of the maintenance handoff.

- [C5 · Span helpers](follow-up-telemetry-maintenance.md#c5-span-helpers) for repeated lifecycle code with different error policies.
- [C8 · Mapping and yield](follow-up-telemetry-maintenance.md#c8-mapping-and-yield) for a mapping that succeeds before a stream fails or closes.
- [C9 · Worker composition](follow-up-telemetry-maintenance.md#c9-worker-composition) for recorder selection with and without plugins.

## Check earlier decisions

- [J1 · External export](follow-up-extension-decisions.md#external-export) applies when evaluating
  a new destination. Local profiling and external export are mutually exclusive within a run.
- [J2 · Plugin workload identity](follow-up-extension-decisions.md#plugin-workload-identity)
  gives conditional guidance if work done through one package needs separate attribution.
