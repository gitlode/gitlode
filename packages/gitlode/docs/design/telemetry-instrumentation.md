# Telemetry Instrumentation

This document connects product work to observations and defines recording boundaries. Start with
[telemetry concepts and design](telemetry.md); use the [execution flow](execution-flow.md) when you
need the underlying product control flow. The opening guide precedes the detailed recording contracts.

## Reading this document

For a first reading, follow [product work and observations](#connecting-product-work-to-observations)
and [one operation's recording boundary](#following-one-operation-through-recording). Together they
explain where observations come from, which work they include, and what completion means. Then
continue to the [runtime](telemetry-runtime.md) to see how those observations become a report.

For a specific question, use the references directly:

| Question                                                            | Reference                                                                                    |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Which signal should represent this work?                            | [Signal selection](#signal-selection)                                                        |
| How is a callback or stream span ended and classified?              | [Tracing helpers](#tracing-helpers) and [iterator semantics](#async-iterable-span-semantics) |
| What are the exact observation names, attributes, and units?        | [Catalog rules](#observation-catalog-rules) and the linked YAML catalogs                     |
| Which component records a particular area of work?                  | [Observation inventory](#accepted-observation-inventory)                                     |
| How are timing, repeated completion, and missing durations handled? | [Duration measurement](#duration-measurement)                                                |

The reference sections preserve the contracts needed when changing instrumentation. Reading every
iterator edge case or inventory entry is not required before proceeding to the runtime explanation.

## Connecting product work to observations

Start with the [architecture overview](architecture.md) and [execution flow](execution-flow.md) for
what the product does and how its stages make progress. This section connects that processing to
the observations available to developers. It is a reading guide to the contracts below, not a second
catalog: exact names, attributes, units, and recording rules live in the
[observation catalog](#observation-catalog-rules).

### Two views of the same work

Spans describe bounded operations and logical stream lifetimes. Counters and histograms describe
repeated work: how much was done, how long individual attempts took, and how large their inputs or
results were. These views overlap. They are not separate pieces of a total runtime budget.

```mermaid
flowchart LR
  E["Execution and ExtractionPipeline"] -->|bounded operations| B["Run, setup, planning, extraction, close spans"]
  T["CommitTraversalExtractor and FactProjector streams"] -->|consumption lifetime| S["Traversal and projection spans"]
  W["Expansion, mapping, plugin callbacks, output writes"] -->|repeated work| M["Counts, duration and size histograms"]
  G["GitAdapter and LineDiffCalculator implementations"] -->|implementation work| A["Git operations, object access, DAG work and diff measurements"]
```

The arrows show recording responsibilities, not execution order or a span parent tree. An operation
owner decides where work starts, succeeds, or fails; its
[domain recorder](telemetry.md#domain-recorders-connect-operations-to-metrics) translates those facts into
cataloged metrics. `GitAdapter` and `LineDiffCalculator` keep telemetry concerns out of their port
interfaces. Their implementations receive the instrumentation they need during composition and
record implementation-specific work internally.

### Following a run through its observations

| Product work and owner                                   | Representative observations                                                                                 | What the boundary means                                                                                                                                                                                                         |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker composition and execution                         | `gitlode.run`, setup spans, plugin bootstrap/init spans                                                     | Establish the run and preparation context. The root includes application resource disposal, but not main-side checkpoint persistence or telemetry flush/collection.                                                             |
| `TraversalPlanner` and `ExtractionPipeline`              | `gitlode.planning`, `gitlode.extract`; pipeline-owned accepted-commit and successful-write counters         | Planning resolves traversal plans. Extraction covers planning through output close and result construction, but not checkpoint persistence. Its counters distinguish unique accepted commits from successfully written records. |
| `CommitTraversalExtractor` and `FactProjector` streams   | `gitlode.traversal`, `gitlode.projection`                                                                   | Stream spans cover consumption lifetimes, including waits between iterator calls; they do not measure exclusive traversal or mapping time.                                                                                      |
| `FileChangeExpander`                                     | `gitlode.file_change.expansion.duration`, expanded-fact count and expansion-size histogram                  | One commit's expansion includes change discovery, blob access, guards, and diff work. It completes before that batch is yielded downstream.                                                                                     |
| `GitAdapter` and `LineDiffCalculator` implementations    | Commit/object/cache/DAG work counters, blob-read and line-diff duration/size histograms                     | Narrower observations explain work inside extraction. Available details depend on the implementation; adapter yield counts are not the same as extraction's unique accepted-commit count.                                       |
| Built-in mapping and plugin callback owners              | `gitlode.projection.duration`, `gitlode.plugin.projection.duration` and callback-operation count            | Built-in duration covers mapping alone. Plugin duration covers the awaited callback, not upstream waits or subsequent host handling and output.                                                                                 |
| `ExtractionPipeline` and its `OutputSink` implementation | `gitlode.output.write.duration`, successful-record count, writer byte/file counters, `gitlode.output.close` | Write duration covers the whole sink call, including serialization and any open/rotation close it performs. The final close has a separate span.                                                                                |

The [accepted observation inventory](#accepted-observation-inventory) explains each area's recording
ownership in more detail. A metric name in this table denotes an aggregate of repeated observations,
not a new span for every item. File granularity can produce several records per accepted commit.
Commit granularity bypasses file expansion and line diff, so their
absence alone does not indicate a collection failure.

### Understanding stream duration

A long stream duration does not by itself mean that mapping or traversal is expensive. Stream spans
include waits between iterator calls as well as the work performed to produce values.

Consider the [pull-driven consumption loop](execution-flow.md#how-consumption-drives-the-pipeline).
During a successful commit-granularity iteration:

1. `ExtractionPipeline` requests a record from `FactProjector`.
2. Projection requests an upstream `CommitFact`; traversal performs the work needed to supply it.
3. Built-in mapping produces a record and completes its mapping-duration measurement.
4. The pipeline awaits `OutputSink.write`, recording a separate write duration.
5. The next record request resumes the connected streams, until consumption terminates.

The traversal and projection spans remain open between iterator calls, including while the consumer
writes output. A slow write can therefore lengthen both stream spans even when mapping itself is
fast. Upstream waits also contribute to projection's stream lifetime. Explicit context makes the
traversal and projection spans siblings under extraction; that causal relationship does not make
their durations exclusive. See [async-iterable semantics](#async-iterable-span-semantics).

To investigate a long projection stream, compare the narrower mapping, plugin callback, and output
write measurements and their work counts. For file granularity, also consider the expansion batch
and the blob/diff work inside it. This can distinguish hypotheses such as more work versus slower
work per operation, but does not prove a cause from one profile. Expansion includes blob and diff
work, and some adapter I/O overlaps: adding all durations or subtracting narrower totals from a
stream total does not yield an exclusive cost breakdown.

For file granularity, one upstream request may trigger the whole expansion of a commit before its
first `FileChangeFact` reaches projection. Later requests can consume the remaining facts from that
batch without repeating expansion. The expansion duration therefore belongs to the commit's batch,
not to each resulting record. Blob reads and line-diff computations happen inside that expansion;
their narrower measurements explain parts of its work rather than additional sequential stages.

### Keep the measurement boundaries distinct

Even the top-level elapsed values cover different intervals. On the normal enabled path:

| Value                                    | Measured interval                                                                                           | Examples outside that interval                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `gitlode.run`                            | Root creation near the end of enabled backend initialization through application work and resource disposal | Earlier SDK setup, later flush/collection/report/shutdown, main-side state I/O and presentation                    |
| Summary `success.elapsedMs`              | The worker's `startMs` through construction of its success payload                                          | Earlier session/composition initialization, subsequent adapter disposal and telemetry finalization, main-side work |
| Externally measured process elapsed time | The start/end boundary selected by the external measurement                                                 | Depends on that method; it is not defined by the worker summary or root span                                       |

The [worker session contract](telemetry-runtime.md#worker-telemetry-session) owns the lifecycle ordering. The
[execution implementation](../../src/execution/execute-run.ts) owns the summary interval.

Operation success is also local to its owner. A successful mapping remains successful if output
later fails. A writer can record bytes already written even when rotation close causes the enclosing
`OutputSink.write` call to fail; the pipeline then records no successful write for that call. These
observations describe different completed effects, not inconsistent versions of one success count.

Finally, the local report is a summary of observations. Its Scope grouping is instrumentation
ownership, not execution order or a call tree. Span aggregation does not preserve the association
between an individual duration and that span's attribute values. Before interpreting totals, check
the report's partial/unavailable diagnostics; missing data is not automatically zero work. See
[local collection](telemetry-runtime.md#local-collection) for retention and aggregation and the
[profiling guide](../profiling.md) for the implemented output. These limits matter when deciding
which questions the profile can answer and which need additional evidence.

## Following one operation through recording

An observation has three boundaries worth distinguishing: the product operation being measured,
the recording calls that describe it, and the later collection that retains its measurements.
The first two are explained here. Collection and report availability belong to the
[runtime](telemetry-runtime.md); a recording call does not by itself guarantee that a value will
appear in the CLI profile.

### Example: writing one output record

`ExtractionPipeline` owns the call to `OutputSink.write`. Its
[domain recorder](telemetry.md#domain-recorders-connect-operations-to-metrics) exposes
`startOutputWrite` and `completeOutputWrite`. These methods describe one sink-call attempt, while the
sink implementation owns serialization and underlying file writes.

On the enabled path, the interaction is:

```mermaid
sequenceDiagram
  participant P as ExtractionPipeline
  participant R as Domain recorder
  participant S as OutputSink
  P->>R: startOutputWrite()
  R-->>P: TimingToken
  P->>S: write(record)
  alt Write resolves
    S-->>P: Completed
    P->>R: completeOutputWrite(token, granularity, success)
  else Write rejects
    S-->>P: Original error
    P->>R: completeOutputWrite(token, granularity, error)
    Note over P: Propagate the original error
  end
```

`TimingToken` is an opaque handle for that attempt's timing and completion state. The owner passes it
back without reading or calculating a duration itself. The recorder's first completion records a
duration sample when the clock readings are usable; a successful completion also increments the
successful-record counter. The recorder never turns a sink failure into application success.

| Situation                                 | Recording meaning                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Sink call resolves, timing is usable      | A successful duration sample and one successful record                                               |
| Sink call rejects, timing is usable       | An error duration sample, with no successful record for this call                                    |
| Sink call resolves, timing is unavailable | One successful record; no invented zero-duration sample                                              |
| Sink call rejects, timing is unavailable  | Neither a duration sample nor a successful record for this call; the original error still propagates |
| The same token is completed again         | No repeated terminal observations                                                                    |

The duration includes all work awaited by that sink call, including serialization, file opening,
and any rotation close it performs. The concrete writer's byte counter has a different boundary:
bytes are recorded after underlying writes succeed. If a later rotation close fails, those completed
bytes remain evidence even though the enclosing sink call fails. Final `OutputSink.close` is a
separate operation with its own span.

The [pipeline call site](../../src/extraction/extraction-pipeline.ts) and
[ExtractionPipelineMetricRecorder](../../src/extraction/telemetry/extraction-pipeline-metric-recorder.ts)
provide the source for this example. The [duration contract](#duration-measurement) defines the timing
and completion rules shared by recorders. This example explains existing behavior; the
[development guide](telemetry-development.md) is the entry for making a change.

### Completion is local to the observed work

A measurement's success describes its own boundary. Built-in mapping can succeed before a plugin
callback or output write fails. Similarly, an expansion can build some facts before failing, even
though the whole batch never reaches downstream consumers. Its completed-fact counts and its
successful-batch size histogram answer different questions.

Stream completion is another kind of boundary: consuming to exhaustion, requesting cancellation,
handling an injected throw, and failing are distinct outcomes. They cannot all be reduced to a
single run-success flag. For ordinary reading, the key point is that a stream's span belongs to its
consumption lifetime. The [iterator contract](#async-iterable-span-semantics) defines the less common
protocol cases for maintainers of the helper.

Use the catalog's owner, start/end points, outcome set, and zero policy together when interpreting an
observation. Absence may reflect a path that was not taken, a deliberately omitted zero, unavailable
timing, or collection loss. The report's diagnostics provide collection evidence, but they do not
turn every unrecorded operation into a known zero or explain every absent sample.

## Signal selection

gitlode builds on OpenTelemetry's concepts and instrumentation guidance. The meanings of spans,
counters, and histograms come from OTel; gitlode chooses where to apply them and which detail its
local profile retains. The following sections summarize the relevant OTel concepts before describing
gitlode's usage and constraints. See the official introductions to
[traces](https://opentelemetry.io/docs/concepts/signals/traces/) and
[metrics](https://opentelemetry.io/docs/concepts/signals/metrics/) for broader context.

At the OTel signal level, these choices concern traces and metrics: spans are parts of traces,
while counters and histograms are metric instruments. Span attributes and events enrich a span;
they are included here as related recording choices, not additional independent signal kinds.

### Spans

In OTel, a span represents an operation with a start and end, contextual attributes, and status.
Related spans form a trace, allowing an operation to be understood together with its sub-operations.

gitlode uses spans for run and phase boundaries, logical streams, significant Git commands or
sessions, DAG traversals, and plugin initialization. These boundaries expose useful operation
lifetimes and relationships. A stream span measures consumption lifetime, including waits, as
explained in [stream duration](#understanding-stream-duration).

Creating a leaf span for every high-frequency item would make span creation and processing grow
with the number of records, blobs, or diffs. gitlode's local profile aggregates completed spans rather
than retaining individual traces, so that extra activity would not provide a per-item history to
the reader. Counters and histograms provide the work quantities and duration distributions needed
for these repeated operations. This is gitlode's cost/detail trade-off, not an OTel prohibition on
fine-grained spans.

Normal instrumentation must not create application-level leaf spans merely because one commit,
file, record, blob, diff, or plugin projection was processed. In particular, per-record projection,
per-output-write, per-blob, per-diff, and per-commit file-change spans are not part of normal
instrumentation. A cataloged external command may still have one span per actual command invocation:
its operation boundary and failure context can justify recording that invocation. These exceptions
must be explicit and covered by volume measurements.

### Counters

In OTel, a synchronous counter records non-negative increments to an additive quantity. It is suited
to counting occurrences or accumulating amounts of work, rather than tracking a value that rises
and falls.

gitlode uses counters for quantities such as accepted commits, successfully written records, bytes
written, and cache hits. Each counter has one recording owner and a defined recording point, so its
total has a consistent meaning. For example, records successfully written and bytes written describe
different completed effects, as shown in the [write example](#example-writing-one-output-record).

Avoid counting the same effect again at another layer merely because that layer observes it too.
Zero is normally not recorded in gitlode; a catalog entry may explicitly require zero
when distinguishing "applicable with no work" from "not applicable" is diagnostically important.

### Histograms

In OTel, a histogram instrument records individual values for aggregation into a distribution. It
supports questions about the spread of measurements, such as operation durations, rather than only
their accumulated total.

gitlode uses histograms for repeated-operation durations, input sizes, and per-operation quantities:
for example, output-write duration, line-diff input size, and the number of file changes in a
successfully expanded commit. Explicit bucket boundaries are part of the metric catalog. The local
report retains aggregates and bucket counts, not raw samples; the CLI does not expand the buckets
or display calculated percentiles.

A histogram's sample count counts recorded measurements, which may differ from an operation counter
when their recording conditions differ or timing is unavailable. Do not treat a missing duration as
a zero-duration sample. Check the [duration contract](#duration-measurement) and the catalog's
outcomes before comparing counts or interpreting an average.

### Span attributes and events

In OTel, span attributes are named values describing an operation. A span event is a timestamped
annotation for a meaningful occurrence during that operation. Whether the occurrence's timing
matters helps distinguish an event from descriptive attributes.

gitlode uses attributes for bounded inputs, decisions, strategies, and terminal results, and events
for uncommon decisions such as traversal fallback. For example, a fallback reason describes the
decision, while an event marks its occurrence within the traversal. The catalog specifies the
allowed values and which attributes the local profile summarizes.

Sensitive or unbounded values must not be recorded by default. The same value may appear as a final
span attribute and a metric only when the two signals answer
distinct questions: one operation's explanation and aggregation across operations or runs.

## Tracing helpers

The generic `otel-support` domain supplies OpenTelemetry lifecycle mechanisms rather than a gitlode
tracing interface:

```ts
withSpan(tracer, name, callback, options?, parentContext?)
withAsyncSpan(tracer, name, callback, options?, parentContext?)
recordSpanError(span, error)
createAsyncIterableInstrumenter(onCompletion)
```

`withSpan` accepts only synchronous callbacks at the type level. `withAsyncSpan` preserves the
resolved value or the original rejection. Both use active context, end the span exactly once, and
preserve the identity of a value returned or thrown by application code.

`recordSpanError` records error semantics but does not end the span. Successful operations normally
leave status unset rather than setting `OK` automatically.

`otel-support` exports an `AsyncIterableCompletion` union and
`createAsyncIterableInstrumenter(onCompletion)`. The returned generic instrumenter owns iterator
lifecycle, serialization, active context, error recording, and exactly-once ending. It reports a
protocol-neutral completion to the injected callback and contains no attribute name or other
gitlode policy.

```ts
type AsyncIterableCompletion = "exhausted" | "cancelled" | "handled_throw" | "error";

interface InstrumentAsyncIterable {
  <T>(
    tracer: Tracer,
    name: string,
    factory: (span: Span) => AsyncIterable<T>,
    options?: SpanOptions,
    parentContext?: Context,
  ): AsyncIterable<T>;
}

createAsyncIterableInstrumenter(
  onCompletion: (span: Span, completion: AsyncIterableCompletion) => void,
): InstrumentAsyncIterable;
```

The gitlode-specific `telemetry` domain constructs and exports `instrumentAsyncIterable` by passing
a completion callback that records `STREAM_COMPLETION_ATTRIBUTE`. This thin binding preserves the
public helper signature below while keeping its state machine in `otel-support`. Its source imports
the typed factory and `InstrumentAsyncIterable` from the foundation export, not
`@opentelemetry/api` directly.

### Error and status policy

- An unexpected runtime exception is recorded with `recordException` and `ERROR` status.
- A typed application/user failure is represented by `ERROR` status without pretending that a
  runtime exception occurred.
- Expected fallback and cancellation leave status unset and use bounded attributes or events.
- Raw exception messages are not copied into status descriptions.
- Unknown thrown values are normalized safely for exception recording, while the original value is
  rethrown.
- Nested spans that independently fail may each record the exception; parent aggregation must not
  assume only the leaf records it.

Helpers do not attempt to catch every possible defect in an arbitrary OpenTelemetry API
implementation. The gitlode-owned SDK lifecycle and collectors provide the
[runtime failure boundary](telemetry-runtime.md#failure-isolation).

## Async-iterable span semantics

`instrumentAsyncIterable` measures consumption, not iterator factory creation.

Its signature is:

```ts
instrumentAsyncIterable<T>(
  tracer: Tracer,
  name: string,
  factory: (span: Span) => AsyncIterable<T>,
  options?: SpanOptions,
  parentContext?: Context,
): AsyncIterable<T>
```

- Each iterator instance owns an independent span.
- No span is started until the first `next()` call.
- An explicit `parentContext` is used for that iterator. When it is omitted, the helper reads the
  active context at the first `next()` invocation, not when the wrapper or iterator is constructed.
- The first `next()` starts the span before obtaining the source iterator and invokes both iterator
  acquisition and the source `next()` under that span's active context.
- If the first `next()` returns `done: true`, one bounded span is emitted with `exhausted`
  completion. OpenTelemetry API spans are not retroactively discarded after the result is known.
- If obtaining the iterator or the first `next()` throws, the error is recorded on that span, the
  span ends with `error` completion, and the original thrown value is propagated.
- `return(value)` before the first `next()` does not obtain the source iterator or emit a span and
  resolves to `{ value, done: true }`. `throw(value)` before the first `next()` likewise emits no
  span, does not obtain the source iterator, and rejects with the original value.
- Source `next()`, `return()`, and `throw()` calls execute under the span context.
- Downstream consumer work does not inherit that span as its active parent.
- The span remains open across waits between iterator calls. Its duration is logical wall-clock
  lifetime, not exclusive source compute time.
- Iterator method calls are serialized in their call order.
- Iterator results are validated as objects and the span ends exactly once.

Terminal completion is recorded with one of:

- `exhausted`
- `cancelled`
- `handled_throw`
- `error`

A `return()` that yields `done: false` keeps the span open but records cancellation intent; its
eventual terminal state is `cancelled`. A handled `throw()` may continue when it returns
`done: false`. If the source has no `throw()`, the wrapper first attempts `return()` cleanup and then
throws the required `TypeError`.

## Observation catalog rules

Structured observation definitions live beside this document:

- [`telemetry-catalog/attributes.yaml`](telemetry-catalog/attributes.yaml) owns attribute keys,
  types, permitted values, and local-profile reducers;
- [`telemetry-catalog/spans.yaml`](telemetry-catalog/spans.yaml) owns span names, scopes, owners,
  parent policy, lifetime, attributes, status, and cardinality;
- [`telemetry-catalog/metrics.yaml`](telemetry-catalog/metrics.yaml) owns instruments, recording
  points, units, attributes, outcomes, zero policy, and histogram buckets;
- [`telemetry-catalog/profile-report.yaml`](telemetry-catalog/profile-report.yaml) owns the
  structured-clone report fields, signal status, aggregate invariants, diagnostics, limits, and
  canonical collection order; and
- [`telemetry-catalog/profile-view.yaml`](telemetry-catalog/profile-view.yaml) owns the generic
  Scope/namespace hierarchy, deterministic ordering, tokens, numeric formatting, diagnostic
  placement, and semantic styling roles.

Markdown remains canonical for rationale, cross-cutting behavior, and policies that are better read
as prose. YAML is canonical for repetitive structured definitions. The same field must not be
maintained independently in both forms; prose refers to catalog IDs when an exact structured entry
exists.

The YAML files are design contracts, not runtime configuration. Production code does not parse them
at startup. Implementation metadata is checked against the catalogs during tests; code generation
is not introduced unless a later concrete need justifies it.

The observation catalog defines the implemented instrumentation contract. Each metric entry
defines:

- name, instrument kind, description, and unit;
- instrumentation scope and operation owner;
- exact recording point and aggregation interval;
- permitted attributes and values;
- terminal outcomes and zero-recording policy;
- local-profile presentation intent; and
- histogram bucket boundaries where applicable.

Metric names use lowercase dot-separated names of the form
`gitlode.<domain>.<operation>.<measurement>`. They do not use `_total`, encode units in the name, or
create dynamic names for adapters, strategies, purposes, or outcomes.

Units use UCUM-compatible values, including:

- `s` for duration;
- `By` for bytes; and
- annotations such as `{commit}`, `{record}`, `{object}`, `{change}`, `{node}`, `{step}`, or
  `{expansion}` for counts.

Counters are non-negative and additive. Histograms represent distributions. Gauge and
UpDownCounter instruments are not used by the current catalog.

Attributes use namespaced keys and bounded enumerations. OIDs, file paths, repository paths, URLs,
refs, people, email addresses, raw errors, and arbitrary configuration values are forbidden. The
maximum theoretical attribute combination count for one metric must not exceed 128.

Shared identifiers and collection policy live in the observation and attribute catalogs. The
collector does not contain operation-specific knowledge. Domain recorders own when and how values
are recorded, while presentation applies one generic hierarchy without observation-specific labels,
groups, or ordering metadata.

## Accepted observation inventory

The following inventory explains signal selection and ownership. Exact identifiers, descriptions,
attribute sets, and buckets are maintained in the [observation catalog](#observation-catalog-rules).

### Execution and extraction

- `gitlode.run` is the execution-owned root span. It includes application resource disposal and
  records bounded run inputs and the terminal result.
- `gitlode.extract` is owned by the extraction pipeline and covers planning through output close and
  extraction result construction, but not checkpoint persistence.
- Planning remains a bounded span owned by the traversal planner.
- Commit traversal and projection are logical-stream spans. Explicit parent context makes them
  siblings under extraction rather than accidental children of whichever iterator pull triggered
  them.
- Unique deduplicated commits are counted by the extraction pipeline.
- Successful output records are counted by the pipeline after `OutputSink.write()` resolves.
- Per-write duration is a histogram; output bytes and files are counted by the concrete writer.
- Output close remains a bounded span.

### Git adapters

- Common port operations use common span names for ref resolution/classification, repository object
  format, remote URL resolution, and merge-base computation. Adapter is a bounded attribute.
- Commit walk is a logical-stream span with adapter, strategy, exclusion, and completion details.
- Raw commits yielded by an adapter are counted separately from extraction's unique deduplicated
  commit count.
- Git CLI `rev-list` and commit-batch work are child spans beneath commit walk. Isomorphic Git DAG
  traversal is likewise a child rather than a competing walk span.
- Materialized object responses, cache lookups, and cache hits are counters with bounded type and
  purpose attributes.
- File changes yielded are counted with a bounded change-type attribute.
- Git CLI `diff-tree` remains a bounded command span.
- Blob-read duration and size are histograms; completed object and byte quantities are counters.
- A repository-scoped persistent Git CLI blob-batch session remains a run child because it crosses
  multiple file streams.
- Per-commit file-blob-change streams and individual blob reads are not normal spans.

### DAG traversal

- Algorithm internals do not depend on `Span` or other OpenTelemetry API types. An operation-local,
  SDK-independent DAG measurement accumulates common work and is reported once by the facade,
  including completed partial work on cancellation or failure.
- The facade owns the logical traversal span and reports the operation-local measurement once at
  termination. Common metrics cover completion, processed and stale steps, successor expansions by
  role, yielded and fully collected excluded nodes, fallback selection, and candidates removed by
  fallback. Completed partial work is retained on cancellation and failure; zero work counters are
  omitted while every started operation records one completion.
- Difference traversal uses `gitlode.dag.traversal`; its active parent in normal isomorphic Git
  extraction is `gitlode.git.commit.walk`. The generic DAG API does not encode that Git-specific
  relationship or require an explicit parent `Context` argument.
- Expected fallback leaves span status unset and uses a bounded certification result, fallback
  reason, one fallback event, and a counter.
- Phase-certified state-machine counters such as closure phases, certification classifications, and
  yield-source splits are not part of the current metric catalog. They are protected
  by exact synthetic topology and measurement tests rather than being retained as span attributes or
  unstructured profile details. Add them later only through an explicitly reviewed experimental
  catalog slice if operational profiling requires them.
- Standalone certified-closure and reachable facades own `gitlode.dag.certified_closure` and
  `gitlode.dag.reachable`. The corresponding core work nested inside a larger traversal contributes
  to the outer measurement instead of emitting a duplicate span and metric set.
- Closure phases, successor expansions, frontier operations, and per-node work do not emit spans.
  Node IDs, domain hints, frontier contents, timestamps, and topology are not attributes.

### File expansion, diff, projection, and output

- The expander records one end-to-end duration for each commit's file-change expansion. The
  duration begins before the adapter change iterator is requested and ends after all changes are
  built or the expansion fails. It includes adapter change discovery, blob access, guards, and
  line-diff work, but excludes downstream projection and output.
- Successfully built file-change facts are counted by bounded change type, including facts whose
  diff was skipped. A changes-per-commit histogram is recorded only after successful iterator
  exhaustion and includes zero-change commits; failed partial batches do not enter that
  distribution.
- Diff skip reason is bounded to size or binary, with the size guard taking precedence when both
  could apply.
- Concrete line-diff implementations record outcome count, duration, and the combined byte size of
  the before and after inputs once per computation attempt. They do not emit a span per diff or
  require telemetry through the `LineDiffCalculator` port.
- A concrete line-diff implementation returning normally is a successful implementation attempt.
  If the expander's subsequent defensive contract validation rejects that result, the containing
  expansion records an error; it does not retroactively rewrite the implementation-owned metric.
- Built-in projection records pure fact-to-record mapping duration by bounded fact type and
  outcome. It excludes upstream iterator wait, plugin enrichment, downstream consumer wait, and
  output serialization. The duration histogram's count is the built-in operation count, so there is
  no duplicate projection-operation counter or per-record span.
- A built-in mapping that returns normally remains successful if later plugin enrichment or output
  fails. Dispatch of a contract-invalid unknown fact is represented by the outer projection span
  error and does not invent an uncataloged fact-type metric series.
- The extraction pipeline records end-to-end `OutputSink.write()` duration and successful call
  count without a span per write. Duration includes concrete sink serialization, file open and
  write, and any rotation close performed before the call settles.
- The concrete writer counts files after successful output-segment open and bytes after each
  successful underlying write. These completed I/O effects remain recorded if a later rotation
  close or run operation fails, while the pipeline's successful-record counter requires the whole
  sink call to resolve.
- Output paths, filenames, sequence numbers, and record contents are not metric attributes. The
  initial catalog does not add a constant output-format attribute while JSONL is the only concrete
  format.
- Final `OutputSink.close()` remains a bounded span. Separate close-duration, rotation-count,
  file-I/O-duration, and flush-count metrics are not included initially.

### Plugins

- The host keeps one bounded bootstrap span and one `gitlode.plugin.init` span for each resolved
  plugin registration. It does not create an aggregate initialize child span.
- Per-plugin initialization spans use the same plugin instrumentation scope supplied through the
  runtime context and the explicit bootstrap context as parent. Concurrent Promise scheduling does
  not determine their parent.
- Plugin init `ready` leaves status unset; a returned fatal result sets `ERROR` without an exception;
  a thrown value records the original exception and `ERROR` before the initializer normalizes it.
  Runtime diagnostics do not independently determine span status.
- Package telemetry metadata is resolved once during bootstrap and reused for the init span,
  `Tracer`, and `Meter`. The init span contains only the awaited `init(runtime)` callback, not
  runtime-context preparation or unawaited plugin work.
- The host does not create a span for each fact/plugin projection.
- Around each `plugin.project(context)` callback, the host records a projection-operation counter
  and duration histogram under that plugin's resolved instrumentation scope. The measurement
  includes awaited callback work but excludes context preparation, host result application,
  diagnostics, policy handling, and subsequent plugins.
- Host projection metrics use bounded fact type and outcomes: `success`, `skip`,
  `failure_continued`, and `failure_aborted`. Returned fatal results and thrown values map according
  to whether the configured failure policy continues or aborts extraction; their source remains in
  diagnostics rather than another metric attribute.
- A continued failure emits a warning while its containing projection span remains unset. An aborted
  failure marks the containing projection span as `ERROR`.
- Plugins may create their own bounded spans and metrics. Host-reserved metric names use the
  `gitlode.plugin.*` namespace.
- Local profile includes plugin spans with calls, duration, and errors but excludes their arbitrary
  attributes. Plugin-created metrics are excluded from local profile initially; future external
  export may still carry them subject to its own policy.
- Instrumentation scope identifies the plugin package that provides instrumentation, not an
  arbitrary workload injected through that package. If a future general-purpose IPC or custom-script
  plugin needs workload-level comparison, introduce and review a separate bounded semantic
  dimension then; do not preemptively encode namespace, script identity, or configuration now.
- The initial design adds no duplicate plugin-init or bootstrap metrics: their bounded spans already
  retain callback duration, results, aggregate counts, and compatibility-warning counts.
- A plugin return value outside `PluginProjectionResult` is not forced into a cataloged metric
  outcome. Telemetry does not change plugin-runtime contract-validation behavior or create an
  unbounded fallback attribute.

## Duration measurement

Duration metrics use unit `s` and a monotonic clock. Production timing uses `performance.now()` and
converts elapsed milliseconds to seconds when recording. `Date.now()` is not used.

The metric catalog defines the exact start, end, and excluded work for every duration observation.
Once an attempt starts, its terminal duration is recorded once for success or failure using that
metric's bounded outcome set. Validation that prevents an operation from starting does not create a
duration observation unless the catalog explicitly defines the skip as an attempted operation.

Domain recorders own opaque timing tokens. Their shared completion result distinguishes terminal
ownership from duration availability:

```ts
type TimingCompletion =
  | { readonly firstCompletion: false }
  | {
      readonly firstCompletion: true;
      readonly durationSeconds: number | null;
    };
```

- an enabled start creates a distinct token even when the initial monotonic-clock read fails;
- its first completion returns `firstCompletion: true`; `durationSeconds` is `null` when either
  clock reading is unavailable, non-finite, or would produce a negative duration;
- every later completion of the same token returns `firstCompletion: false`;
- the shared no-op token completes as `firstCompletion: false`, avoids clock reads, and requires no
  per-operation allocation;
- call sites do not calculate with or inspect tokens and application callbacks and exception
  control flow remain outside the recorder.

For a compound operation, first completion governs all terminal observations while duration
availability governs only the duration histogram. A clock failure therefore suppresses only the
duration sample: valid counters, sizes, outcomes, and other sibling observations are still recorded
once. Likewise, an invalid numeric value suppresses only the observation that would consume it and
must not suppress valid sibling observations. Count and size observations accept finite,
non-negative values; operation-specific integer requirements remain defined by the observation
catalog.

Completion APIs make required terminal evidence explicit. In particular, successful file-change
expansion carries its expanded size, including zero, while failed expansion carries no size. A
successful completion without that value is not representable by the recorder interface.

## Where to read next

Continue with the [telemetry runtime](telemetry-runtime.md) to follow these observations into a report.
