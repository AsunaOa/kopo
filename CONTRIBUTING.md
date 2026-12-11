# Contributing to Kopo

Thanks for your interest. Kopo is early, so the best way to help right now is to open an issue with an idea or a bug.

## Setup

Requirements: Node.js 22.12 or later, npm.

```
npm install
npm run dev
```

Useful commands:

```
npm run lint
npm run typecheck
npm test
```

`npm run test:security` builds and runs the plugin sandbox checks in a real Electron (no Node access in plugins, no network, nothing outside the plugin folder, permission checks). Run it when you touch the plugin host or the plugin preload.

## Guidelines

- Keep the core small. If something can be a plugin, it should be one.
- Plugins must work through the public plugin API only.
- Never make the companion steal keyboard focus.
- Nothing leaves the user's computer without an explicit permission.
- Add tests for logic that does not need a window (state machines, layout math, manifest validation).

## Commits

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add idle animation
fix: keep the window out of the taskbar
docs: describe the plugin manifest
```

## Pull requests

- One topic per pull request.
- Describe what changes and why.
- Make sure lint, typecheck and tests pass.

## Writing a plugin

The plugin API is documented in `docs/plugins.md` (coming with the first plugin release).
