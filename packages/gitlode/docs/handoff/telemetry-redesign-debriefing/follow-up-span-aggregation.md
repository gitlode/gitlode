# Follow-up: span context and aggregation

## Purpose and status

Help gitlode developers determine which conditions or uses of an operation account for its cost.
The current local profile retains span totals and attribute summaries, but loses associations
needed for some of those questions. This handoff describes that improvement opportunity and the
decisions needed to start future development.

This investigation (C1) draws on the v0.13.0 implementation at
`90512564d76490088ecc99da7596128df1c45a2c`.
Whether to change aggregation, which approach to use, and when to ship remain open.
No new performance measurements establish the frequency or practical cost of this limitation.
The current contract remains in the [runtime design](../../design/telemetry-runtime.md#span-aggregation).

## The diagnostic gap

`LocalSpanProcessor.onEnd()` groups completed spans by instrumentation scope name/version and span
name. Duration and error totals are accumulated separately from allowlisted attribute summaries.
The `single`, `distinct`, and `min_max` reducers summarize each attribute independently. The
[report example](../../design/telemetry-runtime.md#from-observations-to-a-report) explains the
information loss; changing presentation alone cannot recover the original associations.

Two related questions illustrate the gap:

| Developer's question                                                                                     | Available evidence and missing association                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Are commit walks with exclusion, or a particular completion outcome, responsible for the long durations? | Walk spans carry these attributes, but summaries do not connect their values or combinations to duration. Counts for a retained value do not establish that those operations were slow.                                                                                       |
| Is shared `resolveRef` work expensive during access validation, range resolution, or traversal planning? | These callers use the same operation under different enclosing contexts. The local aggregate for `gitlode.git.resolve_ref` does not retain the caller relationship. Outer spans still help locate broad phases, but do not reconstruct per-use costs of the shared operation. |

These examples come from the code. Trace `resolveRef` from
[access validation and range resolution](../../../src/execution/repository-context.ts)
and [traversal planning](../../../src/extraction/repository-traversal-planner.ts).
For `gitlode.git.commit.walk`, compare the [recorded attributes](../../design/telemetry-catalog/spans.yaml)
with the summaries in the [span processor](../../../src/execution/telemetry/local-span-processor.ts).
The [metric reader](../../../src/execution/telemetry/local-metric-reader.ts) preserves the
typed attribute set of each admitted point. Check whether existing metrics or outer spans
already narrow the investigation enough.

The two cases also require different inputs. Attribute-set grouping can preserve selected attributes
already present on a span. It cannot recover an unrecorded semantic purpose or a parent relationship
that the collector discards. Caller-specific diagnosis may require a bounded purpose attribute or
selected context retention; neither is decided here.

## Intended outcome and scope

Start with one useful diagnostic question and retain enough association to answer it within a
bounded local report. For example, compare duration summaries for selected combinations of walk
conditions and outcomes. Define what the developer can conclude from the result and what remains
unavailable before choosing a storage representation.

This work may affect collection policy, the span processor, `ProfileReport`, presentation, and tests.
Instrumentation is involved only if the chosen question needs a dimension not recorded today.
It does not require full tracing history, every caller identity, raw events, external export, or
exclusive-time calculation. Stream duration still includes the waits defined by its recording
boundary; preserving context does not turn it into active computation time.

## Options to evaluate

These are alternatives to assess against the chosen question, not a sequence of required features.

| Direction                                                        | What it could provide                                                                         | Main decision or trade-off                                                                                                        |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Aggregate by selected attribute combinations                     | Duration and counts associated with approved conditions, without keeping every completed span | Choose bounded dimensions and admission/overflow behavior; combinations can grow even when individual attributes have few values  |
| Retain selected individual observations                          | Associations available for later local analysis, potentially including selected context       | Decide which observations and fields survive, memory limits, selection bias, privacy, and how incomplete coverage is communicated |
| Add a narrowly targeted duration metric with suitable dimensions | Answer a specific question through the existing metric path                                   | Useful if the need is local; it adds recording policy and does not solve general span-context loss                                |

First compare the available metrics with the question. A limited alternative or no change may be
preferable to a general span redesign. A hybrid is possible, but its added complexity needs a
concrete benefit. Arbitrary ref names, paths, IDs, or parent IDs must not become grouping dimensions
merely because they are available.

## Constraints to preserve

- Preserve OTel recording meaning. Treat updates of the same key within one span separately from
  aggregation of multiple completed spans; a collector cannot infer information absent from the
  completed input. Keep gitlode's aggregation policy explicit rather than changing recording
  semantics solely to fit a display.
- Keep instrumentation dependent on API contracts, and SDK collection behind the existing runtime
  boundary. The report crossing to presentation remains SDK-independent.
- Bound retained groups, values, observations, and diagnostic detail as applicable. Review both
  retained memory and collection overhead. For example, the metric reader applies its point
  limit after SDK collection. Even plugin metrics omitted from the local report can cost
  memory in the SDK. Check [retention limits](../../design/telemetry-runtime.md#retention-limits)
  separately from peak memory when comparing options. Justify any change to those limits.
- Preserve failure isolation and truthful partial/unavailable reporting. Truncation, rejected
  dimensions, missing required attributes, collection losses, and invalid durations must not silently
  appear as complete data. Distinguish those losses from the valid absence of a conditional attribute.
  Preserve the distinction between calls and valid duration contributions when computing averages.
- Keep scope/version identity, typed attribute values, deterministic report ordering, and useful
  cross-run interpretation. If grouping changes report or display contracts, update their consumers
  and documentation together; unchanged serialization shape is not assumed.

## Decisions at the start of development

1. Select a concrete diagnostic case and check which observations already answer part of it.
   Confirm the desired distinction with a developer before adding broad collection capabilities.
2. Identify whether the missing association is between existing attributes and duration, between
   attributes, or between a shared operation and its calling purpose. Determine whether recording
   changes are needed and where their semantic owner belongs.
3. Compare the smallest viable options, including retention cost and high-cardinality inputs.
   Decide allowed dimensions, absent-value semantics, admission, loss evidence, and any selection
   policy. Individual observations and attribute-set aggregation remain undecided until then.
4. Define report and presentation behavior, verification cases, and a bounded implementation scope.
   Coordinate overlapping collector changes with other work, but do not require C2, C3, or external
   export to be implemented first.

## Verification goals

Use small synthetic cases before workload comparisons. For example, feed completed spans whose
selected conditions have deliberately different durations: the proposed report should answer the
chosen question while the current aggregate cannot. This demonstrates diagnostic capability, not
a performance gain or a causal explanation of real-world slow runs.

Cover joint attributes, missing conditional attributes, equal-looking values of different types,
scope versions, invalid durations, and overflow. Verify counts and duration contributions remain
consistent and that repeated presentation does not imply relationships the report never retained.
For a caller-context design, include two uses of one shared operation and distinguish semantic
purpose from instrumentation scope or the displayed scope hierarchy.

If validation moves, check [where a loss can be attributed](../../design/telemetry-development.md#example-metric-conversion).
For example, `convertLocalMetrics` narrows `safeTarget` from an observation to a point as it
validates identity. Preserve valid siblings and distinguish a rejected value from an iterator
failure with an unknown number of remaining values.

Exercise the full collector → report → presentation route, plus failure isolation and disabled
composition where affected. Use the [verification guide](../../design/telemetry-verification.md)
to choose existing test layers. Measure boundedness and overhead on representative/adversarial
inputs to the extent needed by the selected design; a broad benchmark campaign is not a prerequisite
for preparing this handoff.

## Implementation entry points

| Area                                      | Start here                                                                                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aggregation, attribute reducers, overflow | [LocalSpanProcessor](../../../src/execution/telemetry/local-span-processor.ts), [bounded retention](../../../src/execution/telemetry/bounded-retention.ts)                        |
| Observation dimensions and policy         | [Span catalog](../../design/telemetry-catalog/spans.yaml), [attribute catalog](../../design/telemetry-catalog/attributes.yaml)                                                    |
| Report contract and assembly              | [Runtime report contract](../../design/telemetry-runtime.md#profile-report-and-presentation), [report builder](../../../src/execution/telemetry/profile-report-builder.ts)        |
| Consumer interpretation                   | [Profile data](../../../src/presentation/reporting/profile-data.ts), [profile values](../../../src/presentation/reporting/profile-values.ts), [profile guide](../../profiling.md) |
| Existing collection verification          | [Local collection tests](../../../test/telemetry/local-collection.test.ts), [report primitive tests](../../../test/telemetry/profile-report-primitives.test.ts)                   |

Recheck these entry points against the revision used when development begins. The debriefing's
analysis is evidence for the candidate, not a guarantee that future source or requirements are unchanged.
