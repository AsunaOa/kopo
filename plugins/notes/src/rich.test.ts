import { describe, expect, it } from 'vitest'
import { cleanStyle, tagFor } from './rich.js'

describe('cleanStyle', () => {
  it('keeps the formatting notes use', () => {
    expect(
      cleanStyle('color: rgb(240, 86, 127); background-color: #FFE4EC; font-size: x-large'),
    ).toBe('color: rgb(240, 86, 127); background-color: #ffe4ec; font-size: x-large')
    expect(
      cleanStyle('font-weight: bold; font-style: italic; text-decoration: underline line-through'),
    ).toBe('font-weight: bold; font-style: italic; text-decoration: underline line-through')
  })

  it('drops everything else', () => {
    expect(cleanStyle('background-image: url(https://example.com/x.png)')).toBe('')
    expect(cleanStyle('color: url(x); position: fixed; font-size: 999px')).toBe('')
    expect(cleanStyle('color: expression(alert(1))')).toBe('')
    expect(cleanStyle('nonsense')).toBe('')
  })
})

describe('tagFor', () => {
  it('maps the tags a note keeps, and nothing else', () => {
    expect(tagFor('STRONG')).toBe('b')
    expect(tagFor('em')).toBe('i')
    expect(tagFor('font')).toBe('span')
    expect(tagFor('li')).toBe('li')
    for (const name of ['script', 'img', 'a', 'iframe', 'style', 'svg', 'input']) {
      expect(tagFor(name), name).toBeUndefined()
    }
  })
})
