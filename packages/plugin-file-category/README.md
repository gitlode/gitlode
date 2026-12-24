# @gitlode/plugin-file-category

Classify file changes into categories you define using repository paths. Each configured namespace
represents one dimension, such as domain or role, and emits at most one category per file change.

## Installation

Install the plugin next to your gitlode configuration file.

```bash
npm install gitlode @gitlode/plugin-file-category
```

The plugin requires Node.js 22 or newer. See `peerDependencies.gitlode` in
[`package.json`](package.json) for the supported gitlode versions.

## Configuration and output

Save the following as `gitlode.config.json`. The same package is registered twice with separate
ordered rule arrays. For each namespace, the last matching rule wins.

```json
{
  "version": 1,
  "extensions": {
    "domain": {
      "entrypoint": "@gitlode/plugin-file-category",
      "config": {
        "rules": [
          { "pattern": "src/api/**", "value": "api" },
          { "pattern": "src/shared/**", "value": "shared" }
        ]
      }
    },
    "role": {
      "entrypoint": "@gitlode/plugin-file-category",
      "config": {
        "rules": [
          { "pattern": "*", "value": "other" },
          { "pattern": "src/**", "value": "production" },
          { "pattern": "tests/**", "value": "test" },
          { "pattern": "*.test.ts", "value": "test" }
        ]
      }
    }
  }
}
```

```bash
npm exec -- gitlode --per-file -r main --config ./gitlode.config.json ./my-repo
```

| Changed file            | `extensions.domain` | `extensions.role` |
| ----------------------- | ------------------- | ----------------- |
| `src/api/users.ts`      | `"api"`             | `"production"`    |
| `src/api/users.test.ts` | `"api"`             | `"test"`          |
| `tests/api/users.ts`    | `null`              | `"test"`          |
| `.gitignore`            | `null`              | `"other"`         |

The first `role` rule assigns `"other"` to any filename, including dotfiles. Later rules override
it. If you remove the first rule, `.gitignore` receives `null` in `extensions.role`.

The output is the winning string as supplied. gitlode writes `null` under that namespace on a
miss or a commit record. The rule uses the path in the file-change fact for additions,
modifications, and deletions, including deleted paths absent from the checkout.

Each plugin config must be an object with a `rules` array. An empty array skips every fact. Each
rule requires a non-empty string `pattern` and a non-empty string `value`. Unknown fields, unclosed
bracket classes, descending ranges, unknown POSIX classes, and dangling escapes cause an
initialization error. Multiple rules can assign the same label.

## Path patterns

Patterns use the matching rules of a single `.gitattributes` at the extracted repository's root.
Put the rules in the plugin's JSON config. The extracted repository determines the match root
regardless of the config file's location or the CLI working directory. Use `/` as the separator.
Matching is case-sensitive on every operating system.

- A pattern without `/` matches a complete basename at any depth. `package.json` matches both
  `package.json` and `tools/package.json`. A pattern with `/` matches the complete
  repository-relative path, so `/package.json` applies at the root and `src/api/**` is equivalent
  to `/src/api/**`.
- `*` matches zero or more bytes within a path segment, `?` matches one byte, and bracket classes
  match one byte. Classes support forms such as `[abc]`, `[0-9]`, `[!a]`, and `[[:digit:]]`. Git
  matches UTF-8 bytes, so `???.ts` matches `猫.ts`. Wildcards match leading dots.
- A whole segment of two or more asterisks can span directories. `**/file.ts` and `src/**/file.ts`
  allow zero or more intervening directories. `src/**` matches all files below `src`. Runs such as
  `ab**cd` match within one path segment. For example, `a/b**/*` requires a file below the matching
  directory, following current Git behavior. Git 2.47.3 also matches `a/b` itself for that pattern.
- Backslash escapes the following pattern character. In JSON, use `"app/\\[slug\\]/**"` for the
  directory named `[slug]`, or `"\\!important"` for a basename starting with `!`. Braces and
  parentheses are literal in ordinary patterns.
- End directory rules with `/**`. A trailing `/` is invalid. Use `api/**` for a root directory or
  `**/api/**` for a directory named `api` at any depth. An unescaped leading `!` is invalid.

See the Git manuals for the underlying matching rules.
[Git attributes](https://git-scm.com/docs/gitattributes), [Git path patterns](https://git-scm.com/docs/gitignore)

## Which plugin should I use?

What question do you want to answer about a file change? Both plugins can classify by filename
and accept user configuration.

| Analytical question                    | Guidance                                                                                                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which language or format changed?      | Use file-type. Its built-in mappings recognize common basenames and suffixes. Add mappings for custom formats.                                             |
| Which domain or role owns this change? | Use file-category. Use filenames and directory layout to express categories defined by your project.                                                       |
| How much TypeScript changed in tests?  | Use both under separate namespaces. For `src/api/users.test.ts`, file-type can emit `{"name":"TypeScript"}` and file-category emits `"test"` under `role`. |

Both can identify `package.json` as `"npm package manifest"`. File-type includes that basename
mapping. File-category can use `{ "pattern": "package.json", "value": "npm package manifest" }`.
Choose file-type to identify the kind of file. To group `package.json` and paths such as
`scripts/**` under the project role `"tooling"`, assign both patterns that value with file-category.
For full file-type syntax and precedence, see its documentation.
[File-type README](https://github.com/gitlode/gitlode/blob/main/packages/plugin-file-type/README.md)

[MIT license](LICENSE) · [Changelog](CHANGELOG.md)
