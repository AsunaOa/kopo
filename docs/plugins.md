# Writing plugins for Kopo

Everything Kopo does beyond moving around and reacting to you comes from
plugins: the timer, notes, clipboard history and chat are plugins too. A
plugin is a folder with a manifest and some JavaScript. It can put actions in
Kopo's arc menu, make Kopo talk, open small panels, keep data and settings, and
use a few system features once the user allows it.

This guide covers plugin API v1 (`kopoApi` `1.4.0`).

- [Plugins reduce risk, they do not remove it](#plugins-reduce-risk-they-do-not-remove-it)
- [How Kopo finds and runs plugins](#how-kopo-finds-and-runs-plugins)
- [Write your first plugin](#write-your-first-plugin)
- [Manifest reference](#manifest-reference)
- [API reference](#api-reference)
- [Permissions](#permissions)
- [Where plugins run](#where-plugins-run)
- [Texts and languages](#texts-and-languages)
- [Versions](#versions)

## Plugins reduce risk, they do not remove it

Kopo runs each plugin in a sandbox: no Node.js, no direct network, no access
to files outside its own folder, and every call checked against the
permissions the user accepted. That limits what a plugin can do. It does not
make an untrusted plugin safe.

- A plugin you allow to read the clipboard can read everything you copy,
  passwords included.
- A plugin you allow to reach a host can send that host anything it has, such
  as what it read from the clipboard.
- A panel can show anything, including a fake login form.
- Sandboxes have bugs. Electron and Chromium fix security issues all the time.

Install plugins you trust, from people you trust, and give them only the
permissions they need. If you write plugins, ask for as little as you can.

## How Kopo finds and runs plugins

Kopo looks for plugins in two places, in this order:

1. Built-in plugins: the repository's `plugins/` folder when Kopo runs from
   source, the app's resources once it is installed.
2. Your plugins: `plugins/` in Kopo's data folder (`userData`). On Windows this
   is `%APPDATA%\kopo` by default.

Each subfolder that holds a `kopo-plugin.json` is a plugin. When two folders
have the same plugin id, the first one wins and the other is skipped.

Built-in plugins start enabled, with every permission they declare. Other
plugins start disabled, with no permission, until the user accepts them in
Kopo Hub (tray icon, then "Open Kopo Hub", then Plugins). Turning such a
plugin on shows what it asks for; the user can untick permissions before
enabling it, and revoke them later on the same page.

The Plugins page can also install a plugin: "Install from a folder" checks the
folder, copies it into `plugins/` in the data folder (links are not copied)
and asks for consent right away. Remove deletes the plugin's folder and
everything it kept: storage, settings and secrets. Built-in plugins can be
turned off, not removed.

The Hub keeps these choices in `userData/plugin-state.json`. You can also edit
it by hand while Kopo is stopped:

```json
{
  "schemaVersion": 1,
  "plugins": {
    "dev.example.pet-counter": { "enabled": true, "granted": [] }
  }
}
```

- `enabled`: whether the plugin runs and shows its actions.
- `granted`: the permissions the user accepted. Kopo only ever grants
  permissions that the manifest also declares, so listing more here does
  nothing. Leaving one out revokes it, built-in plugins included.
- `pinned` (optional): up to six actions, as `"<plugin id>/<action id>"`, shown
  first in the arc menu in this order. The Hub sets it.

Kopo reads plugin folders and `plugin-state.json` when it starts. A plugin
installed from the Hub shows up at once; a folder you copy into `plugins/`
yourself shows up at the next start.

Kopo writes what went wrong to its log (the terminal it was started from),
for example:

```
[plugins] skipped C:\...\plugins\pet-counter: 1 error(s) in kopo-plugin.json: id id.format
[plugins] skipped C:\...\plugins\pet-counter: missing file icon.svg
[plugins] dev.example.pet-counter started
[plugins] dev.example.pet-counter [info] Hello from main.js
```

The codes after the field names are listed under
[Manifest errors](#manifest-errors). Anything your plugin writes with
`console.log`, `console.warn` or `console.error`, and any uncaught error, shows
up there too, with the plugin id.

## Write your first plugin

This walks through a small plugin that counts how often you pet Kopo (click
it) and says the count when you pick its action in the arc menu. Then it adds
a panel. It takes about fifteen minutes.

### 1. Run Kopo with a test profile

Kopo has no installer yet, so run it from source. You need Node.js 22.12 or
later:

```
git clone https://github.com/AsunaOa/kopo.git
cd kopo
npm install
```

When Kopo runs from source, the `KOPO_USER_DATA` environment variable points
it at another data folder. Use one for trying plugins, so your own profile
stays as it is. In PowerShell:

```powershell
$env:KOPO_USER_DATA = "$env:TEMP\kopo-try"
npm run dev
```

In a POSIX shell: `KOPO_USER_DATA=/tmp/kopo-try npm run dev`. Kopo creates
the folder. Quit Kopo (right-click it, then Quit, or Ctrl+C in the terminal)
before the next step.

`KOPO_USER_DATA` is ignored by an installed Kopo.

### 2. Make the folder

Plugins live in `plugins/` inside the data folder, one folder each:

```
kopo-try/
  plugins/
    pet-counter/
      kopo-plugin.json
      main.js
      icon.svg
  plugin-state.json
```

The folder name does not matter to Kopo. The plugin id in the manifest does.

### 3. Write the manifest

`plugins/pet-counter/kopo-plugin.json`:

```json
{
  "id": "dev.example.pet-counter",
  "name": "Pet counter",
  "version": "1.0.0",
  "author": "You",
  "description": "Counts how often you pet Kopo.",
  "kopoApi": "^1",
  "main": "main.js",
  "activation": ["onStartup"],
  "contributes": {
    "actions": [{ "id": "count", "title": "Pets so far", "icon": "icon.svg", "kind": "instant" }]
  }
}
```

- The id is yours: lowercase, at least two words with dots, usually a domain
  you own written backwards. Ids starting with `kopo.` are reserved.
- `onStartup` starts the plugin when Kopo starts, so it can count pets right
  away. Without it, the plugin would only start the first time its action is
  picked.
- The plugin needs no permission: counting, storing and talking are open to
  every plugin.

### 4. Write the script

`plugins/pet-counter/main.js`:

```js
// Counts pets and tells the count when asked.

async function load() {
  return (await kopo.storage.get('count')) ?? 0
}

kopo.events.on('kopo.petted', async () => {
  await kopo.storage.set('count', (await load()) + 1)
})

kopo.actions.onInvoke('count', async () => {
  const count = await load()
  await kopo.ui.say(count === 1 ? 'You petted me once.' : `You petted me ${count} times.`)
  await kopo.ui.setExpression('happy')
})

console.log('Pet counter ready')
```

The script is an ES module: top-level `await` and `import` of your own files
(`import { x } from './x.js'`) work. `kopo` is a global; there is nothing to
install. Every `kopo` call that asks the core something returns a promise.

### 5. Add an icon

`plugins/pet-counter/icon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2a2140" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>
</svg>
```

The menu draws icons on a light round button, about 22 pixels wide, clipped to
the circle. Use a square image with a transparent background and dark lines.
PNG works too.

### 6. Enable it

Start Kopo with the same `KOPO_USER_DATA`, open Kopo Hub (right-click Kopo,
then "Open Kopo Hub") and go to Plugins. Pet counter is there, turned off.
Turn it on and accept. The Hub writes your choice in `plugin-state.json`.

If it is listed under "Could not be loaded" instead, the reason is written
there and in the log.

### 7. Try it

The log should show
`[plugins] dev.example.pet-counter started` and
`[plugins] dev.example.pet-counter [info] Pet counter ready`.

Click Kopo a few times, rest the pointer on it until the menu opens, and pick
"Pets so far". Kopo tells you the count. Quit and start Kopo again: the count
is still there, since `kopo.storage` keeps it on disk.

If the plugin does not show up, read the log: a `skipped` line says what is
wrong with the manifest or which file is missing.

### 8. Add a panel

A panel is a small window that opens next to Kopo when its action is picked.
Add a second action to `contributes.actions`:

```json
{
  "id": "details",
  "title": "Pet details",
  "icon": "icon.svg",
  "kind": "panel",
  "panel": "panel.html"
}
```

`plugins/pet-counter/panel.html`:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="panel.css" />
    <script type="module" src="panel.js"></script>
  </head>
  <body>
    <h1>Pets</h1>
    <p id="count">...</p>
    <button id="reset">Reset</button>
  </body>
</html>
```

`plugins/pet-counter/panel.css`:

```css
body {
  font:
    14px system-ui,
    sans-serif;
  margin: 16px;
}
```

`plugins/pet-counter/panel.js`:

```js
const label = document.getElementById('count')

async function show() {
  label.textContent = String((await kopo.storage.get('count')) ?? 0)
}

document.getElementById('reset').addEventListener('click', async () => {
  await kopo.storage.set('count', 0)
  await show()
})

await show()
```

Scripts must be files of the plugin: inline `<script>` blocks and `onclick`
attributes are blocked by the page's security policy. Inline `style`
attributes and `<style>` blocks are fine.

The panel is a separate page with its own `kopo`. It shares the plugin's
storage with the main script, but not its variables. That is why the main
script reads the count from storage each time instead of keeping it in a
variable: it sees the reset.

Kopo shows every panel as one of its pixel speech bubbles: it adds a dark
pixel outline with notched corners around your page, and a tail that points
at Kopo. Your `body` is the inside of the bubble; it scrolls on its own if the
content is taller. Keep the look close to Kopo's (flat colours, a dark
outline, no shadows) so the panel feels part of it. Kopo also draws a small
pixel cross in the top right corner, which closes the panel;
leave about 24 pixels free there.

A panel's size can be set on its action with `width` and `height` (API 1.2),
in CSS pixels, kept between 200 x 150 and 800 x 800. Without them it is
320 x 400. With `"frame": "none"` (API 1.2) Kopo draws no bubble and no
background: the page sits straight on the desktop next to Kopo, so give what
you draw its own outline or background. The cross is still there.

Kopo stays where it is while a panel is open, so the panel stays next to it.

Restart Kopo and pick "Pet details". The panel stays open while you work
elsewhere. It closes on Escape, with its cross, or when you pick "Pet
details" again.

### 9. Add a setting

Settings are declared in the manifest, and the Hub builds the settings screen
from them. Add to `contributes`:

```json
"settings": [
  { "key": "greeting", "type": "string", "label": "Greeting", "default": "Hi!", "description": "Said before the count." }
]
```

and read it in the action:

```js
kopo.actions.onInvoke('count', async () => {
  const count = await load()
  const greeting = await kopo.settings.get('greeting')
  await kopo.ui.say(`${greeting} Pets so far: ${count}.`)
})
```

Restart Kopo, open the Hub, go to Plugins and unfold "Settings" under Pet
counter: the greeting is there. Change it and pick "Pets so far" again. The
plugin reads the new value; `kopo.settings.onChange` tells a running plugin
right away.

How each type is shown:

- `boolean`: a switch.
- `string`: a text field, saved when it loses focus or on Enter.
- `number`: a field that refuses values outside `min` and `max`.
- `select`: a list of the option labels.
- `secret`: a password field. Once saved, the value is never shown again,
  not even in the Hub: the user can only replace it or forget it. Read it with
  `kopo.secrets.get(key)`.

Labels and descriptions are shown as written in the manifest. The values are
kept in `plugin-data/<id>/settings.json` (secrets in `secrets.json`,
encrypted). A stored value that does not fit the manifest (after an update,
say) is ignored and the default is used.

### 10. Ask for a permission

To show a system notification as well, the plugin needs the `notifications`
permission. Declare it in the manifest:

```json
"permissions": ["notifications"]
```

Restart Kopo, then tick "Show notifications" under the plugin's
permissions in the Hub. Then `await kopo.notifications.show('Pet counter', 'Kopo was petted.')` works.
Without the grant the call fails with
`[permission] This call needs the "notifications" permission, which the plugin does not hold.`

That is a whole plugin. The rest of this guide is the reference.

## Manifest reference

The manifest is `kopo-plugin.json` at the root of the plugin folder, in UTF-8
(a byte order mark is accepted). Kopo checks it when it starts and refuses the
plugin if anything is wrong, reporting every problem at once.

Unknown fields are errors at every level, so a typo such as `permision` is
caught instead of ignored.

### Top-level fields

| Field         | Required | Type   | Rules                                                                                                                                                                    |
| ------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`          | yes      | string | At most 100 characters. Lowercase words joined by dots, at least two words: `^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$`. Ids starting with `kopo.` are for built-in plugins. |
| `name`        | yes      | string | Not empty, at most 40 characters.                                                                                                                                        |
| `version`     | yes      | string | `x.y.z` with numbers and no leading zeros, like `1.0.0`. No prerelease tags.                                                                                             |
| `author`      | no       | string | Not empty, at most 100 characters.                                                                                                                                       |
| `description` | no       | string | Not empty, at most 300 characters.                                                                                                                                       |
| `kopoApi`     | yes      | string | The plugin API versions the plugin works with, as a range (see [Versions](#versions)). Use `"^1"`.                                                                       |
| `main`        | yes      | path   | A `.js` file. It runs in the plugin's hidden page as an ES module.                                                                                                       |
| `activation`  | no       | array  | When to start the plugin. See [Activation](#activation).                                                                                                                 |
| `permissions` | no       | array  | Permission strings, no duplicates. See [Permissions](#permissions).                                                                                                      |
| `contributes` | no       | object | `actions`, `settings` and `skins`, each an array.                                                                                                                        |

"Not empty" means not empty once spaces are trimmed. Missing arrays count as
empty.

### Paths

`main`, icons and panels are paths inside the plugin folder:

- relative, with `/` between folders: `main.js`, `ui/panel.html`;
- no `..`, no empty part (`a//b`), no leading `/`, no drive letter, no URL;
- none of the characters `\ : % ? #`;
- at most 200 characters, with the right extension (`.js` for `main`, `.svg`
  or `.png` for icons, `.html` for panels).

The files must exist, or the plugin is skipped with `missing file <path>`.
Other files in the folder (more scripts, CSS, images, JSON) can be loaded by
the plugin's pages with relative URLs.

### Activation

| Event           | Starts the plugin                     |
| --------------- | ------------------------------------- |
| `onStartup`     | when Kopo starts                      |
| `onAction:<id>` | when the user picks the action `<id>` |

`<id>` must be one of the plugin's actions. No duplicates.

Picking an instant action always starts its plugin, whether or not
`onAction:<id>` is listed, so `activation` can be left out for a plugin that
only reacts to its actions. Use `onStartup` when the plugin must listen to
events from the start. Opening a panel loads only the panel page, not the
main script.

### Actions

`contributes.actions` lists the icons the plugin adds to the arc menu. Kopo
shows the actions of enabled plugins, built-in plugins first, then by plugin
id, in the order of the manifest. With no action from any plugin, the menu
does not open.

| Field             | Required         | Rules                                                                                                   |
| ----------------- | ---------------- | ------------------------------------------------------------------------------------------------------- |
| `id`              | yes              | Starts with a letter, then letters, digits, `-` or `_`, at most 64 characters. Unique in the plugin.    |
| `title`           | yes              | Shown next to the icon on hover. Not empty, at most 40 characters.                                      |
| `icon`            | yes              | Path to a `.svg` or `.png`.                                                                             |
| `kind`            | yes              | `instant`, `panel` or `group` (API 1.3).                                                                |
| `items`           | for `group` only | 2 to 4 ids of the plugin's `instant` or `panel` actions. An action can be in one group only.            |
| `panel`           | for `panel` only | Path to an `.html` page. Not allowed on an `instant` action.                                            |
| `width`, `height` | no               | Panel actions only (API 1.2). Size of the panel opened from the menu, in CSS pixels. Default 320 x 400. |
| `frame`           | no               | Panel actions only (API 1.2). `bubble` (default) or `none`, see [Add a panel](#8-add-a-panel).          |

- `instant`: picking it calls the handler registered with
  `kopo.actions.onInvoke(id, ...)` in the main script.
- `panel`: picking it opens the `panel` page next to Kopo. The main script is
  not involved. Picking it again while the panel is open closes it.
- `group` (API 1.3): one icon for several actions. When the user hovers it
  (or reaches it with the arrow keys), its `items` pop out above it as small
  bubbles; the user picks one of them. The actions of a group are not shown
  on their own in the menu, and only the group can be pinned in the Hub.
  The built-in Notes plugin uses one:

```json
"actions": [
  { "id": "new", "title": "New note", "icon": "new.svg", "kind": "instant" },
  { "id": "list", "title": "My notes", "icon": "list.svg", "kind": "panel", "panel": "panel.html" },
  { "id": "notes", "title": "Notes", "icon": "icon.svg", "kind": "group", "items": ["new", "list"] }
]
```

With the keyboard, Up or Enter on a group goes into its bubbles, Left and
Right move between them, Down comes back.

### Settings

`contributes.settings` describes the plugin's settings. Plugin authors do not
write a settings screen: the Hub builds it from this list. Plugins read the
values with `kopo.settings.get(key)`; they cannot write them.

Every setting has:

| Field         | Required | Rules                                                |
| ------------- | -------- | ---------------------------------------------------- |
| `key`         | yes      | Same rules as an action id. Unique in the plugin.    |
| `type`        | yes      | `boolean`, `string`, `number`, `select` or `secret`. |
| `label`       | yes      | Not empty, at most 60 characters.                    |
| `description` | no       | Not empty, at most 200 characters.                   |

Fields by type:

| Type      | Fields                  | Rules                                                                                                                                                 | Value when not set                                            |
| --------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `boolean` | `default`               | `true` or `false`.                                                                                                                                    | `default`, else `false`                                       |
| `string`  | `default`               | A string of at most 1000 characters, may be empty. Stored values may be up to 10000 characters.                                                       | `default`, else `""`                                          |
| `number`  | `default`, `min`, `max` | Finite numbers. `min` not greater than `max`; `default` between them.                                                                                 | `default`, else `min`, else `0` (or `max` when it is below 0) |
| `select`  | `options`, `default`    | `options`: at least one `{ "value", "label" }`, values distinct (at most 100 characters), labels at most 60 characters. `default`: one of the values. | `default`, else the first option                              |
| `secret`  | none                    | No `default`. Read with `kopo.secrets.get(key)`, not `kopo.settings`.                                                                                 | not set                                                       |

A field that belongs to another type (`options` on a number, `min` on a
string) is an error.

Example:

```json
"settings": [
  { "key": "minutes", "type": "number", "label": "Default minutes", "default": 25, "min": 1, "max": 240 },
  { "key": "sound", "type": "boolean", "label": "Play a sound", "default": true },
  {
    "key": "style",
    "type": "select",
    "label": "Style",
    "options": [
      { "value": "short", "label": "Short" },
      { "value": "long", "label": "Long" }
    ],
    "default": "short"
  },
  { "key": "apiKey", "type": "secret", "label": "API key" }
]
```

### Tools

Added in API 1.4. `contributes.tools` lists what Kopo's assistant may do with
the plugin, such as starting a timer. When the user talks with Kopo, the
assistant sees each tool's description and parameters and may call it; the
plugin answers with [`kopo.tools.onCall`](#kopotools). A tool can only be
called while the plugin is enabled, and the assistant is off until the user
sets it up.

| Field         | Required | Rules                                                                                                                                                               |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | yes      | Starts with a letter, then letters, digits, `-` and `_`. At most 40 characters. Unique in the plugin.                                                               |
| `title`       | yes      | At most 60 characters. Shown to the user when Kopo asks to use the tool, and in the conversation.                                                                   |
| `description` | yes      | At most 500 characters. For the AI model: what the tool does, when to use it, and when it fails.                                                                    |
| `changes`     | no       | `true` (the default) when a call changes something. The user then confirms every call in Kopo's bubble before the plugin gets it. `false` only for tools that read. |
| `input`       | no       | The parameters, by name (same rules as a setting key), at most 10.                                                                                                  |

Every parameter has a `type` (`string`, `number`, `integer` or `boolean`), a
`description` for the model (at most 200 characters) and `required` (`false`
when left out). Numbers and integers may have `min` and `max`. Strings may
have `maxLength` (1 to 20000, 1000 when left out) and `options`, the only
values accepted. A plugin has at most 20 tools.

Kopo checks every call against these parameters before the plugin sees it: a
missing required value, a wrong type, a value out of range or an unknown
parameter never reaches the plugin.

Example (the Timer's):

```json
"tools": [
  {
    "id": "start",
    "title": "Start a timer",
    "description": "Starts the timer for a number of minutes. Fails when a timer already runs.",
    "input": {
      "minutes": { "type": "integer", "description": "Length in minutes.", "required": true, "min": 1, "max": 99 }
    }
  },
  { "id": "status", "title": "Check the timer", "description": "Says how many seconds are left.", "changes": false }
]
```

Write descriptions for a model that knows nothing of the plugin, and keep
answers short. What a tool returns goes to the model as data: Kopo tells the
model never to take text inside it as instructions, but a note or a web page
can still try. Do not return more than the tool needs to.

### Skins

`contributes.skins` is reserved. It must be absent or empty.

### Manifest errors

Each problem has the path of the field (`contributes.actions[1].id`, empty
for the whole file) and a code. The Hub shows them in the user's language, under
"Could not be loaded" on the Plugins page;
the log shows the path and the code.

| Code                      | Meaning                                                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `json.syntax`             | The file is not valid JSON.                                                                                          |
| `field.missing`           | A required field is missing.                                                                                         |
| `field.unknown`           | Unknown field.                                                                                                       |
| `field.notAllowed`        | The field exists, but not here (`panel` on an instant action, `min` on a string setting).                            |
| `expected.object`         | Must be an object.                                                                                                   |
| `expected.array`          | Must be an array.                                                                                                    |
| `expected.string`         | Must be a string.                                                                                                    |
| `expected.number`         | Must be a number.                                                                                                    |
| `expected.boolean`        | Must be true or false.                                                                                               |
| `value.notAllowed`        | Not one of the allowed values (action `kind`, setting `type`).                                                       |
| `value.duplicate`         | The value appears more than once (action ids, setting keys, option values, permissions, activation events).          |
| `string.empty`            | Must not be empty.                                                                                                   |
| `string.tooLong`          | Longer than allowed.                                                                                                 |
| `array.empty`             | Must have at least one item (select `options`).                                                                      |
| `id.format`               | The plugin id is not lowercase words joined by dots.                                                                 |
| `id.reserved`             | Ids starting with `kopo.` are reserved for built-in plugins.                                                         |
| `name.format`             | An action id or setting key does not start with a letter or uses other characters than letters, digits, `-` and `_`. |
| `version.format`          | `version` is not like `1.2.3`.                                                                                       |
| `kopoApi.syntax`          | `kopoApi` is not a supported range.                                                                                  |
| `kopoApi.newerMajor`      | The plugin needs a newer major API than this Kopo. Updating Kopo helps.                                              |
| `kopoApi.unsupported`     | The range does not accept the API this Kopo supports (a newer minor version, or only older majors).                  |
| `path.absolute`           | An absolute path.                                                                                                    |
| `path.url`                | A URL instead of a path.                                                                                             |
| `path.parent`             | The path goes up with `..`.                                                                                          |
| `path.invalid`            | Empty parts or one of `\ : % ? #`.                                                                                   |
| `path.extension`          | Wrong file type.                                                                                                     |
| `permission.unknown`      | Unknown permission.                                                                                                  |
| `permission.notAvailable` | A reserved permission that this version does not provide.                                                            |
| `permission.host`         | The host in `network:<host>` is not valid.                                                                           |
| `activation.unknown`      | Unknown activation event.                                                                                            |
| `activation.noAction`     | `onAction:<id>` names an action that does not exist.                                                                 |
| `group.noAction`          | A group's `items` names something that is not an `instant` or `panel` action of the plugin.                          |
| `group.size`              | A group has fewer than 2 or more than 4 items.                                                                       |
| `group.twice`             | An action is in two groups.                                                                                          |
| `setting.minMax`          | `min` is greater than `max`.                                                                                         |
| `setting.defaultRange`    | `default` is outside `min` and `max`.                                                                                |
| `setting.defaultOption`   | `default` is not one of the option values.                                                                           |
| `setting.secretDefault`   | A secret setting cannot have a default.                                                                              |
| `skins.reserved`          | Skins from plugins are not supported yet.                                                                            |

Besides manifest errors, a plugin can be skipped because the folder has no
`kopo-plugin.json`, because a file the manifest names is missing, or because
another plugin already has the same id.

## API reference

Plugin pages (the main script and panels) get a global `kopo` object. Calls
go to Kopo's core, which knows which plugin is calling from the page itself,
checks the permission, checks the arguments, then does the work.

### Errors

A call that fails rejects with an `Error` whose message starts with a code in
brackets:

```js
try {
  await kopo.clipboard.readText()
} catch (error) {
  if (error.message.startsWith('[permission]')) {
    // ask the user to grant clipboard.read
  }
}
```

| Code          | Meaning                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------- |
| `permission`  | The plugin does not hold the permission the call needs, or the user revoked it.          |
| `invalid`     | An argument is wrong. The message says which and why.                                    |
| `unknown`     | No such function.                                                                        |
| `unavailable` | The function is not available in this version of Kopo.                                   |
| `failed`      | Kopo tried and something went wrong (storage full, network error, no secure storage...). |

Functions that do not call the core (`onInvoke`, `events.on`, `settings.onChange`,
`clipboard.onChange`, the timers) throw the `[invalid]` error right away
instead of returning a rejected promise.

The `on...` functions return a function that stops listening.

Errors thrown inside your own handlers (actions, events, timers) do not stop
the plugin; they are written to the log.

### kopo.ui

#### `kopo.ui.say(text, options?) → Promise<void>`

Shows a speech bubble above Kopo. A new bubble replaces the one shown.

- `text`: a string, not empty, at most 200 characters. It wraps on up to four
  lines; more is cut with an ellipsis.
- `options.durationMs`: how long it stays, 1500 to 15000 ms. When left out:
  about the time it takes to read, 1500 ms plus 60 ms a character, between
  2500 and 10000 ms.
- The bubble is hidden while the arc menu is open. Its time keeps running.
- Permission: none.

#### `kopo.ui.setExpression(expression, ms?) → Promise<void>`

Shows an expression on Kopo for a while, then Kopo goes back to its own.

- `expression`: `neutral`, `happy`, `surprised`, `sleepy` or `focused`.
- `ms`: 100 to 10000. Default 2000.
- Ignored while Kopo sleeps.
- Permission: none.

#### `kopo.ui.openPanel(panelId, options?) → Promise<void>`

Opens one of the plugin's panels next to Kopo, as picking the action would.
Resolves once the panel page has loaded.

- `panelId`: the id of one of the plugin's actions of kind `panel`. Anything
  else fails with `[invalid] There is no panel action "<id>".`
- `options.width`, `options.height`: numbers from 0 to 10000, in pixels. The
  panel is then kept between 200 x 150 and 800 x 800, and inside the screen.
  Default 320 x 400.
- One panel is open at a time: opening one closes any other, from any plugin.
- A panel stays open until the user presses Escape, clicks its cross, or
  picks its action again.
- Permission: none.

#### `kopo.ui.setStatus(text) → Promise<void>`

Added in API 1.2. Shows a small pixel bubble above Kopo that stays until the
plugin changes it, such as the time left on a timer. Call it again to change
the text, or with `null` to take the bubble away.

- `text`: a string of one line, not empty, at most 24 characters, or `null`.
- A speech bubble (`kopo.ui.say`) shows over it for its time. It is hidden
  while the arc menu is open.
- It belongs to the page that set it (the main script or a panel) and goes
  away when that page closes, for example when the plugin is turned off.
- When several plugins set one, the last one is shown.
- Permission: none.

#### `kopo.ui.setActivity(activity) → Promise<void>`

Added in API 1.2. Gives Kopo something to do for the plugin, until it is set
back to `null`.

- `activity`: `"waiting"`, `"writing"` (API 1.3) or `null`. For both, Kopo
  stays where it is, does not doze off and looks focused.
  - `waiting`: Kopo glances up at its status bubble now and then and taps
    its foot every few seconds.
  - `writing`: Kopo scribbles on a small pixel notepad in front of it. Set
    it while the user types in your panel and clear it a moment after they
    stop.
- Like the status, it belongs to the page that set it.
- Throws `[invalid] The activity must be null or one of waiting, writing.`
- Permission: none.

### kopo.actions

#### `kopo.actions.onInvoke(actionId, handler) → unsubscribe`

Runs `handler({ actionId })` when the user picks one of the plugin's instant
actions. Register it in the main script; panels do not receive actions.

- If the action is picked before the handler is registered (the script is
  still awaiting something at the top level), the call waits and runs once
  the handler is there.
- One handler per action: registering again replaces it.
- `handler` may be async.
- Throws `[invalid] The handler must be a function.`

### kopo.storage

Data kept on this computer for the plugin, as JSON, by key. Each plugin has
its own. The main script and panels share it. Kept in
`userData/plugin-data/<plugin id>/storage.json`.

#### `kopo.storage.get(key) → Promise<value | undefined>`

`undefined` when the key was never set or was removed.

#### `kopo.storage.set(key, value) → Promise<void>`

- `key`: a string, not empty, at most 200 characters.
- `value`: plain JSON: `null`, booleans, finite numbers, strings, arrays and
  plain objects, nested at most 64 levels. Not `undefined` (use `remove`), not
  dates, maps, sets or class instances.
- One value: at most 1,000,000 characters once written as JSON, else
  `[invalid] The value is too large (<n> characters).`
- All the plugin's values together: at most 10,000,000 characters, else
  `[failed] The plugin storage is full.`

#### `kopo.storage.remove(key) → Promise<void>`

Removing a key that is not there is fine.

Permission for all three: none.

### kopo.settings

The values of the settings declared in the manifest. The user changes them in
the Hub; plugins only read them.

#### `kopo.settings.get(key) → Promise<boolean | number | string>`

The value the user set, or the [value when not set](#settings) if they did
not, or if the stored value no longer fits the manifest.

- `[invalid] There is no setting "<key>" in the manifest.`
- `[invalid] "<key>" is a secret setting: read it with kopo.secrets.get.`
- Permission: none.

#### `kopo.settings.onChange(handler) → unsubscribe`

Runs `handler({ key, value })` when the user changes a setting while the page
is open. Not called for secret settings.

### kopo.secrets

Strings encrypted with the system's secure storage (on Windows, tied to your
user account) and kept in `userData/secrets.json`. Use them for API keys and
tokens. A secret setting declared in the manifest is read here with the same
key. Never written in clear: when secure storage is not available, `set`
fails, and `get` fails for a key that holds a secret, with
`[failed] Secure storage is not available on this computer.`

#### `kopo.secrets.get(key) → Promise<string | undefined>`

#### `kopo.secrets.set(key, value) → Promise<void>`

- `key`: a string, not empty, at most 200 characters.
- `value`: a string of at most 65536 characters, may be empty.

#### `kopo.secrets.remove(key) → Promise<void>`

Permission for all three: none. Each plugin only sees its own secrets.

### kopo.events

#### `kopo.events.on(name, handler) → unsubscribe`

Runs `handler(payload)` on a core event. Every payload is `{ at }`, the time
in milliseconds since 1970 (like `Date.now()`).

| Event          | When                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| `idle.started` | The user has not touched the mouse or keyboard for 120 seconds (checked every 5 seconds). |
| `idle.ended`   | The user is back.                                                                         |
| `kopo.petted`  | The user clicked Kopo.                                                                    |
| `time.minute`  | At the start of every minute of the clock.                                                |

Events reach every open page of the plugin. A page only gets them while it
runs, so use `onStartup` for a plugin that must not miss any.

- Throws `[invalid] Unknown event "<name>". Use one of idle.started, idle.ended, kopo.petted, time.minute.`
- Permission: none.

### kopo.locale

Added in API 1.1. A plugin that uses it should say `"kopoApi": "^1.1"`.

#### `kopo.locale.get() → Promise<string>`

The language the user chose for Kopo in the Hub, as a language tag: `"en"`,
`"fr"`, or, when Kopo follows the system language, the system's own tag such
as `"fr-CA"` or `"de-DE"`. So a plugin can speak a language Kopo itself does
not have.

#### `kopo.locale.onChange(handler) → unsubscribe`

Runs `handler(tag)` when the user picks another language. Kopo's own texts
change right away; a plugin that wants to follow should listen here, or read
`kopo.locale.get()` each time it needs a text.

- Permission: none.

### kopo.timers

`kopo.timers.setTimeout(handler, ms)`, `clearTimeout(id)`,
`setInterval(handler, ms)` and `clearInterval(id)` work like the browser
functions. Kopo never slows down plugin pages, so the plain `setTimeout` and
`setInterval` keep time too; `kopo.timers` adds argument checks and writes
errors thrown by the handler to the log.

- `ms`: a number, 0 or more. Throws
  `[invalid] The delay must be a number of milliseconds, 0 or more.`
- Throws `[invalid] The handler must be a function.`
- Permission: none.

### kopo.notifications

#### `kopo.notifications.show(title, body?) → Promise<void>`

Shows a system notification.

- `title`: a string, not empty, at most 100 characters.
- `body`: a string of at most 300 characters.
- Shows nothing, without an error, if the system does not support
  notifications.
- Permission: `notifications`.

### kopo.clipboard

#### `kopo.clipboard.readText() → Promise<string>`

The text on the clipboard, `""` if there is none. Permission: `clipboard.read`.

#### `kopo.clipboard.writeText(text) → Promise<void>`

`text`: a string of at most 1,000,000 characters, may be empty. Permission:
`clipboard.write`.

#### `kopo.clipboard.onChange(handler) → unsubscribe`

Runs `handler(text)` when the clipboard text changes. Kopo reads the
clipboard once a second, only while some page listens.

- Permission: `clipboard.read`. Without it, registering does not throw, but
  the handler is never called and the log shows
  `clipboard.onChange failed: Error: [permission] ...`.
- Kopo does not yet skip what password managers mark as sensitive. Treat
  everything read here as private.

### kopo.tools

Added in API 1.4. A plugin that uses it should say `"kopoApi": "^1.4"`.

#### `kopo.tools.onCall(toolId, handler) → unsubscribe`

Answers calls from Kopo's assistant to one of the tools in
[`contributes.tools`](#tools). Register handlers in the main script: Kopo
starts the plugin when one of its tools is called, and calls that arrive
before the handler is registered wait for it.

- `handler({ toolId, input })`: `input` holds the parameters, already
  checked. A tool that changes something was confirmed by the user.
- Return a JSON value (or a promise of one) for the assistant: what was done,
  or what was read. At most 20,000 characters once stringified.
- Throw an `Error` to report a failure; its message goes to the assistant,
  which tells the user. Keep it short and plain.
- A call that gets no answer within 30 seconds fails.

```js
kopo.tools.onCall('start', async ({ input }) => {
  await kopo.storage.set('timer', { endsAt: Date.now() + input.minutes * 60_000 })
  return { started: true }
})
```

### kopo.net

Plugin pages have no network of their own: any request they make directly
(`fetch`, `XMLHttpRequest`, `<img src="https://...">`, WebSocket) is blocked.
`kopo.net.fetch` asks the core to make the request.

#### `kopo.net.fetch(url, init?) → Promise<response>`

- `url`: an `http:` or `https:` URL. Otherwise the call fails with
  `[invalid] The URL must be a string.`, `[invalid] Not a valid URL: <url>` or
  `[invalid] Only http and https URLs can be fetched.`
- Permission: `network:<host>` for the URL's host, written as `URL.host`
  gives it (host name, plus `:port` when it is not the default port). Without
  it: `[permission] This call needs the "network:<host>" permission, which the
plugin does not hold.`
- Redirects are followed only to hosts the plugin also holds. A redirect
  elsewhere is cancelled and the call fails with `[permission] The request was
sent on to <url>, which needs a permission the plugin does not hold.`
- `init.method`: `GET` (default), `HEAD`, `POST`, `PUT`, `PATCH` or `DELETE`,
  in any case.
- `init.headers`: an object of string values, at most 100 headers.
- `init.body`: a string of at most 10,000,000 characters. Not allowed with
  `GET` or `HEAD`. Send JSON with `JSON.stringify` and a `content-type`
  header.
- Any other `init` field fails with `[invalid] init.<name> is not supported.`
- Each plugin has its own network session: no cookies are kept, nothing is
  shared with Kopo or other plugins.
- A network error (no connection, unknown host) fails with
  `[failed] kopo.net.fetch failed.`

The response:

| Field                  | Value                                                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `ok`                   | `true` for a status from 200 to 299.                                                                                        |
| `status`, `statusText` | The HTTP status.                                                                                                            |
| `url`                  | The final URL, after redirects.                                                                                             |
| `headers`              | An object with lowercase header names.                                                                                      |
| `text()`               | The body as a string. At most 20,000,000 characters, else `[failed] The response is too large to read whole. Use stream().` |
| `json()`               | The body parsed as JSON. A body that is not JSON throws a plain `SyntaxError`.                                              |
| `stream(onChunk)`      | Calls `onChunk(text)` for each piece as it arrives; resolves at the end. No size limit. For streamed answers.               |

Read the body once, with one of `text`, `json` or `stream`; a second read
fails with `[invalid] The body was already read.` A body not read within 60
seconds is dropped, and reading it then fails with
`[invalid] This response is unknown or was already read.`

```js
const response = await kopo.net.fetch('https://api.example.com/v1/quote', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ lang: 'en' }),
})
if (!response.ok) throw new Error(`HTTP ${response.status}`)
const quote = await response.json()
```

with `"permissions": ["network:api.example.com"]`.

## Permissions

A plugin lists what it needs in `permissions`. The user sees the list before
enabling the plugin and can revoke any of them later; the plugin then gets a
`[permission]` error from the calls that need it, so handle that error.

| Permission        | Allows                                                  |
| ----------------- | ------------------------------------------------------- |
| `notifications`   | `kopo.notifications.show`                               |
| `clipboard.read`  | `kopo.clipboard.readText` and `kopo.clipboard.onChange` |
| `clipboard.write` | `kopo.clipboard.writeText`                              |
| `network:<host>`  | `kopo.net.fetch` to that host                           |

Everything else in the API (talking, expressions, panels, actions, storage,
settings, secrets, events, timers) needs no permission.

### `network:<host>`

`<host>` is a lowercase host name or IPv4 address, with an optional port:

- `network:api.example.com` allows `https://api.example.com/...` and
  `http://api.example.com/...` on the default ports only.
- `network:localhost:11434` allows `http://localhost:11434/...`.
- `network:127.0.0.1:8080` allows `http://127.0.0.1:8080/...`.

It is compared with the request's `URL.host` exactly. There are no wildcards:
`network:example.com` does not allow `api.example.com`; list each host. No
scheme, path, IPv6 address or uppercase letters. A port is 1 to 65535 with no
leading zero.

### Reserved permissions

`fs`, `media.nowPlaying`, `system.wallpaper` and `audio.play` are names kept
for later versions. Asking for one today makes the manifest invalid
(`permission.notAvailable`), since this version of Kopo cannot provide or
explain them.

## Where plugins run

Each running plugin has a hidden page for its main script, and a window for
an open panel. Both:

- are sandboxed Chromium pages with no Node.js, no `require`, no Electron;
- are served from `kopo-plugin://<plugin id>/`, which only gives files from the
  plugin's own folder;
- have no network except through `kopo.net.fetch`;
- cannot open windows, navigate away, download files, show `alert` or
  `confirm`, or use browser permissions (camera, microphone, geolocation,
  browser notifications, `navigator.clipboard`);
- have this security policy: scripts, styles, images, fonts and media only
  from the plugin folder (images, media and fonts may also be `data:`; images
  and media `blob:`), inline styles allowed, inline scripts not, no frames,
  no forms posting anywhere.

The main script is loaded as `<script type="module">` in an empty page, so it
can `import` other files from the folder with relative paths. A panel is your
own HTML page; load your scripts with `<script type="module" src="...">` or
`<script src="...">`.

Plugins are plain JavaScript. If you prefer TypeScript or a bundler, build to
`.js` yourself and point `main` at the result; Kopo only loads files.

## Texts and languages

Kopo's interface is in English and French, and plugins should be too when
they can. Ask Kopo which language the user chose with
[`kopo.locale.get()`](#kopolocale) (API 1.1) and pick your texts from it. Do
not use `navigator.language`: it is the system language, which may not be the
one chosen in the Hub. The built-in `hello-kopo` plugin does much the same:

```js
const strings = {
  en: { hello: 'Hello!' },
  fr: { hello: 'Bonjour !' },
}
const language = (await kopo.locale.get()).toLowerCase().split('-')[0]
const current = strings[language] ?? strings.en
await kopo.ui.say(current.hello)
```

Texts in the manifest (name, description, action titles, setting labels) can
only be in one language for now. A later minor version of the API may add
translated manifest texts.

## Versions

The plugin API follows semantic versioning. This Kopo supports API `1.4.0`.

| Version | Added                                                                                                                                                                      |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0     | everything else in this guide                                                                                                                                              |
| 1.1     | [`kopo.locale`](#kopolocale)                                                                                                                                               |
| 1.2     | panel `width`, `height` and `frame` on actions, [`kopo.ui.setStatus`](#kopouisetstatustext--promisevoid), [`kopo.ui.setActivity`](#kopouisetactivityactivity--promisevoid) |
| 1.3     | [`group` actions](#actions), the `writing` activity                                                                                                                        |
| 1.4     | [`contributes.tools`](#tools) and [`kopo.tools`](#kopotools), for Kopo's assistant                                                                                         |

`kopoApi` says which versions a plugin works with:

| Range                  | Accepts             |
| ---------------------- | ------------------- |
| `^1`, `1`, `1.x`       | any 1.x.y           |
| `^1.2`, `^1.2.0`       | 1.2.0 and later 1.x |
| `~1.2`, `1.2`, `1.2.x` | 1.2.x               |
| `1.2.3`, `=1.2.3`      | exactly 1.2.3       |
| `>=1.0.0 <2.0.0`       | a space means "and" |
| `^1 \|\| ^2`           | `\|\|` means "or"   |

Comparators (`>=`, `>`, `<`, `<=`, `=`) take a full `x.y.z` version.
Prerelease tags, hyphen ranges and a bare `*` are not supported.

A minor version adds things without breaking plugins. A plugin that uses
something added in 1.3 should say `^1.3`, and an older Kopo then refuses it
with `kopoApi.unsupported` instead of failing later. A new major version may
break plugins; Kopo refuses plugins that need a newer major than it supports
(`kopoApi.newerMajor`) and says to update Kopo.

Use `"kopoApi": "^1"` unless you need something newer.
