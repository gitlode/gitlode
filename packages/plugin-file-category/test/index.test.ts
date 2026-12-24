import { metrics, trace } from "@opentelemetry/api";
import type {
  CommitFact,
  CommitOid,
  FileChangeFact,
  PluginRuntimeContext,
  ProjectedCommit,
  ProjectionContext,
} from "gitlode/plugin-api";
import { describe, expect, it, vi } from "vitest";

import factory from "../src/index.js";

const domainRules = [
  { pattern: "src/api/**", value: "api" },
  { pattern: "src/shared/**", value: "shared" },
];
const roleRules = [
  { pattern: "*", value: "other" },
  { pattern: "src/**", value: "production" },
  { pattern: "tests/**", value: "test" },
  { pattern: "*.test.ts", value: "test" },
];

describe("plugin factory", () => {
  it.each([
    ["src/api/users.ts", "api", "production"],
    ["src/api/users.test.ts", "api", "test"],
    ["tests/api/users.ts", null, "test"],
    [".gitignore", null, "other"],
  ])("classifies %s independently in two instances", async (path, domain, role) => {
    const context = fileChange(path);
    const domainPlugin = await init({ rules: domainRules });
    const rolePlugin = await init({ rules: roleRules });

    await expect(domainPlugin.plugin.project(context)).resolves.toEqual(result(domain));
    await expect(rolePlugin.plugin.project(context)).resolves.toEqual(result(role));
    expect(domainPlugin.reporter.warn).not.toHaveBeenCalled();
    expect(rolePlugin.reporter.warn).not.toHaveBeenCalled();
  });

  it("uses the last matching rule in either order", async () => {
    const rules = [
      { pattern: "*.ts", value: " first " },
      { pattern: "src/**", value: "second" },
    ];
    const first = await init({ rules });
    const reversed = await init({ rules: rules.toReversed() });
    await expect(first.plugin.project(fileChange("src/index.ts"))).resolves.toEqual(
      result("second"),
    );
    await expect(reversed.plugin.project(fileChange("src/index.ts"))).resolves.toEqual(
      result(" first "),
    );
  });

  it("assigns the same label to files selected by disjoint patterns", async () => {
    const { plugin } = await init({
      rules: [
        { pattern: "/package.json", value: "tooling" },
        { pattern: "scripts/**", value: "tooling" },
      ],
    });
    await expect(plugin.project(fileChange("package.json"))).resolves.toEqual(result("tooling"));
    await expect(plugin.project(fileChange("scripts/build.ts"))).resolves.toEqual(
      result("tooling"),
    );
    await expect(plugin.project(fileChange("nested/package.json"))).resolves.toEqual(result(null));
  });

  it("skips unmatched files without a fallback or diagnostics", async () => {
    const { plugin, reporter } = await init({ rules: roleRules.slice(1) });
    await expect(plugin.project(fileChange(".gitignore"))).resolves.toEqual(result(null));
    expect(reporter.warn).not.toHaveBeenCalled();
    expect(reporter.error).not.toHaveBeenCalled();
  });

  it("skips every fact with no rules", async () => {
    const { plugin } = await init({ rules: [] });
    await expect(plugin.project(fileChange(".gitignore"))).resolves.toEqual(result(null));
    await expect(plugin.project(commit)).resolves.toEqual(result(null));
  });

  it("skips commit facts even with a fallback", async () => {
    const { plugin } = await init({ rules: roleRules });
    await expect(plugin.project(commit)).resolves.toEqual(result(null));
  });

  it.each(["added", "modified", "deleted"] as const)(
    "classifies %s files using the fact path",
    async (status) => {
      const { plugin } = await init({ rules: domainRules });
      await expect(plugin.project(fileChange("src/api/absent.ts", status))).resolves.toEqual(
        result("api"),
      );
    },
  );

  it("keeps prepared rules when the caller's config changes after init", async () => {
    const rule = { pattern: "src/**", value: "production" };
    const config = { rules: [rule] };
    const { plugin } = await init(config);
    rule.pattern = "*";
    rule.value = "other";
    config.rules.length = 0;

    await expect(plugin.project(fileChange("src/index.ts"))).resolves.toEqual(result("production"));
    await expect(plugin.project(fileChange(".gitignore"))).resolves.toEqual(result(null));
  });

  const invalidConfigs: readonly [config: unknown, field: string, hint?: string][] = [
    [undefined, "Expected an object"],
    [null, "Expected an object"],
    [[], "Expected an object"],
    [{}, '"rules" must be an array'],
    [{ rules: null }, '"rules" must be an array'],
    [{ rules: [], debug: true }, 'Unknown field "debug"'],
    [{ rules: [null] }, '"rules[0]" must be an object'],
    [{ rules: [{ pattern: "api", value: "api", debug: true }] }, "rules[0].debug"],
    [{ rules: [{ value: "api" }] }, '"rules[0].pattern" must be a non-empty string'],
    [{ rules: [{ pattern: "", value: "api" }] }, '"rules[0].pattern" must be a non-empty string'],
    [{ rules: [{ pattern: "api" }] }, '"rules[0].value" must be a non-empty string'],
    [{ rules: [{ pattern: "api", value: null }] }, '"rules[0].value" must be a non-empty string'],
    [{ rules: [{ pattern: "api", value: "" }] }, '"rules[0].value" must be a non-empty string'],
    [{ rules: [{ pattern: "api", value: false }] }, '"rules[0].value" must be a non-empty string'],
    [
      { rules: [...domainRules, { pattern: "api/", value: "api" }] },
      "rules[2].pattern",
      'Use "api/**" for a root directory or "**/api/**"',
    ],
    [{ rules: [{ pattern: "!api", value: "api" }] }, "rules[0].pattern", 'unescaped "!"'],
    [{ rules: [{ pattern: "[abc", value: "api" }] }, "rules[0].pattern", "Unclosed bracket class"],
    [{ rules: [{ pattern: "[]", value: "api" }] }, "rules[0].pattern", "Unclosed bracket class"],
    [{ rules: [{ pattern: "[z-a]", value: "api" }] }, "rules[0].pattern", "Descending range"],
    [
      { rules: [{ pattern: "[[:unknown:]]", value: "api" }] },
      "rules[0].pattern",
      "Unknown POSIX character class",
    ],
    [{ rules: [{ pattern: "api\\", value: "api" }] }, "rules[0].pattern", "Dangling escape"],
    [
      { rules: [{ pattern: "[a\\", value: "api" }] },
      "rules[0].pattern",
      "Dangling escape in bracket class",
    ],
  ];

  it.each(invalidConfigs)("rejects invalid config %j at init", async (config, field, hint) => {
    const plugin = await factory(config);
    const reporter = diagnostics();
    await expect(plugin.init(reporter)).resolves.toEqual({ type: "fatal" });
    expect(reporter.error).toHaveBeenCalledTimes(1);
    const message = reporter.error.mock.calls[0]?.[0];
    expect(message).toContain(field);
    if (hint) {
      expect(message).toContain(hint);
    }
  });
});

