import { describe, expect, it } from 'vitest'
import {
  htmlFromText,
  newId,
  parseIndex,
  removeEntry,
  saveEntry,
  sorted,
  summary,
  textFromHtml,
  when,
} from './notes.js'
import { pick, strings } from './strings.js'

const entry = (id: string, updatedAt: number) => ({
  id,
  createdAt: 1,
  updatedAt,
  title: id,
  preview: '',
})

describe('summary', () => {
  it('takes the first line that is not blank, then the rest on one line', () => {
    expect(summary('\n  Shopping \n\nmilk\n  eggs  ')).toEqual({
      title: 'Shopping',
      preview: 'milk eggs',
    })
    expect(summary('   \n ')).toEqual({ title: '', preview: '' })
    expect(summary('Only a title')).toEqual({ title: 'Only a title', preview: '' })
  })

  it('cuts long lines with an ellipsis', () => {
    const { title, preview } = summary(`${'a'.repeat(100)}\n${'b '.repeat(100)}`)
    expect(title).toHaveLength(60)
    expect(title.endsWith('…')).toBe(true)
    expect(preview.length).toBeLessThanOrEqual(90)
  })
})

describe('index', () => {
  it('saves a new note first and keeps its creation time on update', () => {
    let index = saveEntry([entry('a', 5)], 'b', 'Hello\nworld', 10)
    expect(index.map((e) => e.id)).toEqual(['b', 'a'])
    expect(index[0]).toEqual({
      id: 'b',
      createdAt: 10,
      updatedAt: 10,
      title: 'Hello',
      preview: 'world',
    })
    index = saveEntry(index, 'b', 'Bye', 20)
    expect(index[0]).toMatchObject({ id: 'b', createdAt: 10, updatedAt: 20, title: 'Bye' })
    expect(index).toHaveLength(2)
    expect(removeEntry(index, 'b').map((e) => e.id)).toEqual(['a'])
  })

  it('sorts the most recent first', () => {
    expect(sorted([entry('a', 1), entry('b', 3), entry('c', 2)]).map((e) => e.id)).toEqual([
      'b',
      'c',
      'a',
    ])
  })

  it('drops broken entries and repeated ids', () => {
    expect(parseIndex('nope')).toEqual([])
    const index = parseIndex([
      entry('a', 1),
      entry('a', 2),
      { ...entry('b', 1), updatedAt: 'later' },
      { ...entry('c', 1), title: 5 },
      { ...entry('Bad-Id', 1) },
      null,
      entry('d', 4),
    ])
    expect(index.map((e) => e.id)).toEqual(['a', 'd'])
  })
})

describe('newId', () => {
  it('uses lowercase letters and digits, and differs with the random part', () => {
    const id = newId(1_800_000_000_000, 0.5)
    expect(id).toMatch(/^[a-z0-9]+$/)
    expect(newId(1_800_000_000_000, 0.25)).not.toBe(id)
    expect(parseIndex([{ ...entry(id, 1) }])).toHaveLength(1)
  })
})

describe('when', () => {
  const now = Date.UTC(2026, 11, 12, 12)
  const t = (key: string, params?: Record<string, string | number>) => pick('en', key, params)

  it('says minutes and hours, then the date', () => {
    expect(when(now - 10_000, now, 'en', t)).toBe('now')
    expect(when(now - 5 * 60_000, now, 'en', t)).toBe('5 min')
    expect(when(now - 3 * 3_600_000, now, 'en', t)).toBe('3 h')
    expect(when(Date.UTC(2026, 10, 2, 12), now, 'en', t)).toBe('Nov 2')
    expect(when(Date.UTC(2025, 10, 2, 12), now, 'en', t)).toBe('Nov 2, 2025')
  })
})

describe('notes strings', () => {
  it('has the same keys in every language', () => {
    const english = Object.keys(strings['en'] ?? {}).sort()
    for (const [language, texts] of Object.entries(strings)) {
      expect(Object.keys(texts).sort(), language).toEqual(english)
    }
  })
})

describe('notes written and read by the assistant', () => {
  it("turns plain text into the editor's HTML, escaped", () => {
    expect(htmlFromText('Shopping\n\n<b>milk</b> & eggs')).toBe(
      '<div>Shopping</div><div><br></div><div>&lt;b&gt;milk&lt;/b&gt; &amp; eggs</div>',
    )
  })

  it('reads the text back with its lines, without markup', () => {
    const text = 'Shopping\n\n<b>milk</b> & eggs'
    expect(textFromHtml(htmlFromText(text))).toBe(text)
    expect(
      textFromHtml(
        '<div><b>Todo</b></div><ul><li>one</li><li>two&nbsp;</li></ul><script>x</script>',
      ),
    ).toBe('Todo\n- one\n- two')
  })
})
