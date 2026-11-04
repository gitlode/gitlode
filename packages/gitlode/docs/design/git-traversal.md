# Git Traversal Design

## Purpose

This document is the canonical design contract for how gitlode traverses Git history and applies
differential extraction in the current implementation. Agent-specific entrypoints may summarize or
route to this document, but they must not replace it as the durable traversal source of truth.

The Git traversal contract belongs to `@gitlode/internal-contracts/git`, generic DAG algorithms
belong to `@gitlode/internal-foundation/dag`, and Git-specific traversal policy and adapter
implementation belong to `@gitlode/git-adapters`.

## Why traversal is graph-based

Git history is a DAG, not a single list.

- A commit has parent links, but no branch field.
- A branch is a movable ref that points to one commit.
- The same commit can be reachable from multiple branches.

Therefore, branch extraction means traversing commits reachable from that branch head at run time.

## Adapter-level traversal model

The adapter traverses commits by walking parent links in the commit DAG. The exact yield order is not a stable contract.

High-level steps:

1. Resolve branch ref to a head OID.
2. Select the internal commit traversal strategy.
3. Traverse parent links from the head while applying the optional exclusion boundary.
4. Skip commits already visited or proven excluded.
5. Yield each remaining commit to the extraction policy exactly once.

The selected strategy may establish exclusion eagerly or incrementally, but it must produce the same
reachable-set difference. Strategy selection and internal graph-work trade-offs are documented in
`commit-traversal-internals.md`. This design avoids relying on unsupported exclusion semantics in
high-level library helpers.

## Differential extraction modes

### Full extraction

No state and no manual range options:

- Start at each configured branch head.
- Traverse full reachable history.

Visual:

```mermaid
gitGraph
	commit id: "1"
	commit id: "2"
	commit id: "3"
```

Representative traversal result list:

- `[3, 2, 1]`

### Differential by state file

With `--state`:

- Extraction consumes v2 checkpoints from `refs[]` entries.
- A checkpoint is matched by exact `(ref, refType)` identity.
- The matched `tipOid` is used as `excludeHash`.
- Traversal yields only the set difference: commits reachable from current head but not from `excludeHash`.

Equivalent mental model: `excludeHash..currentHead`.

Visual:

```mermaid
gitGraph
	commit id: "1"
	commit id: "2"
	commit id: "3"
	branch feature
	checkout feature
	commit id: "A"
	commit id: "B"
	commit id: "C"
	checkout main
	merge feature
	commit id: "5"
```

Interpretation for state-based differential:

- Assume `excludeHash = 3` from the previous run.
- Let `M` denote the merge commit created by `merge feature`.
- Newly included set is `{5, M, C, B, A}`.
- Already processed set is `{3, 2, 1}`.
- Representative traversal result list for this differential run: `[5, M, C, B, A]`

### Differential by commit object ID (OID) or ref

With `--since-ref`:

- CLI resolves the ref (tag, branch name, or full commit OID) to a commit OID via `resolveRef()`.
- Extraction passes the resolved OID as `excludeHash`.

Example traversal result list:

- Uses the same traversal behavior as state-based differential.
- For the visual above with `--since-ref 3` (or a tag pointing to commit 3), one representative result is `[5, M, C, B, A]`.

Current runtime support is limited to repositories using the `sha1` object format. The object
format gate runs before traversal planning/state-boundary consumption. Unsupported formats fail
fast with:
`Unsupported repository object format: <format>. Supported formats: sha1.`

### Differential by date

With `--since-date`:

- Extraction traverses without `excludeHash`.
- Extraction filters yielded commits by committer timestamp.

Important behavior:

- Filtering uses `continue`, not `break`.
- Old commits are skipped, but traversal continues.

Reason: graph traversal order is not chronological, especially around merges. Early stop would miss newer commits reachable through another path.

Visual:

```mermaid
gitGraph
	commit id: "old-1"
	commit id: "old-2"
	branch hotfix
	checkout hotfix
	commit id: "new-h1"
	checkout main
	commit id: "new-m1"
	merge hotfix
	commit id: "new-m2"
```

Interpretation for date-based filtering:

- Commits older than the boundary are skipped.
- Traversal still continues so `new-h1`, `new-m1`, and `new-m2` are not missed.
- Let `M` denote the merge commit created by `merge hotfix`.
- Representative traversal list before date filtering: `[new-m2, M, new-m1, new-h1, old-2, old-1]`
- Representative output list after date filtering: `[new-m2, M, new-m1, new-h1]`

## Merge handling and exclusion correctness

Exclusion must operate on reachability, not simple encounter order.

If previous state is commit `3` and current head is `5` in a merged DAG, correct output includes commits added through both first-parent and merged branches after `3`.

The traversal strategy must account for the full set reachable from `excludeHash`, whether it
collects that set eagerly or proves exclusion incrementally. This correctly excludes prior history
while preserving new merged commits.

## Deduplication strategy

### Within one run

Extraction keeps a global `visited` set across all configured branches.

Outcome:

- Shared history is written once, even if reachable from multiple branch heads in the same execution.

### Across runs

When a new branch is added to `--ref` in an incremental run, gitlode automatically deduplicates
against prior runs using **merge base computation**.

**Repository topology used in the examples below:**

```mermaid
gitGraph
	commit id: "1"
	commit id: "2"
	branch release
	checkout release
	commit id: "4"
	commit id: "5"
	checkout main
	branch develop
	checkout develop
	commit id: "A"
	commit id: "B"
	checkout main
	commit id: "3"
```

