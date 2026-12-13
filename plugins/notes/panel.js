// Notes: the panel. A list of notes, and an editor with a small formatting
// toolbar. Notes save as you type. While you write, Kopo scribbles on its
// own notepad (kopo.ui.setActivity('writing')); when you leave a note you
// changed, it says so.

import {
  indexKey,
  maxNoteLength,
  newId,
  noteKey,
  parseIndex,
  removeEntry,
  saveEntry,
  sorted,
  when,
} from './src/notes.js'
import { cleanInto } from './src/rich.js'
import { pick } from './src/strings.js'

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id))
const listView = byId('list-view')
const editorView = byId('editor-view')
const cards = byId('cards')
const empty = byId('empty')
const editor = byId('editor')
const removeButton = byId('remove')
const errorText = byId('error')

// Seconds of quiet before a change is saved, and before Kopo stops writing.
const saveDelay = 300
const writingFor = 2500

let language = await kopo.locale.get()
let index = parseIndex(await kopo.storage.get(indexKey))
const textSize = String(await kopo.settings.get('textSize'))
let kopoReacts = (await kopo.settings.get('kopoReacts')) === true

/** @type {string | undefined} */
let currentId
let changed = false
/** @type {ReturnType<typeof setTimeout> | undefined} */
let saveTimer
/** @type {ReturnType<typeof setTimeout> | undefined} */
let writingTimer
let writing = false

/**
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 */
const t = (key, params) => pick(language, key, params)

function writeTexts() {
  document.documentElement.lang = language
  for (const element of document.querySelectorAll('[data-text]')) {
    element.textContent = t(/** @type {HTMLElement} */ (element).dataset['text'] ?? '')
  }
  for (const element of document.querySelectorAll('[data-label]')) {
    const label = t(/** @type {HTMLElement} */ (element).dataset['label'] ?? '')
    element.setAttribute('aria-label', label)
    element.setAttribute('title', label)
  }
  byId('toolbar').setAttribute('aria-label', t('formatting'))
  editor.dataset['placeholder'] = t('placeholder')
}

function showList() {
  editorView.hidden = true
  listView.hidden = false
  cards.replaceChildren()
  const now = Date.now()
  for (const entry of sorted(index)) {
    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'card'
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = entry.title || t('untitled')
    const time = document.createElement('span')
    time.className = 'when'
    time.textContent = when(entry.updatedAt, now, language, t)
    const preview = document.createElement('span')
    preview.className = 'preview'
    preview.textContent = entry.preview
    card.append(name, time, preview)
    card.addEventListener('click', () => void openNote(entry.id))
    const item = document.createElement('li')
    item.append(card)
    cards.append(item)
  }
  empty.hidden = index.length > 0
}

/** @param {string | undefined} id A note to open, or none for a new one. */
async function openNote(id) {
  currentId = id ?? newId(Date.now(), Math.random())
  changed = false
  editor.replaceChildren()
  errorText.hidden = true
  if (id) {
    const stored = await kopo.storage.get(noteKey(id))
    const html =
      typeof stored === 'object' && stored !== null && !Array.isArray(stored)
        ? stored['html']
        : undefined
    if (typeof html === 'string') {
      // Rebuilt with only the formatting notes may keep.
      const parsed = new DOMParser().parseFromString(html, 'text/html')
      cleanInto(parsed.body, editor, document)
    }
  }
  listView.hidden = true
  editorView.hidden = false
  resetRemove()
  editor.focus()
}

function isBlank() {
  return editor.innerText.trim() === ''
}

async function save() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  const id = currentId
  if (!id || !changed || isBlank()) return
  const html = editor.innerHTML
  if (html.length > maxNoteLength) {
    errorText.textContent = t('full')
    errorText.hidden = false
    return
  }
  try {
    await kopo.storage.set(noteKey(id), { html })
    // Read again: Kopo's assistant may have written a note meanwhile.
    index = saveEntry(
      parseIndex(await kopo.storage.get(indexKey)),
      id,
      editor.innerText,
      Date.now(),
    )
    await kopo.storage.set(indexKey, index)
    errorText.hidden = true
  } catch (error) {
    console.warn(`Note not saved: ${error instanceof Error ? error.message : String(error)}`)
    errorText.textContent = t('full')
    errorText.hidden = false
  }
}

async function forget(/** @type {string} */ id) {
  index = removeEntry(parseIndex(await kopo.storage.get(indexKey)), id)
  await kopo.storage.remove(noteKey(id))
  await kopo.storage.set(indexKey, index)
}

/** @param {boolean} on */
function setWriting(on) {
  if (on === writing) return
  writing = on
  kopo.ui.setActivity(on ? 'writing' : null).catch(() => undefined)
}

async function leaveNote() {
  const id = currentId
  const wasChanged = changed
  await save()
  setWriting(false)
  clearTimeout(writingTimer)
  currentId = undefined
  if (id && isBlank()) await forget(id)
  else if (wasChanged && kopoReacts) {
    await kopo.ui.say(t('saved'), { durationMs: 1800 })
    await kopo.ui.setExpression('happy', 1500)
  }
  showList()
}

function resetRemove() {
  removeButton.classList.remove('asking')
}

// Typing: save soon, and Kopo writes along until the user stops.
editor.addEventListener('input', () => {
  changed = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void save(), saveDelay)
  if (kopoReacts) {
    setWriting(true)
    clearTimeout(writingTimer)
    writingTimer = setTimeout(() => setWriting(false), writingFor)
  }
})

// Pasted text comes in as plain text, without the formatting of where it
// came from.
editor.addEventListener('paste', (event) => {
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain') ?? ''
  document.execCommand('insertText', false, text)
})

document.execCommand('styleWithCSS', false, 'true')
for (const button of byId('toolbar').querySelectorAll('button')) {
  // Keep the selection in the editor.
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', () => {
    const { command = '', value } = button.dataset
    editor.focus()
    document.execCommand(command, false, value)
    editor.dispatchEvent(new Event('input'))
  })
}

byId('new').addEventListener('click', () => void openNote(undefined))
byId('back').addEventListener('click', () => void leaveNote())
removeButton.addEventListener('click', async () => {
  // First click asks, second click deletes.
  if (!removeButton.classList.contains('asking')) {
    removeButton.classList.add('asking')
    setTimeout(resetRemove, 3000)
    return
  }
  const id = currentId
  clearTimeout(saveTimer)
  setWriting(false)
  currentId = undefined
  if (id) await forget(id)
  showList()
})

kopo.locale.onChange((tag) => {
  language = tag
  writeTexts()
  if (!listView.hidden) showList()
})
kopo.settings.onChange((change) => {
  if (change.key === 'kopoReacts') kopoReacts = change.value === true
  if (change.key === 'textSize') document.documentElement.className = String(change.value)
})

document.documentElement.className = textSize
writeTexts()
// "New note" in the menu asks for a new note.
const open = await kopo.storage.get('open')
if (open === 'new') {
  await kopo.storage.remove('open')
  await openNote(undefined)
} else {
  showList()
}
