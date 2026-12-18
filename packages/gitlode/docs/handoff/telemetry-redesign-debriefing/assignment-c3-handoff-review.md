# Independent C3 handoff review

## Goal and scope

Read [C3](follow-up-failed-run-profiles.md) as a developer with no Trunk conversation.
Can you start an investigation and decide whether any product change would help?
Check error classification and report delivery, the interpretation of unfinished work,
measurement availability, and the current CLI behavior. Identify any future choices that
the draft accidentally turns into requirements.

## Binding and authority

Read-only Branch `review/debriefing-c3-handoff` in `.worktrees/debriefing-c3-handoff`,
derived from the committed draft on `work/telemetry-redesign-debriefing` (parent `2774a86`).
Verify the draft SHA supplied at launch. Compare `git diff 2774a86..HEAD` with the
[review criteria](c-work-plan.md#handoff-review), [analysis](phase2-review.md#r5-failed-runs),
and relevant source, tests and design contracts. Check which claims the tests establish and
which rely on Trunk's separate local checks.

## Completion and result

Report material findings and optional improvements with evidence, reviewed revision,
limitations and worktree status. No edits, commits, product runs, tooling installation or
measurements. Leave product decisions and the next work unit open. Trunk will record the
review outcome in the Task and retire this packet. Human decides acceptance.
