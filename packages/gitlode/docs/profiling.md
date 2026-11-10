# gitlode Profiling Guide

Profiling shows how much work gitlode performs and how long selected operations take. It is
primarily useful to developers investigating performance and improving gitlode's code. Some results
can also help explain the effect of application settings. You do not need profiling to extract
repository data; if that is your goal, continue with the [usage guide](usage.md).

Add `--profile` to an extraction command to request a local Profile summary. Extraction still
uses the same Git operations, plugins, and JSONL output. Profiling adds measurement work, so it
should not be assumed to have no performance cost. The summary covers selected parts of gitlode,
not all CPU, memory, or storage activity on the system.

## Reading this document

No OpenTelemetry knowledge is required to read this guide. Start with
[CLI behavior](#cli-behavior), [output structure](#generic-hierarchy), and
[values and diagnostics](#values-and-diagnostics) to understand the displayed results.
You can stop there if you only want to read a profile.

The [investigation workflow](#investigation-workflow) and [diagnostic examples](#diagnostic-examples)
then explain how developers connect results to the code. They introduce the relevant processing
steps as needed. For a specific question, start with [long extraction streams](#long-extraction-streams),
[file expansion](#file-expansion), or [traversal work](#traversal-work).

For implementation details, the [telemetry concepts](design/telemetry.md) introduce OpenTelemetry,
the library framework used for measurement, and gitlode's design vocabulary. The
[instrumentation guide](design/telemetry-instrumentation.md) explains where measurements are taken;
the [runtime guide](design/telemetry-runtime.md) explains how they are collected and assembled.
These are optional routes into the developer documentation, not prerequisites for this guide.

## CLI behavior

The application summary is printed first. A successful run may then print a Profile block.
Failed runs do not display a profile. `--quiet` suppresses progress, summary, and profile output.
If profiling cannot be initialized, extraction continues with a warning and no Profile block.

Without `--profile`, gitlode does not collect a profile. The implementation's disabled path and
cleanup behavior are described in the [runtime guide](design/telemetry-runtime.md#worker-telemetry-session).

## Generic hierarchy

The output groups measurements under `Scope` headings. A Scope names the part of gitlode or the
plugin package that supplied the measurements, optionally including its version. A measurement's
name appears below it with a `/` prefix. Additional labels, called **attributes**, describe the
measured work, such as the Git implementation or the purpose of an object read.

The following plain output illustrates formatting. Its values are examples, not benchmark results:

```text
 Profile
   Scope: gitlode.git
     /gitlode.git.commit.walk  : calls=1, total=6.9s, avg=6.9s, max=6.9s, errors=0
     /gitlode.git.object.cache.lookup  : 670objects
      /gitlode.git.adapter = isomorphic-git
      /gitlode.git.object.purpose = materialize
```

Here, `gitlode.git` identifies the measurement source. The first row summarizes a timed operation;
the second counts cache lookups. The indented attributes describe those lookups. Rows with the
same measurement name can appear more than once when they describe different attribute values.
Plugins use the same layout as gitlode's own measurements.

Rows have a stable order based on their identities. This is not execution order or a call tree:
rows next to each other need not describe consecutive work, and indentation does not establish
which operation called another. Names and string values are quoted or escaped where needed to
avoid confusing them with separators or other value types. The
[operation mapping](design/telemetry-instrumentation.md#following-a-run-through-its-observations)
connects measurement names to the code's responsibilities.

## Values and diagnostics

The profile displays three forms of measurement. They share the same layout rather than appearing
in separate sections:

| Form      | Meaning and displayed values                                                                                                                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Span      | A timed operation, summarized across calls with the same name and Scope. Shows `calls`, `total`, `avg`, `max`, `errors`, and summaries of recorded attributes. The interval can include waiting as well as active work. |
| Counter   | An accumulated amount, such as output bytes or completed records. Each recorded combination of attributes has its own value.                                                                                            |
| Histogram | A summary of repeated measurements, such as write durations or input sizes. Shows `samples`, `total`, `avg`, `min`, and `max` when available; individual samples are not listed.                                        |

These names also appear in the developer documentation. A **metric** there means a numerical
measurement recorded using an instrument such as a counter or histogram. Histogram ranges retained
internally are not expanded in the CLI, and percentile values such as a 95th percentile are not
calculated. Attribute summaries retain limited detail rather than a complete list of operations.
An explicit zero is preserved. An unavailable field is `—`, never a replacement zero.

Durations use ns, µs, ms, or s (nanoseconds through seconds); sizes use B, KiB, MiB, or GiB
(bytes and binary multiples). Values use at most four significant digits and move to a larger unit
when rounding reaches its boundary. Scientific notation is used where necessary so a nonzero value
is never displayed as plain zero. Numbers and units are adjacent, for example `6.9s`, `1KiB`, or
`670objects`. This rounding affects the display, not the collected values.

If a problem affects profile collection or completion, a notice follows the Profile title.
Details appear beside the affected group, measurement, or attribute when its location is known.
A measurement identified as having no usable result remains visible as `unavailable`; unaffected
results remain visible normally. The number of reported problems is not necessarily the number
of lost measurements. Known loss amounts, unknown loss amounts, and omitted problem details
are distinguished.

If assembling the profile fails, the display explains whether any validated results remain.
When none can be recovered safely, all three measurement categories are unavailable. It also
states when information about earlier problems is unavailable. This describes a problem with the
profile, not a replacement for the application's extraction result.

Color and emphasis supplement the headings and notices; plain text retains their meaning.
Available numbers and attribute values use the terminal's default foreground. Heading backgrounds
include one space of padding on each side, which plain output also retains. Developers changing
layout, ordering, grouping, or styling can consult the
[presentation contract](design/telemetry-runtime.md#presentation),
[view catalog](design/telemetry-catalog/profile-view.yaml), and [CLI styling guidance](design/cli.md).

The CLI display is intended for people. Its spacing and punctuation are not a stable format for
scripts to parse. Developers needing structured results should consult the
[report contract](design/telemetry-runtime.md#report-structure) for `ProfileReport`, the internal
report passed from extraction to presentation.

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
5. Return to the code responsible for the operation and check where its measurement starts and ends.
   State a hypothesis, then identify the additional evidence needed to check it before changing code.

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

For one duration histogram and one recorded combination of attributes, read total, samples, and average
together. A larger total with more samples suggests investigating work volume. A larger average
suggests investigating the cost or mix of measured operations. Neither establishes a cause without
checking that the workloads and measurement coverage are comparable.

Keep each measurement's denominator. Histogram samples count recorded timings; a separate
operation or successful-record counter can have a different completion rule and can include work
whose timing was unavailable. Do not recompute a duration average using an unrelated counter.
Measurement attributes, such as success/failure outcome or the kind of extracted data, also distinguish populations that should not
be combined without considering their meaning.

Durations can overlap. Stream lifetimes include waits, expansion includes blob and diff work, and
some blob reads execute concurrently. Adding these totals, or subtracting them to obtain an
exclusive remainder, does not produce a CPU-time breakdown. The worker summary, `gitlode.run`,
and externally measured process time also cover different
[measurement intervals](design/telemetry-instrumentation.md#measurement-boundaries).

## Diagnostic examples

These examples are for developers investigating gitlode's processing steps. They describe how to
reason from available measurements. They are not measured findings
about a particular repository, and they do not prescribe an optimization before its cause is checked.

### Long extraction streams

Extraction passes data through connected streams: traversal supplies repository data, projection
maps it into output records and applies plugins, and output writes those records. A stream is
consumed a little at a time as the next step requests data. Its lifetime includes waits between
requests, not just the time spent producing data.

**Evidence to read.** A long `gitlode.projection` or `gitlode.traversal` describes a consumption
lifetime. Compare `gitlode.projection.duration` for built-in mapping,
`gitlode.plugin.projection.duration` for plugin callbacks, and `gitlode.output.write.duration`
for calls that write output records. At file granularity, also inspect expansion and its blob/diff measurements.

**Hypotheses.** If write durations account for substantial measured work while mapping durations
remain small, output handling is a candidate for investigation. If a plugin's callback durations
are prominent, that plugin's work is a candidate. In either case, downstream work can lengthen
the open streams even when traversal and built-in mapping have not become more expensive.

**Additional checks.** Compare sample counts and outcomes, successful records, output bytes, and
created files before interpreting a larger write total as slower storage. An output-write call includes
serialization, opening, and rotation work; it is not a disk-only measurement. Multiple plugin
registrations sharing the same package name/version Scope do not provide separate timings for
each configuration. Follow the [pull-driven pipeline](design/execution-flow.md#how-consumption-drives-the-pipeline)
and the [output recording example](design/telemetry-instrumentation.md#example-writing-one-output-record)
to locate the responsible code and the work included in its measurement.

### File expansion

At file granularity, gitlode turns each commit's changed files into a batch of data for projection.
This step, called file expansion, can read file contents from Git objects (blobs) and compare lines
before passing the completed batch downstream.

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

Traversal follows the commit history to select data for extraction. Git history forms a directed
acyclic graph (DAG): commits refer to their parents without forming cycles. DAG work counters
measure steps in walking that graph; object cache counters describe reuse of previously read data.

**Evidence to read.** Where the selected implementation provides them, inspect Git object cache
lookups, cache hits, completed reads, and DAG work counters. Preserve their purpose and other
attribute distinctions. Commits returned by the Git access implementation and unique commits accepted for extraction
are counted at different steps and need not have equal counts.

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

Counter and histogram results preserve their own combinations of attributes, but separate histograms still do not pair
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
