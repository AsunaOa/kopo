# Security policy

Kopo runs on your desktop, watches the mouse and keyboard, runs plugins, and
can talk to an AI provider you set up. Bugs in those parts can matter, so
reports are welcome and taken seriously.

## Supported versions

Kopo is young. Only the latest release gets security fixes. If you run an
older one, update first and check that the problem is still there.

| Version        | Supported |
| -------------- | --------- |
| latest (0.2.x) | yes       |
| older          | no        |

## Reporting a vulnerability

Please do not open a public issue, discussion or pull request for a security
problem.

Report it privately on GitHub instead: go to the
[Security tab](https://github.com/AsunaOa/kopo/security) of the repository
and choose **Report a vulnerability**. Only the maintainers see it.

Please include:

- what the problem is and what an attacker could do with it;
- the steps to reproduce it, or a small proof of concept (a test plugin, a
  manifest, a page);
- the Kopo version, the Windows version, and whether you run a release or a
  build from source;
- whether you want to be credited, and under which name.

Never send real API keys, passwords or personal data in a report. Use made-up
values.

## What happens next

Kopo is a small project, so these are aims, not promises:

- an acknowledgement within 7 days;
- a first assessment (is it a vulnerability, how serious) within 14 days;
- a fix as soon as possible, in a new release, with a GitHub security
  advisory that describes the problem and credits you if you want.

Please keep the problem private until the fix is released, or until 90 days
have passed since your report, whichever comes first. If more time is
needed, the maintainers will say why and agree on a date with you.

## What counts

Kopo makes promises about what it does and does not do. A way to break one of
them is a vulnerability. For example:

- **Plugin sandbox**: a plugin gets Node.js, files outside its own folder,
  network access without its `network:<host>` permission, or calls the core
  as another plugin.
- **Permissions**: a call goes through without the permission it needs, a
  revoked permission still works, or an update adds permissions without the
  user agreeing.
- **Keyboard**: Kopo records which keys are pressed or what is typed. It is
  only meant to know that a key was pressed, and when.
- **Network**: the core sends anything over the network that the user did
  not set up, or the assistant reaches an address other than the provider
  the user chose (including through redirects).
- **Secrets**: an API key or a plugin secret is written in plain text,
  logged, shown again in the Hub, or readable by another plugin.
- **Assistant actions**: Kopo's assistant changes something without the
  user's confirmation, unless the user ticked "Always allow" for that tool;
  or a tool call reaches a plugin with input that does not match the tool's
  declared parameters.
- **Microphone**: it is open when Kopo does not show it is listening, or
  without the user having pressed something to talk; another window than the
  chat gets it; or a recording is written to disk.
- **Focus and clicks**: the companion window takes keyboard focus or blocks
  clicks outside its visible shapes in a way that can be abused.

## What does not count

These are known limits, described in the documentation, not vulnerabilities:

- **What a plugin does with the permissions you gave it.** A plugin allowed
  to read the clipboard can read what you copy; a plugin allowed to reach a
  host can send it what it has. The sandbox limits plugins, it does not make
  untrusted ones safe. See
  [Plugins reduce risk, they do not remove it](docs/plugins.md#plugins-reduce-risk-they-do-not-remove-it).
- **Prompt injection on its own.** Text the assistant reads (a note, a tool
  result) can try to steer the model. That alone is not a vulnerability: it
  is one when it leads to an action without the user's confirmation, or to
  data going somewhere it should not.
- **What the AI provider does** with the conversations you send it, or with
  your key. That is between you and the provider.
- **Attacks that need control of your computer or your user account**, such
  as editing Kopo's files in its user data folder or running code as you.
- **Bugs in Electron or Chromium** that Kopo does not make worse. Report them
  upstream. A Kopo release that ships a known vulnerable Electron version is
  in scope, though.
- Crashes or slowdowns that need a plugin you installed on purpose to cause
  them.

When in doubt, report it anyway.

## Thanks

People who report vulnerabilities responsibly are credited in the security
advisory and the release notes, unless they prefer not to be.
