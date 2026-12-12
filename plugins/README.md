# Built-in plugins

Each folder here is a plugin that ships with Kopo. Built-in plugins use the same public API as any other plugin, and are plain JavaScript with no build step.

- `hello-kopo`: one action that makes Kopo say hello. A small example to copy.

See [docs/plugins.md](../docs/plugins.md) to write your own. `npm run typecheck` also checks the plugins here against the API types (`tsconfig.json`).
