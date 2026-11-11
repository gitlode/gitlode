# Assignment: telemetry development guide review

## Goal

Review the development guide as a practical maintainer route through existing code and contracts.
Check that examples explain change impact without presenting future refactoring as current design.

## Scope

Read `packages/gitlode/docs/design/telemetry-development.md` and its diff from the parent commit.
Check representative output-write, generator, composition, metadata, and collector/report claims
against source and accepted instrumentation/runtime contracts. Assess useful explanation versus
duplicated specifications, and whether verification choices match changed responsibilities.

## Constraints and authority

Read-only Branch. No file edits or Git writes; read-only Git is allowed. No product tests,
measurements, implementation changes, or comprehensive audit. Trunk owns integration and records
the result here. Human owns acceptance of this document.

Base is the committed draft on `work/telemetry-redesign-debriefing`. Derived branch is
`review/debriefing-development`, worktree `.worktrees/debriefing-development`.

## Completion

Return required corrections, optional improvements, evidence, and limits. Read-only work requires
no commit. Trunk independently verifies findings and disposes of the clean review worktree/branch.

## Result

Pending.
