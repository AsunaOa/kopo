// Notes: the main script handles "New note" (it asks the panel to open on a
// new note, then opens it) and the tools Kopo's assistant may use. Writing
// and reading notes by hand happens in the panel.

import {
  htmlFromText,
  indexKey,
  maxNoteLength,
  newId,
  noteKey,
  parseIndex,
  saveEntry,
  sorted,
  textFromHtml,
} from './src/notes.js'

kopo.actions.onInvoke('new', async () => {
  await kopo.storage.set('open', 'new')
  await kopo.ui.openPanel('list')
})

const loadIndex = async () => parseIndex(await kopo.storage.get(indexKey))

// The core checked the input against the manifest, and the user confirmed
// the new note.
kopo.tools.onCall('create', async ({ input }) => {
  const text = String(input['text'] ?? '').trim()
  if (!text) throw new Error('The note is empty.')
  const html = htmlFromText(text)
  if (html.length > maxNoteLength) throw new Error('The note is too long.')
  const now = Date.now()
  const id = newId(now, Math.random())
  await kopo.storage.set(noteKey(id), { html })
  const index = saveEntry(await loadIndex(), id, text, now)
  await kopo.storage.set(indexKey, index)
  return { created: true, id, title: index[0]?.title ?? '' }
})

kopo.tools.onCall('list', async () =>
  sorted(await loadIndex())
    .slice(0, 50)
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      preview: entry.preview,
      changed: new Date(entry.updatedAt).toISOString(),
    })),
)

kopo.tools.onCall('read', async ({ input }) => {
  const id = String(input['id'] ?? '')
  const entry = (await loadIndex()).find((item) => item.id === id)
  const stored = entry ? await kopo.storage.get(noteKey(id)) : undefined
  const html =
    typeof stored === 'object' && stored !== null && !Array.isArray(stored)
      ? stored['html']
      : undefined
  if (!entry || typeof html !== 'string') throw new Error('There is no note with this id.')
  // At most 15,000 characters, so the answer stays within what tools may return.
  return { id, title: entry.title, text: textFromHtml(html).slice(0, 15_000) }
})
