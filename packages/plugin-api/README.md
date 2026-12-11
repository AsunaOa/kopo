# @kopo/plugin-api

Types and manifest schema for Kopo plugins. Not published yet.

- `@kopo/plugin-api`: the `window.kopo` types (API v1), the skin types and the
  manifest validator.
- `@kopo/plugin-api/manifest`: only the validator and the manifest types.
- `@kopo/plugin-api/global`: declares `window.kopo` for plugin code
  (`import type {} from '@kopo/plugin-api/global'`).

`validateManifest(json)` checks a parsed `kopo-plugin.json` and returns either
the manifest or every error found, each with the path of the field, a code and
its values. `describeIssue(error)` turns one into an English message.

`kopoApi` accepts a subset of semver ranges: `1.2.3`, `1.2`, `1.x`, `^1.2`,
`~1.2`, comparators with a full version such as `>=1.0.0 <2.0.0`, and `||`.
