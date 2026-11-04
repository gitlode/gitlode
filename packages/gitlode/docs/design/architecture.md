# gitlode Architecture

## Purpose and scope

This document is the canonical software architecture design for gitlode. It describes the logical
layers, runtime boundaries, dependency direction, execution flow, and durable design trade-offs.
These concepts should remain valid when source domains move or repository packages are reorganized.

The physical implementation structure is documented separately:

- [`domain-design.md`](domain-design.md) defines domain charters, package ownership, allowed
  dependencies, import boundaries, and their enforcement.
- [`../contributing/build-test-release.md`](../contributing/build-test-release.md) defines the
  TypeScript build graph, development workflow, release bundling, and validation commands.

Specialized design documents describe individual capabilities in more detail and are linked from
the relevant sections below. Agent-specific entrypoints may summarize or route to this document,
but they must not replace it as the durable architecture source of truth.

## Product context

### What gitlode is for

gitlode is an ETL bridge between Git repositories and analytical systems such as data warehouses,
BI tools, and metrics pipelines. It converts Git's graph-structured commit history into a flat,
streaming-friendly format that analytical systems can ingest without understanding Git internals.

The analytical value gitlode targets is aggregation: grouping and counting commit events across
dimensions such as author, time period, or changed file area. Two broad categories motivate
extraction:

- **People dimension**: developer activity patterns, authorship, commit frequency, team velocity,
  and collaboration signals.
- **Product dimension**: release cadence, codebase evolution, branch lifecycle, technical-debt
  indicators, and change velocity by area.

gitlode is responsible for faithful extraction. Interpretation—deriving metrics, aggregations, or
insights from the data—belongs to downstream systems.

Output fields act as either aggregation axes (who, when, or what area) or quantitative measures
(how many or how much). Base output grains should prefer entities that are Git-native and
analytically stable across repositories and tooling choices. Finer-grained structures derived from
diff presentation are better treated as derived signals or pipeline enrichments unless they form a
broadly reusable axis-and-measure pair.

This is also an extensibility principle: gitlode exposes canonical Git facts, while
organization-specific interpretation and enrichment attach at the pipeline boundary rather than
becoming part of the extraction core.

### What gitlode is not for

Individual history inspection—such as finding which commits touched a file or who last changed a
line—is already served well by Git clients and IDEs. If an analysis can be answered efficiently
with `git log` or a standard Git GUI, it is not a target use case for gitlode.

### When incremental extraction matters

Snapshot extraction is sufficient for one-time analyses or small repositories. Incremental
extraction becomes important when repositories change continuously, full-history reprocessing is
too costly, or downstream ingestion is append-only or event-sourced. In those cases, state-backed
extraction provides a durable checkpoint between successful runs.

### Constraints inherited from Git

Several Git properties directly constrain gitlode's guarantees:

- **Output order is not chronological or otherwise stable.** Commit DAG traversal order can differ
  from timestamp order across merge branches. Consumers must sort by `committer.timestamp` when
  chronological order is required.
- **Commits carry no branch information.** A branch selects a traversal head; it is not an attribute
  stored in the commit object. The same commit may be reachable from multiple branches.
- **Branch refs are mutable.** Extracted data is a snapshot of reachability at extraction time, and
  later force-pushes can invalidate inferred branch attribution.

Within a single run, gitlode guarantees that every commit reachable from the requested refs and
within the requested range appears exactly once.

## Architectural principles

### Product policy depends on ports

Extraction policy depends on contracts for repository access, line-diff calculation, output, and
extension points. It does not depend on concrete Git backends or other infrastructure mechanics.
This keeps policy testable and allows implementations to evolve independently.

### Composition depends inward

Concrete implementations are selected and wired at the execution boundary. Lower layers neither
discover implementations nor depend back on orchestration. Contracts contain stable vocabulary and
ports; implementations depend on those contracts, never the reverse.

### Facts are separate from interpretation

Repository-native facts and built-in records belong to the extraction model. Optional,
organization-specific meaning is added through plugins after facts are extracted, rather than
being embedded in Git adapters or base extraction policy.

### Work is streamed

Commit traversal, fact production, projection, and output are streaming operations. The design
avoids retaining a repository's complete history in memory and accepts graph traversal order as the
corresponding trade-off.

