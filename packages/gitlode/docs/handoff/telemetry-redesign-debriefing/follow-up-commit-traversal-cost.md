# Investigating commit reads and traversal time

## The decision

Suppose two successful commit-granularity runs with `isomorphic-git` accept the same number of
commits, but the second reports a longer total for `gitlode.git.commit.walk`. Should a developer
investigate commit access, the graph algorithm, or the code consuming the walk first?

This is an illustrative question for C2 of the telemetry redesign debriefing. It draws on the
v0.13.0 implementation at `90512564d76490088ecc99da7596128df1c45a2c`. The code and tests show
a limit on what can be inferred. How often it impedes a real investigation remains unknown.
Recheck the question and the implementation when work begins. A useful outcome could be a way
to diagnose the case with existing tools.

## Reading the evidence

First check [measurement availability](../../profiling.md#available-evidence) and whether the
[runs are comparable](../../profiling.md#comparing-runs). Keep the repository snapshot, refs,
range, checkpoint input, adapter, and extraction settings aligned. Record the revision, environment,
cache conditions, and output volume. Compare the number of walk calls as well as their total
duration. A run can include several walks. The [profile](../../design/telemetry-runtime.md#retained-measurements)
groups commit reads by adapter, object type, and purpose. It cannot attribute them to one
particular walk. Use the [traversal guide](../../profiling.md#traversal-work) to interpret
the counters across each run. Check the [recording boundaries](#checking-existing-observations)
before relying on a missing count or a strategy attribute.

| Question                                                        | Evidence to compare                                                                                                                              | What could change the next step                                                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Did the adapter yield more commits for the same accepted count? | Compare `gitlode.git.commit.yielded` with `gitlode.extraction.commit.accepted`.                                                                  | Date filtering and cross-ref deduplication can separate these counts. Check the selected history and plans before attributing extra work to slow reads. |
| Did graph work change?                                          | Check processed steps, successor expansions by role, and fallback in the [DAG metrics](../../design/telemetry-instrumentation.md#dag-traversal). | More expansions or an exclusion fallback can point to additional graph work. An expansion can reuse a cached commit.                                    |
| Did the walks perform more backend reads?                       | For object type `commit`, compare `gitlode.git.object.cache.lookup`, `gitlode.git.object.cache.hit`, and `gitlode.git.object.read` by purpose.   | A shift in reuse or completed reads can explain a change in work volume. The profile has no corresponding commit-read duration.                         |

### One cache, two purposes

In [the isomorphic-git adapter](../../../../git-adapters/src/git-impl/isomorphic-git-adapter.ts),
each walk creates a `CommitTopologyAdapter`. Its `getSuccessors` reads a commit for `topology`
to find parents. `commitObjectsFromOids` requests a commit for `materialize` to return a
`RawCommit` for a selected ID. Either request can reuse the same per-walk cache.
On a miss, the adapter records a completed read after `git.readCommit` and conversion by
`toRawCommit` succeed. A hit or failed read contributes no completed read.

The [three-commit cache test](../../../../git-adapters/test/git-impl/git-adapter-failure-partial-matrix.test.ts)
illustrates why the distinction matters. The walk makes six lookups. Three materialization
requests read from the backend and three topology requests hit the cache. The mix depends on
traversal order and the selected history. Even with the same counts, reads could take longer.

### Time inside the walk

The [DAG stream](../../../../git-adapters/src/git-impl/telemetry/dag-metric-recorder.ts) yields
IDs to the adapter, which yields commits to extraction. Both `gitlode.dag.traversal` and
`gitlode.git.commit.walk` stay open between iterator calls. The
[pipeline](../../../src/extraction/extraction-pipeline.ts) awaits an output write before asking
for the next record. A slower write alone can lengthen both spans.

Compare the narrower mapping, plugin, and write measurements where applicable. For example,
if work counts and output bytes are stable while write durations rise, investigate the sink
first. The [stream intervals overlap](../../design/telemetry-instrumentation.md#understanding-stream-duration).
Subtracting their totals cannot isolate graph computation. Dividing total walk time by the
number of completed reads cannot recover average read latency either. Grouping spans differently
would still leave the read boundary unmeasured. In v0.12.0 (`76b124e`), `gitlode.traversal.process_commit`
wrapped `processRawCommit` in `CommitFactExtractor.traverseBranch` after the adapter had
already supplied the commit. Restoring that span would still miss read time.

### Git CLI uses a different path

[Git CLI](../../../../git-adapters/src/git-impl/git-cli-adapter.ts) streams `rev-list` into
`cat-file --batch`. On normal exhaustion the two [command spans](../../design/git-adapters.md#profiling-and-troubleshooting)
end together after stream consumption, pipe completion and both process exits. Adding their
durations counts overlapping time twice. The
[metric catalog](../../design/telemetry-catalog/metrics.yaml) specifies a read for a validated
commit batch response before parsing and a yield only after parsing succeeds.
At the revision examined, `GitCliAdapter.walkCommits` never calls `recordCommitObjectRead`
and calls `recordCommitYielded` before [parsing](../../../../git-adapters/src/git-impl/git-cli-commit-parser.ts).

The [adapter test](../../../../git-adapters/test/git-impl/git-adapter-metric-owner.test.ts)
consumes one commit and closes the iterator early. It expects one yield, no cache increments,
and only a blob read from the subsequent file-change operation.

In a development check at `6758e51`, we used
[`createGitCliAdapterForTesting`](../../../../git-adapters/test/git-impl/git-cli-fault-injection.test.ts)
to simulate one batch response per walk. We checked which commit counters incremented
and whether the iterator delivered a commit.

| Simulated input                              | Recorded increments | Expected by the catalog | Iterator result       |
| -------------------------------------------- | ------------------- | ----------------------- | --------------------- |
| Valid commit                                 | Yield only          | Read and yield          | One commit            |
| Complete response, missing committer header  | Yield only          | Read only               | Parse error           |
| Valid body without the final batch delimiter | None                | None                    | Truncated batch error |

Recheck both recording points before comparing adapters. A missing commit-read row leaves
the amount of work unknown.

## Choosing the next investigation

Start with one case where uncertainty would change a code decision. If existing counters and
downstream measurements already direct the investigation, use them. For an isolated case,
a CPU profile can locate expensive graph or parsing work. Waiting on storage or a consumer may
require elapsed-time evidence. Consider recurring instrumentation only if the distinction matters
often enough to justify recording it on a hot path.

- **Cost of a read.** A local probe could time cache misses by purpose. Decide whether the question
  covers the library call alone or also conversion and cache insertion. Elapsed time around an
  awaited library call can include waiting and parsing, so it cannot identify disk time alone.
- **Time spent advancing the walk.** Choose which iterator the consumer drives. Timing a DAG
  `next()` can include awaited topology reads. Timing the adapter's `next()` can also include
  materializing a commit. Either can exclude pauses between requests while still including waits
  inside a request. Specify how startup, exhaustion, cancellation, and cleanup count before calling
  any such quantity “active traversal time”. Neither interval measures exclusive CPU time.

## Checking a proposed change

Try to distinguish two controlled cases on the same small history. In one, delay a backend read
on a cache miss. In the other, pause the consumer after a yield. Keep the work counts and output
fixed. A read measurement should respond to the first delay. A measurement of time advancing the
iterator should exclude the second. Check the chosen boundary with a controllable clock where
possible. These cases test interpretation. Real workload costs need
[separate evidence](../../contributing/build-test-release.md#empirical-comparisons).

If a product change proves worthwhile, use the [observation guide](../../design/telemetry-development.md#changing-observations).
Keep Git-specific recording with the adapter and the generic DAG independent of Git and OpenTelemetry.
Keep telemetry parameters out of product ports such as `GitAdapter`. For repeated reads, one
option is a duration histogram with bounded dimensions such as purpose. Keep IDs and paths out
of dimensions. Define how hits, misses, and failures contribute. Preserve valid counts on
[clock failure](../../design/telemetry-instrumentation.md#duration-measurement) and average
only over recorded duration samples.

Check [recording](../../../../git-adapters/src/git-impl/telemetry/git-metric-recorder.ts),
[DAG completion and partial work](../../../../git-adapters/test/git-impl/dag-telemetry-binding.test.ts),
and [iterator behavior](../../../../internal-foundation/test/otel-support/async-iterable.test.ts)
where affected. Follow the [verification guide](../../design/telemetry-verification.md) through
collection and display, disabled execution, and extraction equivalence. Compare overhead on a
representative workload before recommending permanent instrumentation.

## Checking existing observations

The two adapter discrepancies below are a separate development task. Decide how to address
them before the v0.13.0 release decision. The timing of any fix remains open. Neither check depends
on adding duration measurements. Reproduce them at the target revision and reconcile the
recording contracts, owners and tests together. Preserve commit membership, error identity
and iterator cleanup.

- **Git CLI.** Repeat the [batch response check](#git-cli-uses-a-different-path) and inspect
  the counter attributes. Keep commit reads separate from blob reads. Check both full
  consumption and early iterator closure.
- **Isomorphic Git.** The catalog places a lookup immediately before the cache query.
  [`readCommit`](../../../../git-adapters/src/git-impl/isomorphic-git-adapter.ts) calls
  `cache.get` first. The [recorder](../../../../git-adapters/src/git-impl/telemetry/git-metric-recorder.ts)
  takes the hit or miss as input. Ordinary counts agree. Trace call order as well as totals.

### Related recording questions

The following findings may warrant investigation alongside the adapter discrepancies.

- **Interrupted exclusion.** The catalog includes partial work in `gitlode.dag.node.excluded`.
  [Eager collection and certified-lazy fallback](../../../../internal-foundation/src/dag/traversal.ts)
  pass the size to the observer only after the full set is built. In a development check at
  `ff1ba35`, we used a disconnected include head and a two-node exclude chain. Both paths
  recorded two excluded nodes on success. When `getSuccessors` threw for the parent, both
  retained steps, expansions and error completion but emitted no excluded count.
  Check the [Git binding](../../../../git-adapters/src/git-impl/telemetry/dag-metric-recorder.ts)
  with the same graph and a failure during collection.
- **DAG attributes.** Compare the conditions in the [span catalog](../../design/telemetry-catalog/spans.yaml)
  with the [binding tests](../../../../git-adapters/test/git-impl/dag-telemetry-binding.test.ts).
  The catalog associates certification with certified-lazy walks with exclusion and termination
  reason with phase-certified walks. Even without exclusion, both strategies emitted
  `certified` and `frontier-exhausted` in the development check. Verify when each attribute
  should be present before using it to infer which algorithm ran.
- **Git version.** The [version check](../../../../git-adapters/src/git-impl/git-cli-adapter.ts)
  extracts the numeric part or uses `unknown`. The [run span](../../../src/execution/execute-run.ts)
  receives the trimmed command output. Check both against the
  [attribute policy](../../design/telemetry-catalog/attributes.yaml) and
  [execution tests](../../../test/execution/execute-run.test.ts) before assuming a common format.
