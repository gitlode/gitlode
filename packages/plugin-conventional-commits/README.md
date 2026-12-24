# @gitlode/plugin-conventional-commits

Parse commit messages with [conventional-commits-parser](https://www.npmjs.com/package/conventional-commits-parser) and write the parsed result under
`extensions["conventional-commits"]` in every gitlode output record.

The plugin uses the commit message from the source commit for both commit facts and file-change
facts, so the same parsed payload is available on both record types.

## Installation

```bash
npm install -g @gitlode/plugin-conventional-commits
```

## Usage

Configure gitlode with `--config`:

```json
{
  "version": 1,
  "extensions": {
    "conventional-commits": {
      "entrypoint": "@gitlode/plugin-conventional-commits"
    }
  }
}
```

Run gitlode:

```bash
gitlode -r main --config ./gitlode.config.json ./my-repo
```

Each emitted record will include:

```json
{
  "extensions": {
    "conventional-commits": {
      "merge": null,
      "revert": null,
      "header": "feat(parser): add plugin docs",
      "body": "Expand README and CHANGELOG.",
      "footer": "Refs: #123",
      "notes": [],
      "mentions": [],
      "references": [
        {
          "raw": "Refs: #123",
          "action": null,
          "owner": null,
          "repository": null,
          "prefix": "#",
          "issue": "123"
        }
      ],
      "type": "feat",
      "scope": "parser",
      "subject": "add plugin docs"
    }
  }
}
```

The exact payload shape follows the upstream `conventional-commits-parser` result. Common fields
include `type`, `scope`, `subject`, `body`, `footer`, `notes`, `mentions`, and `references`.

For example, `fix: #1 Fixes #2` produces two references. Only the second has the action
`Fixes`. A label such as `#general` does not count as an issue reference. Parser updates can
change these results when you re-extract older commits.

## Configuration

This plugin does not define any plugin-specific configuration.

You can omit `config` entirely:

```json
{
  "version": 1,
  "extensions": {
    "conventional-commits": {
      "entrypoint": "@gitlode/plugin-conventional-commits"
    }
  }
}
```

## Compatibility

The supported gitlode range is declared in `peerDependencies.gitlode` in
[`package.json`](package.json). If the running gitlode version falls outside this range,
gitlode emits a warning and continues.

## License

[MIT](LICENSE)

## Changelog

[Changelog](CHANGELOG.md)
