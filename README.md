# Kopo

[Français](README.fr.md)

Kopo is a small digital spirit that lives on your desktop. It has a personality, it reacts to what you do, and everything else it can do comes from plugins.

> Status: early development. Nothing is released yet.

## Idea

- **A tiny core.** A transparent window, a companion that walks, sleeps and reacts to your mouse and keyboard, and a plugin API.
- **Everything else is a plugin.** Notes, clipboard history, timers, new looks for Kopo. The built-in features use the same API as third-party plugins. The one exception is the assistant, which is part of Kopo.
- **Quick actions.** Hover over Kopo and a half-circle of icons unfolds above it. Kopo looks at the icon you point to.
- **Discreet.** It never steals keyboard focus and never gets in the way of your work.
- **Private.** Everything stays on your computer. No telemetry, no account. A plugin must declare what it needs, and you accept before installing it.

## Planned features

- Quick-action menu with pinned icons
- Notes, clipboard history, timer
- Talk with Kopo: bring your own API key (Anthropic, OpenAI, Mistral, Gemini, local models), off until you set it up. See [docs/assistant.md](docs/assistant.md)
- Skins: change how Kopo looks
- A manager window (Kopo Hub) for settings and plugins
- Later: a plugin library

## Platforms

Windows first. macOS and Linux later.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md). Please do not open
a public issue for it.

## License

[MIT](LICENSE)
