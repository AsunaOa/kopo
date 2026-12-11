import { describe, expect, it } from 'vitest'
import en from './en.json'
import fr from './fr.json'
import { createTranslator, format, resolveLocale, type MessageKey } from './index'

describe('resolveLocale', () => {
  it('picks a supported locale from a system tag', () => {
    expect(resolveLocale('fr')).toBe('fr')
    expect(resolveLocale('fr-CA')).toBe('fr')
    expect(resolveLocale('FR_fr')).toBe('fr')
    expect(resolveLocale('en-GB')).toBe('en')
  })

  it('falls back to English', () => {
    expect(resolveLocale('de-DE')).toBe('en')
    expect(resolveLocale('')).toBe('en')
    expect(resolveLocale(undefined)).toBe('en')
    expect(resolveLocale(null)).toBe('en')
  })
})

describe('format', () => {
  it('replaces placeholders', () => {
    expect(format('{n} minutes left', { n: 5 })).toBe('5 minutes left')
    expect(format('{a} and {a}', { a: 'x' })).toBe('x and x')
  })

  it('leaves unknown placeholders and plain text alone', () => {
    expect(format('Hello {name}', {})).toBe('Hello {name}')
    expect(format('Hello')).toBe('Hello')
  })
})

describe('createTranslator', () => {
  const dicts = {
    en: { greet: 'Hello {name}', onlyEn: 'English only' },
    fr: { greet: 'Bonjour {name}' },
  }

  it('uses the requested locale', () => {
    const t = createTranslator('fr', dicts)
    expect(t('greet' as MessageKey, { name: 'Kopo' })).toBe('Bonjour Kopo')
  })

  it('falls back to English, then to the key', () => {
    const t = createTranslator('fr', dicts)
    expect(t('onlyEn' as MessageKey)).toBe('English only')
    expect(t('missing' as MessageKey)).toBe('missing')
  })

  it('works with the real dictionaries', () => {
    expect(createTranslator('en')('app.name')).toBe('Kopo')
  })
})

describe('dictionaries', () => {
  const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

  it('French has exactly the English keys', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort())
  })

  it('French uses the same placeholders as English', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(placeholders((fr as Record<string, string>)[key] ?? ''), key).toEqual(
        placeholders(value),
      )
    }
  })
})
