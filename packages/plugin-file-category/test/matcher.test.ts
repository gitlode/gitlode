import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { compilePattern, pathSegments } from "../src/matcher.js";

const cases: readonly [pattern: string, path: string, expected: boolean][] = [
  ["package.json", "package.json", true],
  ["package.json", "tools/package.json", true],
  ["package.json", "tools/package.json/file", false],
  ["/package.json", "package.json", true],
  ["/package.json", "tools/package.json", false],
  ["src/api/**", "src/api/handlers/users.ts", true],
  ["/src/api/**", "src/api/handlers/users.ts", true],
  ["src/api/**", "other/src/api/users.ts", false],
  ["src/api/**", "src/api", false],
  ["src/api", "src/api/file", false],
  ["*", "nested/.gitignore", true],
  ["src/*", "src/.gitignore", true],
  ["src/*", "src/lib/index.ts", false],
  ["src/a*b", "src/ab", true],
  ["src/a*b", "src/a/b", false],
  ["src/a**/b", "src/abc/b", true],
  ["src/a**/b", "src/abc/x/b", false],
  ["a/b**/*", "a/b/file", true],
  ["a/b**/*", "a/b", false],
  ["src/***/b", "src/b", true],
  ["src/***/b", "src/a/.hidden/b", true],
  ["**/index.ts", "index.ts", true],
  ["**/index.ts", "src/.hidden/index.ts", true],
  ["**/index.ts", "src/index.ts/file", false],
  ["src/**/index.ts", "src/index.ts", true],
  ["src/**/index.ts", "src/lib/deep/index.ts", true],
  ["src/**/index.ts", "other/src/index.ts", false],
  ["**\\/index.ts", "index.ts", false],
  ["**\\/index.ts", "src/lib/index.ts", true],
  ["src\\/**/index.ts", "src/index.ts", true],
  ["src\\/**/index.ts", "src/lib/deep/index.ts", true],
  ["src/file?.ts", "src/file1.ts", true],
  ["src/file?.ts", "src/file.ts", false],
  ["src/file?.ts", "src/file/.ts", false],
  ["?.ts", "猫.ts", false],
  ["???.ts", "猫.ts", true],
  ["????.ts", "😀.ts", true],
  ["猫.ts", "sub/猫.ts", true],
  ["[猫].ts", "猫.ts", false],
  ["[猫]??.ts", "猫.ts", true],
  ["file[0-9].ts", "dir/file8.ts", true],
  ["file[0-9].ts", "dir/filea.ts", false],
  ["file[abc].ts", "dir/fileb.ts", true],
  ["file[!abc].ts", "dir/filea.ts", false],
  ["file[^abc].ts", "dir/filed.ts", true],
  ["[[:digit:]].ts", "8.ts", true],
  ["[[:digit:]].ts", "８.ts", false],
  ["x[/z]x", "x/x", false],
  ["x[/z]x", "xzx", true],
  ["x[/z]x", "src/xzx", false],
  ["[]].ts", "].ts", true],
  ["[\\-].ts", "-.ts", true],
  ["\\[.ts", "[.ts", true],
  ["app/\\[slug\\]/**", "app/[slug]/index.ts", true],
  ["app/\\[slug\\]/**", "app/s/index.ts", false],
  ["*.ts", "src/App.TS", false],
  ["Src/**", "src/index.ts", false],
  ["\\!important", "dir/!important", true],
  ["dir/!important", "dir/!important", true],
  ["a\\\\b", "dir/a\\b", true],
  ["a\\\\b", "dir/a/b", false],
  ["#tag", "dir/#tag", true],
  ["config ", "config ", true],
  ["config ", "config", false],
  ["*.ts", "file.ts\n", false],
  ["?.ts", "\n.ts", true],
  ["{a,b}.ts", "a.ts", false],
  ["{a,b}.ts", "{a,b}.ts", true],
  ["dir/(a|b).ts", "dir/a.ts", false],
  ["dir/(a|b).ts", "dir/(a|b).ts", true],
  ["@(a|b).ts", "a.ts", false],
  ["@(a|b).ts", "@(a|b).ts", true],
];

describe("repository path matching", () => {
  it.each(cases)("matches %j against %j as %s", (pattern, path, expected) => {
    expect(compilePattern(pattern)(pathSegments(path))).toBe(expected);
  });

  it("agrees with Git attributes for root patterns, wildcards, escaping, and UTF-8 paths", () => {
    const patterns = [
      "package.json",
      "/package.json",
      "src/*",
      "src/**",
      "src/***/index.ts",
      "**/index.ts",
      "**\\/index.ts",
      "src\\/**/index.ts",
      "app/\\[slug\\]/**",
      "?.ts",
      "???.ts",
      "[[:digit:]].ts",
      "[猫]??.ts",
      "x[/z]x",
      "[!a].ts",
      "\\!important",
      "src/(a|b)",
      "{a,b}.ts",
      "config ",
    ];
    const paths = [
      "package.json",
      "package.json/file",
      "tools/package.json",
      "Package.json",
      "src/index.ts",
      "src/deep/.hidden/index.ts",
      "other/src/index.ts",
      "src/(a|b)",
      "src/.gitignore",
      "app/[slug]/index.ts",
      "app/slug/index.ts",
      "index.ts",
      "猫.ts",
      "é.ts",
      "\n.ts",
      "3.ts",
      "a.ts",
      "x/x",
      "xzx",
      "dir/!important",
      "{a,b}.ts",
      "config ",
    ];
    const root = mkdtempSync(join(tmpdir(), "gitlode-file-category-"));
    try {
      const env = { ...process.env, GIT_ATTR_NOSYSTEM: "1" };
      const attributes = patterns.map((_, index) => `category${index}`);
      const emptyAttributes = join(root, "empty-attributes");
      execFileSync("git", ["init", "-q"], { cwd: root, env });
      writeFileSync(emptyAttributes, "");
      writeFileSync(
        join(root, ".gitattributes"),
        patterns
          .map((pattern, index) => `${JSON.stringify(pattern)} ${attributes[index]}=yes\n`)
          .join(""),
      );
      const output = execFileSync(
        "git",
        [
          "-c",
          `core.attributesFile=${emptyAttributes}`,
          "-c",
          "core.ignoreCase=false",
          "check-attr",
          "-z",
          "--stdin",
          ...attributes,
        ],
        { cwd: root, env, encoding: "utf8", input: `${paths.join("\0")}\0` },
      ).split("\0");

      const compiled = patterns.map(compilePattern);
      for (const [pathIndex, path] of paths.entries()) {
        const segments = pathSegments(path);
        for (const [patternIndex, matcher] of compiled.entries()) {
          const field = (pathIndex * patterns.length + patternIndex) * 3 + 2;
          expect(matcher(segments), `${patterns[patternIndex]} on ${JSON.stringify(path)}`).toBe(
            output[field] === "yes",
          );
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
