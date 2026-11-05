# Telemetry Runtime

This document defines how worker telemetry becomes a local profile: session ownership, collection,
report construction, and failure isolation. It builds on [telemetry concepts](telemetry.md) and
[instrumentation boundaries](telemetry-instrumentation.md).

## Worker telemetry session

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
- `--profile` enabled, using gitlode-owned local providers, processor, and reader.

`--profile` selects collection, not a different observation catalog or a detailed span mode. It
does not resurrect high-frequency spans.

The worker finalizes telemetry on success, typed application failure, and unexpected runtime
failure. During this migration, presentation retains the current success-only profile UX: a failed
application run does not render a profile even though telemetry resources are still finalized.

Local profiling and a future external destination are mutually exclusive. External export,
configuration, sampling, exporters, and a destination abstraction are outside this migration. No
extension interface is added merely to reserve that future.

Local tracing uses complete recording suitable for profiling. A future export-only destination may
apply its own sampler without needing a combined local/export sampling policy.

## Local collection

The local span processor aggregates on `onEnd()` and never retains span objects. Its key is
instrumentation scope plus span name. It records calls, total duration, maximum duration, `ERROR`
status count, and only allowlisted attribute summaries. It performs no I/O, returns no promises,
and does not throw from processor callbacks.

Attribute reducers are selected by collection policy:

- one stable value;
- a bounded set of distinct values; or
- numeric minimum and maximum.

Metrics use a local manual reader and are collected once during finalization. Counter and histogram
datapoints retain their bounded attribute sets. Histograms retain count, sum, optional minimum and
maximum, and explicit bucket counts, not raw samples. Approximate percentile display is not part of
the initial profile. Collection passes a 1,000 ms timeout to the OpenTelemetry SDK. This default is
long enough for ordinary asynchronous observations while bounding how long a completed run waits on
a faulty callback; it is an internal lifecycle policy, not a CLI option.

Collection limits per run are:

- 128 dynamic span groups;
- 16 distinct values for one retained span attribute;
- 128 metric datapoints per instrument; and
- 16 collection diagnostics.

Excess values are summarized into bounded overflow data. Overflow is a normal collection result,
not an application warning or failure.

## Profile report and presentation

The worker emits the structured-clone-safe, SDK-independent `ProfileReport` defined by
[`profile-report.yaml`](telemetry-catalog/profile-report.yaml). Its top-level shape is:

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

Schema version 2 is the active worker, presentation and tooling contract. Diagnostics carry typed
targets, signal coverage, effects, extent, attribute selectors, per-kind numeric-field masks,
detail-loss masks, loss quantities, fixed overflow evidence and report-delivery provenance.
Measurements carry bounded `unavailableFields`; spans also carry a duration-contribution count so a
default numeric slot is never interpreted as an observed zero. Diagnostic retention uses 15 detailed
records plus one fixed summary.

A detected invalid Span duration does not erase valid retained duration contributions. Mixed-validity
aggregates expose the retained total and maximum, make the average unavailable when contribution and
call coverage differ, and carry a partial status plus bounded omission evidence. If no valid duration
contribution remains, total, average and maximum are all unavailable; an observed zero-duration
contribution remains a valid zero.

The diagnostic contract retains confirmed whole-result-unavailable evidence on each detailed
record and in the reserved summary. The accumulator accepts that evidence only with a collection-loss
effect (`missing_observations` or `unknown_collection_coverage`); lifecycle and report-delivery
effects cannot independently mark a signal unavailable. Explicit malformed counts and detail-loss
mask members become bounded invalid-aggregation evidence instead of default exact values. Set-like
semantic inputs are rejected by fixed cardinality before iteration when their supplied arrays exceed
the finite contract universe. Exact safe-integer sums are not saturation; only clamping sets the
saturation flag, which remains set after later merges.

Status derivation rejects an `unavailable` input paired with retained values. The normal builder
isolates that validation rejection, retains valid measurements and sibling signals, records bounded
validation evidence and derives a partial result. A real exception from the normal builder body takes
the independent fixed fallback exactly once. The fallback accepts prior issue details only through
an accumulator-issued, detached, runtime-frozen snapshot; otherwise it returns empty measurement
arrays, unavailable signal statuses, a mandatory report-delivery diagnostic and fixed evidence that
prior issue detail is unavailable. It never inspects the thrown payload, retries collection or calls
the normal builder. Shutdown still runs once, and available shutdown evidence is incorporated without
changing the application result.

