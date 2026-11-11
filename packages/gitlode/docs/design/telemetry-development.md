# Telemetry Development

This guide helps maintainers change product code and telemetry together without losing the meaning
of the measurements. It explains where to start, which connected parts to inspect, and how to
choose verification for the change. It describes the current implementation, not a plan to introduce
new observations or redesign the collection system.

## Reading this document

For a first reading, follow the product-change example, observation workflow, and collection
workflow in order. For a particular task, use the following routes:

| Change                                                              | Start here                                                          | Main question                                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Product control flow, buffering, or completion                      | [Changing product work](#changing-product-work)                     | Does the existing measurement still describe the same work?      |
| Observation name, attributes, recording point, or a new observation | [Changing observations](#changing-observations)                     | What useful distinction should survive recording and collection? |
| Collection, report construction, or presentation                    | [Changing collection and reports](#changing-collection-and-reports) | What evidence is retained, lost, or made unavailable?            |
| Tests and completion evidence                                       | [Verifying a change](#verifying-a-change)                           | Which layers can demonstrate the affected guarantees?            |

The [telemetry concepts](telemetry.md) introduce spans, metrics, context, and domain recorders.
The [instrumentation guide](telemetry-instrumentation.md) defines recording boundaries, while the
[runtime guide](telemetry-runtime.md) defines collection and report behavior. Use those contracts
to resolve details rather than inferring the intended behavior from a nearby implementation alone.

## Changing product work

A product change can change telemetry meaning even when it does not edit a recorder. Moving work
across a timing boundary, yielding earlier, batching writes, or changing when an operation counts
as successful can all change what the same observation name represents. Begin with the product's
[execution flow](execution-flow.md) and locate the operation owner: the code that starts, completes,
or fails the work being measured.

### Example: output writes

The existing output path provides a concrete route through the relevant layers:

| Layer                                                                                                     | Existing responsibility                                                         | What to inspect when changing writes                                                                        |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [ExtractionPipeline](../../src/extraction/extraction-pipeline.ts)                                         | Calls and awaits `OutputSink.write`; completes recording with success or error  | Whether one recorded attempt still corresponds to one sink call, including its rejection path               |
| [ExtractionPipelineMetricRecorder](../../src/extraction/telemetry/extraction-pipeline-metric-recorder.ts) | Records duration when timing is usable and counts successful writes             | Whether duration coverage, success counting, and repeated completion retain their meaning                   |
| [JSONL writer](../../src/output/jsonl-file-writer.ts)                                                     | Serializes and writes records, opens files, and performs rotation               | Whether persisted bytes, created files, and successful sink calls still describe distinct completion points |
| [Metric catalog](telemetry-catalog/metrics.yaml)                                                          | Defines `output_write_duration`, `output_write_record`, and writer observations | Whether includes/excludes, outcomes, units, and zero policies still match the changed path                  |

Suppose serialization or rotation is moved outside the awaited sink call. The existing duration
would then cover different work even if the recorder remained untouched. Decide whether the change
should preserve the measurement boundary or intentionally revise it, and update the contract and
its interpretation accordingly. Do not leave the old description attached to a new meaning.

Success also belongs to a specific boundary. A write can persist bytes and later fail during
rotation close; the byte count and successful-record count need not advance together. A successful
write with unusable timing still counts as successful, without an invented duration sample.
The [recording example](telemetry-instrumentation.md#example-writing-one-output-record) explains these
cases. Use them to select affected tests rather than treating all counters as interchangeable.

### Streams and completion

When changing an async generator, distinguish the work that produces a value from the later
consumer interaction at `yield`. A catch surrounding both can receive a consumer-injected throw
after the product operation has already completed. Existing timing tokens suppress repeated
completion, but that protection does not make the two events equivalent. Preserve the original
application error and the measurement's success boundary when changing the control flow.

For example, inspect the [built-in projector](../../src/extraction/built-in-fact-projector.ts)
alongside its [recorder](../../src/extraction/telemetry/built-in-fact-projector-metric-recorder.ts).
Mapping duration ends before the value is yielded. The longer projection stream measures its
consumption lifetime. Tests for a changed generator should distinguish mapping failure from
consumer cancellation or throw; the [iterator contract](telemetry-instrumentation.md#async-iterable-span-semantics)
defines the terminal cases.

Similarly, changing file expansion from a completed commit batch to earlier yielding would affect
both downstream visibility and the meaning of expansion measurements. Follow the batch boundary in
the [execution flow](execution-flow.md) before assuming a streaming refactor preserves observation
semantics. These examples identify review questions, not proposed product changes.

## Changing observations

Start with the diagnostic question the observation should answer. Identify its operation owner,
the work unit, and the distinctions a reader needs. Check the existing
[inventory](telemetry-instrumentation.md#accepted-observation-inventory) before adding a new
measurement. A new attribute is useful only if collection retains the distinction required for
that question: local span attribute summaries, for example, do not partition duration by attribute.

### Define the contract

Use the [signal-selection guidance](telemetry-instrumentation.md#signal-selection) to choose a span,
counter, histogram, or supporting attribute. Specify the recording point, included and excluded
work, outcome meanings, partial-work behavior, and whether zero is recorded or omitted. Keep
attribute values bounded and avoid sensitive identifiers; consult the
[catalog rules](telemetry-instrumentation.md#observation-catalog-rules) for the exact conventions.

Update the relevant span, metric, or attribute catalog and the corresponding TypeScript
[metadata](../../../internal-contracts/src/telemetry/metadata.ts). Production uses typed metadata,
not YAML loading. The [catalog contract tests](../../test/telemetry/catalog-contract.test.ts)
check their agreement, but cannot prove that the production owner records at the correct moment.
Keep current semantics in the catalogs; development history and future proposals belong elsewhere.

### Connect recording and composition

Keep recording calls with the operation owner. A domain recorder translates domain outcomes into
metric calls; it does not execute the product operation. Follow an existing recorder such as
the output-write recorder above: obtain instrument metadata at construction, create instruments
once, and use the shared timing mechanism for durations. Derive shared attribute vocabulary from
the contracts package rather than importing another owner's recorder implementation.

Composition supplies the recorder and its `Meter`, timing, and Scope. Inspect
[worker composition](../../src/execution/execute-run.ts) for both active and no-op selections.
In particular, built-in projection has construction paths with and without plugins. When plugins
are present, stream ownership differs from the standalone built-in projector path; adding recording
to both indiscriminately can duplicate a logical observation. Disabled and initialization-degraded
runs must select the appropriate no-op objects, not merely avoid displaying their results.

Keep stable product ports such as `GitAdapter` free of telemetry parameters added solely for
implementation measurements. Inject instrumentation into implementations during composition.
Generic OTel lifecycle helpers belong in the foundation package; observation names and policies
belong in gitlode contracts or their operation owners. The
[source boundaries](telemetry-runtime.md#source-and-dependency-boundaries) define these placements
and the special DAG hook/binding arrangement.

### Follow the result

Trace the changed observation through metadata admission, local aggregation, and presentation.
Confirm that the attributes and values needed for the diagnostic question actually survive into
the report. The generic view uses Scope, observation identity, kind, and attributes; adding an
observation does not call for a new per-observation label or preferred display order.

Update the [profiling guide](../profiling.md) when users need a different interpretation, and the
instrumentation or runtime explanation when its contract changes. A new observation does not
require repeating the catalog in prose. Describe the meaning needed to use or maintain it.

## Changing collection and reports

Collection changes can affect valid measurements as well as failures. Treat the normal retained
value and the evidence about missing or unusable data as connected outputs of the same change.
Follow the [runtime overview](telemetry-runtime.md#runtime-overview) to select the responsible
component before changing the report shape.

### Example: metric conversion

The [local metric reader](../../src/execution/telemetry/local-metric-reader.ts) converts SDK output
into report measurements. Read its processing in the order it establishes evidence:

1. Determine whether the Scope and instrument are admitted.
2. Validate identity, attributes, and numeric values for the point.
3. Retain accepted data within collection limits.
4. Record loss or uncertainty at the most precise independently validated target.
5. Pass retained data and diagnostics to report construction and status derivation.

Moving a validation check can change how precisely a failure is located. If point identity has
not been validated, a diagnostic cannot safely claim that exact point as its target. Similarly,
an iterator failure leaves the remaining loss unknown, whereas rejecting one obtained value can
provide more specific evidence. Preserve usable siblings and avoid converting uncertainty into
an exact count. The [availability contract](telemetry-runtime.md#measurement-availability) and
[retained-measurement contract](telemetry-runtime.md#retained-measurements) define the required behavior.

### Report and consumer changes

For a field or semantic change, inspect the [report catalog](telemetry-catalog/profile-report.yaml),
the shared [report model](../../../internal-contracts/src/telemetry/profile-report.ts) and
[normalization](../../../internal-contracts/src/telemetry/normalization.ts), the
[builder](../../src/execution/telemetry/profile-report-builder.ts), and its consumers. Producer,
validation, transport, and presentation must agree; updating a TypeScript type alone does not
establish that agreement. Preserve the distinction between observed zero and unavailable data.

For retention or diagnostic changes, check both ordinary and overflow behavior. For lifecycle or
builder changes, check partial failures, the independent fallback, and cleanup after failure.
Use the [failure-isolation contract](telemetry-runtime.md#failure-isolation) rather than adding a
generic catch that silently discards retained evidence or changes the application result.

Source-level collection bounds do not necessarily bound SDK memory, and a lazy source import does
not alone prove the installed disabled path avoids SDK loading. When changing dependencies or
composition, include the [release boundary checks](../contributing/build-test-release.md#lazy-telemetry-release-boundary).

## Verifying a change

Choose checks by the contract affected, using the [verification guide](telemetry-verification.md)
for the detailed cases and the [build guide](../contributing/build-test-release.md) for commands.

| Changed responsibility         | Evidence to select                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Catalog and metadata           | Catalog agreement, attribute references, units, and instrument options                                                       |
| Recorder                       | Fake `Meter` and clock tests for values, outcomes, zero policy, unavailable timing, repeated completion, and no-op behavior  |
| Operation owner or composition | Actual owner-path tests for recording boundaries and partial work; enabled/disabled/degraded composition where affected      |
| Collector or report            | Real-provider collection, invalid values, retention boundaries, valid siblings, status, diagnostics, and consumer validation |
| Session or transport           | Fault injection, exactly-once finalization/cleanup, unchanged application results, and structured report transport           |
| Presentation                   | Values, identity, unavailable data, diagnostic placement, and generic layout behavior                                        |
| Packaging or dependencies      | Emitted and installed CLI/worker boundary checks in addition to source tests                                                 |

Keep implementation-internal tests with their owning package. The private system workspace checks
installed public behavior rather than granting access to implementation internals. For affected
application paths, retain enabled/disabled equivalence of extraction output and results; telemetry
must not change the product operation it describes.

Functional checks demonstrate recording and isolation contracts, not a performance improvement.
If the change makes a performance claim, use a separately scoped
[empirical comparison](../contributing/build-test-release.md#empirical-comparisons). In the review,
state which measurement meanings changed, which remained stable, and what was actually verified.

## Where to read next

Continue with [telemetry verification](telemetry-verification.md) for the evidence required by a change.