### Persistence advances only after success

Checkpoint persistence is outside the extraction policy and occurs only after output completes
successfully. Versioned storage documents do not cross into the worker or extraction contracts;
those boundaries carry a version-independent checkpoint model.

## Logical architecture

gitlode is a Node.js CLI with five logical areas. These are responsibilities rather than package or
directory classifications; a physical domain may support part of a layer, and a layer may be
implemented by several domains.

```mermaid
flowchart TB
  boundary["Application boundary\nCLI · configuration · presentation"]
  execution["Execution and composition\nrun lifecycle · worker boundary · state coordination"]
  core["Product core\nextraction policy · traversal planning · projection"]
  ports["Ports and contracts\nGit · line diff · extraction stages · output · plugins"]
  infrastructure["Infrastructure and adapters\nGit backends · diff engine · JSONL · persistence · plugin host"]

  boundary --> execution
  execution --> core
  execution --> infrastructure
  core --> ports
  infrastructure -. implements .-> ports
```

The diagram shows dependency intent, not source ownership. The normative mapping to domains and
packages is in [`domain-design.md`](domain-design.md).

### Application boundary

The application boundary:

- parses and validates CLI input and configuration;
- resolves precedence and derived defaults;
- maps external input into execution-owned values;
- selects exit behavior and renders diagnostics, progress, summaries, and profiles; and
- keeps presentation types out of execution and product policy.

The process entrypoint is the composition point where execution results are explicitly mapped to
presentation data. Execution and presentation do not depend on one another.

### Execution and composition

Execution owns one run's lifecycle across the main process and worker boundary. It:

- coordinates state loading, worker dispatch, and successful state replacement;
- constructs concrete repository, line-diff, extraction, output, and plugin components;
- owns run-scoped resource disposal;
- transports presentation-independent diagnostics and progress; and
- translates worker failures into an application-level result.

Execution may know both contracts and concrete implementations because it is the composition
layer. That exception does not grant product domains the same dependency direction.

### Product core

The extraction core owns product policy. It:

- plans traversal for requested refs and incremental ranges;
- traverses and deduplicates commits within a run;
- applies date and exclusion policies without assuming chronological traversal;
- expands repository file facts and decides when line diff is applicable;
- projects canonical facts into records;
- coordinates the output sink lifecycle; and
- returns a version-independent candidate checkpoint only after successful output completion.

For date filtering, old commits are skipped but traversal continues because commit graph order is
not chronological.

### Ports and contracts

Ports define the vocabulary exchanged across architecture boundaries:

- canonical commit and file-change facts and their projected records;
- extraction ranges, checkpoints, requests, results, and stage contracts;
- Git repository access and typed operational failures;
- line-based diff calculation;
- output sinks; and
- plugin initialization and projection contracts.

Contracts expose no concrete backend selection, plugin-host machinery, storage-document version,
or presentation policy.

### Infrastructure and adapters

Infrastructure implements ports and owns technology-specific behavior:

- Git backends resolve refs, traverse commits, and read object data;
- the generic DAG subsystem supplies Git-neutral traversal algorithms below the Git adapter;
- line-diff implementations calculate additions and deletions without owning extraction policy;
- output infrastructure serializes JSONL and rotates files;
- state infrastructure validates and atomically replaces versioned state documents; and
- the plugin host resolves modules, checks compatibility, initializes plugins, and decorates
  projection.

Git adapters yield repository-native file and blob facts. They do not infer rename semantics or
own line-diff eligibility. The extraction core owns size and binary guards before invoking the
line-diff port. Detailed Git implementation choices are documented in
[`git-adapters.md`](git-adapters.md).

## End-to-end runtime flow

### From repository history to JSONL

A run selects history from a Git repository and turns it into records for downstream analysis.
Its inputs include the repository path, requested refs, extraction range, output granularity,
and optional prior checkpoint and plugin configuration. Its primary output is JSONL; when state
persistence is configured, a successful run can also update the checkpoint for subsequent runs.

The following diagram introduces the **conceptual data flow**. Arrows show how data is transformed,
not a schedule in which each stage finishes the entire repository before the next stage starts.

