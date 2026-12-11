import en from './en.json'
import fr from './fr.json'

export type Locale = 'en' | 'fr'
export type MessageKey = keyof typeof en
export type Params = Record<string, string | number>
export type Translate = (key: MessageKey, params?: Params) => string
export type Dictionary = Partial<Record<string, string>>

export const locales: readonly Locale[] = ['en', 'fr']
export const fallbackLocale: Locale = 'en'

const dictionaries: Record<Locale, Dictionary> = { en, fr }

// Maps a system locale tag such as "fr-CA" or "en_US" to a supported locale.
export function resolveLocale(tag: string | undefined | null): Locale {
  const base = (tag ?? '').toLowerCase().split(/[-_]/)[0]
  return locales.find((locale) => locale === base) ?? fallbackLocale
}

// Replaces {name} placeholders. Unknown placeholders are left as they are.
export function format(template: string, params?: Params): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

// Looks a key up in the locale, then in English, then returns the key itself.
export function createTranslator(
  locale: Locale,
  dicts: Record<Locale, Dictionary> = dictionaries,
): Translate {
  const primary = dicts[locale]
  const fallback = dicts[fallbackLocale]
  return (key, params) => format(primary[key] ?? fallback[key] ?? key, params)
}
