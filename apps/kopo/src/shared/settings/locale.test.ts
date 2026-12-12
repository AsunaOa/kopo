import { describe, expect, it } from 'vitest'
import { appLocale } from './locale'

describe('appLocale', () => {
  it('uses the chosen language for Kopo and plugins', () => {
    expect(appLocale('fr', 'en-US')).toEqual({ ui: 'fr', plugins: 'fr' })
    expect(appLocale('en', 'fr-FR')).toEqual({ ui: 'en', plugins: 'en' })
  })

  it('follows the system, and gives plugins its full tag', () => {
    expect(appLocale('system', 'fr-CA')).toEqual({ ui: 'fr', plugins: 'fr-CA' })
    expect(appLocale('system', 'de_DE')).toEqual({ ui: 'en', plugins: 'de-DE' })
    expect(appLocale('system', '')).toEqual({ ui: 'en', plugins: 'en' })
  })
})
