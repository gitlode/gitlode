# gitlode Profiling Guide

This guide helps gitlode developers use profile results to investigate product code. It explains
how to read the output, narrow a performance question, and distinguish evidence from a hypothesis.
The profile summarizes instrumented work; it is not a system profiler for all CPU, memory, garbage
collection, or storage activity.

`--profile` enables one local OpenTelemetry collection session for the worker run. It uses the
same application path, Git operations, plugin callbacks, and JSONL output as an unprofiled run.
The report is SDK-independent and is created after application resources have been disposed.

## Reading this document

Read the CLI behavior and display explanations first, then follow the
[investigation workflow](#investigation-workflow) and [diagnostic examples](#diagnostic-examples).
For a specific question, start with [long extraction streams](#long-extraction-streams),
[file expansion](#file-expansion), or [traversal work](#traversal-work).

The [telemetry concepts](design/telemetry.md) explain the design vocabulary. The
[instrumentation guide](design/telemetry-instrumentation.md) connects observations to product
operations, and the [runtime guide](design/telemetry-runtime.md) explains how observations become
the report. You can use this guide directly, returning to those explanations when a measurement
boundary or collection limitation matters.

## CLI behavior

The application summary is printed first. A successful, non-quiet run may then print a Profile
block. Failed runs finalize telemetry but do not display a profile. `--quiet` suppresses progress,
summary, and profile output. If local initialization degrades, extraction continues with a
sanitized warning and no Profile block.

With profiling disabled, the source session selects API no-op telemetry without importing its local
SDK implementation, constructing SDK providers or installing a context manager. Initialization
failure after an enabled request also falls back to API no-op telemetry, after owned partial cleanup;
it may already have loaded SDK code. The [telemetry contract](design/telemetry-runtime.md#worker-telemetry-session)
defines no-op root/context semantics. Release checks verify this boundary in emitted bundles and
installed CLI/worker execution; these functional checks do not quantify execution-time overhead.

## Generic hierarchy

The view groups every retained Span, counter, and histogram by instrumentation Scope name and
optional version. Within each Scope, full observation names appear directly as rows with a `/`
prefix; namespace grouping is disabled by default. Source-level namespace grouping remains
available for layout experiments; see [CLI styling guidance](design/cli.md).
Kinds are not separate sections or badges. Different kinds and repeated metric points with the
same name remain independent rows, ordered by kind and typed attributes.

The following plain output illustrates formatting, including heading padding. Its values are
examples, not benchmark results:

```text
 Profile
   Scope: gitlode.git
     /gitlode.git.commit.walk  : calls=1, total=6.9s, avg=6.9s, max=6.9s, errors=0
     /gitlode.git.object.cache.lookup  : 670objects
      /gitlode.git.adapter = isomorphic-git
      /gitlode.git.object.purpose = materialize
```

Scopes, names, kinds, and typed attributes determine a stable code-unit order. If namespace
grouping is enabled in source, short names may carry measurements on a namespace line, and a
name that is also a namespace shows its attributes before child observations. Malformed-dot names and strings that could be confused with delimiters,
booleans, or numbers are quoted and escaped. Unknown admitted names and plugin Scopes use the same
rules; there is no Plugins or fallback bucket.

This hierarchy identifies instrumentation sources. It is not execution order or a call tree:
rows next to each other need not describe consecutive work, and indentation does not establish
which operation called another. Use the [operation mapping](design/telemetry-instrumentation.md#following-a-run-through-its-observations)
to find the product responsibility behind a row.

## Values and diagnostics

Spans show calls, total, average, maximum, errors, and bounded attribute summaries. Counters show
one value per retained typed attribute set. Histograms show samples, total, average, nullable
minimum and maximum; retained buckets are not expanded and percentiles are not calculated.
Explicit zero is preserved. An unavailable field is `—`, never a synthetic zero.

Durations use ns, µs, ms, or s; sizes use B, KiB, MiB, or GiB. Values use at most four significant
digits, promote when rounding reaches the next unit, and use scientific notation where necessary so
a nonzero value is never displayed as plain zero. Measurement numbers and units are adjacent
without a separating space (for example `6.9s`, `1KiB`, `670objects`). Report values themselves are not rounded.

When collection or lifecycle issues exist, a compact notice follows the Profile title. Structured
details appear at the narrowest evidenced report, Scope, observation, point, or attribute location.
An identified observation with no valid result remains visible as `unavailable`; valid siblings
remain ordinary rows. Occurrence counts, known loss amounts, unknown loss amounts, and omitted
diagnostic detail are kept distinct.

If normal report construction fails, the ordinary Profile path explains whether validated
measurement results are present. Without a trusted snapshot, all three results are unavailable and
no partial measurements are reconstructed. If earlier issue provenance is unavailable, that is
stated separately.

Available numeric values and scalar attribute values use the terminal's default foreground without
additional emphasis. This body-text treatment is shared with progress and completion values.
Color and emphasis supplement the hierarchy and notices; plain text retains their meaning.
Heading backgrounds include one space of padding on each side. Plain output retains the same
spacing. Developers adjusting the display can follow the source-level styling guidance in
[CLI styling guidance](design/cli.md) and evaluate the complete output on their own repositories.

Terminal formatting is for human diagnosis and is not a machine-readable compatibility contract.
Consumers requiring a protocol should use the structured `ProfileReport` at the worker boundary
rather than parsing CLI spacing or punctuation.

## Investigation workflow

Start with a question about a particular run, such as why extraction took longer or why file
granularity produced much more work. A profile helps choose the next code path to inspect; a large
number alone does not establish a defect or identify its cause.

1. Establish the workload: repository and selected revisions, extraction granularity, Git and
   line-diff implementations, plugin configuration, and output settings. These affect both which
   observations exist and how much work they describe.
2. Check the available evidence. Read collection notices and local unavailable fields before
   comparing values. Keep unaffected rows useful, but qualify conclusions involving missing or
   partial data.
3. Locate the broad area using `gitlode.run`, setup, `gitlode.planning`, and `gitlode.extract`.
   These provide starting points, not an additive breakdown of process time.
4. Compare narrower duration measurements with their sample counts, outcomes, and relevant work
   or size measurements. Separate more operations from more time per measured operation.
5. Return to the operation owner and its measurement boundary. State a hypothesis, then identify
   the additional evidence needed to check it before changing code.

### Available evidence

An explicit zero, an unavailable field, and an absent row mean different things. For example,
commit granularity bypasses file expansion and line diff, so their absence is expected. An absent
duration sample can also reflect unusable timing or collection loss. Diagnostics describe detected
collection problems; their absence does not prove that every operation supplied a measurement.

A partial report can still support a question about unaffected data. Conversely, a numeric value
with incomplete coverage does not become a complete total merely because it can be displayed.
The [measurement availability contract](design/telemetry-runtime.md#measurement-availability)
explains signal status, field availability, and diagnostic evidence. No Profile block is not a
zero-work result; check the [CLI behavior](#cli-behavior) first.

### Work volume and cost

For one duration histogram and one retained attribute set, read total, samples, and average
together. A larger total with more samples suggests investigating work volume. A larger average
suggests investigating the cost or mix of measured operations. Neither establishes a cause without
checking that the workloads and measurement coverage are comparable.

Keep each measurement's denominator. Histogram samples count recorded timings; a separate
operation or successful-record counter can have a different completion rule and can include work
whose timing was unavailable. Do not recompute a duration average using an unrelated counter.
Metric attribute sets, such as outcome or fact type, also distinguish populations that should not
be combined without considering their meaning.

Durations can overlap. Stream lifetimes include waits, expansion includes blob and diff work, and
some blob reads execute concurrently. Adding these totals, or subtracting them to obtain an
exclusive remainder, does not produce a CPU-time breakdown. The worker summary, `gitlode.run`,
and externally measured process time also cover different
[measurement intervals](design/telemetry-instrumentation.md#measurement-boundaries).

## Diagnostic examples

These examples describe how to reason from available observations. They are not measured findings
about a particular repository, and they do not prescribe an optimization before its cause is checked.

### Long extraction streams

**Evidence to read.** A long `gitlode.projection` or `gitlode.traversal` describes a consumption
lifetime. Compare `gitlode.projection.duration` for built-in mapping,
`gitlode.plugin.projection.duration` for plugin callbacks, and `gitlode.output.write.duration`
for sink calls. At file granularity, also inspect expansion and its blob/diff measurements.

**Hypotheses.** If write durations account for substantial measured work while mapping durations
remain small, output handling is a candidate for investigation. If a plugin's callback durations
are prominent, that plugin's work is a candidate. In either case, downstream work can lengthen
the open streams even when traversal and built-in mapping have not become more expensive.

**Additional checks.** Compare sample counts and outcomes, successful records, output bytes, and
created files before interpreting a larger write total as slower storage. A sink call includes
serialization, opening, and rotation work; it is not a disk-only measurement. Plugin Scope
identifies a package, so multiple registrations of that package do not provide separate timings
for each configuration. Follow the [pull-driven pipeline](design/execution-flow.md#how-consumption-drives-the-pipeline)
and the [output recording example](design/telemetry-instrumentation.md#example-writing-one-output-record)
to locate the owner and the work included in its measurement.

### File expansion

**Evidence to read.** Compare `gitlode.file_change.expansion.duration`, expanded-fact counts and
expansion sizes with `gitlode.git.blob.read.duration` and `gitlode.line_diff.compute.duration`.
Read the corresponding size and outcome measurements as context. Expansion measures a commit's
batch before it is yielded; its duration is not a cost charged separately to each output record.

**Hypotheses.** More or larger changes can explain greater expansion work. Larger blob-read or
diff durations can narrow the investigation to data access or comparison, but the measurements
alone do not establish whether input size, implementation behavior, or the environment caused it.

**Additional checks.** Check comparable populations and diff-skipping behavior. Size and duration
histograms are independent aggregates: the largest input cannot be identified as the slowest
operation from their maxima. Concurrent reads also prevent subtracting blob totals from expansion
to obtain an exclusive remainder. Follow `FileChangeExpander` in the
[operation mapping](design/telemetry-instrumentation.md#following-a-run-through-its-observations)
and the [file-expansion implementation](../src/extraction/file-change-fact-expander.ts) to inspect
batch construction, guards, and the calls through `GitAdapter` and `LineDiffCalculator`.

### Traversal work

**Evidence to read.** Where the selected implementation provides them, inspect Git object cache
lookups, cache hits, completed reads, and DAG work counters. Preserve their purpose and other
attribute distinctions. Adapter-yielded commits and extraction's unique accepted commits describe
different boundaries and need not have equal counts.

**Hypotheses.** More cache lookups or DAG work for comparable accepted output can motivate checking
repeated traversal or differences in the selected history. A change in cache reuse can motivate
examining object access. These are work-volume observations, not measurements of time per commit read.

**Additional checks.** Confirm traversal plans, selected ranges, and the meaning of each counter
before treating extra work as redundant. The current observations do not separately measure commit
read duration or active traversal time. A long commit-walk stream therefore cannot distinguish
expensive reads, graph computation, and downstream waiting by itself. Consult the
[traversal design](design/git-traversal.md) and the
[metric catalog](design/telemetry-catalog/metrics.yaml) for the relevant algorithm and recording
boundaries; use additional targeted evidence if the remaining distinction matters to a code change.

## Limits of attribution

The local report retains aggregates rather than individual operations. Span attribute summaries
and duration totals are accumulated separately. A retained attribute value or frequency cannot
identify which invocation was slow, and two attribute summaries do not establish which values
occurred together. For example, a shared `gitlode.git.ref.resolve` aggregate cannot be divided
into setup and planning costs from its parent relationships, because those relationships are not
retained in the report.

Metric points preserve their own attribute sets, but separate histograms still do not pair
individual samples. A profile can narrow an investigation while leaving the final attribution
unresolved. The [aggregation example](design/telemetry-runtime.md#from-observations-to-a-report)
explains this boundary. A display change cannot reconstruct information that collection discarded.

## Comparing runs

Use repeated, comparable runs to evaluate an improvement. Record the revision, input selection,
configuration, environment, and collection limitations alongside the result. A change in input,
output volume, or cache state can alter the observations without showing an implementation regression.
An instrumented duration also does not quantify profiling overhead by itself.

The [empirical comparison guidance](contributing/build-test-release.md#empirical-comparisons)
defines the repository's approach to controlled comparisons and the limits of the resulting evidence.
Functional telemetry tests establish recording and isolation behavior; they are not performance
measurements. If the profile leaves a relevant question unanswered, record that uncertainty and
choose a targeted investigation rather than treating missing data as a performance conclusion.

## Where to read next

Continue with the [telemetry development guide](design/telemetry-development.md) when changing an
operation or its instrumentation, and the [verification guide](design/telemetry-verification.md)
when deciding which guarantees to check. The
[instrumentation inventory](design/telemetry-instrumentation.md#accepted-observation-inventory)
and observation catalogs provide the detailed ownership and recording contracts behind these examples.