The report keeps spans, counters, and histograms as separate signals. Metrics are not attached back
to a span-shaped `details` field. Individual trace IDs, span IDs, parent relationships, exceptions,
messages, and stacks are not retained.

Span aggregates use scope and span name as identity. Metric datapoints use scope, instrument name,
and the sorted attribute set. An unobserved metric is absent; presentation does not synthesize a
zero. An explicitly recorded zero remains distinguishable.

Each report value is normalized in its own isolation boundary. A rejected or throwing value cannot
discard later safely iterable siblings. Iterator failure retains values already obtained, does not
retry the iterator and records unknown remaining loss rather than an exact count. Metric diagnostics
retain the narrowest independently validated Scope, observation or point identity.

Signal status is `complete`, `partial`, or `unavailable` independently for spans, counters, and
histograms. A complete empty array means collection succeeded with no observations; an unavailable
signal has an empty array and a diagnostic; a partial signal may retain any usable observations.
Overflow makes the affected signal partial but remains a normal profile result.

Report data uses only plain structured-clone values. Scope identity is name plus a nullable version;
metric attributes are sorted scalar string, finite-number, or boolean values. Span duration fields
and duration histogram values use seconds. Counter and histogram units remain the canonical catalog
units. Histogram aggregates retain count, sum, nullable minimum and maximum, explicit boundaries,
and bucket counts, but no raw samples or calculated percentiles.

Span attribute summaries retain observation counts. Distinct reducers additionally retain bounded
per-value counts and an overflow count; single reducers retain a conflict count so a violated stable
value assumption is explicit rather than silently overwritten. Missing conditional attributes do
not create summaries.

Diagnostics are bounded structured records with cataloged code, severity, stage, signal, occurrence
count, and an optional safely normalized message. Lifecycle messages are limited to 512 UTF-16 code
units and exclude raw exceptions, stacks, paths, records, and attribute values. Equal diagnostics
are deduplicated by code, stage, signal, and message. One of the 16 diagnostic slots is reserved for
a diagnostic-overflow summary.

Collector output has the exact canonical deterministic order defined by the report catalog: scope
name, nullable scope version, observation name, and metric attributes, with subordinate span
attributes and diagnostics similarly sorted. Comparison is locale-independent. The collector has
no knowledge of pipeline display order or particular span names.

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
by the initial CLI view, and zero rows are never synthesized for absent metrics.

Duration and byte values use four-significant-digit presentation with unit promotion while the
report retains `s` and `By`. Nonzero never becomes unqualified zero. Exact padding, terminal wrapping
and punctuation are not compatibility contracts.

When diagnostics exist, a compact issue headline follows the Profile title. Structured details are
placed at the narrowest safely evidenced report, Scope, observation, point or attribute target.
Missing-only observations remain visible, while valid siblings and unaffected fields remain intact.
Occurrence count is not loss quantity; known, unknown and omitted detail remain distinct. Collection
overflow stays in the Profile block and does not become an application warning.

## Failure isolation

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

The legacy `@gitlode/internal-foundation/instrumentation` source and export have been removed.
Generic OTel helpers belong to `@gitlode/internal-foundation/otel-support`; do not restore the custom
instrumentation contract or its barrel.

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
not a separate top-level domain or workspace package during this migration.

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

- Preserving the custom `Instrumentation`, `InstrumentationSpan`, or `StageProfiler` contracts.
- Preserving the current profile table or `details` column.
- Keeping individual spans or raw histogram samples for local profile rendering.
- Creating a detailed per-item trace mode in this migration.
- Combining local profiling and external export.
- Implementing external export, its configuration, or shutdown timeout policy.
- Adding a general telemetry backend or destination extension point in anticipation of export.
- Recording sensitive or unbounded values for local diagnosis by default.

## Follow-up: Span aggregation semantics

Current Scope/name aggregation and independent `single`/`distinct`/`min_max` reducers lose
duration/attribute associations and joint attribute combinations; presentation cannot recover them.
A future design should preserve OTel measurement meaning while making consumer aggregation needs
explicit. Distinguish SDK same-key updates within one Span from aggregation across completed Spans.
Evaluate bounded attribute-set aggregation versus retaining individual observations, including memory
bounds, privacy, admission and loss reporting. This is a product design follow-up, not a v0.13.0 gate.

## Where to read next

Continue with [profile interpretation](../profiling.md) to use the resulting observations for diagnosis.