Both `release` and `develop` branch from commit `2`. `release` and `main` advance independently
afterward; `develop` is the branch being added in Run 2.

**Why naive full traversal produces duplicates:**

- Run 1 uses `--ref main --ref release`.
- Run 1 output (session-deduplicated): `[3, 2, 1, 5, 4]`. State: `{ main: "3", release: "5" }`.
- Run 2 uses `--ref main --ref release --ref develop`.
- For `main`: differential from state OID `"3"` → no new commits in this example.
- For `release`: differential from state OID `"5"` → no new commits in this example.
- For `develop`: no prior state → without deduplication, full traversal yields `[B, A, 2, 1]`.
- Commits `2, 1` would be duplicated.

**How merge base deduplication prevents this:**

Before the per-ref traversal loop, gitlode identifies new branch refs (present in `--ref` args
but absent from state for the same `(ref, refType)` identity). If state already contains at least
one branch checkpoint, gitlode calls `adapter.findMergeBase()` with branch `tipOid` values from
state as `oids`. The returned OID is used as `excludeHash` for new branch refs only.

For the scenario above:

- `develop` is new. Existing state HEADs: `["3", "5"]` (from `{ main: "3", release: "5" }`).
- `findMergeBase(["3", "5"])` = commit `"2"` — the deepest common ancestor of `main` and `release`.
- `develop` traversal with `excludeHash = "2"` → yields only `[B, A]`. No duplicates. ✅

**Algorithm (pre-loop step):**

1. Identify new branches: present in `config.branches` but absent from `stateMap`.
2. If new branches exist and `stateMap.size > 0`:
   - Collect `existingHeads`: the `lastCommitHash` values from `stateMap` (the prior-run HEADs,
     not current HEADs — consistent with how existing branches use state values, and avoids extra
     `resolveRef()` calls).
   - Call `adapter.findMergeBase(repoPath, existingHeads)`.
   - If result is non-null: use as `excludeHash` for all new branches.
   - If result is `null` (no common ancestor): fall back to full traversal for those branches.
3. If `stateMap.size === 0` (first incremental run): no existing HEADs to compute against; all
   branches are fully extracted. This is the expected initialization behavior.

**Note:** only one merge base is computed regardless of how many new branches are added.
`findMergeBase` receives all existing HEADs at once; the result is the deepest common ancestor
across all of them, and the same `excludeHash` applies to every new branch.

**Fallback — no common ancestor:**

If `findMergeBase` returns `null` (e.g. an orphan branch with detached history), gitlode falls
back to full traversal for the new branch. Duplicate commits may appear in the output.

Recovery: discard prior output and re-run with `--mode snapshot` across all branches, then resume
incremental extraction.

## State file lifecycle

State persistence and extraction checkpoint policy have separate owners.

Read phase (`state` and the execution boundary):

- Parse state JSON.
- Validate version (`2` only for incremental mode).
- Validate repository identity with resolved absolute paths.
- Validate each `refs[]` entry (`refType`, `tipOid`).

Write phase (Extraction produces checkpoints; the execution boundary persists them):

- After planning, extraction prepares a version-independent candidate checkpoint from successfully
  resolved ref heads. It remains in memory while records are processed.
- Extraction returns that candidate only after output writing and sink close succeed.
- After a successful worker result, main-side execution persists the checkpoint when a state store
  is configured and the candidate contains refs. The state layer maps it to the v2 storage document.
- Write the new state to a temporary file, then rename it to the target path atomically.

This prevents state advancement on partial output failures. Output files and state replacement are
not one transaction: partial output can remain after an extraction failure, and state writing can
fail after output succeeds. See the [runtime flow](architecture.md#end-to-end-runtime-flow) for the
main/worker responsibilities and the record-consumption loop.

## Ordering guarantees

Current guarantees:

- Branch traversal follows CLI branch order.
- Commits from one branch are processed before the next branch starts.

Non-guarantees:

- JSONL line order is not chronological.
- Consumers must sort by timestamp downstream when chronological order is required.

## Error and recovery behavior

- Missing requested ref: warn and skip that ref.
- Missing old state boundary commit: warn and fall back to full traversal for that ref.
- Static refs (`commit-oid`, `tag-annotated`) emit an informational warning when state tracking is active because future deltas are usually empty unless the target changes.
- Non-repository path: fail fast during validation.

This approach prioritizes successful extraction with explicit warnings in recoverable scenarios.

## Performance characteristics

- Traversal exposes an async iterable, but a strategy may buffer candidate node IDs until exclusion
  decisions are final. Memory usage scales with frontier, visited/exclusion, certificate, and
  candidate-result state rather than with materialized commit objects alone.
- Exclusion reasoning can be expensive for large histories when a strategy must walk deep prior
  history or fall back to collecting the full excluded reachable set.
- Session deduplication memory scales with number of unique traversed commits.

## Future enhancement candidates

- Progress and summary reporting tied to traversal counters.
- Heuristics to reduce exclusion set walk cost for very large repositories.

## References

- `packages/gitlode/docs/design/architecture.md`
- `packages/gitlode/docs/design/commit-traversal-internals.md`
- `src/extraction/repository-traversal-planner.ts`
- `src/extraction/commit-fact-extractor.ts`
- `src/extraction/extraction-pipeline.ts`
- `packages/git-adapters/src/git-impl/isomorphic-git-adapter.ts`
