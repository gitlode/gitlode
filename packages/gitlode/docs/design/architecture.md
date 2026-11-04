# gitlode Architecture

## Purpose and scope

Start here for the product's purpose, conceptual processing flow, and the responsibilities and
boundaries that make it work. This document is the canonical architecture overview; it can be read
without first studying the implementation or telemetry.

For the actual run sequence, data transformations, pull-driven control, and code reading routes,
continue to [execution flow](execution-flow.md). Physical package ownership and allowed imports
belong to [domain design](domain-design.md). Detailed behavior contracts remain in the specialized
design documents linked below.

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

Within a successful run, extraction processes each selected commit once across requested refs. At file
granularity, each accepted commit can produce multiple file records. This run-wide deduplication
does not guarantee global deduplication across separate runs; see [Git traversal](git-traversal.md).

## From repository history to JSONL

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
record. At file granularity, the same commit supplies zero or more file-change facts, each paired with that commit's information;
these become file records rather than an additional stream of commit records. Plugins optionally
add enrichment to the built-in records. The output sink serializes each record as one JSON line
and rotates files according to the output configuration.

The main process resolves the invocation and coordinates durable state and presentation. A worker
prepares repository access, plans the requested history, and consumes the extraction pipeline.
Connected stages progress as records are requested; they do not each materialize the whole run.
After output and worker cleanup succeed, the main process can persist the returned checkpoint.

The detailed [execution flow](execution-flow.md) explains the intermediate values, main/worker
sequence, `AsyncIterable` consumption, buffering, and failure boundaries. The next section describes
which parts of the system own this work.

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
presentation data. Execution and presentation do not depend on one another. Lower layers report
structured progress and diagnostics without choosing terminal formatting or exit behavior.

### Execution and composition

Execution owns one run's lifecycle across the main process and worker boundary. `executeRun`
coordinates the main side; `executeWorkerRunRequest` composes and runs the worker side. This layer:

- coordinates state loading, worker dispatch, and successful state replacement;
- constructs concrete repository, line-diff, extraction, output, and plugin components;
- owns run-scoped resource disposal;
- transports presentation-independent diagnostics and progress; and
- translates worker failures into an application-level result.

Execution may know both contracts and concrete implementations because it is the composition
layer. That exception does not grant product domains the same dependency direction. Lower layers
neither discover implementations nor depend back on orchestration.

Worker isolation keeps repository extraction separate from main-side presentation and state
coordination, at the cost of explicit serializable messages and result mappings.

### Product core

The extraction core owns product policy. `ExtractionPipeline` implements the `ExtractionCoordinator`
contract and coordinates the stages below. Together, these components:

- plan traversal for requested refs and incremental ranges through `TraversalPlanner`;
- extract commit facts through `CommitTraversalExtractor` and deduplicate them within a run;
- apply date and exclusion policies without assuming chronological traversal;
- expand commits into file-change facts through `FileChangeExpander`, including line-diff eligibility;
- project canonical facts into records through `FactProjector`;
- coordinate the `OutputSink` lifecycle; and
- return an `ExtractionCheckpoint` candidate only after successful output completion.

For date filtering, old commits are skipped but traversal continues because commit graph order is
not chronological.

### Ports and contracts

Ports define the vocabulary exchanged across architecture boundaries:

- `CommitFact` and `FileChangeFact`, and their corresponding output records represented by `ProjectedRecord`;
- `ExtractionRange`, `ExtractionCheckpoint`, coordinator requests/results, and extraction stage contracts;
- `GitAdapter` for repository access and `GitAdapterError` for typed operational failures;
- `LineDiffCalculator` for line-based diff calculation;
- `OutputSink` for output; and
- plugin initialization and projection contracts.

Contracts expose no concrete backend selection, plugin-host machinery, storage-document version,
or presentation policy. Product policy depends on these ports rather than concrete backends. This
makes extraction independently testable and permits adapter replacement, at the cost of maintaining
contracts, error translation, and adapters.

### Infrastructure and adapters

Infrastructure implements ports and owns technology-specific behavior:

- Git backends resolve refs, traverse commits, and read object data;
- the generic DAG subsystem supplies Git-neutral traversal algorithms below the Git adapter;
- line-diff implementations calculate additions and deletions without owning extraction policy;
- output infrastructure serializes JSONL and rotates files;
- state infrastructure validates and atomically replaces versioned state documents; and
- the plugin host resolves modules, checks compatibility, initializes plugins, and decorates
  projection.

