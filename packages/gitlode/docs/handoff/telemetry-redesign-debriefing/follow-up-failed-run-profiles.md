# Investigating failed runs with a local profile

## The decision

Suppose an extraction runs for several minutes before an output error. How much work reached
the writer? Would the measurements collected before the error change what a developer investigates
next? A successful retry may take a different path, and repeating the run may be expensive.

This is an illustrative question for C3 of the telemetry redesign debriefing. The
[current CLI policy](../../profiling.md#cli-behavior) allows profile display only on success.
Some failures already carry a report internally. How often that evidence would help in practice
is unknown. Revisit the failure cases and the intended audience before deciding whether to
make any report available, where, or by default.

## Where a report can reach the caller

Start with the [run lifecycle](../../design/telemetry-runtime.md#run-lifecycle) and
[result types](../../../src/execution/types.ts). These paths describe the v0.13.0 implementation
at `90512564d76490088ecc99da7596128df1c45a2c`. Recheck them on the target revision.

| Failure point                                                                          | Evidence available to the CLI                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Argument validation or state loading before dispatch                                   | No worker session has started. The application error is available.                                                                                                                                                                               |
| Worker application code returns `user-error` or `runtime-error`                        | [Worker execution](../../../src/execution/execute-run.ts) finalizes the session and can attach `profileReport` directly to the failure result. `executeRun` forwards that result unchanged.                                                      |
| An unexpected rejection escapes worker execution, or the worker exits without a result | [Worker entry](../../../src/execution/worker-entry.ts) can turn a rejection into a fresh error result. The [client](../../../src/execution/worker-client.ts) can also synthesize a failure. Neither path supplies a report, even if cleanup ran. |
| Main-thread checkpoint saving throws after worker success                              | A report may already be in `result.success.profileReport`, but `executeRun` rejects before returning it. The worker's `gitlode.run` span does not cover the save.                                                                                |

The [CLI entrypoint](../../../src/index.ts) renders a returned user error with exit code 1 or
a runtime error with code 2 and returns before [success reporting](../../../src/presentation/success-report.ts).
The error kind alone cannot tell a consumer whether a report exists. Profiling can be enabled by
`--profile` or `runtime.profile`. [Quiet mode](../../design/cli.md#control) suppresses progress,
summary and profile output while preserving warnings and errors. It does not disable collection.

## Reading evidence from unfinished work

A failed extraction and a loss of measurements are separate events. Check the application
outcome first, then [measurement availability](../../design/telemetry-runtime.md#measurement-availability)
for spans, counters and histograms independently.

- Each signal can be `complete` for the work observed before a failure. Even a complete signal
  can be empty. Its status says nothing about how much of the intended extraction finished.
- A `partial` signal can retain useful values. Check diagnostics and unavailable fields before
  comparing measurements. The fixed fallback after a report builder exception can carry
  diagnostics with all three signals `unavailable`.
- No report is a separate case. Disabled profiling and [degraded initialization](../../design/telemetry-runtime.md#runtime-states)
  both omit it. The latter also produces an initialization warning.

### A small reproduction

In a development build at `2774a86`, we used a one-commit repository, `isomorphic-git`, and
commit granularity. We inspected `executeRun` results through the real worker, then ran the CLI
separately on equivalent inputs with `--profile`.

| Input                                            | Returned evidence                                                                                                        | CLI result                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| A missing `--since-ref`                          | `user-error` with a report. Range resolution failed before commit acceptance.                                            | Error, exit 1, no profile |
| An existing regular file as the output directory | `runtime-error` with one accepted commit, a write duration with outcome `error`, and no successful record counter point. | Error, exit 2, no profile |

All three signals were `complete` in both cases. With profiling disabled the same error kinds
had no report. Injecting a report builder failure in the development worker preserved each error
kind and returned the fixed fallback. The CLI showed both errors under `--quiet`. A successful
control run displayed a profile only without `--quiet`. These checks establish behavior for
the fixture. They give no estimate of performance or failure frequency.

### Which work completed?

The [pipeline](../../../src/extraction/extraction-pipeline.ts) counts accepted commits before
projection and counts successful records only after the sink's write resolves. The
[JSONL writer](../../../src/output/jsonl-file-writer.ts) records bytes after the underlying write
and before closing a file for rotation. If that close fails, the bytes can count even though
the record did not complete the sink call. A failure of the separate final close can leave
all successful record counts intact. See the [writer tests](../../../test/output/jsonl-file-writer.test.ts)
and [pipeline tests](../../../test/extraction/extraction-pipeline.test.ts).
Use these measurements to locate work. They cannot certify usable output or a saved checkpoint.

## Options to revisit

Choose a failure for which the existing error leaves a meaningful question unanswered.
First inspect the returned result in a local reproduction. If this is sufficient, the CLI
can keep its current behavior. For a hard-to-repeat failure, consider who needs the evidence.

- **Display on stderr.** A failure-specific introduction could identify unfinished work before
  using the [profile renderer](../../../src/presentation/reporting/profile-renderer.ts). Decide
  which errors qualify, how users request the output, and how to keep the original error easy
  to find. A large profile may obscure a short message. Avoid a success summary on this path.
- **Save for later inspection.** A local artifact could support offline comparison. Consider
  consent, sensitive data, destination, retention, format compatibility and write failures.
  The extraction output directory itself may be unusable. The internal report shape and the
  terminal layout carry no promise of a stable file format.

A change limited to returned failures with reports could use the existing result boundary.
Covering a failed checkpoint save would require preserving evidence across that additional
boundary. Worker termination without a result raises a different collection and delivery problem.

## Verification if the policy changes

Keep the original error, exit code, warnings, output and checkpoint behavior intact, even if
report rendering or saving fails. A [terminal write](../../design/cli.md#successful-run-stderr-contract)
can fail after some lines are visible. Check ordering, progress cleanup, and partial display
without retrying extraction or replaying the error.

Use the [execution tests](../../../test/execution/execute-run.test.ts) and
[worker transport test](../../../test/execution/worker-profile-fallback-transport.test.ts) as
starting points. Exercise a failure carrying a report through to the [CLI](../../../test/cli/entrypoint.test.ts).
Cover both error kinds, absent reports, partial and unavailable measurements, profiling off,
quiet mode, and successful runs. Check a failure outside the chosen scope as well.
Follow [presentation verification](../../design/telemetry-verification.md#presentation-verification)
and [consumer guidance](../../design/telemetry-development.md#report-and-consumer-changes).
Update the [usage guide](../../usage.md#profiling), CLI contract and profiling guide together
if user-visible behavior changes.
