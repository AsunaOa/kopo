// The timer's texts in English and French, picked from the language the user
// chose for Kopo (kopo.locale). `pick` is pure so it can be tested.

/** @type {Record<string, Record<string, string>>} */
export const strings = {
  en: {
    title: 'Timer',
    started: 'Timer started: {time}.',
    left: '{time} left.',
    pausedLeft: 'Timer paused, {time} left.',
    done: "Time's up!",
    pausedStatus: 'Pause {time}',
    notifyBody: 'Your {time} timer is done.',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop',
    start: 'Start',
    more: 'More',
    less: 'Less',
    digits: 'Tens of minutes, Minutes, Tens of seconds, Seconds',
  },
  fr: {
    title: 'Minuteur',
    started: 'Minuteur lancé : {time}.',
    left: 'Encore {time}.',
    pausedLeft: 'Minuteur en pause, encore {time}.',
    done: "C'est l'heure !",
    pausedStatus: 'Pause {time}',
    notifyBody: 'Votre minuteur de {time} est terminé.',
    pause: 'Pause',
    resume: 'Reprendre',
    stop: 'Arrêter',
    start: 'Lancer',
    more: 'Plus',
    less: 'Moins',
    digits: 'Dizaines de minutes, Minutes, Dizaines de secondes, Secondes',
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

/**
 * The text for `key` in Kopo's current language, read each time.
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 */
export async function text(key, params) {
  return pick(await kopo.locale.get(), key, params)
}
