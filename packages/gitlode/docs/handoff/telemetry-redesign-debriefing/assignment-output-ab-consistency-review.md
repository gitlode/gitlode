# Assignment: A/B documentation consistency review

## Goal and scope

Check the completed individual telemetry documents as a connected reading path, and review the
minimal user-guide changes against the parent of the draft checkpoint. Read usage/profiling,
documentation indexes, AGENTS routing, and the six telemetry reading units. Focus on audience,
current behavior, and consistent terminology/boundaries; do not repeat a full source audit.

Particular checks: user entry without OTel knowledge; config `runtime.profile` versus CLI flag;
success/quiet/failure display; sequential learning versus direct task entry; measurement boundaries,
missing-data meaning, and future-plan separation. Flag concrete contradictions or missing routes.

## Constraints and authority

Read-only Branch. No file edits or Git writes; read-only Git commands are permitted. No product
tests, measurement, or broad redesign. Trunk records the result and Human owns acceptance.
Base is the committed Trunk draft on `work/telemetry-redesign-debriefing`; derived branch is
`review/debriefing-ab-consistency`, worktree `.worktrees/debriefing-ab-consistency`.

## Completion

Return required corrections, optional improvements, checked evidence and limitations. No commit is
required for read-only work. Trunk independently evaluates findings and removes the clean review
worktree and branch after recording the result.

## Result

Pending.