```mermaid
flowchart TD
  R["Repository + requested refs + range / prior checkpoint"] --> P["Plan history selection"]
  P --> C["Traverse and select unique commits"]
  C --> G{"Output granularity"}
  G -->|commit| CF["Commit facts"]
  G -->|file| FF["Expand commits into file-change facts"]
  CF --> M["Project facts into built-in records"]
  FF --> M
  M --> E["Apply configured plugin enrichment"]
  E --> O["Serialize and write JSONL"]
```

During successful processing at commit granularity, an accepted commit supplies one fact and one
record. At file granularity,
the same commit supplies zero or more file-change facts, each paired with that commit's information;
these become file records rather than an additional stream of commit records. Plugins optionally
add enrichment to the built-in records. The output sink serializes each record as one JSON line
and rotates files according to the output configuration.

These transformations explain what the product does. The next sections distinguish the data
carried between stages from the runtime control that drives them.

### How the data changes

| Value                     | Meaning in the run                                                                | Next use                                                                    |
| ------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Requested ref             | A user-selected name or object ID that selects a history head                     | Planning resolves its identity and head and chooses an exclusion boundary   |
| Traversal plan            | A resolved head, ref identity, and optional excluded history boundary             | The extractor asks the Git adapter to walk the selected history             |
| Raw commit → `CommitFact` | Git commit data becomes the extraction model, including repository context        | Selection and deduplication feed either direct projection or file expansion |
| `FileChangeFact`          | One changed file, its additions/deletions information, and its owning commit fact | File-granularity projection produces a file record                          |
| Projected record          | The built-in output shape, optionally enriched by plugins                         | The sink serializes it to JSONL                                             |
| Candidate checkpoint      | Resolved ref heads that a successful run can return for future extraction         | Main-side execution persists it when configured and eligible                |

Facts are intermediate product values, not serialized output lines. Projection maps them into the
public output shape. File expansion obtains file/blob changes from the adapter and applies the
line-diff eligibility rules; a skipped diff does not by itself remove the file record.
See [output schema](schema.md) for record fields and file-change semantics, and
[plugins](plugins.md) for enrichment contracts. The checkpoint is a separate result of the run;
it does not travel through fact projection or the JSONL sink.

### Preparing, executing, and completing a run

The main process owns invocation, presentation, and durable state coordination. The worker owns
repository work and the extraction pipeline. Progress and diagnostics are sent during execution;
the final result is a separate message. The following steps describe a successful run; failure and
checkpoint boundaries are explained below.

1. **Resolve the invocation on the main side.** Parse arguments and configuration, resolve the
   execution input, and prepare presentation collaborators. Load the prior checkpoint for an
   incremental run when applicable; otherwise pass an empty checkpoint. Worker messages carry
   version-independent values rather than the state file's storage representation.
2. **Prepare the worker.** Select the Git adapter, validate repository access and prior state,
   resolve repository metadata and range input, and construct extraction and output components.
   Load and initialize configured plugins before extraction. Their projector decorates the built-in
   projector.
3. **Plan the requested history.** Planning considers the requested refs and prior checkpoint,
   resolves usable heads, and returns the plans before per-plan extraction begins. The pipeline
   prepares a candidate checkpoint from those resolved heads. Having this candidate does not mean
   output has succeeded or durable state has advanced.
4. **Consume each plan's records.** For each plan in order, connect traversal, commit selection,
   run-wide deduplication, optional file expansion, and projection. Consume the resulting records
   and await each sink write. These connected operations progress together as described below.
   Date filtering skips old commits and continues traversal because graph order is not time order.
5. **Complete output and return the worker result.** The pipeline closes the sink and returns
   counts and the candidate checkpoint after successful extraction and close. Worker-side execution
   completes resource cleanup and returns its result to the main process.
6. **Persist and present on the main side.** For a successful worker result, execution saves the
   checkpoint if a state store is configured and the checkpoint has refs. The application boundary
   then maps the result to presentation and exit behavior.

The rules for range selection, missing refs, exclusions, and checkpoint persistence remain in
[Git traversal](git-traversal.md). This overview explains how those responsibilities fit into a run.

### How consumption drives the pipeline

The connected stages expose `AsyncIterable` values. An iterable represents a source that can
produce a next value when asked; constructing the pipeline is not the same as materializing all
of its values. In `ExtractionPipeline`, the record consumer asks the projector for its next record.
The projector obtains the needed fact from upstream, which may in turn request commits and Git data.
Once a record arrives, the pipeline awaits the sink write before requesting another record.

