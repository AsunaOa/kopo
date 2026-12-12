// The notes' texts in English and French, picked from the language the user
// chose for Kopo (kopo.locale). `pick` is pure so it can be tested.

/** @type {Record<string, Record<string, string>>} */
export const strings = {
  en: {
    title: 'Notes',
    newNote: 'New note',
    empty: 'No notes yet. Kopo keeps them on this computer.',
    untitled: 'New note',
    back: 'Back to the list',
    remove: 'Delete',
    confirmRemove: 'Delete?',
    placeholder: 'Write here…',
    saved: 'Noted!',
    bold: 'Bold',
    italic: 'Italic',
    underline: 'Underline',
    strike: 'Strike through',
    highlight: 'Highlight',
    bigger: 'Bigger text',
    smaller: 'Smaller text',
    bullets: 'List',
    clear: 'Clear formatting',
    colorInk: 'Dark',
    colorPink: 'Pink',
    colorBlue: 'Blue',
    colorGreen: 'Green',
    formatting: 'Formatting',
    now: 'now',
    minutesAgo: '{n} min',
    hoursAgo: '{n} h',
    full: 'Kopo has no room left for notes. Delete some to save this one.',
  },
  fr: {
    title: 'Notes',
    newNote: 'Nouvelle note',
    empty: 'Pas encore de note. Kopo les garde sur cet ordinateur.',
    untitled: 'Nouvelle note',
    back: 'Retour à la liste',
    remove: 'Supprimer',
    confirmRemove: 'Supprimer ?',
    placeholder: 'Écrivez ici…',
    saved: 'Noté !',
    bold: 'Gras',
    italic: 'Italique',
    underline: 'Souligné',
    strike: 'Barré',
    highlight: 'Surligner',
    bigger: 'Texte plus grand',
    smaller: 'Texte plus petit',
    bullets: 'Liste',
    clear: 'Effacer la mise en forme',
    colorInk: 'Foncé',
    colorPink: 'Rose',
    colorBlue: 'Bleu',
    colorGreen: 'Vert',
    formatting: 'Mise en forme',
    now: "à l'instant",
    minutesAgo: '{n} min',
    hoursAgo: '{n} h',
    full: "Kopo n'a plus de place pour les notes. Supprimez-en pour garder celle-ci.",
  },
}

/**
 * The text for `key` in `language` (a tag such as "fr-CA"), English when the
 * language or the key is missing, with {name} placeholders filled in.
 * @param {string} language
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 */
export function pick(language, key, params = {}) {
  const base = language.toLowerCase().split('-')[0] ?? 'en'
  const template = strings[base]?.[key] ?? strings['en']?.[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name) => String(params[name] ?? match))
}
