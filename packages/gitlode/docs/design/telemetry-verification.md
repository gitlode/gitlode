# Telemetry Verification

This guide explains how to verify telemetry changes: whether measurements describe the intended
work, whether collection represents them correctly, and whether profiling leaves application
behavior intact. It connects those questions to test layers and the limits of their evidence.
The [verification catalog](telemetry-catalog/verification.yaml) holds the detailed cases and
required evidence. Observation semantics
remain canonical in the [instrumentation contract](telemetry-instrumentation.md) and its
[observation catalogs](telemetry-instrumentation.md#observation-catalog-rules). Collection and report
semantics are defined in the [runtime contract](telemetry-runtime.md).

## Reading this document

Start with the verification goals and the test-layer overview. The remaining sections provide
the detailed checks for each responsibility. When continuing a change from the
[development guide](telemetry-development.md), use the question below to enter directly:

| Question                                                    | Read                                                                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Are the right values recorded at the right moment?          | [Recorders and composition](#recorders-and-composition) and [operation-owner integration](#operation-owner-integration) |
| Are collected values and missing data represented honestly? | [Collection and report evidence](#collection-and-report-evidence) and [bounded collection](#bounded-collection)         |
| Can a telemetry failure affect extraction or cleanup?       | [Failure injection](#failure-injection)                                                                                 |
| Does enabling profiling change extraction results?          | [Enabled/disabled equivalence](#profile-disabled-and-profile-enabled-equivalence)                                       |
| Does the CLI preserve report meaning?                       | [Presentation verification](#presentation-verification)                                                                 |
| Does the packaged application preserve the SDK boundary?    | [Release SDK boundary execution](#release-sdk-boundary-execution)                                                       |

Commands and repository-wide gates belong to the [build guide](../contributing/build-test-release.md).
This document explains what the checks establish; it does not replace those execution instructions.

## Verification goals

Three guarantees require separate evidence:

- Recording semantics: the observation has the cataloged identity, owner, recording boundary,
  and outcome meaning.
- Report integrity: usable measurements survive aggregation and transport, while missing or
  invalid data is represented without inventing values or overstating certainty.
- Application isolation: enabling telemetry or encountering a telemetry failure does not change
  extraction results, checkpoint behavior, or the application's error handling.

A correct recorder alone cannot prove that its owner calls it at the right time. A successful
extraction alone cannot prove that a profile was collected. Tests therefore exercise both each
responsibility and the connections between them. Tests fix
identity, ownership, hierarchy, counts, attributes, outcomes, report invariants, and deterministic
ordering. They do not fix measured wall-clock durations or incidental terminal layout.

Duration assertions use finite nonnegative values and aggregation invariants. Exact duration values
are permitted only in focused [domain recorder](telemetry.md#domain-recorders-connect-operations-to-metrics)
tests with an injected clock.

## Test layers

Each layer answers a different question. Use the affected contract to select coverage, retaining
the repository's required gates. Passing a narrower layer does not substitute for evidence at the
boundaries changed by the implementation.

| Layer                              | Evidence it supplies                                               | What it does not establish alone                 |
| ---------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ |
| Catalog and metadata               | Agreement on names, units, attributes, and declared policies       | Correct production recording points              |
| Helpers and recorders              | Lifecycle rules and deterministic recording behavior               | Correct owner calls or active/no-op composition  |
| Operation owners                   | Recording through the actual product control flow                  | SDK aggregation and packaged behavior            |
| Collection and report consumers    | Retention, availability, diagnostics, and validated report meaning | Extraction equivalence or end-to-end timing      |
| Worker and application integration | Composition, cleanup, transport, and product results               | Emitted dependency closure and installed loading |
| Installed package                  | Actual CLI/worker behavior and lazy asset loading                  | Performance across unmeasured workloads          |

### Catalog agreement

Catalog contract tests compare implementation metadata against the YAML design contracts without
loading YAML in production. They reject missing or duplicate observations, invalid attribute
references, metadata drift, view omissions, and reintroduction of observations explicitly removed
by the catalog. The [catalog test](../../test/telemetry/catalog-contract.test.ts) is the entry point.

### Helpers and context

These tests establish that recording wrappers preserve the operation they surround, including
asynchronous control flow. The foundation tests use API fakes; application tests separately check
the SDK connection.

Low-level OTel helper tests live with `internal-foundation/otel-support` and use fake API objects so
the foundation package does not gain SDK dependencies. Their test context manager must preserve
active context across at least one awaited continuation; checking only the synchronous prefix of an
async callback is insufficient. Contract-package tests separately prove that the thin gitlode
async-iterable binding records the accepted completion attribute and values. Application-package
integration tests exercise real provider and async-context behavior. Async-iterable mechanism tests
cover every terminal path and exactly-once ending.

### Recorders and composition

Recorder tests isolate what gets recorded from when product code invokes recording. Composition
tests then establish that the real worker selects those recorders, or their no-op counterparts,
for the requested mode.

Each domain recorder is tested through a fake `Meter` and injected clock. Metadata coverage alone is
insufficient: every accepted metric needs an owner test for its recording point, values, attributes,
outcome mapping, zero policy, and partial-work semantics. Instrument creation tests verify the exact
cataloged name, description, unit, and histogram bucket advice.

Compound-recorder tests distinguish first completion from duration availability. They prove that a
clock failure omits only the duration sample, preserves valid non-duration sibling observations,
and does not permit a repeated completion to record any signal again. An enabled start whose clock
read fails must still acquire terminal ownership exactly once. File-change expansion tests require a
size, including zero, for success and no size for failure. Invalid numeric inputs are tested per
signal so that an invalid value cannot enter an instrument or suppress valid sibling observations.

Every no-op recorder family is exercised directly. These tests prove that disabled telemetry creates
no instruments, reads no clock, and needs no per-operation timing-token allocation. Direct recorder
tests do not prove correct production composition: actual disabled and initialization-degraded worker
paths must also verify the selected recorder/DAG objects and connected timing behavior. The evidence
must detect an active selection even for non-timing output/DAG bindings and both built-in projector
construction paths. Preserve enabled recording, application results, JSONL, checkpoints, plugin
behavior and initialization warnings while testing these paths.

For example, the output-write recorder must count a successful write even when its duration cannot
be measured. With an injected clock, test that the success counter advances, the invalid duration
is omitted, and a repeated completion changes neither. Then exercise the pipeline's actual write
path to verify that it completes recording after the awaited sink call, with the right outcome.
Finally, composition coverage checks that disabled or degraded execution selects the no-op recorder.
These checks protect different failure modes; the recorder test cannot detect a misplaced call site.
The [recorder tests](../../test/telemetry/domain-metric-recorders.test.ts),
[execution composition tests](../../test/execution/execute-run.test.ts), and
[worker session boundary tests](../../test/telemetry/worker-telemetry-boundary.test.ts) provide
starting points for these separate responsibilities.

### Collection and report evidence

These checks establish whether consumers can rely on the report, including a partial report.
They must examine both retained values and the evidence describing their limitations. An assertion
that a report merely exists would miss incorrect availability, loss attribution, or zero values.

Collector and report tests cover bounded span aggregation, metric conversion, reducer behavior,
canonical sorting, signal status, structured cloning, and invalid aggregation. Completed span
objects and raw histogram samples must not be retained.

The active schema-v2 contract and runtime use literal cases for typed target
canonicalization, independently validated identity components, exact/discarded/not-applicable
attribute selectors, per-kind fields/effects/coverage, quantity merge uncertainty, safe saturation,
15+1 issue retention, escaped 4096-code-unit detail broadening, numeric availability, and the fixed
fallback. Runtime tests inject a real normal builder-body failure after partial work, prove a single
builder invocation, exercise broken diagnostic snapshots and simultaneous shutdown failures, and
verify cached finalization, application-result identity, normal worker/application transport and the
ordinary presentation path. Presentation and repository evaluators separately distinguish observed
zero from unavailable numeric fields, partial/unavailable status, reserved summaries and fixed
fallback provenance.

Mixed valid/invalid Span duration tests run both input orders through the real processor, report
builder and presentation/tooling bridges. They preserve retained total/maximum, suppress the average,
disclose omitted contributions after diagnostic compaction, reject all-invalid defaults as observed
zero and retain a genuine zero-duration contribution. Report-builder isolation separately covers
throwing first/middle values and iterator failure, including honest exact versus unknown loss.

Repository-consumer fixtures include complete normal, partial and fixed-fallback reports plus
compacted producer output, missing required fields, invalid field masks and malformed reserved
summaries. Relationship cases reject unavailable signals with values, unexplained partial or
unavailable status, delivery effect/provenance mismatches, target/coverage/affected-field kind
contradictions and summary-association bypasses. Legal empty signals, broad or multi-kind targets,
detail loss, lifecycle-only notices and mixed-duration retained totals remain accepted. Acceptance
is based on complete shared-contract normalization before measurement extraction. An actual
worker-thread entry/client test injects an invoked builder-body failure through an internal-only seam
and verifies fallback serialization, ordinary result routing, application-result equivalence and
finite cleanup.

Diagnostic coverage also compares lifecycle-only and confirmed whole-signal-loss evidence before and
after detailed-record compaction, rejects status/value contradictions without discarding retained
values, distinguishes exact safe-integer boundaries from actual saturation, and routes explicitly
malformed counts and detail-loss masks to invalid-aggregation evidence. A 100,000-entry duplicate-kind
probe counts indexed reads before diagnostic identity construction; the normalizer must reject it by
the fixed kind-universe cardinality without input-proportional traversal. This bounds accumulator
preprocessing after the caller supplies the array, not the caller's cost to allocate or populate that
untrusted input.

Start with the [local collection tests](../../test/telemetry/local-collection.test.ts),
[report contract tests](../../../internal-contracts/test/telemetry/profile-report-active.test.ts),
and [worker fallback transport test](../../test/execution/worker-profile-fallback-transport.test.ts).
The transport test checks that fallback data survives the real worker boundary; it complements
local builder tests rather than replacing them.

## Bounded collection

Limits are useful only if excess data leaves both the application and the remaining evidence usable.
Boundary tests check that retention stops where intended and that the report discloses what was lost.

Every collection limit is tested immediately below, at, and above its boundary. Bounded streaming
collectors retain the first values they accept and summarize later excess. Canonical sorting applies
to retained output; implementations are not required to replace retained entries to select the
lexicographically smallest set after concurrent completion.

Overflow must remain non-throwing, bounded, visible through the accepted report fields and
diagnostics, and irrelevant to the application result. It must not create synthetic span or metric
identities.

## Failure injection

Force failures at lifecycle boundaries to check the recovery path, not just the normal result.
Assert the unchanged application outcome, attempts at later cleanup stages, and the resulting
report or warning. A caught exception by itself is insufficient evidence of isolation.

`WorkerTelemetrySession` exposes internal test seams for initialization, flush, collection, report
build, and shutdown failures. These seams are not public telemetry backends or future exporter
abstractions.

Tests prove idempotent non-rejecting finalization, exactly-once shutdown, later-stage attempts after
an earlier failure, no-op degradation after initialization failure, preservation of available
signals and already-built reports, and bounded deduplicated lifecycle diagnostics. Application
result classification and output remain unchanged in every case. Real SDK asynchronous observable
callbacks cover normal completion, rejection, and non-settlement (including an unlisted plugin
metric); the non-settlement case uses a finite outer test deadline and proves bounded collection,
partial metric signals, continued cleanup, idempotence, and safe late settlement.

Source session tests exercise the production owner/factory: Disabled loader non-invocation, unrelated
global-provider sentinels, invalid roots and explicit valid parents, propagation with an existing
manager and its absence without one, import/evaluation rejection, actual owned cleanup and cleanup
rejection, span snapshot failure, and reentrant/concurrent finalization identity. Finite deadlines
bound fault tests and globals are restored. Execution tests retain all nine actual no-op composition
choices and verify disposal before root end, result classification and original unexpected rejection
preservation. The real development worker builder-failure seam must respect requested profile=false.

Source evidence is not emitted/installed boundary acceptance. Release verification must separately
check static transitive closures of all three entries (including shared chunks, external SDK closure
and collector/report ownership), real host and worker ESM/CommonJS load guards, constructor guards,
packed enabled-chunk positive behavior and disposable negative sensitivity. Installed disabled behavior must succeed under SDK denial; enabled
must normally produce a valid report, and removing a required chunk must fail that positive assertion.
These independent checks are required regardless of source-session results; functional boundary
validation does not establish performance acceptance.

## Operation-owner integration

Integration tests exercise observations through their actual owners rather than through generic recorder
calls alone. This verifies root and child hierarchy, exact logical-stream lifetime, recording points,
partial work, absence of noncataloged high-frequency leaf spans, adapter-specific command/session structure,
DAG facade reporting, concrete line-diff ownership, output partial effects, and plugin scope and
failure-policy mapping.

Exact DAG topology and graph-work tests provide correctness and algorithm-efficiency evidence
independently of which observations are exposed through telemetry.

## Deterministic repository fixture

A fixed repository makes expected records, traversal behavior, and partial-work cases reproducible.
It removes unrelated input variation from functional comparisons; it is not a representative
performance workload for every repository.

Behavioral integration tests generate a small repository from a fixed recipe rather than checking a
binary `.git` directory into the repository. Identity, time, topology, messages, refs, file content,
and session time are fixed. The recipe covers linear and merged history, overlapping refs, tags,
incremental boundaries, text and binary file changes, UTF-8 bytes, and size-guard boundaries.

Portable telemetry fixtures omit symlinks, submodules, and platform-dependent file modes. Existing
adapter-specific correctness tests continue to own those behaviors.

## Profile-disabled and profile-enabled equivalence

Every applicable runtime scenario runs with profiling disabled and enabled against identical inputs.
Within one adapter, JSONL file sequence and bytes must match exactly. Application result fields and
checkpoint data must also match, excluding elapsed time, profile data, temporary paths, and telemetry
diagnostics.

Cross-adapter comparison remains semantic and order-independent because line ordering is not a
cross-adapter contract.

Behavioral baselines protect extraction results, checkpoint behavior, and JSONL output. Profile
semantics are checked separately against the report and presentation contracts. The
[behavioral baseline tests](../../test/telemetry/behavioral-baseline.test.ts) use the deterministic
fixture for these product comparisons.

## Presentation verification

Presentation is the last step where correct measurements can acquire a misleading meaning.
Check identities, values, and loss indications against the report, including plain output, rather
than freezing an incidental screen layout.

Presentation tests assert the generic Scope/source-configured namespace tree (flat by default, with explicit multi-level regressions), code-unit/kind/typed-attribute
ordering, short/group-node collisions, plugin and unknown identities, escaping, attribute bases,
fixed per-kind fields, masks, zero semantics, unit thresholds and omission of percentiles. Diagnostic
tests cover report/Scope/observation/point placement, missing-only targets, valid siblings, fixed
fallback, lifecycle-only notices and reserved detail summaries. Semantic-role spies and ANSI removal
prove styled/plain text parity without treating padding, wrapping or column widths as contracts.

The successful-run-only profile UX and `--quiet` suppression remain covered until a separate product
decision changes them.

## Execution tiers

Catalog, unit, fault-injection, owner-integration, deterministic repository, worker transport,
presentation, and normal repository checks run in CI. Empirical performance comparisons are distinct
from these functional checks; see the [contributor guidance](../contributing/build-test-release.md#empirical-comparisons).

Injected clocks make recording assertions deterministic. Real-clock tests instead check validity
and relationships, so timing noise does not become a functional failure. Neither kind of assertion
quantifies profiling overhead or proves that a product optimization is faster.

When reporting verification, identify the revision, checks actually run, and any relevant untested
boundary. Keep functional results separate from measured performance findings. A passing test is
evidence for its exercised contract and inputs, not a claim about all repositories or environments.

## Contributor routes and test ownership

Recorder work follows operation owners, catalogs, fake Meter/clock tests and actual recording paths.
Collection work follows execution session/report/SDK boundaries with real-provider, fault-injection
and transport tests. Collector/internal-access tests remain with implementation owners. The private
system workspace checks installed CLI/worker/schema/public API through the package contract and grants
no internal import exception. The [build guide](../contributing/build-test-release.md) owns commands
and runner typing. Empirical comparisons are scoped separately from product regression coverage.

## Release SDK boundary execution

Release bundling validates all three stable entries using emitted module/edge metadata, including
shared chunks and conservative external dependency closure. The installed-package command checks
actual CLI/worker ESM and CommonJS guards, SDK denial, positive Enabled observations, lazy asset
loading and missing-asset sensitivity. See the [build guide](../contributing/build-test-release.md#lazy-telemetry-release-boundary)
for commands and evidence ownership. These checks do not infer construction from absent output:
`sdk-construction-boundary.test.ts` intercepts actual SDK constructor calls through the production
factory and positively activates the same sentinels in Enabled. Global-provider and
lifecycle regressions remain independent evidence.

## Where to read next

Return to the [development guide](telemetry-development.md) for implementation routes or the
[profiling guide](../profiling.md) to interpret a run. Use the
[verification catalog](telemetry-catalog/verification.yaml) for detailed cases and the
[build guide](../contributing/build-test-release.md) to execute the applicable checks.
