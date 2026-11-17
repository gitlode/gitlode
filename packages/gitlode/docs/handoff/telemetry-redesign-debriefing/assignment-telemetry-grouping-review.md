# Assignment: telemetry graph grouping review

## Goal

Independently assess the telemetry domain graph together with domain-design's structural and
focused graphs. Human noted that generic tracing helpers inside Recording responsibilities blur
the distinction between product-specific work and shared foundations. Review other groupings and
arrow meanings too, without expanding into a source-layout redesign.

## Scope and proposal

Read `design/telemetry.md`, `design/domain-design.md`, and runtime source boundaries. Check
representative code where needed. Trunk's provisional grouping separates product operation owners
and recorders; gitlode shared contracts/helpers; external OTel API/SDK; and application runtime/
presentation. Assess whether this grouping better communicates ownership and reuse while node
styles retain architectural roles. Suggest alternatives if this obscures a boundary. In particular,
gitlode-specific shared contracts are not generic, and a group is not an execution thread or an
import permission. Preserve the logical rather than package-based nature of the diagram.

## Authority and constraints

Read-only Branch, no edits or Git writes (read-only Git allowed). No product tests or measurements.
Base is the committed Trunk checkpoint; branch `review/debriefing-graph-grouping`, worktree
`.worktrees/debriefing-graph-grouping`. Trunk decides bounded editorial changes and records Result;
Human accepts the revised diagram. No Branch commit required.

## Completion

Return concrete misleading aspects, recommended grouping/edge adjustments, and evidence/limits.
Trunk will send the resulting draft for a final focused check before disposing of the clean branch.

## Result

Independent read-only review at `def15a5` confirmed that the former grouping mixed recording
participation with shared foundations. Trunk separated product-specific recording, shared gitlode
support, external OpenTelemetry, and application runtime/presentation. Shared contracts retain
their product-specific contract style; helpers retain the generic foundation style.

Source checks covered generic otel-support, configured telemetry bindings, worker session/no-op
selection, and SDK-independent report construction. Runtime-to-API now denotes dependency rather
than construction; runtime-to-contracts is explicit, and SDK/collector construction is enabled-only.
The SDK-to-API implementation edge and collector-to-SDK extension dependency remain distinct.

Final independent review found no material issues. Its wording clarification about modules
represented by the local collection node was applied. Review was read-only with no Branch commit,
tests, or measurements. Trunk checked the actual diff; Human acceptance remains pending.