`GitAdapter` implementations yield repository-native file and blob facts. They do not infer rename
semantics or own line-diff eligibility. The extraction core owns size and binary guards before invoking the
`LineDiffCalculator` port. Detailed Git implementation choices are documented in
[`git-adapters.md`](git-adapters.md).

## Design boundaries and trade-offs

### Streaming and successful state advancement

Streaming avoids materializing the repository's entire history as records before writing output.
It does not guarantee constant memory or eliminate buffering inside stages. Graph traversal also
does not provide chronological output order. See [execution flow](execution-flow.md#how-consumption-drives-the-pipeline)
for consumption and buffering, and [Git traversal](git-traversal.md) for traversal guarantees.

Checkpoint persistence remains outside extraction policy and follows successful output completion.
Worker and extraction contracts carry an `ExtractionCheckpoint` rather than a versioned storage
document. Output and state are not one transaction: failures can leave output behind, and retries
can repeat work. The [state lifecycle](git-traversal.md#state-file-lifecycle) owns the persistence
rules; [execution flow](execution-flow.md#output-completion-and-checkpoint-safety) explains their
place in the run.

### Facts and plugin enrichment

Repository-native facts and built-in records belong to the extraction model. Organization-specific
meaning attaches through plugins after extraction, rather than entering Git adapters or core
extraction policy. The plugin host decorates an injected `FactProjector`; it neither duplicates
base projection nor invokes plugins from Git or output infrastructure. Host-owned initialization
precedes extraction. This preserves the base output model while allowing optional enrichment;
see [plugins](plugins.md) for the extension contract.

### Instrumentation boundary

Instrumentation follows operation ownership: execution owns the run, product stages own their
work, and adapters report implementation work without adding telemetry to stable product ports.
OpenTelemetry API contracts are used directly; high-frequency work uses metrics rather than a
span per item. `WorkerTelemetrySession` is the SDK-free session owner for each worker run and selects no-op or enabled collection.

SDK composition and collection stay behind the guarded enabled path. Product entrypoints must not
eagerly load them through barrels or shared chunks. The worker transports an SDK-independent report,
and presentation owns labels and formatting. Profiling observes the normal extraction path.
See [telemetry design](telemetry.md) for the canonical lifecycle, dependency, collection, and report
contracts, including the current local-only destination and its limits.

### Public and repository-internal boundaries

Logical domains need not be separately published. Private workspace packages enforce ownership
while the public release bundles them into one gitlode runtime and its plugin API. This preserves
internal boundaries at the cost of distinct development and release build forms. Private packages
do not promise public compatibility. Package topology belongs to [domain design](domain-design.md);
build and release mechanics belong to [build/test guidance](../contributing/build-test-release.md).

### Extension points

The existing boundaries allow additional Git and line-diff implementations, output formats,
plugin enrichment, and presentation changes without moving their policies into extraction.
Traversal planning and state coordination also provide places to evolve incremental-range and
cross-run deduplication policies. These are extension opportunities, not guarantees of capabilities
already implemented.

## Where to read next

| To understand or change                                                    | Continue with                                                                                |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Actual processing order, intermediate values, pull, buffering, and cleanup | [Execution flow](execution-flow.md)                                                          |
| Domain ownership, package topology, and allowed dependencies               | [Domain design](domain-design.md)                                                            |
| History selection, incremental extraction, and checkpoint policy           | [Git traversal](git-traversal.md)                                                            |
| Concrete Git implementations and internal traversal strategies             | [Git adapters](git-adapters.md), [commit traversal internals](commit-traversal-internals.md) |
| Output fields and serialization                                            | [Output schema](schema.md)                                                                   |
| Extension contracts and plugin behavior                                    | [Plugins](plugins.md)                                                                        |
| Invocation and configuration behavior                                      | [CLI](cli.md), [configuration](configuration.md)                                             |
| Instrumentation, collection, and report contracts                          | [Telemetry](telemetry.md)                                                                    |
| Build, test, bundle, and release validation                                | [Build/test guidance](../contributing/build-test-release.md)                                 |
