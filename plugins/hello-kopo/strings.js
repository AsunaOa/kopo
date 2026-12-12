// The plugin's own texts, in English and French. Plugins pick their language
// from navigator.language, which follows the system language.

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

const language = navigator.language.toLowerCase().split('-')[0] ?? 'en'
const current = strings[language] ?? strings.en ?? {}

/**
 * The text for `key` in the current language, with {name} placeholders filled in.
 * @param {string} key
 * @param {Record<string, string>} [params]
 * @returns {string}
 */
export function text(key, params = {}) {
  const template = current[key] ?? strings.en?.[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name) => params[name] ?? match)
}
