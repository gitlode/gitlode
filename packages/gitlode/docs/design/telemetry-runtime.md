# Telemetry Runtime

This document defines how worker telemetry becomes a local profile: session ownership, collection,
report construction, and failure isolation. It builds on [telemetry concepts](telemetry.md) and
[instrumentation boundaries](telemetry-instrumentation.md).

## Reading this document

For a first reading, follow the [runtime overview](#runtime-overview),
[run lifecycle](#run-lifecycle), and [aggregation example](#from-observations-to-a-report).
These three sections explain the whole runtime from complementary perspectives: its components,
their sequence of activity, and the transformation of observations into report data. The detailed
contracts begin at [Worker telemetry session](#worker-telemetry-session).
Continue with [profile interpretation](../profiling.md) when you are ready to read the output.

For direct reference, the table beneath the overview diagram maps its components to their detailed
explanations. Cross-cutting questions have separate entries: [profile modes](#local-profile-mode),
[failure isolation](#failure-isolation), and [source and dependency boundaries](#source-and-dependency-boundaries).

## Runtime overview

Instrumentation describes product operations through the OTel API. The runtime supplies the objects
behind that API and turns the resulting observations into the local report. `WorkerTelemetrySession`
is the entry point for one worker run: it selects enabled or no-op behavior, supplies tracers and
meters, and finalizes the selected backend. The SDK-dependent implementation lives behind this
SDK-free owner so a disabled run need not load it.

On the enabled path, a provider creates scoped tracers or meters; a span processor receives completed
spans; and a metric reader obtains measurements aggregated by the metrics SDK. These are OTel roles.
gitlode supplies the local processor and reader implementations, its retention policies, and the
report builder that converts their results into `ProfileReport`.

```mermaid
flowchart LR
  subgraph Worker[Worker thread]
    T[Tracer and spans] -->|span ends| SP[Local span processor]
    M[Meter and instruments] --> MA[SDK metric aggregation]
    MA -->|collect at finalization| MR[Local metric reader]
    SP -->|snapshot| B[Report builder]
    MR --> B
    D[Collection and lifecycle diagnostics] --> B
    B --> R[ProfileReport]
  end
  R -->|worker result| P[Main thread presentation]
```

The diagram names runtime components and their outputs; the detailed sections group them by
responsibility. Use this correspondence to move from the whole path to a particular part:

| Diagram element                              | Detailed explanation                                                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Tracer and spans / Meter and instruments     | [Worker telemetry session](#worker-telemetry-session): provider ownership and context                                                   |
| Local span processor                         | Local collection → [Span aggregation](#span-aggregation)                                                                                |
| SDK metric aggregation / Local metric reader | Local collection → [Metric collection](#metric-collection)                                                                              |
| Report builder / ProfileReport               | [Profile report and presentation](#profile-report-and-presentation): construction and consumer contracts                                |
| Collection and lifecycle diagnostics         | [Measurement availability](#measurement-availability) for report evidence; [Failure isolation](#failure-isolation) for runtime handling |
| Main thread presentation                     | [Presentation](#presentation): interpreting the report for display                                                                      |

The two collection paths have different timing. Span aggregation happens as spans end during the
run; metric collection happens during finalization. Neither path keeps a replayable history of all
operations. The builder produces plain data that can cross the worker message boundary without
transporting SDK objects. Main-thread presentation reads this data and formats the profile; it does
not collect telemetry or reconstruct the original trace.

### Runtime states

The CLI requests profiling enabled or disabled. Initialization determines which runtime is available;
degraded mode is the result of failed enabled initialization, not a third user-selectable mode.

| State    | Recording and resources                                                                                     | Final result                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Disabled | API no-op objects and no-op domain recorders; no enabled backend is loaded                                  | No profile report                                            |
| Enabled  | Worker-owned SDK providers, local collectors, and context propagation                                       | A report with whatever evidence collection can retain        |
| Degraded | Enabled initialization failed; owned partial acquisitions are cleaned up and API no-op behavior is selected | One sanitized initialization warning, with no profile report |

No-op means recording calls do not collect measurements. Degraded initialization may already have
loaded SDK code, so it does not carry the disabled path's zero-load claim. Once enabled initialization
succeeds, later collection failures are handled within finalization and reported as evidence where
possible; they do not restart initialization in degraded mode.

## Run lifecycle

The main thread coordinates invocation and presentation. Inside the worker, execution creates the
session before composing instrumented collaborators and runs application work with the root context.
The context manager propagates active context through asynchronous work; explicit parent contexts
still determine relationships such as the sibling traversal and projection streams. Context is
about recording causality, while instrumentation scope identifies the recording source.

Application cleanup and telemetry cleanup have different purposes. Execution first disposes product
resources, such as the Git adapter. This work remains inside the `gitlode.run` span. Telemetry then
ends the root, flushes tracing, collects metrics, builds the report, and shuts down its resources.
Ending the root before taking the snapshot allows its completed duration to enter the report;
leaving telemetry cleanup outside the root avoids presenting that work as part of the root's
measured application interval. The [measurement boundaries](telemetry-instrumentation.md#measurement-boundaries)
also distinguish this interval from summary and process elapsed time.

```mermaid
sequenceDiagram
  participant E as Worker execution
  participant S as WorkerTelemetrySession
  participant B as Enabled backend
  participant M as Main thread
  E->>S: Create session and obtain instruments
  Note over E: Run application work, then dispose application resources
  E->>S: finalize(applicationResult)
  S->>B: Finalize once
  Note over B: End root, flush tracing, collect metrics, build report
  Note over B: Shut down telemetry resources and retain available cleanup diagnostics
  B-->>S: ProfileReport
  S-->>E: Original application result and report
  E-->>M: Worker result
  Note over M: Render profile for a successful, non-quiet run when requested
```

This diagram shows the normal enabled path. The session returns the same finalization promise for
repeated calls, preventing double collection and shutdown. Telemetry cleanup is also attempted when
application work fails; an unexpected rejection is rethrown after cleanup. A report being built does
not imply that the CLI displays it: the current UI renders profiles only for successful runs.

## From observations to a report

Consider successful output writes recorded by the pipeline's domain recorder. Each contributes to
the successful-record counter and, when timing is available, to a write-duration histogram. The
metrics SDK aggregates these measurements by instrument and attribute set. At finalization, the
local reader collects those aggregates and retains admitted points within its limits. The report
therefore contains a counter total and a duration distribution, not a row for each write. A success
with unavailable timing can contribute to the counter without contributing a histogram sample.

Completed spans follow a different path. The local processor groups them by instrumentation scope
and span name, accumulating calls, duration, errors, and allowed attribute summaries. It does not
keep the individual span objects. Two spans with different attribute values can therefore share one
aggregate: the duration total and the summarized attributes survive, but the association between
each duration and its original attributes does not. Independent attribute summaries also lose joint
combinations. Presentation cannot reconstruct these relationships.

The report keeps span aggregates, counters, and histograms in separate sections. Its `signalStatus`
uses those three report categories; it is not a new definition of OTel signal kinds. Diagnostics
describe collection or delivery issues and identify affected data as precisely as the evidence
permits. They are distinct from the application's own errors and warnings.

| Report condition               | Meaning for a reader                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| Complete, with no observations | Collection succeeded but retained no observations of that kind; no zero-valued rows are invented |
| Partial                        | Usable evidence may remain, with diagnostics explaining loss or uncertainty                      |
| Unavailable                    | No measurements of that kind are retained, and diagnostics establish the loss                    |
| No report                      | Profiling was disabled or initialization degraded; this is different from any report status      |

A retained zero is a measurement. An unavailable field is not. For example, if some span durations
are invalid, valid contributions can still supply a total and maximum while the average is
unavailable because duration coverage differs from call coverage. Consumers must inspect field
availability and diagnostics rather than treating a numeric storage slot as an observed value.

Retention limits bound the local representation, not every allocation involved in recording. In
particular, the metric-point limit is applied after SDK collection, so it is not a global bound on
SDK memory during a run. Overflow marks affected data partial without changing the application
result. Initialization failure instead yields no report, and shutdown failure need not invalidate
measurements already collected.

This completes the overall explanation. The remaining sections give the detailed contracts for
session ownership, collection, report construction and presentation, followed by the cross-cutting
failure and dependency boundaries. They can be read in order or reached through the overview's
component map.

## Worker telemetry session

This section details the owner introduced in the [runtime overview](#runtime-overview) and the
initialization and finalization responsibilities shown in the [run lifecycle](#run-lifecycle).

One `WorkerTelemetrySession` owns telemetry for one worker run. The owner and its type-only backend
contract are SDK-free. Requested Disabled selects API no-op telemetry before any enabled loader,
provider or context-manager hook. Requested Enabled imports `enabled-worker-telemetry` inside the
initialization guard; this implementation owns providers, context-manager registration when needed,
local processors/readers, profile snapshot, flush, and shutdown. Product entrypoints import the owner
directly, without a collector barrel. Emitted/installed zero-load and dynamic asset closure evidence
remain a separate release verification gate; source-level lazy loading alone does not prove them.

gitlode-owned enabled providers are used explicitly through `provider.getTracer()` and
`provider.getMeter()` rather than being registered globally. Enabled context management is initialized
early enough for worker async propagation. An existing compatible global context manager is not
replaced, and gitlode shuts down only the manager it owns. Concurrent enabled sessions in one isolate
and external replacement of an owned manager during a run are unsupported.

Disabled and initialization-Degraded use a private public-API `ProxyTracerProvider`, never globally
registered and never delegated, plus `createNoopMeter`. Only API tracer/meter interfaces escape.
Unrelated global providers cannot record this session's instrumentation. The nonrecording root is
created with `{ root: true }` and `ROOT_CONTEXT` and has standard API invalid trace/span IDs, rather
than SDK-generated valid unsampled IDs. Plugins must not rely on disabled root IDs for correlation.
No-op children with an explicit valid parent can preserve that parent's span context while remaining
nonrecording; the invalid-root rule does not apply universally to children.

Both states preserve API context-scoped callbacks and explicit contexts. They install no context
manager: without an existing manager, callbacks do not automatically acquire async active context.
An existing compatible manager provides propagation and remains untouched. Disabled/Degraded end
the root once and perform no flush, collect, report build or provider shutdown at finalization.

The `gitlode.run` root lifetime includes application work and application resource disposal.
Enabled finalization order is:

1. complete application work;
2. dispose application resources;
3. end the root span;
4. flush tracing;
5. collect metrics;
6. build the profile snapshot;
7. shut down telemetry resources; and
8. return the worker result for presentation.

`finalize()` stores a deferred promise before any lifecycle work or reentrant hooks. Concurrent,
reentrant and repeated calls return that same promise and resolved object, retaining the first
application result by reference. Callers must use a consistent result type. It shuts resources down
exactly once and does not reject because of telemetry lifecycle failures. Execution also finalizes
an acquired session before rethrowing an unexpected rejection outside application classification;
the original thrown value is preserved. Getters do not reopen a finalized session.

## Local profile mode

The two requested modes are:

- profiling disabled, using no-op OpenTelemetry behavior and no-op
  [domain recorders](telemetry.md#domain-recorders-connect-operations-to-metrics); and
- profiling enabled, using gitlode-owned local providers, processor, and reader.

Either `--profile` or configuration `runtime.profile` enables collection. Enabling profiling uses
the same observation catalog; it does not select a detailed per-item span mode.

The worker finalizes telemetry on success, typed application failure, and unexpected runtime
failure. Presentation uses a success-only profile UX: a failed
application run does not render a profile even though telemetry resources are still finalized.

The runtime currently supports local collection only. It composes that implementation directly,
without a general destination abstraction. This keeps composition focused on the implemented
collection path. Instrumented code uses the OTel API, keeping recording contracts separate from
the local collection implementation. There is no external exporter or export configuration.

Local tracing uses complete recording suitable for profiling, rather than sampling a subset of
spans. Recording and retention are separate: the local collector still applies the admission,
aggregation, and retention policies described below.

## Local collection

This section details the overview's local span processor and local metric reader. They turn the two
recording paths into retained aggregates for the report builder, with different collection timing.

### Span aggregation

The local span processor aggregates on `onEnd()` and never retains span objects. Its key is
instrumentation scope plus span name. It records calls, total duration, maximum duration, `ERROR`
status count, and only allowlisted attribute summaries. It performs no I/O, returns no promises,
and does not throw from processor callbacks.

Attribute reducers are selected by collection policy:

- one stable value;
- a bounded set of distinct values; or
- numeric minimum and maximum.

### Metric collection

The local metric reader collects SDK-aggregated metrics once during finalization. Counter and histogram
datapoints retain their bounded attribute sets. Histograms retain count, sum, optional minimum and
maximum, and explicit bucket counts, not raw samples. Approximate percentile display is not part of
the current profile. Collection passes a 1,000 ms timeout to the OpenTelemetry SDK. This default is
long enough for ordinary asynchronous observations while bounding how long a completed run waits on
a faulty callback; it is an internal lifecycle policy, not a CLI option.

### Retention limits

Collection limits per run are:

- 128 dynamic span groups;
- 16 distinct values for one retained span attribute;
- 128 metric datapoints per instrument; and
- 16 collection diagnostics.

Excess values are summarized into bounded overflow data. Overflow is a normal collection result,
not an application warning or failure.

## Profile report and presentation

This section follows the overview's report builder, `ProfileReport`, and main-thread presentation.
The builder combines retained span and metric data with diagnostics into an SDK-independent report.
The report carries both measurements and evidence about their availability; presentation consumes
that contract after the worker result crosses to the main thread.

### Report structure

The worker emits the structured-clone-safe, SDK-independent `ProfileReport` defined by
[`profile-report.yaml`](telemetry-catalog/profile-report.yaml). Schema version 2 is the active worker,
presentation and tooling contract. Its top-level shape is:

```ts
interface ProfileReport {
  readonly schemaVersion: 2;
  readonly signalStatus: ProfileSignalStatusSet;
  readonly spans: readonly ProfileSpanAggregate[];
  readonly counters: readonly ProfileCounterPoint[];
  readonly histograms: readonly ProfileHistogramPoint[];
  readonly diagnostics: readonly (ProfileDiagnostic | ProfileDiagnosticSummary)[];
}
```

### Measurement availability

A profile can remain useful even when some measurements are lost or invalid. `ProfileReport`
preserves usable measurements and identifies their limitations, so consumers can distinguish
observed values from missing or incomplete evidence. Three parts of the report serve this purpose:

| Report information  | Role                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| `signalStatus`      | Describes collection status separately for spans, counters, and histograms.                               |
| `unavailableFields` | Identifies numeric fields that cannot be used within a retained measurement.                              |
| Diagnostics         | Explain detected problems, their affected targets, and the loss or uncertainty supported by the evidence. |

Signal status is `complete`, `partial`, or `unavailable` independently for spans, counters, and
histograms. A complete empty array means collection succeeded with no observations; an unavailable
signal has an empty array and a diagnostic; a partial signal may retain any usable observations.
Overflow makes the affected signal partial but remains a normal profile result.

Measurements carry bounded `unavailableFields`; spans also carry a duration-contribution count so a
default numeric slot is never interpreted as an observed zero.

A detected invalid span duration does not erase valid retained duration contributions. Mixed-validity
aggregates expose the retained total and maximum, make the average unavailable when contribution and
call coverage differ, and carry a partial status plus bounded omission evidence. If no valid duration
contribution remains, total, average and maximum are all unavailable; an observed zero-duration
contribution remains a valid zero.

#### Diagnostic evidence

Diagnostics explain the limits of retained measurements without treating every telemetry problem
as loss of an entire signal. Their representation is bounded, so it must also preserve evidence
when individual issue details can no longer be retained.

Diagnostics are bounded structured records with cataloged code, severity, stage, signal, occurrence
count, and an optional safely normalized message. Lifecycle messages are limited to 512 UTF-16 code
units and exclude raw exceptions, stacks, paths, records, and attribute values. Equal diagnostics
are deduplicated by code, stage, signal, and message. Retention uses 15 detailed records plus one
fixed diagnostic-overflow summary.

Typed targets, signal coverage, effects, extent, attribute selectors, per-kind numeric-field masks,
detail-loss masks, loss quantities, fixed overflow evidence and report-delivery provenance describe
where and how the report is affected.

The diagnostic contract retains confirmed whole-result-unavailable evidence on each detailed
record and in the reserved summary. The accumulator accepts that evidence only with a collection-loss
effect (`missing_observations` or `unknown_collection_coverage`); lifecycle and report-delivery
effects cannot independently mark a signal unavailable. Explicit malformed counts and detail-loss
mask members become bounded invalid-aggregation evidence instead of default exact values. Set-like
semantic inputs are rejected by fixed cardinality before iteration when their supplied arrays exceed
the finite contract universe. Exact safe-integer sums are not saturation; only clamping sets the
saturation flag, which remains set after later merges.

Report construction preserves usable data when validation fails and has an independent fallback
for builder exceptions. These recovery paths are described in [Failure isolation](#failure-isolation).

### Retained measurements

The report keeps spans, counters, and histograms as separate report categories. Metrics are not attached back
to a span-shaped `details` field. Individual trace IDs, span IDs, parent relationships, exceptions,
messages, and stacks are not retained.

Span aggregates use scope and span name as identity. Metric datapoints use scope, instrument name,
and the sorted attribute set. An unobserved metric is absent; presentation does not synthesize a
zero. An explicitly recorded zero remains distinguishable.

Each report value is normalized in its own isolation boundary. A rejected or throwing value cannot
discard later safely iterable siblings. Iterator failure retains values already obtained, does not
retry the iterator and records unknown remaining loss rather than an exact count. Metric diagnostics
retain the narrowest independently validated Scope, observation or point identity.

Report data uses only plain structured-clone values. Scope identity is name plus a nullable version;
metric attributes are sorted scalar string, finite-number, or boolean values. Span duration fields
and duration histogram values use seconds. Counter and histogram units remain the canonical catalog
units. Histogram aggregates retain count, sum, nullable minimum and maximum, explicit boundaries,
and bucket counts, but no raw samples or calculated percentiles.

Span attribute summaries retain observation counts. Distinct reducers additionally retain bounded
per-value counts and an overflow count; single reducers retain a conflict count so a violated stable
value assumption is explicit rather than silently overwritten. Missing conditional attributes do
not create summaries.

Collector output has the exact canonical deterministic order defined by the report catalog: scope
name, nullable scope version, observation name, and metric attributes, with subordinate span
attributes and diagnostics similarly sorted. Comparison is locale-independent. The collector has
no knowledge of pipeline display order or particular span names.

### Consumer validation

Formal repository and performance consumers validate the complete active report before extracting
measurements or declaring it healthy. Validation covers every required measurement and diagnostic
field, permitted masks and variants, finite values, collection bounds, the reserved-summary shape,
and semantic relationships. An unavailable signal cannot retain measurements; partial/unavailable
status requires data-impact evidence for that kind, with confirmed whole-result evidence or the
fixed no-measurement delivery path required for unavailable. Whole-result evidence applies to the
identified target: a lost point, observation, or Scope may coexist with retained siblings and a
partial signal. Only a detailed exact report target with `entire_target` extent proves signal-wide
loss for its covered kinds; a broadened report target or reserved-summary union cannot strengthen
target-scoped evidence into that proof. Observation/point and affected-field kinds must be covered
by the diagnostic, while broad report/Scope and multi-kind coverage remain valid. Delivery-failure
effects and fixed provenance are inseparable, and reserved-summary coverage must retain its per-kind
associations. The validator returns a detached canonical report only when the supplied value already
has the same complete schema; contradictions and malformed input are inconclusive rather than
repaired into an accepted report.

### Presentation

Presentation owns the declarative
[`profile-view.yaml`](telemetry-catalog/profile-view.yaml) catalog. All admitted observations are
grouped by Scope name/version, then by a source-configured number of dot-separated name segments (default: zero, showing full observation names directly under Scope). Remaining segments
form the row name. Spans, counters and histograms share this hierarchy; kind is used only for field
shape, identity and deterministic tie ordering. Plugin, core and unknown admitted identities follow
the same rules. No Plugins bucket, fallback bucket, kind section, human label override or
per-observation preferred order exists.

Span rows show total, calls, average, maximum, errors, and bounded attribute summaries. Counter rows
show one value per attribute set. Histogram rows show count, sum, average, nullable minimum and
maximum, unit, and attributes. Explicit bucket counts remain in `ProfileReport` but are not expanded
by the current CLI view, and zero rows are never synthesized for absent metrics.

Duration and byte values use four-significant-digit presentation with unit promotion while the
report retains `s` and `By`. Nonzero never becomes unqualified zero. Exact padding, terminal wrapping
and punctuation are not compatibility contracts.

When diagnostics exist, a compact issue headline follows the Profile title. Structured details are
placed at the narrowest safely evidenced report, Scope, observation, point or attribute target.
Missing-only observations remain visible, while valid siblings and unaffected fields remain intact.
Occurrence count is not loss quantity; known, unknown and omitted detail remain distinct. Collection
overflow stays in the Profile block and does not become an application warning.

## Failure isolation

The overview's diagnostics path carries evidence of telemetry problems into the report when one can
be produced. This section explains how those problems are handled during initialization and
finalization; [measurement availability](#measurement-availability) defines their report representation.

Enabled import resolution/evaluation, hook or local SDK initialization failure selects Degraded
API no-op telemetry. Execution emits one sanitized structured warning, continues extraction, and
produces no profile report. An absent report is distinct from a valid empty report. Degraded may
already have evaluated SDK modules; it does not claim zero prior SDK loading.

Before returning Degraded, initialization independently cleans all owned partial acquisitions.
Processor/reader cleanup transfers to their provider only after successful provider construction;
otherwise they are shut down directly. Candidate context managers are disabled separately from
registered owned managers. A started root ends before trace shutdown. Cleanup faults do not skip
later resources, retry initialization or construct fallback SDK providers.

Finalization stages are best-effort and independently guarded. Failure of one stage does not prevent
later collection or shutdown attempts. A report may contain only the successfully collected signal
sections and a bounded diagnostic describing missing data. Shutdown failure does not invalidate an
already-built report.

Status derivation rejects an `unavailable` input paired with retained values. The normal builder
isolates that validation rejection, retains valid measurements and sibling signals, records bounded
validation evidence and derives a partial result. A real exception from the normal builder body takes
the independent fixed fallback exactly once. The fallback accepts prior issue details only through
an accumulator-issued, detached, runtime-frozen snapshot; otherwise it returns empty measurement
arrays, unavailable signal statuses, a mandatory report-delivery diagnostic and fixed evidence that
prior issue detail is unavailable. It never inspects the thrown payload, retries collection or calls
the normal builder. Shutdown still runs once, and available shutdown evidence is incorporated without
changing the application result.

The SDK collection timeout makes counters and histograms partial when an asynchronous observable
callback rejects or does not settle within the bound, records lifecycle diagnostics, and allows
later finalization cleanup to continue. The timeout bounds waiting only. It does not cancel the
callback, prevent late settlement, or preempt synchronous plugin code that blocks the event loop.

Lifecycle diagnostics identify the failed stage and contain a safely normalized message, not raw
telemetry data or an unbounded stack. Repeated failures are deduplicated.

Hot-path call sites are not individually wrapped in defensive `try/catch`. OpenTelemetry API calls
and gitlode-owned recorders follow their non-throwing recording contract. Gitlode-owned processor
callbacks, metric aggregation, overflow handling, timing-token completion, and diagnostic
accumulation must not throw into application work. Initialization, flush, collect, snapshot, and
shutdown are isolated by `WorkerTelemetrySession`.

## Source and dependency boundaries

The [telemetry domain view](telemetry.md#telemetry-domains) describes logical responsibilities and
their dependency direction. This section maps those responsibilities to source ownership and
package boundaries.

The generic `otel-support` domain, exported from `@gitlode/internal-foundation/otel-support`, owns
the sync, async, error, and async-iterator lifecycle mechanisms. It depends on
`@opentelemetry/api`, not SDK packages, and contains no `gitlode.*` observation name, catalog,
profile contract, or operation policy.

The gitlode-specific `telemetry` domain, exported from
`@gitlode/internal-contracts/telemetry`, owns conventions, catalog metadata, collection policies,
the SDK-independent report model, and thin configured bindings over `otel-support`. Keeping both
domains in the existing workspaces avoids a one-domain workspace while preserving their different
charters. The contracts package depends on the foundation package and composes the async-iterable
binding through its exported typed factory; it does not directly import `@opentelemetry/api` for
that binding.

Pure typed metadata lookup, immutable instrument-option values, and attribute-value types derived
from the catalogs also belong to `@gitlode/internal-contracts/telemetry`. Catalog metadata remains
immutable; an owner that passes histogram boundaries to an OpenTelemetry API accepting a mutable
array supplies a detached copy rather than weakening the metadata type.

Generic tracing helpers use the OTel API through `@gitlode/internal-foundation/otel-support`.
Do not introduce a parallel custom instrumentation contract or barrel.

Operation-specific recorder factories live with their owning domains, for example extraction, Git
implementation, line-diff implementation, output, and plugin runtime. They pre-create instruments
from an injected `Meter` and contain domain recording semantics. There is no application-level
`telemetry` support domain for shared recorder construction under `packages/gitlode/src`; the
cross-cutting split is the generic foundation mechanism and the gitlode-specific contracts domain.
One operation owner must not import another owner's recorder implementation merely to reuse an
attribute or completion type; shared vocabulary is derived from the contracts telemetry catalog.
The Git implementation's DAG binding is the explicit exception to placing a recorder in the
operation's algorithm domain.

The generic `dag` domain does not depend on the gitlode-specific `telemetry` domain. It exposes only
Git- and OTel-independent observation hooks for graph-work evidence. The Git implementation owns the OTel
binding that supplies those hooks and records the cataloged `gitlode.dag` observations. This keeps
the package graph acyclic and prevents gitlode names from entering the generic foundation package.

Worker SDK composition remains an internal module group under `execution`, including the telemetry
session, local span processor, local metric reader, context management, and report builder. This is
not a separate top-level domain or workspace package.

Presentation consumes only `ProfileReport` and the shared observation identifiers it needs. It does
not depend on OpenTelemetry SDK types or collection implementations.

Every workspace whose source directly imports `@opentelemetry/api` declares it directly. The
public `gitlode` package declares it because plugin API declarations expose OpenTelemetry API types.
An official plugin that imports only `gitlode/plugin-api` and receives an injected `Tracer` or
`Meter` does not declare `@opentelemetry/api` merely because that type occurs in a transitive public
declaration. If a plugin later imports `@opentelemetry/api` itself, its manifest must declare the API
according to that direct use. Architecture enforcement must model this source-import rule rather
than spreading dependencies to non-importing plugins. SDK packages remain implementation
dependencies of the public application package and do not leak into private-package or plugin
declarations.

## Deliberate non-goals

- Providing a custom tracing API alongside OpenTelemetry.
- Treating CLI table layout as a stable machine-readable format.
- Keeping individual spans or raw histogram samples for local profile rendering.
- Providing a detailed per-item trace mode.
- Supporting external telemetry destinations; the runtime scope is local collection as described
  in [local profile mode](#local-profile-mode).
- Recording sensitive or unbounded values for local diagnosis by default.

## Where to read next

Continue with [profile interpretation](../profiling.md) to use the resulting observations for diagnosis.
