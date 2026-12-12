import { describe, expect, it } from 'vitest'
import { pick, strings } from './strings.js'

describe('timer strings', () => {
  it('has the same keys in every language', () => {
    const english = Object.keys(strings['en'] ?? {}).sort()
    for (const [language, texts] of Object.entries(strings)) {
      expect(Object.keys(texts).sort(), language).toEqual(english)
    }
  })

  it('picks the language, falls back to English, fills placeholders', () => {
    expect(pick('fr-CA', 'left', { time: '5 min' })).toBe('Encore 5 min.')
    expect(pick('de', 'left', { time: '5 min' })).toBe('5 min left.')
    expect(pick('en', 'nope')).toBe('nope')
    expect(pick('en', 'started')).toBe('Timer started: {time}.')
  })
})
