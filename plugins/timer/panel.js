// Timer: the panel. It shows the timer kept in storage and changes it. The
// main script watches the same value and says when the timer is done.

import {
  clock,
  minutesFromInput,
  parseState,
  pause,
  remaining,
  resume,
  start,
} from './src/timer.js'
import { pick } from './src/strings.js'

const key = 'timer'
const presets = [5, 10, 15, 25, 45, 60]

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id))
const clockText = byId('clock')
const statusText = byId('status')
const fill = byId('fill')
const pauseButton = byId('pause')
const minutesField = /** @type {HTMLInputElement} */ (byId('minutes'))
const errorText = byId('error')
const current = /** @type {HTMLElement} */ (document.querySelector('.current'))

let language = await kopo.locale.get()
/** @type {import('./src/timer.js').TimerState} */
let state = parseState(await kopo.storage.get(key))

/** @param {string} name @param {Record<string, string | number>} [params] */
const t = (name, params) => pick(language, name, params)

function writeTexts() {
  document.documentElement.lang = language
  for (const element of document.querySelectorAll('[data-text]')) {
    element.textContent = t(/** @type {HTMLElement} */ (element).dataset['text'] ?? '')
  }
  for (const button of document.querySelectorAll('[data-minutes]')) {
    button.textContent = t('preset', {
      minutes: /** @type {HTMLElement} */ (button).dataset['minutes'] ?? '',
    })
  }
  draw()
}

function draw() {
  const now = Date.now()
  const left = remaining(state, now)
  current.classList.toggle('idle', !state)
  clockText.textContent = state ? clock(left) : clock(0)
  statusText.textContent = !state
    ? t('idle')
    : state.status === 'running'
      ? t('running')
      : t('paused')
  pauseButton.textContent = state?.status === 'paused' ? t('resume') : t('pause')
  const done = state ? 1 - left / state.durationMs : 0
  fill.style.width = `${Math.round(Math.min(1, Math.max(0, done)) * 100)}%`
}

/** @param {import('./src/timer.js').TimerState} next */
async function save(next) {
  state = next
  if (next) await kopo.storage.set(key, next)
  else await kopo.storage.remove(key)
  draw()
}

/** @param {number} durationMs */
async function startTimer(durationMs) {
  errorText.hidden = true
  await save(start(durationMs, Date.now()))
}

for (const minutes of presets) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'button'
  button.dataset['minutes'] = String(minutes)
  button.addEventListener('click', () => void startTimer(minutes * 60_000))
  byId('presets').append(button)
}

byId('start').addEventListener('click', () => {
  const durationMs = minutesFromInput(minutesField.value)
  if (durationMs === undefined) {
    errorText.textContent = t('invalidMinutes')
    errorText.hidden = false
    minutesField.focus()
    return
  }
  void startTimer(durationMs)
})
minutesField.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') byId('start').click()
})

pauseButton.addEventListener('click', async () => {
  const latest = parseState(await kopo.storage.get(key))
  const now = Date.now()
  await save(latest?.status === 'paused' ? resume(latest, now) : pause(latest, now))
})
byId('stop').addEventListener('click', () => void save(null))

kopo.locale.onChange((tag) => {
  language = tag
  writeTexts()
})

minutesField.value = String(await kopo.settings.get('minutes'))
writeTexts()

// The clock ticks here; the stored timer is read again every second, since
// the main script clears it when it is done.
setInterval(draw, 250)
setInterval(async () => {
  state = parseState(await kopo.storage.get(key))
  draw()
}, 1000)
