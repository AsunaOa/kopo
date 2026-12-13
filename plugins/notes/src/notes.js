// The notes, as plain data and pure functions, so they can be tested without
// Kopo. Each note's text is kept under its own storage key ("note:<id>"), and
// a small index ("notes") holds what the list shows, so the list never loads
// every note and one long note does not crowd the others.

/**
 * @typedef {{ id: string, createdAt: number, updatedAt: number, title: string, preview: string }} NoteEntry
 */

export const indexKey = 'notes'
export const maxNoteLength = 100_000
const maxNotes = 1000
const titleLength = 60
const previewLength = 90

/** @param {string} id */
export const noteKey = (id) => `note:${id}`

const isTime = (/** @type {unknown} */ value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

/**
 * The index read back from storage. Broken entries are dropped and an id is
 * kept once, so a damaged index never breaks the list.
 * @param {unknown} raw
 * @returns {NoteEntry[]}
 */
export function parseIndex(raw) {
  if (!Array.isArray(raw)) return []
  /** @type {NoteEntry[]} */
  const entries = []
  const seen = new Set()
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const value = /** @type {Record<string, unknown>} */ (item)
    const { id, createdAt, updatedAt, title, preview } = value
    if (typeof id !== 'string' || !/^[a-z0-9]{1,40}$/.test(id) || seen.has(id)) continue
    if (!isTime(createdAt) || !isTime(updatedAt)) continue
    if (typeof title !== 'string' || typeof preview !== 'string') continue
    seen.add(id)
    entries.push({
      id,
      createdAt: /** @type {number} */ (createdAt),
      updatedAt: /** @type {number} */ (updatedAt),
      title: title.slice(0, titleLength),
      preview: preview.slice(0, previewLength),
    })
  }
  return entries.slice(0, maxNotes)
}

/**
 * What the list shows for a text: its first line that is not blank, and the
 * text after it on one line.
 * @param {string} text
 */
export function summary(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim())
  const first = lines.findIndex((line) => line !== '')
  if (first < 0) return { title: '', preview: '' }
  const rest = lines
    .slice(first + 1)
    .filter((line) => line !== '')
    .join(' ')
    .replace(/\s+/g, ' ')
  return {
    title: cut(lines[first] ?? '', titleLength),
    preview: cut(rest, previewLength),
  }
}

/**
 * @param {string} text
 * @param {number} length
 */
function cut(text, length) {
  return text.length <= length ? text : `${text.slice(0, length - 1).trimEnd()}…`
}

/**
 * The index with this note's text saved: its summary and time updated, or a
 * new entry first.
 * @param {NoteEntry[]} index
 * @param {string} id
 * @param {string} text
 * @param {number} now
 * @returns {NoteEntry[]}
 */
export function saveEntry(index, id, text, now) {
  const { title, preview } = summary(text)
  const found = index.find((entry) => entry.id === id)
  const entry = {
    id,
    createdAt: found?.createdAt ?? now,
    updatedAt: now,
    title,
    preview,
  }
  return [entry, ...index.filter((other) => other.id !== id)]
}

/**
 * @param {NoteEntry[]} index
 * @param {string} id
 */
export function removeEntry(index, id) {
  return index.filter((entry) => entry.id !== id)
}

/**
 * Most recently changed first.
 * @param {NoteEntry[]} index
 */
export function sorted(index) {
  return [...index].sort((a, b) => b.updatedAt - a.updatedAt)
}

/**
 * A new note id: the time and a random part, in lowercase letters and digits.
 * @param {number} now
 * @param {number} random 0 to 1
 */
export function newId(now, random) {
  return `${now.toString(36)}${Math.floor(random * 36 ** 4)
    .toString(36)
    .padStart(4, '0')}`
}

/**
 * When a note was changed, the short way: "now", "5 min", "3 h", then the
 * date in the user's language ("12 Dec", "12 déc.").
 * @param {number} time
 * @param {number} now
 * @param {string} language
 * @param {(key: string, params?: Record<string, string | number>) => string} t
 */
export function when(time, now, language, t) {
  const minutes = Math.floor(Math.max(0, now - time) / 60_000)
  if (minutes < 1) return t('now')
  if (minutes < 60) return t('minutesAgo', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('hoursAgo', { n: hours })
  const date = new Date(time)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date)
}

/** @param {string} text */
const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * A note's HTML from plain text, one <div> a line, as the editor writes it.
 * Used when Kopo's assistant writes a note.
 * @param {string} text
 */
export function htmlFromText(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => `<div>${line === '' ? '<br>' : escape(line)}</div>`)
    .join('')
}

/** @type {Record<string, string>} */
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

/**
 * A note's text from its HTML, lines kept, for the assistant to read. Tags
 * go, so nothing in a note reaches the model as markup.
 * @param {string} html
 */
export function textFromHtml(html) {
  return html
    .replace(/<(script|style|template)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#?\w+);/g, (match, name) => entities[name] ?? match)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
