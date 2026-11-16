# gitlode Agent Instructions

This file is the shared entrypoint for coding agents working in this repository.

The repository is a monorepo, but `packages/gitlode` is the primary package. Other packages are
lightweight plugins or supporting packages. Prefer the `packages/gitlode` documentation as the source
for durable product and implementation guidance unless a plugin-specific task clearly says otherwise.

## Documentation audiences

gitlode documentation is organized for three audiences:

- **End users**: people running gitlode. Start with `packages/gitlode/docs/usage.md`.
- **Developers**: people maintaining gitlode. Start with `packages/gitlode/docs/README.md` and
  `packages/gitlode/docs/design/`.
- **Coding agents**: currently Codex and GitHub Copilot. Start here, then follow the same
  durable docs as human developers. Durable agent-facing collaboration guidance lives in
  `packages/gitlode/docs/agents/`.

Agent-specific instruction files may provide routing and guardrails, but they must not become
independent sources of truth for design contracts.

## Multi-session development

For complex development tasks requiring multiple Codex sessions, use the
`multi-session-development` Skill. If unavailable, report the missing installation.
Follow [collaboration guidance](packages/gitlode/docs/agents/collaborative-work.md),
including its human-owned integration and PR approval requirements.
Resolve base/work branches and the intended integration chain at Task start.

## Source of truth

Use these documentation homes when changing behavior:

- User-facing workflows and visible behavior: `packages/gitlode/docs/usage.md`
- Durable implementation design contracts: `packages/gitlode/docs/design/`
- Contributor and repository policies: `packages/gitlode/docs/contributing/`
- Profiling output interpretation: `packages/gitlode/docs/profiling.md`
- Durable agent collaboration and working principles: `packages/gitlode/docs/agents/`
- Temporary continuation notes: `packages/gitlode/docs/handoff/`

Avoid duplicating normative facts such as CLI validation rules, output schema fields, architecture
boundaries, traversal correctness rules, and plugin contracts. Short audience-oriented summaries are
allowed when they link back to the canonical document.

## Task-specific reading order

### CLI or configuration changes

Read:

1. `packages/gitlode/docs/design/cli.md`
2. `packages/gitlode/docs/usage.md` when user-facing workflows, examples, or help text are affected
3. `packages/gitlode/docs/design/configuration.md` when config shape, path resolution, or precedence
   is affected

### Architecture or module-boundary changes

Read:

1. `packages/gitlode/docs/design/architecture.md`

### Git traversal or incremental extraction changes

Read:

1. `packages/gitlode/docs/design/git-traversal.md`
2. `packages/gitlode/docs/design/commit-traversal-internals.md` for internal commit traversal strategy work

### Output schema or file-format changes

Read:

1. `packages/gitlode/docs/design/schema.md`
2. `packages/gitlode/docs/usage.md` for user-facing examples and behavior

### Plugin changes

Read:

1. `packages/gitlode/docs/design/plugins.md`
2. `packages/gitlode/docs/design/configuration.md` when plugin configuration is affected
3. `packages/gitlode/docs/usage.md` when user-facing plugin behavior changes

### Lint or repository maintenance policy changes

Read:

1. `packages/gitlode/docs/contributing/lint-policy.md` when oxlint rule adoption policy is affected

### Profiling or diagnostics changes

Read:

1. `packages/gitlode/docs/design/telemetry.md` for concepts and the reading path; follow
   `telemetry-instrumentation.md` for recording contracts and `telemetry-runtime.md` for collection
   and profile-report contracts in the same directory
2. `packages/gitlode/docs/design/telemetry-development.md` for change routes and
   `packages/gitlode/docs/design/telemetry-verification.md` for the corresponding verification
3. `packages/gitlode/docs/design/architecture.md` and `packages/gitlode/docs/design/domain-design.md`
   when instrumentation boundaries are affected
4. `packages/gitlode/docs/contributing/build-test-release.md` for empirical comparison guidance
5. `packages/gitlode/docs/profiling.md` for user-visible profile-report interpretation
6. `packages/gitlode/docs/contributing/build-test-release.md` when publish policy is affected
7. Relevant notes in `packages/gitlode/docs/handoff/` only when continuing unfinished work

## Guardrails

- Keep durable design contracts in `packages/gitlode/docs/design/`, not in agent-specific entrypoints.
- Keep end-user workflows and user-visible behavior in `packages/gitlode/docs/usage.md`.
- Keep handoff documents focused on continuation context; migrate stable decisions into durable docs.
- Keep durable agent collaboration guidance in `packages/gitlode/docs/agents/`, not in temporary
  handoff notes.
- Update documentation for every affected audience when changing behavior.
- Code comments must be written in English.
- Run `npm run format:write` before finishing implementation work, then verify with
  `npm run format:check`.
