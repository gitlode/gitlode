# Maintaining telemetry in the execution and projection paths

Choose the section that matches the change under consideration. Each investigation can stand alone.

- [C5](#c5-span-helpers) covers repeated span lifecycle code and differences in error handling.
- [C8](#c8-mapping-and-yield) covers the point where mapping finishes and a record reaches the consumer.
- [C9](#c9-worker-composition) covers recorder selection and ownership of the projection stream.

The telemetry redesign debriefing examined `90512564d76490088ecc99da7596128df1c45a2c`.
The examples below include separate development checks at `ae70656`, after the timing token,
synchronous setup type and recorder naming changes in `6b98b8d`. Those changes are complete.
The checks establish behavior on small inputs. They do not measure maintenance effort or speed.

Recheck the relevant path when a real change comes up. Compare the edits and tests it would
require today with the proposed alternative. Keeping the current code is reasonable if a change
would add more dependencies or make behavior harder to trace. Preserve the
[application invariants](../../design/telemetry.md#behavioral-invariants) in each case.

## C5 Span helpers

Would a change to span lifetime need to be repeated in several helpers? Before sharing code,
try tracing a missing ref through setup. A change that keeps the same exception and exit code
can still add an exception event to the span.

The helpers start a span, run a callback with that span in context, rethrow failures and end
the span in `finally`. The async variants await the callback before ending. Compare their
[error policies](../../design/telemetry-instrumentation.md#error-and-status-policy) and callers.

| Owner and entry point                                                                                   | Calling convention                                                                                          | On a thrown or rejected value                                               |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Foundation](../../../../internal-foundation/src/otel-support/tracing.ts) · `withSpan`, `withAsyncSpan` | Optional options and parent. Defaults to the active context. The async callback may return a `PromiseLike`. | `recordSpanError` records an exception and sets `ERROR`.                    |
| [Git](../../../../git-adapters/src/git-impl/telemetry/git-telemetry.ts) · `withGitAsyncSpan`            | Takes options or `undefined`, an explicit parent and a callback returning a `Promise`.                      | `GitAdapterError` sets `ERROR` alone. Other failures use `recordSpanError`. |
| [Execution](../../../src/execution/execute-run.ts) · `withSetupSpan`, `withSetupAsyncSpan`              | Explicit parent, no options. The parent precedes the callback only in the synchronous helper.               | Same distinction as the Git helper.                                         |

With a recording tracer double, the same rejected `GitAdapterError` produced zero exception
events through `withGitAsyncSpan` and one through `withAsyncSpan`. Both rethrew the original
value and ended the span once. Handling the error inside a foundation callback and rethrowing
it would still trigger the outer helper's recording.

One option is to let the operation owner supply the error policy while a generic helper owns
context and lifetime. The optional error callback in
[`createAsyncIterableInstrumenter`](../../../../internal-foundation/src/otel-support/async-iterable.ts)
illustrates the separation. Keep the default behavior for existing callers and Git knowledge
outside [foundation](../../design/domain-design.md#241-otel-support). Weigh the extra arguments
and indirection against keeping short, explicit wrappers. Compare nearby policies before
widening scope. `setGitProcessError` uses a fixed message for unexpected failures, and
[plugin projection](../../../src/plugin-runtime/plugin-enriching-projector.ts) distinguishes
a returned abort from a thrown failure.

Check [foundation tests](../../../../internal-foundation/test/otel-support/tracing.test.ts),
[Git adapter tests](../../../../git-adapters/test/git-impl/git-adapter-telemetry-owner.test.ts)
and [setup tests](../../../test/execution/execute-run.test.ts). Verify default and explicit
parents, options, active context after an await, result and rejection identity, status,
exception events and exactly one end. If touching synchronous helpers, check at compile time
that callbacks returning a promise or thenable are still rejected.

## C8 Mapping and yield

When a consumer stops after receiving a record, can a maintainer tell from the projector alone
whether mapping succeeded? In [`BuiltInFactProjector.projectRecords`](../../../src/extraction/built-in-fact-projector.ts)
both the commit and file-change branches map a fact, report success and `yield` in one `try`.
A throw into the suspended generator reaches the same `catch` as a mapping failure.

To see the difference, feed one fact to the projector with stream instrumentation enabled.
Observe calls to `completeProjection` while forwarding them to the
[production recorder](../../../src/extraction/telemetry/built-in-fact-projector-metric-recorder.ts).
With a valid test clock, we observed the following for each fact type.

| Action                                                              | Completion calls for the mapping      | `gitlode.projection.duration` samples | Stream completion |
| ------------------------------------------------------------------- | ------------------------------------- | ------------------------------------- | ----------------- |
| Read the record and exhaust the stream                              | success                               | one success                           | `exhausted`       |
| Call `iterator.throw(error)` after the first record                 | success, then error on the same token | one success                           | `error`           |
| Call `iterator.return()` or throw in the body of a `for await` loop | success                               | one success                           | `cancelled`       |
| Throw while reading a field during mapping                          | error                                 | one error                             | `error`           |

The [timing token](../../../../internal-contracts/src/telemetry/timing.ts) accepts the first
completion only. A clock failure can omit the sample while the token remains complete.
A stream error can therefore coexist with a successful mapping. The extra completion call
makes this behavior harder to see locally. We found no duplicate sample in these cases.

Consider narrowing the `try` to mapping and yielding the record after success is recorded.
Compare the resulting control flow in both branches with the current reliance on the token.
Keep [mapping time](../../design/telemetry-instrumentation.md#file-expansion-diff-projection-and-output)
separate from upstream waits, enrichment, consumer waits and output. Preserve the original
error and upstream cleanup. Avoid introducing a per-record span or new outcomes.

Start with the [projector tests](../../../test/extraction/built-in-fact-projector.test.ts),
[recorder tests](../../../test/telemetry/domain-metric-recorders.test.ts) and
[iterator tests](../../../../internal-foundation/test/otel-support/async-iterable.test.ts).
Check the table's cases with a failing clock too. Test both fact types and the base projector
used under enrichment, where the outer projector owns the stream. A refactor may remove the
second completion call while keeping the observations and generator behavior intact.

## C9 Worker composition

When changing a recorder, how many paths must a developer trace to know which implementation
runs? In [worker execution](../../../src/execution/execute-run.ts), `createDefaultWorkerExecutionTelemetry`
selects the Git recorder and DAG binding. Later, `applicationWork` chooses more recorders as
it builds the collaborators. The built-in mapping recorder is selected in two branches.

| Path          | Built-in mapping                                                                        | Owner of `gitlode.projection`                                                    |
| ------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Built-in only | `built-in-projection` selection                                                         | [Built-in projector](../../../src/extraction/built-in-fact-projector.ts)         |
| With plugins  | `plugin-base-projection` selection, with `instrumentStream=false` on the base projector | [Enriching projector](../../../src/plugin-runtime/plugin-enriching-projector.ts) |

The selection names are [composition test](../../../test/execution/execute-run.test.ts) labels.
Both branches still measure mapping when enabled. [Plugin bootstrap](../../../src/execution/plugin-bootstrap.ts)
separately shares a tracer, meter and plugin projection recorder by resolved scope name and
version. In a one-commit check, the built-in path and the paths with one or two registrations
of the same successful plugin each recorded one projection stream and one mapping duration.
Two registrations sharing a scope contributed two callback samples to one
`gitlode.plugin.projection.duration` histogram point.

One option is to select the mapping recorder once in execution while leaving stream ownership
visible at the two construction sites. Compare that local change with a broader factory only
if other selections repeatedly change together. Passing more dependencies through a factory
can make the creation order and scope harder to follow. Retain [domain ownership](../../design/telemetry-development.md#connect-recording-and-composition)
and package boundaries. Preserve when objects are created, including early termination during
plugin bootstrap before the writer and pipeline recorders are constructed.

Trace the actual objects using `observeTelemetryComposition` on both paths. Check scope,
timing and [plugin behavior](../../../test/execution/plugin-telemetry-owner.test.ts).
Disabled and initialization-degraded sessions select no-op components without reading the
metric clock. Only the disabled path promises to avoid loading the enabled SDK backend.
Use [composition verification](../../design/telemetry-verification.md#recorders-and-composition)
and [behavioral baselines](../../../test/telemetry/behavioral-baseline.test.ts) to compare
results, JSONL, checkpoints and warnings. If imports or packaging change, check the
[release SDK boundary](../../design/telemetry-verification.md#release-sdk-boundary-execution).

If C5 and C9 proceed together, coordinate edits to `execute-run.ts` and its tests. Check
setup errors and recorder selection independently. Neither change requires the other.
