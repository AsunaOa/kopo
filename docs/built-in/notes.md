# Notes

Notes next to Kopo, kept on this computer. Kopo scribbles along while you
write.

## Use it

Notes takes one icon in the arc menu. Hover it and two small bubbles pop out
above it:

- **New note** opens the panel on a blank note, ready to type.
- **My notes** opens the list of notes, the most recently changed first,
  each with its first line as a title, the start of the rest, and when it
  changed. **+** starts a new note.

The panel is one of Kopo's pixel speech bubbles. It stays open while you
work elsewhere; close it with its ×, Escape, or by picking My notes again.

In a note:

- Notes save as you type. A note left empty goes away when you go back to
  the list.
- The toolbar at the bottom sets bold, italic, underline, strike through,
  highlight, a bullet list, bigger or smaller text, a colour (dark, pink,
  blue, green), and clears the formatting of the selection.
- Pasted text comes in as plain text.
- The bin asks "Delete?" first; click it again to delete the note.

While you type, Kopo writes on its own small notepad. When you leave a note
you changed, Kopo says "Noted!" and looks happy.

## Settings

In Kopo Hub, Plugins, Notes, Settings:

| Setting                                         | Default |                                    |
| ----------------------------------------------- | ------- | ---------------------------------- |
| Text size                                       | Normal  | Small, Normal or Large.            |
| Kopo writes along and says when a note is saved | on      | Off: Kopo stays out of your notes. |

## Permissions

None. Notes stay on this computer, unless you ask
[Kopo's assistant](../assistant.md) to read one: its text then goes to the AI
provider you chose, as part of the conversation.

## With Kopo's assistant

When you talk with Kopo, you can ask it to write a note, list your notes, or
read one. Kopo asks before it writes a note; listing and reading do not
change anything and run without asking. It cannot change or delete notes.

## How it works

The plugin uses only the public plugin API (1.3: a `group` action and the
`writing` activity; 1.4: tools for the assistant). Each note is kept in the plugin's storage under its own
key, as HTML, with a small index for the list. When a note is shown again,
it is rebuilt keeping only the formatting the toolbar makes (a few tags and
styles), so nothing else from the storage file reaches the page. The code is
in `plugins/notes/`, with the logic in `src/` and its tests next to it.
