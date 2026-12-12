# Built-in plugins

Each folder here is a plugin that ships with Kopo. Built-in plugins use the same public API as any other plugin, and are plain JavaScript with no build step. Logic worth testing goes in a plugin's `src/` folder with `*.test.ts` files next to it; `npm test` runs them.

- `hello-kopo`: one action that makes Kopo say hello. A small example to copy.
- `notes`: notes in a panel with formatting; Kopo scribbles along while you write. See [docs/built-in/notes.md](../docs/built-in/notes.md).
- `timer`: a quick timer and a panel; Kopo says when time is up. See [docs/built-in/timer.md](../docs/built-in/timer.md).

See [docs/plugins.md](../docs/plugins.md) to write your own. `npm run typecheck` also checks the plugins here against the API types (`tsconfig.json`).
