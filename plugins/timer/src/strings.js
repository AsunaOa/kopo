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
    notifyBody: 'Your {time} timer is done.',
    idle: 'No timer running.',
    running: 'Running',
    paused: 'Paused',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop',
    newTimer: 'New timer',
    minutes: 'Minutes',
    start: 'Start',
    invalidMinutes: 'Enter 1 to 600 minutes.',
    preset: '{minutes} min',
  },
  fr: {
    title: 'Minuteur',
    started: 'Minuteur lancé : {time}.',
    left: 'Encore {time}.',
    pausedLeft: 'Minuteur en pause, encore {time}.',
    done: "C'est l'heure !",
    notifyBody: 'Votre minuteur de {time} est terminé.',
    idle: 'Aucun minuteur en cours.',
    running: 'En cours',
    paused: 'En pause',
    pause: 'Pause',
    resume: 'Reprendre',
    stop: 'Arrêter',
    newTimer: 'Nouveau minuteur',
    minutes: 'Minutes',
    start: 'Lancer',
    invalidMinutes: 'Entrez de 1 à 600 minutes.',
    preset: '{minutes} min',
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