For example, at commit granularity with no plugins, one pass through the consumer looks like this:

```mermaid
sequenceDiagram
  participant P as Pipeline consumer
  participant M as Projector
  participant C as Selected commit stream
  participant S as JSONL sink
  P->>M: Request next record
  M->>C: Request next accepted commit fact
  Note over C: Walk, filter, and deduplicate as needed
  C-->>M: Commit fact
  M-->>P: Projected record
  P->>S: Write record
  S-->>P: Write completes
  Note over P: Then request the next record
```

Thus, traversal need not finish before projection starts, and projection need not finish before
output starts. A request may consume several upstream values before producing one downstream
value: for example, duplicate or date-filtered commits do not become output records. The current
consumer processes one plan's record stream before moving to the next plan, with a visited set
shared across plans so overlapping history is not emitted again in the same run.

Streaming also does not mean every stage immediately yields each individual item. In the current
file-granularity path, `FileChangeFactExpander` builds one commit's file-change facts into an array
before yielding those facts. If an accepted commit changes three files, its file/blob and eligible
line-diff work completes before the first of those three facts reaches projection. The consumer
then projects and writes the records one at a time, requesting the remaining buffered facts before
the expander proceeds to another commit. A commit with no file changes produces no file records.

Traversal strategies can also buffer candidate node IDs, and adapter operations can perform
internal concurrent I/O. The consumer's await-before-next behavior describes the pipeline boundary;
it is not a claim that all work inside the application is serial or that streaming uses constant
memory. See [traversal performance characteristics](git-traversal.md#performance-characteristics)
for the buffering and retained-state trade-offs.

### Output completion and checkpoint safety

The candidate checkpoint is prepared after planning but returned by the pipeline only after
successful extraction and sink close. The main process owns persistence, using the state layer's
atomic replacement. These are distinct moments: preparing an in-memory candidate, completing
output, and advancing durable state.

The extraction loop attempts sink close in a `finally` block, including when consumption or writing
fails. A failed worker result does not advance the checkpoint. This does not make output and state
one transaction: JSONL already written can remain after failure, and state persistence can fail
after output has completed. Recovery must account for existing output as well as the prior state;
see [state file lifecycle](git-traversal.md#state-file-lifecycle).

### Reading the implementation

Use this route to connect the explanation to code; these links locate the implementation rather
than defining a second set of contracts.

| Question                                                     | Implementation entry                                                                                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who dispatches work and persists the checkpoint?             | [`executeRun` and `executeWorkerRunRequest`](../../src/execution/execute-run.ts)                                                                              |
| How do progress and final results cross the worker boundary? | [`worker-entry.ts`](../../src/execution/worker-entry.ts)                                                                                                      |
| Who plans, connects, consumes, and closes the pipeline?      | [`ExtractionPipeline`](../../src/extraction/extraction-pipeline.ts)                                                                                           |
| How are history boundaries selected?                         | [`RepositoryTraversalPlanner`](../../src/extraction/repository-traversal-planner.ts)                                                                          |
| How do Git commits become selected facts?                    | [`CommitFactExtractor`](../../src/extraction/commit-fact-extractor.ts)                                                                                        |
| How do commits become file-change facts?                     | [`FileChangeFactExpander`](../../src/extraction/file-change-fact-expander.ts)                                                                                 |
| How are facts mapped and enriched?                           | [`BuiltInFactProjector`](../../src/extraction/built-in-fact-projector.ts), [`EnrichingFactProjector`](../../src/plugin-runtime/plugin-enriching-projector.ts) |
| How are JSONL files written and rotated?                     | [`JsonlFileWriter`](../../src/output/jsonl-file-writer.ts)                                                                                                    |

## Cross-cutting concerns

### Diagnostics, progress, and presentation

Diagnostics and progress are presentation-independent values that may cross the worker boundary.
Lower layers report structured information but do not select terminal UI, formatting, or exit
behavior. Presentation owns rendering, and the application boundary performs explicit mappings
between execution and presentation models.

### Profiling and instrumentation

The accepted telemetry target uses OpenTelemetry API contracts directly. Instrumentation is
run-scoped and follows operation ownership: execution owns the total run observation, product stages
own their phase and work measurements, and concrete adapters report implementation work without
adding telemetry to stable product ports. High-frequency work uses metrics rather than creating a
span per commit, file, record, blob, or diff.

Worker-side execution owns an SDK-free session owner and API no-op implementation. Only requested
enabled profiling crosses its guarded lazy import into SDK composition, context management, local
collection and shutdown. The internal backend contract uses type-only imports; product entrypoints
must not eagerly reach SDK/collector/report implementations through barrels or shared chunks.
See [telemetry design](telemetry.md#worker-telemetry-session) for lifecycle and no-op semantics.
Profiling results cross the worker boundary only as an SDK-independent report. Presentation owns
labels, grouping, preferred reading order, and terminal formatting; collectors do not contain
pipeline-specific display knowledge.

`--profile` enables local collection of the normal observation catalog. It does not enable a
different extraction path or a detailed per-item span mode. Local profiling and a possible future
external destination are mutually exclusive; external export is not part of the current redesign.
The complete target contract and its implementation status are documented in
[`telemetry.md`](telemetry.md).

### Plugin extension boundary

Plugins attach at projection, after canonical facts have been extracted. The plugin host decorates
an injected base projector; it does not duplicate base projection or invoke plugins from Git or
output infrastructure. Initialization is a host responsibility and precedes extraction.

This placement preserves the base output model while allowing optional enrichment. The public
contract, compatibility behavior, and examples are documented in [`plugins.md`](plugins.md).

### Public and repository-internal boundaries

Logical architecture does not require repository domains to be independently published. Private
workspace packages enforce source ownership during development, while the public release presents
one `gitlode` runtime and its plugin API. The exact package topology belongs to
[`domain-design.md`](domain-design.md); build and bundling mechanics belong to
[`../contributing/build-test-release.md`](../contributing/build-test-release.md).

## Design decisions and trade-offs

### Adapter boundary over direct library calls

Depending on ports keeps extraction testable and limits the impact of replacing a Git or line-diff
implementation. The cost is explicit contract design, error translation, and adapter maintenance.

### Streaming traversal and writing

Streaming supports repositories with large histories without loading all commits into memory. The
trade-off is graph traversal order rather than chronological output order.

### State write after successful output only

Delaying checkpoint replacement prevents partial runs from advancing durable state. Failed runs
may consequently repeat already completed traversal on retry.

### Session-level deduplication

Deduplicating within one run prevents duplicates when requested refs share history. It does not by
itself eliminate duplicates across independent runs when reachability changes or new branches are
introduced.

### Worker isolation

Repository extraction runs behind a worker boundary so the main process retains ownership of
application lifecycle, presentation, and durable state coordination. This requires explicit,
serializable protocols and keeps storage-document and UI-specific types out of worker contracts.

### Private implementation packages

Repository packages make ownership and dependency direction enforceable without turning those
boundaries into public compatibility promises. The public release bundles private implementation
code, at the cost of maintaining distinct development and release build forms.

## Extensibility

The architecture deliberately leaves the following seams open:

- additional Git and line-diff implementations behind existing ports;
- additional output formats behind the output-sink boundary;
- organization-specific record enrichment through plugins;
- alternative cross-run deduplication and incremental-range policies; and
- changes to progress or presentation without coupling them to execution policy.

## Non-goals

- Chronological ordering guarantees in output line sequence.
- Global deduplication across independent runs.
- Branch metadata embedded into commit objects.
- Public compatibility guarantees for private repository packages.

## Related design documents

- [`domain-design.md`](domain-design.md) — domains, package topology, imports, and enforcement.
- [`git-adapters.md`](git-adapters.md) — Git backend selection and implementation boundaries.
- [`git-traversal.md`](git-traversal.md) — commit DAG traversal design.
- [`plugins.md`](plugins.md) — plugin contract and runtime behavior.
- [`telemetry.md`](telemetry.md) — OpenTelemetry-based instrumentation and local profiling design.
- [`cli.md`](cli.md) — CLI behavior and configuration boundary.
- [`schema.md`](schema.md) — output schema design.
- [`../contributing/build-test-release.md`](../contributing/build-test-release.md) — development,
  test, bundle, and release validation workflow.