function diagnostics() {
  return {
    warn: vi.fn<(message: string) => void>(),
    error: vi.fn<(message: string) => void>(),
    tracer: trace.getTracer("plugin-file-category-test"),
    meter: metrics.getMeter("plugin-file-category-test"),
  } satisfies PluginRuntimeContext;
}

async function init(config: unknown) {
  const reporter = diagnostics();
  const plugin = await factory(config);
  await expect(plugin.init(reporter)).resolves.toEqual({ type: "ready" });
  return { plugin, reporter };
}

function result(data: string | null) {
  return data === null ? { type: "skip" } : { type: "success", data };
}

const identity = { name: "Author", email: "author@example.com" };
const repository = { name: "repo", url: null };
const oid = "0123456789abcdef0123456789abcdef01234567" as CommitOid;
const fact: CommitFact = {
  type: "commit",
  oid,
  message: "feat: add file\n",
  author: { ...identity, timestamp: 1, timezoneOffset: 0 },
  committer: { ...identity, timestamp: 1, timezoneOffset: 0 },
  parents: [],
  repository,
};
const baseRecord: ProjectedCommit = {
  oid,
  message: "feat: add file",
  author: { ...identity, timestamp: "1970-01-01T00:00:01.000Z" },
  committer: { ...identity, timestamp: "1970-01-01T00:00:01.000Z" },
  parents: [],
  repository,
};
const commit: ProjectionContext = { fact, baseRecord };

function fileChange(
  path: string,
  status: FileChangeFact["file"]["status"] = "modified",
): ProjectionContext {
  const file = { path, status, additions: 1, deletions: 0 };
  return {
    fact: { type: "file-change", commit: fact, file },
    baseRecord: { ...baseRecord, file: { ...file, path: "base-record-path" } },
  };
}
