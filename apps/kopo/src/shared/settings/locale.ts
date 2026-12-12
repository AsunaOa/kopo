// Which language Kopo speaks, from the language setting and the system's.

import { resolveLocale, type Locale } from '../i18n'
import type { LanguageSetting } from './schema'

export interface AppLocale {
  // The language of Kopo's own texts.
  ui: Locale
  // What plugins get from kopo.locale.get(): the chosen language, or the
  // system's own tag ("de-DE", say) when the setting is "system", so a plugin
  // can speak a language Kopo itself does not have.
  plugins: string
}

export function appLocale(language: LanguageSetting, systemTag: string): AppLocale {
  if (language !== 'system') return { ui: language, plugins: language }
  const tag = systemTag.trim().replace(/_/g, '-')
  return { ui: resolveLocale(tag), plugins: tag === '' ? 'en' : tag }
}
