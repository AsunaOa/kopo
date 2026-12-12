// The plugin's own texts, in English and French, picked from the language the
// user chose for Kopo (kopo.locale, plugin API 1.1).

/** @type {Record<string, Record<string, string>>} */
const strings = {
  en: {
    hello: 'Hello!',
    helloName: 'Hello, {name}!',
  },
  fr: {
    hello: 'Bonjour !',
    helloName: 'Bonjour, {name} !',
  },
}

/**
 * The text for `key` in Kopo's current language, with {name} placeholders
 * filled in. The language is read each time, so a change in the Hub applies
 * to the next text.
 * @param {string} key
 * @param {Record<string, string>} [params]
 * @returns {Promise<string>}
 */
export async function text(key, params = {}) {
  const language = (await kopo.locale.get()).toLowerCase().split('-')[0] ?? 'en'
  const current = strings[language] ?? strings.en ?? {}
  const template = current[key] ?? strings.en?.[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name) => params[name] ?? match)
}
