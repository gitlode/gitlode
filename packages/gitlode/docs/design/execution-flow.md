# gitlode Execution Flow

## Purpose and scope

This document explains how a gitlode run transforms data and makes progress through the current
implementation. Start with the [architecture overview](architecture.md) for the product's purpose,
conceptual repository-to-JSONL flow, and responsibility boundaries.

Here, the data model comes first, followed by the main/worker sequence and the control that drives
connected `AsyncIterable` stages. The conceptual flow is not a batch schedule: upstream work,
projection, and output can progress within the same record-consumption loop. Telemetry knowledge
is not required to follow this explanation.

This document owns the cross-component execution explanation. Detailed traversal and checkpoint
policy remain in [Git traversal](git-traversal.md), output fields in [output schema](schema.md), and plugin
behavior in [plugins](plugins.md). Links to source at the end provide a route from this explanation
to the implementation.

## How the data changes

| Value                            | Meaning in the run                                                                 | Next use                                                                    |
| -------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Requested ref                    | A user-selected name or object ID that selects a history head                      | Planning resolves its identity and head and chooses an exclusion boundary   |
| `TraversalPlan`                  | A resolved head, ref identity, and optional excluded history boundary              | `CommitTraversalExtractor` asks `GitAdapter` to walk the selected history   |
| Raw commit → `CommitFact`        | Git commit data becomes the extraction model, including repository context         | Selection and deduplication feed either direct projection or file expansion |
| `FileChangeFact`                 | One changed file, its additions/deletions information, and its owning `CommitFact` | File-granularity projection produces a file record                          |
| `ProjectedRecord`                | The built-in output shape, optionally enriched by plugins                          | The configured `OutputSink` serializes it to JSONL                          |
| `ExtractionCheckpoint` candidate | Resolved ref heads that a successful run can return for future extraction          | Main-side execution persists it when configured and eligible                |

Facts are intermediate product values, not serialized output lines. Projection maps them into the
public output shape. `FileChangeExpander` obtains file/blob changes through `GitAdapter` and applies the
line-diff eligibility rules; a skipped diff does not by itself remove the file record.
See [output schema](schema.md) for record fields and file-change semantics, and
[plugins](plugins.md) for enrichment contracts. The checkpoint is a separate result of the run;
it does not travel through fact projection or the JSONL sink.

## Preparing, executing, and completing a run

The main process owns invocation, presentation, and durable state coordination. The worker owns
repository work and `ExtractionPipeline`. `executeRun` coordinates the main side, and
`executeWorkerRunRequest` composes and runs the worker side. Progress and diagnostics are sent during execution;
the final result is a separate message. The following steps describe a successful run; failure and
checkpoint boundaries are explained below.

1. **Resolve the invocation on the main side.** Parse arguments and configuration, resolve the
   execution input, and prepare presentation collaborators. Load the prior checkpoint for an
   incremental run when applicable; otherwise pass an empty checkpoint. Worker messages carry
   version-independent values rather than the state file's storage representation.
2. **Prepare the worker.** Select a `GitAdapter` implementation, validate repository access and prior state,
   resolve repository metadata and range input, and construct extraction and output components.
   Load and initialize configured plugins before extraction. The resulting `FactProjector` decorates built-in projection.
3. **Plan the requested history.** `TraversalPlanner` considers the requested refs and prior checkpoint,
   resolves usable heads, and returns the plans before per-plan extraction begins. `ExtractionPipeline`
   prepares an `ExtractionCheckpoint` candidate from those resolved heads. Having this candidate does not mean
   output has succeeded or durable state has advanced.
4. **Consume each plan's records.** For each plan in order, connect traversal, commit selection,
   run-wide deduplication, optional file expansion, and projection. Consume the resulting records
   and await each sink write. These connected operations progress together as described below.
   Date filtering skips old commits and continues traversal because graph order is not time order.
5. **Complete output and return the worker result.** `ExtractionPipeline` closes its `OutputSink` and returns
   counts and the candidate checkpoint after successful extraction and close. Worker-side execution
   completes resource cleanup and returns its result to the main process.
6. **Persist and present on the main side.** For a successful worker result, execution saves the
   checkpoint if a state store is configured and the checkpoint has refs. The application boundary
   then maps the result to presentation and exit behavior.

The rules for range selection, missing refs, exclusions, and checkpoint persistence remain in
[Git traversal](git-traversal.md). This overview explains how those responsibilities fit into a run.

## How consumption drives the pipeline

The connected stages expose `AsyncIterable` values. An iterable represents a source that can
produce a next value when asked; constructing the pipeline is not the same as materializing all
of its values. In `ExtractionPipeline`, the record consumer asks its `FactProjector` for the next `ProjectedRecord`.
The `FactProjector` obtains the needed fact from upstream, which may in turn request commits and Git data.
Once a record arrives, `ExtractionPipeline` awaits `OutputSink.write` before requesting another record.

For example, at commit granularity with no plugins, one pass through the consumer looks like this:

```mermaid
sequenceDiagram
  participant P as ExtractionPipeline
  participant M as FactProjector
  participant C as Selected commit stream
  participant S as OutputSink
  P->>M: Request next record
  M->>C: Request next accepted commit fact
  Note over C: Walk, filter, and deduplicate as needed
  C-->>M: CommitFact
  M-->>P: ProjectedRecord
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
file-granularity path, the `FileChangeExpander` implementation builds one commit's `FileChangeFact`
values into an array before yielding those facts. If an accepted commit changes three files, its file/blob and eligible
line-diff work completes before the first of those three facts reaches projection. The consumer
then projects and writes the records one at a time, requesting the remaining buffered facts before
the expander proceeds to another commit. A commit with no file changes produces no file records.

Traversal strategies can also buffer candidate node IDs, and adapter operations can perform
internal concurrent I/O. The consumer's await-before-next behavior describes the pipeline boundary;
it is not a claim that all work inside the application is serial or that streaming uses constant
memory. See [traversal performance characteristics](git-traversal.md#performance-characteristics)
for the buffering and retained-state trade-offs.

## Output completion and checkpoint safety

The `ExtractionCheckpoint` candidate is prepared after planning but returned by `ExtractionPipeline` only after
successful extraction and sink close. The main process owns persistence, using the state layer's
atomic replacement. These are distinct moments: preparing an in-memory candidate, completing
output, and advancing durable state.

The extraction loop attempts `OutputSink.close` in a `finally` block, including when consumption or writing
fails. A failed worker result does not advance the checkpoint. This does not make output and state
one transaction: JSONL already written can remain after failure, and state persistence can fail
after output has completed. Recovery must account for existing output as well as the prior state;
see [state file lifecycle](git-traversal.md#state-file-lifecycle).

## Reading the implementation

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
